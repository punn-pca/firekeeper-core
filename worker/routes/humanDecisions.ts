import { Hono } from 'hono';
import { requireUserOrGuest } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';
import { ACTIVE_AUDIT_EXPIRY_SQL } from '../lib/auditRetention';

export const humanDecisionRoutes = new Hono<WorkerAppEnv>();
const HASH = /^[a-f0-9]{64}$/;
const statuses = ['ACCEPTED', 'REJECTED', 'REQUEST_MORE_EVIDENCE'] as const;
type Status = typeof statuses[number];
type Review = { status: Status; notes: string; timestamp: string; actorId: string; actorDisplayName: string | null; actorKind: 'ACCOUNT' | 'GUEST' | null };
type Db = WorkerAppEnv['Bindings']['DB'];

export function parseHumanDecision(input: unknown) {
  if (!input || typeof input !== 'object') return null;
  const v = input as Record<string, unknown>;
  if (typeof v.auditHash !== 'string' || !HASH.test(v.auditHash) ||
      typeof v.responseHash !== 'string' || !HASH.test(v.responseHash) ||
      typeof v.status !== 'string' || !statuses.includes(v.status as Status) ||
      typeof v.notes !== 'string' || v.notes.length > 2000) return null;
  const notes = v.notes.trim();
  if (v.status !== 'ACCEPTED' && !notes) return null;
  return { auditHash: v.auditHash, responseHash: v.responseHash, status: v.status as Status, notes };
}

const ownedAudit = `user_id = ? AND execution_id = ? AND integrity_hash = ?
  AND ${ACTIVE_AUDIT_EXPIRY_SQL}
  AND json_extract(payload_json, '$.published_response_sha256') = ?`;

async function findAudit(db: Db, userId: string, executionId: string, auditHash: string, responseHash: string, now: string) {
  return db.prepare(`SELECT id FROM pca_audit_logs WHERE ${ownedAudit} LIMIT 1`)
    .bind(userId, executionId, auditHash, now, responseHash).first<{ id: string }>();
}

async function readDecision(db: Db, auditId: string, actorId: string) {
  return db.prepare('SELECT status, notes, created_at AS timestamp, actor_id AS actorId, actor_display_name AS actorDisplayName, actor_kind AS actorKind FROM human_decisions WHERE audit_id = ? AND actor_id = ?')
    .bind(auditId, actorId).first<Review>();
}

humanDecisionRoutes.get('/api/audit/:executionId/human-decision', requireUserOrGuest, async (c) => {
  const actor = c.get('authUser')!.userId;
  const auditHash = c.req.query('auditHash') || '';
  const responseHash = c.req.query('responseHash') || '';
  if (!HASH.test(auditHash) || !HASH.test(responseHash)) return c.json({ error: 'INVALID_REVIEW_REFERENCE' }, 400);
  const audit = await findAudit(c.env.DB, actor, c.req.param('executionId'), auditHash, responseHash, new Date().toISOString());
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  return c.json({ review: await readDecision(c.env.DB, audit.id, actor) });
});

humanDecisionRoutes.post('/api/audit/:executionId/human-decision', requireUserOrGuest, async (c) => {
  // Require JSON to avoid cross-origin form submissions with a session cookie.
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
    return c.json({ error: 'JSON_REQUIRED' }, 415);
  }
  const input = parseHumanDecision(await c.req.json().catch(() => null));
  if (!input) return c.json({ error: 'INVALID_HUMAN_DECISION' }, 400);
  const authUser = c.get('authUser')!;
  const actor = authUser.userId;
  const actorKind = authUser.isGuest ? 'GUEST' : 'ACCOUNT';
  const actorDisplayName = authUser.isGuest ? null : authUser.displayName;
  const executionId = c.req.param('executionId');
  const now = new Date().toISOString();
  const audit = await findAudit(c.env.DB, actor, executionId, input.auditHash, input.responseHash, now);
  if (!audit) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);

  // Recheck ownership, expiry and exact published response inside the write.
  // A single immutable decision per audit prevents races and accidental overwrites.
  await c.env.DB.prepare(`INSERT INTO human_decisions (audit_id, actor_id, status, notes, created_at, response_hash, actor_display_name, actor_kind)
    SELECT id, user_id, ?, ?, ?, ?, ?, ? FROM pca_audit_logs WHERE id = ? AND ${ownedAudit}
    ON CONFLICT(audit_id) DO NOTHING`)
    .bind(input.status, input.notes, now, input.responseHash, actorDisplayName, actorKind, audit.id, actor, executionId, input.auditHash, now, input.responseHash).run();
  const review = await readDecision(c.env.DB, audit.id, actor);
  if (!review) return c.json({ error: 'AUDIT_NOT_FOUND' }, 404);
  if (review.status !== input.status || review.notes !== input.notes) {
    return c.json({ error: 'DECISION_ALREADY_RECORDED', review }, 409);
  }
  // Personal record only: never grants workspace approval, modifies evidence,
  // mutates the signed audit payload, or authorizes external actions.
  return c.json({ review });
});
