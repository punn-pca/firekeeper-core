import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { hydrateConversationRow, isoNow, CONVERSATION_R2_THRESHOLD_BYTES, type DbConversationRow, type StoredConversation } from './db';

export const CONVERSATION_TRASH_CRON = '15 * * * *';
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const R2_LEASE_MS = 10 * MINUTE_MS;
const ACTIVE = 'trash_expires_at IS NULL AND (expires_at IS NULL OR expires_at > ?)';
const IN_TRASH = 'trash_expires_at > ? AND (expires_at IS NULL OR expires_at > ?)';
type LifecycleRow = DbConversationRow & { revision: number; trash_generation: number };
type PendingKey = { r2_key: string; available_at: string };

export async function getActiveOwnedConversation(db: D1Database, bucket: R2Bucket | undefined, userId: string, id: string) {
  const row = await db.prepare(`SELECT * FROM conversations
    WHERE id = ? AND user_id = ? AND ${ACTIVE}`)
    .bind(id, userId, isoNow()).first<LifecycleRow>();
  return row ? { row, conversation: await hydrateConversationRow(row, bucket) } : null;
}

/** Creation is only for a fresh empty session. It is not an autosave or import endpoint. */
export async function createEmptyOwnedConversation(db: D1Database, userId: string, id: string, title: string, clientCreatedAt: string, expiresAt: string | null) {
  const now = isoNow();
  const age = Date.parse(now) - Date.parse(clientCreatedAt);
  if (!Number.isFinite(age) || age > 10 * MINUTE_MS || age < -10 * MINUTE_MS) return null;
  const row = await db.prepare(`INSERT INTO conversations (id, user_id, title, turns_json, created_at, updated_at, expires_at)
    SELECT ?, ?, ?, '[]', ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM conversation_deleted_ids WHERE id = ?)
    ON CONFLICT(id) DO NOTHING RETURNING *`)
    .bind(id, userId, title, now, now, expiresAt, id).first<LifecycleRow>();
  if (row) return hydrateConversationRow(row);
  const existing = await db.prepare(`SELECT * FROM conversations
    WHERE id = ? AND user_id = ? AND ${ACTIVE} AND revision = 0`)
    .bind(id, userId, now).first<LifecycleRow>();
  return existing ? hydrateConversationRow(existing) : null;
}

async function removeQueuedKey(db: D1Database, bucket: R2Bucket, key: string) {
  await bucket.delete(key);
  await db.prepare('DELETE FROM conversation_r2_cleanup WHERE r2_key = ?').bind(key).run();
}

export async function updateOwnedConversation(
  db: D1Database, bucket: R2Bucket | undefined, row: LifecycleRow, update: StoredConversation,
  expiresAt: string | null,
): Promise<StoredConversation | null> {
  const serialized = JSON.stringify(update.turns);
  let turnsJson = serialized;
  let key: string | null = null;
  let lease: string | null = null;
  const compressed = update.compressedContext == null ? null : JSON.stringify(update.compressedContext);
  if (bucket && serialized.length > CONVERSATION_R2_THRESHOLD_BYTES) {
    // Never overwrite a referenced object. Failed/aborted uploads keep their cleanup entry.
    key = `conversations/${row.user_id}/${row.id}/${crypto.randomUUID()}.json`;
    lease = new Date(Date.now() + R2_LEASE_MS).toISOString();
    await db.prepare('INSERT INTO conversation_r2_cleanup(r2_key, conversation_id, available_at) VALUES (?, ?, ?)')
      .bind(key, row.id, lease).run();
    await bucket.put(key, serialized, { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
    turnsJson = '[]';
  }
  const now = isoNow();
  // Compare both the mutation revision and the current trash state inside the write.
  // A pending R2 write is eligible for adoption only while its lease is still valid.
  const saved = await db.prepare(`UPDATE conversations SET title = ?, turns_json = ?, compressed_context_json = ?,
    r2_key = ?, updated_at = ?, expires_at = ?, revision = revision + 1
    WHERE id = ? AND user_id = ? AND revision = ? AND ${ACTIVE}
    AND (? IS NULL OR (? > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') AND EXISTS (SELECT 1 FROM conversation_r2_cleanup WHERE r2_key = ?)))
    RETURNING expires_at`)
    .bind(update.title, turnsJson, compressed, key, now, expiresAt, row.id, row.user_id, row.revision, now, key, lease, key)
    .first<{ expires_at: string | null }>();
  if (!saved && bucket && key) await removeQueuedKey(db, bucket, key).catch(() => {});
  if (saved && bucket && row.r2_key) await removeQueuedKey(db, bucket, row.r2_key).catch(() => {});
  return saved ? { ...update, updated_at: now, expires_at: saved.expires_at } : null;
}

export async function listOwnedTrash(db: D1Database, userId: string) {
  const now = isoNow();
  const { results } = await db.prepare(`SELECT id, title, trash_expires_at AS recoverUntil
    FROM conversations WHERE user_id = ? AND ${IN_TRASH} ORDER BY trash_expires_at, id LIMIT 100`)
    .bind(userId, now, now).all<{ id: string; title: string; recoverUntil: string }>();
  return results;
}

export async function trashOwnedConversation(db: D1Database, userId: string, id: string) {
  const now = isoNow();
  const latestDeadline = new Date(Date.parse(now) + 30 * DAY_MS).toISOString();
  return db.prepare(`UPDATE conversations SET
      trash_expires_at = MIN(COALESCE(expires_at, ?), ?), revision = revision + 1, trash_generation = trash_generation + 1
    WHERE id = ? AND user_id = ? AND ${ACTIVE}
    RETURNING id, title, trash_expires_at AS recoverUntil`)
    .bind(latestDeadline, latestDeadline, id, userId, now)
    .first<{ id: string; title: string; recoverUntil: string }>();
}

export async function restoreOwnedConversation(db: D1Database, bucket: R2Bucket | undefined, userId: string, id: string) {
  const now = isoNow();
  const row = await db.prepare(`SELECT * FROM conversations
    WHERE id = ? AND user_id = ? AND ${IN_TRASH}`)
    .bind(id, userId, now, now).first<LifecycleRow>();
  if (!row) return null;
  if (row.r2_key && !bucket) throw new Error('Conversation storage is unavailable');
  const conversation = await hydrateConversationRow(row, bucket, true);
  const restoredAt = isoNow();
  const restored = await db.prepare(`UPDATE conversations
      SET trash_expires_at = NULL, revision = revision + 1, trash_generation = trash_generation + 1
      WHERE id = ? AND user_id = ? AND revision = ? AND ${IN_TRASH} RETURNING id`)
    .bind(id, userId, row.revision, restoredAt, restoredAt).first<{ id: string }>();
  return restored ? conversation : null;
}

export async function purgeOwnedConversation(db: D1Database, bucket: R2Bucket | undefined, userId: string, id: string) {
  const deleted = await db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ? RETURNING id')
    .bind(id, userId).first<{ id: string }>();
  if (!deleted) return 'NOT_FOUND';
  const now = isoNow();
  const { results } = await db.prepare(`SELECT r2_key, available_at FROM conversation_r2_cleanup
    WHERE conversation_id = ? ORDER BY available_at LIMIT 25`).bind(id).all<PendingKey>();
  for (const entry of results) {
    if (bucket && entry.available_at <= now) await removeQueuedKey(db, bucket, entry.r2_key).catch(() => {});
  }
  const pending = await db.prepare('SELECT 1 FROM conversation_r2_cleanup WHERE conversation_id = ? LIMIT 1')
    .bind(id).first();
  return pending ? 'CLEANUP_PENDING' : 'DELETED';
}

export async function sweepConversationTrash(db: D1Database, bucket: R2Bucket | undefined) {
  const now = isoNow();
  await db.prepare(`DELETE FROM conversations WHERE id IN (
    SELECT id FROM conversations WHERE trash_expires_at <= ? ORDER BY trash_expires_at LIMIT 100
  )`).bind(now).run();
  await db.prepare(`DELETE FROM conversation_deleted_ids WHERE id IN (
    SELECT id FROM conversation_deleted_ids WHERE expires_at <= ? ORDER BY expires_at LIMIT 200
  )`).bind(now).run();
  const { results } = await db.prepare(`SELECT r2_key FROM conversation_r2_cleanup
    WHERE available_at <= ? ORDER BY available_at LIMIT 50`).bind(now).all<PendingKey>();
  if (results.length && !bucket) throw new Error('Conversation R2 cleanup requires its storage binding');
  let failed = false;
  for (const { r2_key: key } of results) {
    try {
      await removeQueuedKey(db, bucket!, key);
    } catch {
      failed = true;
      // Move a failing object to the back of the queue so others can be purged.
      await db.prepare('UPDATE conversation_r2_cleanup SET available_at = ? WHERE r2_key = ?')
        .bind(new Date(Date.now() + 60 * MINUTE_MS).toISOString(), key).run();
    }
  }
  if (failed) throw new Error('Conversation R2 cleanup requeued failed objects');
}
