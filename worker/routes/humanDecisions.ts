import { Hono } from 'hono';
import { requireUserOrGuest, requireAuth } from '../middleware/auth';
import type { AuthUser, WorkerAppEnv } from '../types';
import { ACTIVE_AUDIT_EXPIRY_SQL } from '../lib/auditRetention';
import { sha256Hex } from '../lib/crypto';
import { loadPcaAccountPolicy } from '../services/pcaPolicyService';
import { projectSystemKnowledgeTraceOutput } from '../../src/utils/recordedSystemKnowledge';
import { normalizePublicationSources } from '../../src/utils/publicationSources';

export const humanDecisionRoutes = new Hono<WorkerAppEnv>();
const HASH = /^[a-f0-9]{64}$/;
const statuses = ['ACCEPTED', 'CONDITIONAL', 'REJECTED', 'REQUEST_MORE_EVIDENCE', 'REVOKED'] as const;
type Status = typeof statuses[number];
type Scope = 'ACCOUNT_OWNER' | 'GUEST_SESSION';
type Review = { status: Status; notes: string; timestamp: string; actorId: string; actorDisplayName: string | null; actorKind: 'ACCOUNT' | 'GUEST' | null; selectedOption: string | null; decisionHash: string | null; authorityScope: Scope | null; responseHash: string; version: number; previousDecisionHash: string | null; conditions: string | null; hashVersion: number };
type Db = WorkerAppEnv['Bindings']['DB'];
type Audit = { id: string; prev_hash: string; created_at: string; payload_json: string };

export function parseHumanDecision(input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const v = input as Record<string, unknown>;
  if (typeof v.auditHash !== 'string' || !HASH.test(v.auditHash) ||
      typeof v.responseHash !== 'string' || !HASH.test(v.responseHash) ||
      typeof v.status !== 'string' || !statuses.includes(v.status as Status) ||
      typeof v.notes !== 'string' || v.notes.length > 2000) return null;
  if (typeof v.expectedVersion !== 'number' || !Number.isInteger(v.expectedVersion) || v.expectedVersion < 0 || v.expectedVersion > 100 ||
      (v.expectedVersion === 0 ? v.expectedDecisionHash !== null : typeof v.expectedDecisionHash !== 'string' || !HASH.test(v.expectedDecisionHash))) return null;
  const notes = v.notes.trim();
  if (v.status !== 'ACCEPTED' && !notes) return null;
  let selectedOption: string | null = null;
  let publishedResponse: string | null = null;
  let conditions: string | null = null;
  if (v.status === 'CONDITIONAL') {
    if (typeof v.conditions !== 'string' || !v.conditions.trim() || v.conditions.length > 2000) return null;
    conditions = v.conditions.trim();
  }
  if (v.status === 'ACCEPTED' || v.status === 'CONDITIONAL') {
    if (typeof v.selectedOption !== 'string' || !v.selectedOption.trim() || v.selectedOption.length > 2000 ||
        typeof v.publishedResponse !== 'string' || v.publishedResponse.length > 500_000) return null;
    selectedOption = v.selectedOption.trim();
    publishedResponse = v.publishedResponse;
    if (!publishedResponse.includes(selectedOption)) return null;
  }
  return { auditHash: v.auditHash, responseHash: v.responseHash, status: v.status as Status, notes, selectedOption, publishedResponse, conditions, expectedVersion: v.expectedVersion, expectedDecisionHash: v.expectedDecisionHash as string | null };
}

const ownedAudit = `user_id = ? AND execution_id = ? AND integrity_hash = ?
  AND ${ACTIVE_AUDIT_EXPIRY_SQL}
  AND json_extract(payload_json, '$.published_response_sha256') = ?`;

async function findAudit(db: Db, userId: string, executionId: string, auditHash: string, responseHash: string, now: string) {
  return db.prepare(`SELECT id, prev_hash, created_at, payload_json FROM pca_audit_logs WHERE ${ownedAudit} LIMIT 1`)
    .bind(userId, executionId, auditHash, now, responseHash).first<Audit>();
}

function auditMatches(audit: Audit, actor: string, hash: string) {
  return sha256Hex(`${audit.prev_hash}|${audit.id}|${actor}|${audit.created_at}|${audit.payload_json}`).then(actual => actual === hash);
}

async function approvalPermission(db: Db, auth: AuthUser, audit: Audit) {
  if (auth.isGuest) return { canAccept: false, reason: 'ACCOUNT_REQUIRED' as const };
  // This record is personal; never substitute it for an account/workspace policy approval.
  const payload = JSON.parse(audit.payload_json);
  let policy;
  try {
    policy = await loadPcaAccountPolicy(db, auth.userId);
  } catch {
    return { canAccept: false, reason: 'POLICY_STORAGE_UNAVAILABLE' as const };
  }
  if (payload?.human_agency_audit?.approval_required === true || policy.approvalRequired) {
    return { canAccept: false, reason: 'FORMAL_APPROVAL_REQUIRED' as const };
  }
  return { canAccept: true, reason: null };
}

// Fixed tuple ordering/version is independent of JSON key iteration. This is a
// checksum, not a signature or external timestamp; it detects mismatches, not
// a privileged attacker who can replace both data and digest.
async function reviewDigest(auditId: string, auditHash: string, review: Omit<Review, 'decisionHash'>) {
  const common = [auditId, auditHash, review.responseHash, review.actorId, review.actorDisplayName,
    review.actorKind, review.authorityScope, review.status, review.selectedOption, review.notes, review.timestamp];
  return sha256Hex(JSON.stringify(review.hashVersion === 1
    ? ['HUMAN_DECISION_V1', ...common]
    : ['HUMAN_DECISION_V2', ...common, review.version, review.previousDecisionHash, review.conditions]));
}

async function readHistory(db: Db, auditId: string, actorId: string) {
  const { results } = await db.prepare(`SELECT status, notes, created_at AS timestamp, actor_id AS actorId, actor_display_name AS actorDisplayName,
    actor_kind AS actorKind, selected_option AS selectedOption, decision_hash AS decisionHash, authority_scope AS authorityScope,
    response_hash AS responseHash, version, previous_decision_hash AS previousDecisionHash, conditions, hash_version AS hashVersion
    FROM human_decisions WHERE audit_id = ? AND actor_id = ? ORDER BY version ASC`)
    .bind(auditId, actorId).all<Review>();
  return results || [];
}

async function integrityStatus(auditId: string, auditHash: string, history: Review[], responseHash: string) {
  if (!history.length) return null;
  let prev: string | null = null;
  for (const [index, review] of history.entries()) {
    if (review.version !== index + 1 || review.previousDecisionHash !== prev || review.responseHash !== responseHash ||
        ![1, 2].includes(review.hashVersion) || (review.hashVersion === 1 && (review.version !== 1 || review.conditions !== null))) return 'MISMATCH';
    if (!review.decisionHash) return history.length === 1 && review.hashVersion === 1 ? 'NOT_RECORDED' : 'MISMATCH';
    if (await reviewDigest(auditId, auditHash, review) !== review.decisionHash) return 'MISMATCH';
    prev = review.decisionHash;
  }
  return 'MATCH';
}

function sameDecision(review: Review, input: NonNullable<ReturnType<typeof parseHumanDecision>>) {
  return review.status === input.status && review.notes === input.notes &&
    review.selectedOption === input.selectedOption && review.conditions === input.conditions;
}

// The next analysis may link an explicit request for further evidence only to a
// current, intact, actor-owned review. Client-provided metadata is not trusted.
export async function resolveHumanDecisionFollowup(db: Db, actor: string, input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const v = input as Record<string, unknown>;
  if (typeof v.executionId !== 'string' || typeof v.auditHash !== 'string' || !HASH.test(v.auditHash) ||
      typeof v.responseHash !== 'string' || !HASH.test(v.responseHash) ||
      typeof v.decisionHash !== 'string' || !HASH.test(v.decisionHash) || typeof v.version !== 'number' || !Number.isInteger(v.version)) return null;
  const audit = await findAudit(db, actor, v.executionId, v.auditHash, v.responseHash, new Date().toISOString());
  if (!audit || !await auditMatches(audit, actor, v.auditHash)) return null;
  const history = await readHistory(db, audit.id, actor);
  const latest = history[history.length - 1];
  if (!latest || latest.status !== 'REQUEST_MORE_EVIDENCE' || latest.version !== v.version || latest.decisionHash !== v.decisionHash ||
      await integrityStatus(audit.id, v.auditHash, history, v.responseHash) !== 'MATCH') return null;
  return { execution_id: v.executionId, audit_hash: v.auditHash, response_hash: v.responseHash,
    decision_hash: v.decisionHash, version: latest.version, status: latest.status };
}

// Read the recorded fields for one answer, using the same owner/retention
// boundary as the decision gate. Never return the audit payload wholesale.
humanDecisionRoutes.get('/api/audit/:executionId/turn-trace', requireUserOrGuest, async c => {
  c.header('Cache-Control', 'private, no-store');
  const auth = c.get('authUser')!;
  const auditHash = c.req.query('auditHash') || '';
  const responseHash = c.req.query('responseHash') || '';
  if (!HASH.test(auditHash) || !HASH.test(responseHash)) return c.json({ error: 'INVALID_TRACE_REFERENCE' }, 400);
  const audit = await findAudit(c.env.DB, auth.userId, c.req.param('executionId'), auditHash, responseHash, new Date().toISOString());
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  if (!await auditMatches(audit, auth.userId, auditHash)) return c.json({ error: 'AUDIT_INTEGRITY_MISMATCH' }, 409);
  const p = JSON.parse(audit.payload_json);
  if (p.trace_scope !== 'CLOUDFLARE_WORKER_EXECUTED_STEPS'
    || !Array.isArray(p.trace) || !Array.isArray(p.publication_sources) || !Array.isArray(p.claim_evidence_matrix)) {
    return c.json({ error: 'TRACE_NOT_RECORDED' }, 404);
  }
  return c.json({
    trace_scope: p.trace_scope as 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
    start_time: p.start_time,
    end_time: p.end_time,
    execution_time_ms: p.execution_time_ms,
    llm_model: p.llm_model,
    llm_provider: p.llm_provider,
    publication_sources: normalizePublicationSources(p.publication_sources),
    claim_evidence_matrix: p.claim_evidence_matrix,
    trace: p.trace.map((stage: any) => ({
      stage: stage.stage, status: stage.status, timestamp: stage.timestamp,
      start_time_ms: stage.start_time_ms, end_time_ms: stage.end_time_ms,
      duration_ms: stage.duration_ms, output: projectSystemKnowledgeTraceOutput(stage),
    })),
  });
});

humanDecisionRoutes.get('/api/audit/:executionId/human-decision', requireUserOrGuest, async (c) => {
  const auth = c.get('authUser')!;
  const auditHash = c.req.query('auditHash') || '';
  const responseHash = c.req.query('responseHash') || '';
  if (!HASH.test(auditHash) || !HASH.test(responseHash)) return c.json({ error: 'INVALID_REVIEW_REFERENCE' }, 400);
  const audit = await findAudit(c.env.DB, auth.userId, c.req.param('executionId'), auditHash, responseHash, new Date().toISOString());
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  if (!await auditMatches(audit, auth.userId, auditHash)) return c.json({ error: 'AUDIT_INTEGRITY_MISMATCH' }, 409);
  const history = await readHistory(c.env.DB, audit.id, auth.userId);
  const review = history[history.length - 1] ?? null;
  const integrity = await integrityStatus(audit.id, auditHash, history, responseHash);
  if (integrity === 'MISMATCH') return c.json({ error: 'DECISION_INTEGRITY_MISMATCH' }, 409);
  return c.json({ review, history, integrity, permission: await approvalPermission(c.env.DB, auth, audit) });
});

humanDecisionRoutes.post('/api/audit/:executionId/human-decision', requireUserOrGuest, async (c) => {
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
    return c.json({ error: 'JSON_REQUIRED' }, 415);
  }
  const input = parseHumanDecision(await c.req.json().catch(() => null));
  if (!input) return c.json({ error: 'INVALID_HUMAN_DECISION' }, 400);
  const auth = c.get('authUser')!;
  const actor = auth.userId;
  const executionId = c.req.param('executionId');
  const now = new Date().toISOString();
  const audit = await findAudit(c.env.DB, actor, executionId, input.auditHash, input.responseHash, now);
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  if (!await auditMatches(audit, actor, input.auditHash)) return c.json({ error: 'AUDIT_INTEGRITY_MISMATCH' }, 409);
  const permission = await approvalPermission(c.env.DB, auth, audit);
  const isApproval = input.status === 'ACCEPTED' || input.status === 'CONDITIONAL';
  if (isApproval) {
    if (!permission.canAccept) return c.json({ error: permission.reason }, permission.reason === 'POLICY_STORAGE_UNAVAILABLE' ? 503 : 403);
    if (!input.publishedResponse || await sha256Hex(input.publishedResponse) !== input.responseHash) {
      return c.json({ error: 'RESPONSE_HASH_MISMATCH' }, 409);
    }
  }

  const history = await readHistory(c.env.DB, audit.id, actor);
  const latest = history[history.length - 1] ?? null;
  const priorIntegrity = await integrityStatus(audit.id, input.auditHash, history, input.responseHash);
  if (latest && priorIntegrity !== 'MATCH') return c.json({ error: 'DECISION_INTEGRITY_NOT_CONFIRMED' }, 409);
  const currentVersion = latest?.version ?? 0;
  const currentHash = latest?.decisionHash ?? null;
  if (currentVersion !== input.expectedVersion || currentHash !== input.expectedDecisionHash) {
    // Identical retry after a lost response is idempotent, never a new version.
    if (latest && latest.version === input.expectedVersion + 1 &&
        latest.previousDecisionHash === input.expectedDecisionHash && sameDecision(latest, input)) {
      return c.json({ review: latest, history, integrity: priorIntegrity });
    }
    return c.json({ error: 'DECISION_VERSION_CONFLICT', review: latest, history, integrity: priorIntegrity }, 409);
  }
  if (latest && !input.notes && !sameDecision(latest, input)) return c.json({ error: 'REVISION_REASON_REQUIRED' }, 400);
  if (input.status === 'REVOKED' && (!latest || !['ACCEPTED', 'CONDITIONAL'].includes(latest.status))) {
    return c.json({ error: 'REVOCATION_REQUIRES_APPROVAL' }, 400);
  }
  if (currentVersion >= 100) return c.json({ error: 'DECISION_VERSION_LIMIT' }, 409);
  if (latest && sameDecision(latest, input)) return c.json({ review: latest, history, integrity: priorIntegrity });

  const proposed: Omit<Review, 'decisionHash'> = {
    status: input.status, notes: input.notes, timestamp: now, actorId: actor,
    actorKind: auth.isGuest ? 'GUEST' : 'ACCOUNT', actorDisplayName: auth.isGuest ? null : auth.displayName,
    authorityScope: auth.isGuest ? 'GUEST_SESSION' : 'ACCOUNT_OWNER',
    responseHash: input.responseHash, selectedOption: input.selectedOption, conditions: input.conditions,
    version: currentVersion + 1, previousDecisionHash: currentHash, hashVersion: 2,
  };
  const decisionHash = await reviewDigest(audit.id, input.auditHash, proposed);
  // Recheck current policy within the write so a concurrent policy change
  // cannot bypass required formal approval. Malformed policy JSON fails closed.
  const policyGuard = isApproval ? `AND NOT EXISTS (
    SELECT 1 FROM account_policies ap WHERE ap.user_id = pca_audit_logs.user_id
    AND CASE WHEN json_valid(ap.policy_json) THEN COALESCE(json_extract(ap.policy_json, '$.approvalRequired'), 0) <> 0 ELSE 1 END
  )` : '';
  // Atomic compare-and-append: unique version plus expected predecessor. No
  // mutation of history and no concurrent fork of the same revision.
  await c.env.DB.prepare(`INSERT INTO human_decisions
    (audit_id, actor_id, status, notes, created_at, response_hash, actor_display_name, actor_kind, selected_option, decision_hash, authority_scope,
      version, previous_decision_hash, conditions, hash_version)
    SELECT id, user_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2 FROM pca_audit_logs
    WHERE id = ? AND ${ownedAudit} AND payload_json = ? ${policyGuard}
      AND COALESCE((SELECT MAX(version) FROM human_decisions WHERE audit_id = pca_audit_logs.id),0) = ?
      AND (? IS NULL OR EXISTS (SELECT 1 FROM human_decisions WHERE audit_id = pca_audit_logs.id AND version = ? AND decision_hash = ?))
    ON CONFLICT(audit_id,version) DO NOTHING`)
    .bind(proposed.status, proposed.notes, now, input.responseHash, proposed.actorDisplayName, proposed.actorKind,
      proposed.selectedOption, decisionHash, proposed.authorityScope, proposed.version, currentHash, proposed.conditions,
      audit.id, actor, executionId, input.auditHash, now, input.responseHash, audit.payload_json,
      currentVersion, currentHash, currentVersion, currentHash).run();
  const updatedHistory = await readHistory(c.env.DB, audit.id, actor);
  const review = updatedHistory[updatedHistory.length - 1] ?? null;
  if (!review) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  const integrity = await integrityStatus(audit.id, input.auditHash, updatedHistory, input.responseHash);
  if (integrity !== 'MATCH') return c.json({ error: 'DECISION_INTEGRITY_NOT_CONFIRMED' }, 409);
  if (review.version !== proposed.version || review.previousDecisionHash !== currentHash || !sameDecision(review, input)) {
    return c.json({ error: 'DECISION_VERSION_CONFLICT', review, history: updatedHistory, integrity }, 409);
  }
  return c.json({ review, history: updatedHistory, integrity });
});

const outcomeStatuses = ['NOT_STARTED', 'IN_PROGRESS', 'ACHIEVED', 'NOT_ACHIEVED', 'MIXED', 'UNKNOWN'] as const;
type OutcomeStatus = typeof outcomeStatuses[number];
type Outcome = { id: string; decisionVersion: number; decisionHash: string; actorId: string; status: OutcomeStatus; notes: string; observedOn: string | null; reportedAt: string; reportHash: string; source: 'USER_REPORTED' };
const OUTCOME_LIMIT = 100;

export function parseOutcome(input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const v = input as Record<string, unknown>;
  if (typeof v.id !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(v.id) ||
      typeof v.auditHash !== 'string' || !HASH.test(v.auditHash) ||
      typeof v.responseHash !== 'string' || !HASH.test(v.responseHash) ||
      typeof v.decisionHash !== 'string' || !HASH.test(v.decisionHash) ||
      typeof v.decisionVersion !== 'number' || !Number.isInteger(v.decisionVersion) || v.decisionVersion < 1 || v.decisionVersion > 100 ||
      typeof v.status !== 'string' || !outcomeStatuses.includes(v.status as OutcomeStatus) ||
      typeof v.notes !== 'string' || !v.notes.trim() || v.notes.length > 2000) return null;
  let observedOn: string | null = null;
  if (v.observedOn !== null && v.observedOn !== undefined && v.observedOn !== '') {
    if (typeof v.observedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.observedOn)) return null;
    const date = new Date(v.observedOn + 'T00:00:00Z');
    if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== v.observedOn) return null;
    observedOn = v.observedOn;
  }
  return { id: v.id, auditHash: v.auditHash, responseHash: v.responseHash, decisionHash: v.decisionHash,
    decisionVersion: v.decisionVersion, status: v.status as OutcomeStatus, notes: v.notes.trim(), observedOn };
}

function outcomeDigest(auditId: string, auditHash: string, outcome: Omit<Outcome, 'reportHash'>) {
  return sha256Hex(JSON.stringify(['HUMAN_OUTCOME_V1', auditId, auditHash, outcome.id, outcome.decisionVersion,
    outcome.decisionHash, outcome.actorId, outcome.status, outcome.notes, outcome.observedOn, outcome.reportedAt, outcome.source]));
}

async function readOutcomes(db: Db, auditId: string, actor: string) {
  const { results } = await db.prepare(`SELECT id, decision_version AS decisionVersion, decision_hash AS decisionHash,
    actor_id AS actorId, outcome_status AS status, notes, observed_on AS observedOn, reported_at AS reportedAt,
    report_hash AS reportHash, 'USER_REPORTED' AS source FROM human_decision_outcomes
    WHERE audit_id = ? AND actor_id = ? ORDER BY reported_at ASC, id ASC`).bind(auditId, actor).all<Outcome>();
  return results || [];
}

async function outcomesIntegrity(auditId: string, auditHash: string, history: Review[], outcomes: Outcome[]) {
  for (const item of outcomes) {
    const decision = history.find(d => d.version === item.decisionVersion);
    if (!decision || !['ACCEPTED','CONDITIONAL'].includes(decision.status) ||
        decision.decisionHash !== item.decisionHash || decision.actorId !== item.actorId ||
        await outcomeDigest(auditId, auditHash, item) !== item.reportHash) return 'MISMATCH';
  }
  return 'MATCH';
}

// Read the existing source on demand; no snapshot or independent retention is
// created. Exact owner, source hashes and decision history are required.
humanDecisionRoutes.get('/api/audit/:executionId/human-decision/source', requireUserOrGuest, async c => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('authUser')!.userId;
  const auditHash = c.req.query('auditHash') || '';
  const responseHash = c.req.query('responseHash') || '';
  if (!HASH.test(auditHash) || !HASH.test(responseHash)) return c.json({ error: 'INVALID_REVIEW_REFERENCE' }, 400);
  const audit = await findAudit(c.env.DB, actor, c.req.param('executionId'), auditHash, responseHash, new Date().toISOString());
  if (!audit) return c.json({ error: 'SOURCE_UNAVAILABLE' }, 404);
  if (!await auditMatches(audit, actor, auditHash)) return c.json({ error: 'SOURCE_INTEGRITY_MISMATCH' }, 409);
  const history = await readHistory(c.env.DB, audit.id, actor);
  const integrity = await integrityStatus(audit.id, auditHash, history, responseHash);
  if (integrity === null || integrity === 'NOT_RECORDED') return c.json({ error: 'SOURCE_UNAVAILABLE' }, 404);
  if (integrity === 'MISMATCH') return c.json({ error: 'DECISION_INTEGRITY_MISMATCH' }, 409);
  const payload = JSON.parse(audit.payload_json);
  const stages =
    payload.trace_scope === 'CLOUDFLARE_WORKER_EXECUTED_STEPS' && Array.isArray(payload.trace)
      ? payload.trace.flatMap((row: unknown) => {
        if (!row || typeof row !== 'object') return [];
        const { stage, status, duration_ms } = row as Record<string, unknown>;
        if (stage !== 'context_hydration' && stage !== 'model_reasoning' && stage !== 'epistemic_standardization') return [];
        if (status !== 'COMPLETED' && status !== 'FAILED') return [];
        return [{ stage, status, durationMs: typeof duration_ms === 'number' && Number.isFinite(duration_ms) && duration_ms >= 0 ? duration_ms : null }];
      })
      : [];
  return c.json({
    sourceCount: Array.isArray(payload.publication_sources) ? normalizePublicationSources(payload.publication_sources).length : null,
    claimCount: Array.isArray(payload.claim_evidence_matrix) ? payload.claim_evidence_matrix.length : null,
    trace: stages.length ? stages : null,
  });
});

// Dashboard returns owned, unexpired decision records only (including current
// version and prior revisions). Never labels a mismatched receipt as approved.
humanDecisionRoutes.get('/api/human-decisions', requireUserOrGuest, async c => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('authUser')!.userId;
  const offset = Number(c.req.query('offset') || '0');
  if (!Number.isInteger(offset) || offset < 0 || offset > 10000) return c.json({ error: 'INVALID_PAGE' }, 400);
  const { results } = await c.env.DB.prepare(`SELECT a.id, a.execution_id, a.integrity_hash, a.prev_hash, a.created_at, a.payload_json
    FROM pca_audit_logs a WHERE a.user_id = ? AND (a.expires_at IS NULL OR a.expires_at > ?)
    AND EXISTS (SELECT 1 FROM human_decisions d WHERE d.audit_id = a.id AND d.actor_id = a.user_id)
    ORDER BY a.created_at DESC, a.id DESC LIMIT 11 OFFSET ?`).bind(actor, new Date().toISOString(), offset)
    .all<Audit & { execution_id: string; integrity_hash: string }>();
  // Fetch only the requested page, bounded to at most 10 records.
  const rows = results || [];
  const records = await Promise.all(rows.slice(0,10).map(async a => {
    const ref = { executionId: a.execution_id, auditHash: a.integrity_hash };
    if (!await auditMatches(a, actor, a.integrity_hash)) return { ...ref, integrity: 'MISMATCH', history: [], outcomes: [] };
    const payload = JSON.parse(a.payload_json);
    const responseHash = payload?.published_response_sha256;
    if (typeof responseHash !== 'string' || !HASH.test(responseHash)) return { ...ref, integrity: 'MISMATCH', history: [], outcomes: [] };
    const history = await readHistory(c.env.DB, a.id, actor);
    const integrity = await integrityStatus(a.id, a.integrity_hash, history, responseHash);
    if (integrity === 'MISMATCH' || !integrity) return { ...ref, integrity: 'MISMATCH', history: [], outcomes: [] };
    const outcomes = await readOutcomes(c.env.DB, a.id, actor);
    const outcomeIntegrity = await outcomesIntegrity(a.id, a.integrity_hash, history, outcomes);
    // The list and its exports carry the decision receipt, not the source chat.
    return { ...ref, responseHash, createdAt: a.created_at,
      integrity, history, outcomeIntegrity, outcomes: outcomeIntegrity === 'MATCH' ? outcomes : [] };
  }));
  return c.json({ records, nextOffset: rows.length > 10 && offset < 10000 ? offset + 10 : null, canReport: !c.get('authUser')!.isGuest });
});

humanDecisionRoutes.post('/api/audit/:executionId/human-decision/outcomes', requireAuth, async c => {
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) return c.json({ error: 'JSON_REQUIRED' }, 415);
  const input = parseOutcome(await c.req.json().catch(() => null));
  if (!input) return c.json({ error: 'INVALID_OUTCOME' }, 400);
  const actor = c.get('authUser')!.userId;
  const executionId = c.req.param('executionId');
  const now = new Date().toISOString();
  const audit = await findAudit(c.env.DB, actor, executionId, input.auditHash, input.responseHash, now);
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  if (!await auditMatches(audit, actor, input.auditHash)) return c.json({ error: 'AUDIT_INTEGRITY_MISMATCH' }, 409);
  const history = await readHistory(c.env.DB, audit.id, actor);
  if (await integrityStatus(audit.id, input.auditHash, history, input.responseHash) !== 'MATCH') return c.json({ error: 'DECISION_INTEGRITY_NOT_CONFIRMED' }, 409);
  const decision = history.find(d => d.version === input.decisionVersion);
  if (!decision || decision.decisionHash !== input.decisionHash || !['ACCEPTED','CONDITIONAL'].includes(decision.status)) {
    return c.json({ error: 'APPROVAL_VERSION_REQUIRED' }, 400);
  }
  const existing = await readOutcomes(c.env.DB, audit.id, actor);
  if (await outcomesIntegrity(audit.id, input.auditHash, history, existing) !== 'MATCH') return c.json({ error: 'OUTCOME_INTEGRITY_MISMATCH' }, 409);
  const newReport: Omit<Outcome,'reportHash'> = { id: input.id, decisionVersion: input.decisionVersion, decisionHash: input.decisionHash,
    actorId: actor, status: input.status, notes: input.notes, observedOn: input.observedOn, reportedAt: now, source: 'USER_REPORTED' };
  const reportHash = await outcomeDigest(audit.id, input.auditHash, newReport);
  // A report can describe historical outcomes even if approval was later revoked;
  // the exact version is bound and no approval status is updated.
  await c.env.DB.prepare(`INSERT INTO human_decision_outcomes
    (id,audit_id,decision_version,decision_hash,actor_id,outcome_status,notes,observed_on,reported_at,report_hash)
    SELECT ?,a.id,?,?,a.user_id,?,?,?,?,? FROM pca_audit_logs a
    WHERE a.id = ? AND a.user_id = ? AND a.execution_id = ? AND a.integrity_hash = ?
    AND (a.expires_at IS NULL OR a.expires_at > ?) AND a.payload_json = ?
    AND EXISTS (SELECT 1 FROM human_decisions d WHERE d.audit_id = a.id AND d.actor_id = a.user_id
      AND d.version = ? AND d.decision_hash = ? AND d.status IN ('ACCEPTED','CONDITIONAL'))
    AND (SELECT COUNT(*) FROM human_decision_outcomes o WHERE o.audit_id = a.id) < ?
    ON CONFLICT(id) DO NOTHING`)
    .bind(input.id,input.decisionVersion,input.decisionHash,input.status,input.notes,input.observedOn,now,reportHash,
      audit.id,actor,executionId,input.auditHash,now,audit.payload_json,input.decisionVersion,input.decisionHash,OUTCOME_LIMIT).run();
  const outcomes = await readOutcomes(c.env.DB, audit.id, actor);
  if (await outcomesIntegrity(audit.id, input.auditHash, history, outcomes) !== 'MATCH') return c.json({ error: 'OUTCOME_INTEGRITY_MISMATCH' }, 409);
  const report = outcomes.find(o => o.id === input.id);
  if (!report || report.decisionVersion !== input.decisionVersion || report.decisionHash !== input.decisionHash ||
      report.status !== input.status || report.notes !== input.notes || report.observedOn !== input.observedOn) return c.json({ error: 'OUTCOME_CONFLICT_OR_LIMIT' }, 409);
  return c.json({ report, outcomes, outcomeIntegrity: 'MATCH' });
});
