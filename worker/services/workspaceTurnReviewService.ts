import type { WorkerEnv } from '../types';
import type { WorkspaceTurnReviewRef } from '../../src/shared/contracts/workspaceTurnReview';
import { ACTIVE_AUDIT_EXPIRY_SQL } from '../lib/auditRetention';
import { sha256Hex } from '../lib/crypto';
import { hydrateConversationRow, isoNow, type DbConversationRow } from '../lib/db';

type Audit = { id: string; prev_hash: string; created_at: string; model: string; payload_json: string };

/**
 * No raw prompt, response, attachments or trace are copied into the queue.
 * Read only the submitter's active source and only the exact referenced pair.
 * A deleted, trashed, expired or changed turn is not reviewable.
 */
export async function loadWorkspaceTurnReview(env: WorkerEnv, ownerId: string, ref: WorkspaceTurnReviewRef) {
  const audit = await env.DB.prepare(`SELECT id, prev_hash, created_at, model, payload_json
    FROM pca_audit_logs WHERE user_id = ? AND execution_id = ? AND integrity_hash = ?
    AND ${ACTIVE_AUDIT_EXPIRY_SQL} AND json_extract(payload_json, '$.published_response_sha256') = ? LIMIT 1`)
    .bind(ownerId, ref.executionId, ref.auditHash, isoNow(), ref.responseHash).first<Audit>();
  if (!audit || await sha256Hex(`${audit.prev_hash}|${audit.id}|${ownerId}|${audit.created_at}|${audit.payload_json}`) !== ref.auditHash) return null;
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(audit.payload_json); } catch { return null; }
  if (payload.trace_scope !== 'CLOUDFLARE_WORKER_EXECUTED_STEPS' || typeof payload.question !== 'string') return null;

  // Owner and expiry are part of the lookup, not a check after loading private rows.
  const row = await env.DB.prepare(`SELECT * FROM conversations
    WHERE id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)`)
    .bind(ref.conversationId, ownerId, isoNow()).first<DbConversationRow & { trash_expires_at?: string | null; revision?: number }>();
  if (!row || row.trash_expires_at || (row.r2_key && !env.BUCKET)) return null;
  let saved;
  try { saved = await hydrateConversationRow(row, env.BUCKET, true); } catch { return null; }
  const matches = saved.turns.flatMap((turn, i) => turn?.role === 'assistant' &&
    turn?.pcaState?.execution_id === ref.executionId && turn?.pcaState?.integrity_hash === ref.auditHash &&
    turn?.pcaState?.published_response_sha256 === ref.responseHash ? [i] : []);
  if (matches.length !== 1) return null;
  const answer = saved.turns[matches[0]], question = saved.turns[matches[0] - 1];
  if (question?.role !== 'user' || typeof question.content !== 'string' || typeof answer.content !== 'string'
      || answer.content.length > 500_000 || question.content.length > 100_000
      || question.content.trim() !== payload.question.trim()
      || await sha256Hex(question.content) !== ref.questionHash
      || await sha256Hex(answer.content) !== ref.responseHash) return null;
  // Recheck deletion/expiry and row identity after hydration, including R2.
  const latest = await env.DB.prepare('SELECT updated_at, expires_at, r2_key' +
    (env.CONVERSATION_TRASH_ENABLED === 'true' ? ', trash_expires_at, revision' : '') +
    ' FROM conversations WHERE id = ? AND user_id = ? AND (expires_at IS NULL OR expires_at > ?)')
    .bind(ref.conversationId, ownerId, isoNow()).first<{ updated_at: string; expires_at: string | null; r2_key: string | null; trash_expires_at?: string | null; revision?: number }>();
  if (!latest || latest.trash_expires_at || latest.updated_at !== row.updated_at || latest.r2_key !== row.r2_key || (env.CONVERSATION_TRASH_ENABLED === 'true' && latest.revision !== row.revision)) return null;
  return { question: question.content, answer: answer.content, model: audit.model,
    executionId: ref.executionId, auditHash: ref.auditHash, responseHash: ref.responseHash,
    createdAt: audit.created_at };
}
