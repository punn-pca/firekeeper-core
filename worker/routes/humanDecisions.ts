import { Hono } from 'hono';
import { requireUserOrGuest } from '../middleware/auth';
import type { AuthUser, WorkerAppEnv } from '../types';
import { ACTIVE_AUDIT_EXPIRY_SQL } from '../lib/auditRetention';
import { sha256Hex } from '../lib/crypto';
import { loadPcaAccountPolicy } from '../services/pcaPolicyService';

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
  const policy = await loadPcaAccountPolicy(db, auth.userId);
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
    if (!permission.canAccept) return c.json({ error: permission.reason }, 403);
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
