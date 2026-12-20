import { ACTIVE_AUDIT_EXPIRY_SQL } from './auditRetention';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { PlanId } from '../../src/config/plans';
import { sha256Hex } from './crypto';

// Offload conversation JSON to R2 when serialized turns exceed 400 KB to stay safely under D1's 1 MB row limit.
export const CONVERSATION_R2_THRESHOLD_BYTES = 400_000;

export interface DbUserRow {
  id: string;
  email: string;
  display_name: string | null;
  password_hash: string;
  password_salt: string;
  role: 'user' | 'admin';
  plan_id: PlanId;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
  last_active_at: string | null;
}

export interface DbSessionJoinedRow {
  token_hash: string;
  user_id: string;
  email: string;
  display_name: string | null;
  is_guest: number;
  expires_at: number;
  user_role: 'user' | 'admin' | null;
  user_plan_id: PlanId | null;
}

export interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  turns: any[];
  compressedContext?: any;
  created_at: string;
  updated_at: string;
  expires_at?: string | null;
}

export interface StoredMemory {
  id: string;
  userId: string;
  content: string;
  layer: string;
  source: string;
  confidence: number;
  created_at: string;
  expires_at?: string | null;
}

export function isoNow(): string {
  return new Date().toISOString();
}

export function utcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function retentionExpiryIso(days: number): string | null {
  if (!Number.isFinite(days) || days <= 0) return null;
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

// ── Users ───────────────────────────────────────────────────────────────────

export async function findUserByEmail(db: D1Database, email: string): Promise<DbUserRow | null> {
  return db
    .prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE LIMIT 1')
    .bind(email.trim().toLowerCase())
    .first<DbUserRow>();
}

export async function findUserById(db: D1Database, id: string): Promise<DbUserRow | null> {
  return db
    .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(id)
    .first<DbUserRow>();
}

export async function createUser(
  db: D1Database,
  params: {
    id: string;
    email: string;
    displayName: string;
    passwordHash: string;
    passwordSalt: string;
    role: 'user' | 'admin';
    planId?: PlanId;
  },
): Promise<DbUserRow> {
  const now = isoNow();
  const normalizedEmail = params.email.trim().toLowerCase();
  const planId = params.planId || 'free';
  await db
    .prepare(
      `INSERT INTO users (id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at, last_login_at, last_active_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      params.id,
      normalizedEmail,
      params.displayName,
      params.passwordHash,
      params.passwordSalt,
      params.role,
      planId,
      now,
      now,
      now,
      now,
    )
    .run();

  return {
    id: params.id,
    email: normalizedEmail,
    display_name: params.displayName,
    password_hash: params.passwordHash,
    password_salt: params.passwordSalt,
    role: params.role,
    plan_id: planId,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    created_at: now,
    updated_at: now,
    last_login_at: now,
    last_active_at: now,
  };
}

export async function touchUserLogin(db: D1Database, userId: string): Promise<void> {
  const now = isoNow();
  await db
    .prepare('UPDATE users SET last_login_at = ?, last_active_at = ?, updated_at = ? WHERE id = ?')
    .bind(now, now, now, userId)
    .run();
}

export async function touchUserActivity(db: D1Database, userId: string): Promise<void> {
  const now = isoNow();
  await db
    .prepare('UPDATE users SET last_active_at = ? WHERE id = ?')
    .bind(now, userId)
    .run();
}

// ── Sessions ────────────────────────────────────────────────────────────────

export async function createSession(
  db: D1Database,
  params: {
    rawToken: string;
    userId: string;
    email: string;
    displayName: string;
    isGuest: boolean;
    ttlMs: number;
  },
): Promise<{ expiresAt: number }> {
  const tokenHash = await sha256Hex(params.rawToken);
  const expiresAt = Date.now() + params.ttlMs;
  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, email, display_name, is_guest, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      tokenHash,
      params.userId,
      params.email,
      params.displayName,
      params.isGuest ? 1 : 0,
      expiresAt,
      isoNow(),
    )
    .run();
  return { expiresAt };
}

export async function getSessionByRawToken(
  db: D1Database,
  rawToken: string,
): Promise<DbSessionJoinedRow | null> {
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.email, s.display_name, s.is_guest, s.expires_at,
              u.role AS user_role, u.plan_id AS user_plan_id
       FROM sessions s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?
       LIMIT 1`,
    )
    .bind(tokenHash)
    .first<DbSessionJoinedRow>();

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return row;
}

export async function deleteSessionByRawToken(db: D1Database, rawToken: string): Promise<void> {
  const tokenHash = await sha256Hex(rawToken);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

// ── Daily Usage & Analysis Idempotency ──────────────────────────────────────

export async function getDailyAnalysisCount(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('SELECT analysis_count FROM daily_usage WHERE user_id = ? AND usage_date = ? LIMIT 1')
    .bind(userId, utcDateKey())
    .first<{ analysis_count: number }>();
  return row?.analysis_count ?? 0;
}

export async function incrementDailyUsage(
  db: D1Database,
  userId: string,
  hasPdf: boolean,
): Promise<void> {
  const now = isoNow();
  const dateKey = utcDateKey();
  await db
    .prepare(
      `INSERT INTO daily_usage (user_id, usage_date, analysis_count, pdf_count, updated_at)
       VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(user_id, usage_date) DO UPDATE SET
         analysis_count = analysis_count + 1,
         pdf_count = pdf_count + excluded.pdf_count,
         updated_at = excluded.updated_at`,
    )
    .bind(userId, dateKey, hasPdf ? 1 : 0, now)
    .run();
}

/** Atomic admission: a single D1 write checks completed + in-flight usage and reserves an ID. */
export async function reserveAnalysisRequest(
  db: D1Database,
  requestId: string,
  userId: string,
  dailyLimit: number | null = null,
): Promise<'RESERVED' | 'DUPLICATE' | 'QUOTA_EXCEEDED'> {
  const now = isoNow();
  const day = utcDateKey();
  const dayStart = `${day}T00:00:00.000Z`;
  const result = await db.prepare(
    `INSERT INTO analysis_requests (id, user_id, status, error_code, created_at, updated_at)
     SELECT ?, ?, 'PENDING', NULL, ?, ?
     WHERE ? IS NULL OR (
       COALESCE((SELECT analysis_count FROM daily_usage WHERE user_id = ? AND usage_date = ?), 0) +
       (SELECT COUNT(*) FROM analysis_requests WHERE user_id = ? AND status = 'PENDING' AND updated_at >= ?)
     ) < ?
     ON CONFLICT(id) DO UPDATE SET status = 'PENDING', error_code = NULL, updated_at = excluded.updated_at
     WHERE analysis_requests.user_id = excluded.user_id AND analysis_requests.status = 'FAILED'`
  ).bind(requestId, userId, now, now, dailyLimit, userId, day, userId, dayStart, dailyLimit).run();
  if ((result.meta?.changes ?? 0) === 1) return 'RESERVED';
  const existing = await db.prepare('SELECT id, status, user_id FROM analysis_requests WHERE id = ? LIMIT 1')
    .bind(requestId).first<{ id: string; status: string; user_id: string }>();
  if (existing && (existing.user_id !== userId || existing.status !== 'FAILED')) return 'DUPLICATE';
  return 'QUOTA_EXCEEDED';
}

export async function completeAnalysisRequest(
  db: D1Database,
  requestId: string,
  userId: string,
): Promise<void> {
  await db
    .prepare("UPDATE analysis_requests SET status = 'COMPLETED', updated_at = ? WHERE id = ? AND user_id = ?")
    .bind(isoNow(), requestId, userId)
    .run();
}

export async function failAnalysisRequest(
  db: D1Database,
  requestId: string,
  userId: string,
  errorCode: string,
): Promise<void> {
  await db
    .prepare("UPDATE analysis_requests SET status = 'FAILED', error_code = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .bind(errorCode.slice(0, 96), isoNow(), requestId, userId)
    .run();
}

// ── Conversations (D1 + R2 offload for large threads) ───────────────────────

export interface DbConversationRow {
  id: string;
  user_id: string;
  title: string;
  turns_json: string;
  compressed_context_json: string | null;
  r2_key: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
}

export async function hydrateConversationRow(
  row: DbConversationRow,
  bucket?: R2Bucket,
  requireOffloadedContent = false,
): Promise<StoredConversation> {
  let turns: any[] = [];
  if (row.r2_key && bucket) {
    const obj = await bucket.get(row.r2_key);
    if (obj) {
      turns = JSON.parse(await obj.text());
    } else if (requireOffloadedContent) {
      throw new Error('Conversation content is unavailable');
    }
  } else {
    try {
      turns = JSON.parse(row.turns_json || '[]');
    } catch {
      turns = [];
    }
  }

  let compressedContext: any = undefined;
  if (row.compressed_context_json) {
    try {
      compressedContext = JSON.parse(row.compressed_context_json);
    } catch {
      compressedContext = undefined;
    }
  }

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    turns: Array.isArray(turns) ? turns : [],
    compressedContext,
    created_at: row.created_at,
    updated_at: row.updated_at,
    expires_at: row.expires_at,
  };
}

export async function listUserConversations(
  db: D1Database,
  bucket: R2Bucket | undefined,
  userId: string,
  excludeTrashed = false,
): Promise<StoredConversation[]> {
  const now = isoNow();
  const { results } = await db
    .prepare(
      `SELECT * FROM conversations
       WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)
       ${excludeTrashed ? "AND trash_expires_at IS NULL" : ""}
       ORDER BY updated_at DESC
       LIMIT 100`,
    )
    .bind(userId, now)
    .all<DbConversationRow>();

  const rows = results || [];
  return Promise.all(rows.map((r) => hydrateConversationRow(r, bucket)));
}

export async function getConversationById(
  db: D1Database,
  bucket: R2Bucket | undefined,
  id: string,
): Promise<{ row: DbConversationRow; conversation: StoredConversation } | null> {
  const row = await db
    .prepare('SELECT * FROM conversations WHERE id = ? LIMIT 1')
    .bind(id)
    .first<DbConversationRow>();
  if (!row) return null;
  const conversation = await hydrateConversationRow(row, bucket);
  return { row, conversation };
}

export async function saveOwnedConversation(
  db: D1Database,
  bucket: R2Bucket | undefined,
  userId: string,
  session: Partial<StoredConversation> & { id: string },
  expiresAt: string | null,
): Promise<{ conversation: StoredConversation; forbidden?: boolean }> {
  const existing = await db
    .prepare('SELECT id, user_id, created_at, r2_key FROM conversations WHERE id = ? LIMIT 1')
    .bind(session.id)
    .first<{ id: string; user_id: string; created_at: string; r2_key: string | null }>();

  if (existing && existing.user_id !== userId) {
    return {
      conversation: {
        id: session.id,
        userId: existing.user_id,
        title: '',
        turns: [],
        created_at: existing.created_at,
        updated_at: existing.created_at,
      },
      forbidden: true,
    };
  }

  const now = isoNow();
  const createdAt = existing?.created_at || session.created_at || now;
  const updatedAt = session.updated_at || now;
  const title = (session.title || 'การวิเคราะห์ PCA ใหม่').slice(0, 200);
  const turns = Array.isArray(session.turns) ? session.turns : [];
  const serializedTurns = JSON.stringify(turns);
  const compressedJson =
    session.compressedContext !== undefined && session.compressedContext !== null
      ? JSON.stringify(session.compressedContext)
      : null;

  let r2Key: string | null = null;
  let storedTurnsJson = serializedTurns;

  if (bucket && serializedTurns.length > CONVERSATION_R2_THRESHOLD_BYTES) {
    r2Key = `conversations/${userId}/${session.id}.json`;
    await bucket.put(r2Key, serializedTurns, {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });
    storedTurnsJson = '[]';
  } else if (bucket && existing?.r2_key) {
    await bucket.delete(existing.r2_key);
  }

  await db
    .prepare(
      `INSERT INTO conversations (id, user_id, title, turns_json, compressed_context_json, r2_key, created_at, updated_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         turns_json = excluded.turns_json,
         compressed_context_json = excluded.compressed_context_json,
         r2_key = excluded.r2_key,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at`,
    )
    .bind(session.id, userId, title, storedTurnsJson, compressedJson, r2Key, createdAt, updatedAt, expiresAt)
    .run();

  return {
    conversation: {
      id: session.id,
      userId,
      title,
      turns,
      compressedContext: session.compressedContext,
      created_at: createdAt,
      updated_at: updatedAt,
      expires_at: expiresAt,
    },
  };
}

export async function deleteOwnedConversation(
  db: D1Database,
  bucket: R2Bucket | undefined,
  userId: string,
  id: string,
): Promise<'DELETED' | 'NOT_FOUND' | 'FORBIDDEN'> {
  const existing = await db
    .prepare('SELECT id, user_id, r2_key FROM conversations WHERE id = ? LIMIT 1')
    .bind(id)
    .first<{ id: string; user_id: string; r2_key: string | null }>();

  if (!existing) return 'NOT_FOUND';
  if (existing.user_id !== userId) return 'FORBIDDEN';

  if (existing.r2_key && bucket) {
    await bucket.delete(existing.r2_key);
  }
  await db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').bind(id, userId).run();
  return 'DELETED';
}

// ── Memories ────────────────────────────────────────────────────────────────

export async function listUserMemories(db: D1Database, userId: string): Promise<StoredMemory[]> {
  const now = isoNow();
  const { results } = await db
    .prepare(
      `SELECT id, user_id AS userId, content, layer, source, confidence, created_at, expires_at
       FROM memories
       WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY created_at DESC
       LIMIT 200`,
    )
    .bind(userId, now)
    .all<StoredMemory>();
  return results || [];
}

export async function insertUserMemory(
  db: D1Database,
  memory: StoredMemory,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO memories (id, user_id, content, layer, source, confidence, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      memory.id,
      memory.userId,
      memory.content,
      memory.layer,
      memory.source,
      memory.confidence,
      memory.created_at,
      memory.expires_at ?? null,
    )
    .run();
}

export async function deleteUserMemory(
  db: D1Database,
  userId: string,
  memoryId: string,
): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM memories WHERE id = ? AND user_id = ?')
    .bind(memoryId, userId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

// ── Tamper-Evident Audit Logs (SHA-256 Forward Hash-Chain in D1) ────────────

export async function appendAuditLog(
  db: D1Database,
  params: {
    userId: string;
    executionId: string;
    traceId: string;
    model: string;
    governanceStatus: string;
    payload: Record<string, unknown>;
    expiresAt: string | null;
  },
): Promise<{ id: string; integrityHash: string; prevHash: string }> {
  const latest = await db
    .prepare(
      'SELECT integrity_hash FROM pca_audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
    )
    .bind(params.userId)
    .first<{ integrity_hash: string }>();

  const prevHash = latest?.integrity_hash || 'GENESIS';
  const createdAt = isoNow();
  const id = `run-${Date.now()}-${params.executionId.slice(-8)}`;
  const payloadJson = JSON.stringify(params.payload);
  const integrityHash = await sha256Hex(`${prevHash}|${id}|${params.userId}|${createdAt}|${payloadJson}`);

  await db
    .prepare(
      `INSERT INTO pca_audit_logs
         (id, user_id, execution_id, trace_id, model, log_level, governance_status, integrity_hash, prev_hash, payload_json, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, 'SUMMARY', ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      params.userId,
      params.executionId,
      params.traceId,
      params.model,
      params.governanceStatus,
      integrityHash,
      prevHash,
      payloadJson,
      createdAt,
      params.expiresAt,
    )
    .run();

  return { id, integrityHash, prevHash };
}

export async function listRecentAuditLogs(
  db: D1Database,
  userId: string,
  limit = 10,
): Promise<Array<{ id: string; created_at: string; model: string; governance_status: string; integrity_hash: string; payload: any }>> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const { results } = await db
    .prepare(
      `SELECT id, created_at, model, governance_status, integrity_hash, payload_json
       FROM pca_audit_logs
       WHERE user_id = ? AND ${ACTIVE_AUDIT_EXPIRY_SQL}
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(userId, isoNow(), safeLimit)
    .all<{
      id: string;
      created_at: string;
      model: string;
      governance_status: string;
      integrity_hash: string;
      payload_json: string;
    }>();

  return (results || []).map((row) => {
    let payload: any = {};
    try {
      payload = JSON.parse(row.payload_json);
    } catch {}
    return {
      id: row.id,
      created_at: row.created_at,
      model: row.model,
      governance_status: row.governance_status,
      integrity_hash: row.integrity_hash,
      payload,
    };
  });
}

// ── Security Events ─────────────────────────────────────────────────────────

export async function logSecurityEvent(
  db: D1Database,
  params: { userId?: string | null; eventType: string; resourceId?: string | null; detail?: Record<string, unknown> },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO security_events (id, user_id, event_type, resource_id, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `sec-${crypto.randomUUID()}`,
      params.userId ?? null,
      params.eventType,
      params.resourceId ?? null,
      params.detail ? JSON.stringify(params.detail) : null,
      isoNow(),
    )
    .run();
}
