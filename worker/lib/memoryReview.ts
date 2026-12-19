import type { D1Database } from "@cloudflare/workers-types";
import { retentionExpiryIso } from './db';
import type { MemoryReviewRecord, UserMemoryLayer } from '../../src/shared/contracts/memoryBank';

const queueFields = 'id, content, layer, status, created_at, reviewed_at, expires_at';

export async function listMemoryReview(db: D1Database, userId: string, now: string) {
  await db.prepare('DELETE FROM memory_candidates WHERE user_id = ? AND expires_at <= ?').bind(userId, now).run();
  const pending = await db.prepare(`SELECT ${queueFields} FROM memory_candidates WHERE user_id = ? AND status = 'PENDING' AND expires_at > ? ORDER BY created_at DESC, id DESC LIMIT 30`)
    .bind(userId, now).all<MemoryReviewRecord>();
  const decisions = await db.prepare(`SELECT ${queueFields} FROM memory_candidates WHERE user_id = ? AND status != 'PENDING' AND expires_at > ? ORDER BY reviewed_at DESC, id DESC LIMIT 20`)
    .bind(userId, now).all<MemoryReviewRecord>();
  return { pending: pending.results, decisions: decisions.results };
}

export async function proposeMemory(db: D1Database, input: {userId: string; content: string; layer: UserMemoryLayer; now: string; expiresAt: string}) {
  const fingerprint = input.content.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, ' ').trim();
  const expiry = db.prepare("DELETE FROM memory_candidates WHERE user_id = ? AND expires_at <= ?").bind(input.userId, input.now);
  const insert = db.prepare(`INSERT OR IGNORE INTO memory_candidates (id, user_id, content, fingerprint, layer, created_at, expires_at)
    SELECT ?, ?, ?, ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM memory_candidates WHERE user_id = ? AND status = 'PENDING') < 30
    AND NOT EXISTS (SELECT 1 FROM memories WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?) AND lower(trim(content)) = lower(trim(?)))`)
    .bind(`mem-${crypto.randomUUID()}`, input.userId, input.content, fingerprint, input.layer, input.now, input.expiresAt, input.userId, input.userId, input.now, input.content);
  const [, result] = await db.batch([expiry, insert]);
  return (result.meta?.changes ?? 0) > 0;
}

export async function reviewMemory(db: D1Database, auth: {userId: string; days: number}, id: string, action: 'approve' | 'dismiss', now: string) {
  const reviewExpiry = retentionExpiryIso(Math.min(auth.days, 7)) ?? now;
  const pending = "id = ? AND user_id = ? AND status = 'PENDING' AND expires_at > ?";
  if (action === 'dismiss') {
    const result = await db.prepare(`UPDATE memory_candidates SET status = 'DISMISSED', content = '', fingerprint = '', reviewed_at = ?, expires_at = ? WHERE ${pending}`)
      .bind(now, reviewExpiry, id, auth.userId, now).run();
    return (result.meta?.changes ?? 0) > 0;
  }
  // A single D1 batch either promotes and records approval together or does neither.
  const insert = db.prepare(`INSERT INTO memories (id, user_id, content, layer, source, confidence, created_at, expires_at)
    SELECT id, user_id, content, layer, 'Chat · user approved', 0, ?, ? FROM memory_candidates WHERE ${pending}`)
    .bind(now, retentionExpiryIso(auth.days), id, auth.userId, now);
  const approve = db.prepare(`UPDATE memory_candidates SET status = 'APPROVED', content = '', fingerprint = '', reviewed_at = ?, expires_at = ? WHERE ${pending}`)
    .bind(now, reviewExpiry, id, auth.userId, now);
  const [result] = await db.batch([insert, approve]);
  return (result.meta?.changes ?? 0) > 0;
}
