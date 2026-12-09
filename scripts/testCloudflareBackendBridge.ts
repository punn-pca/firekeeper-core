import assert from 'node:assert/strict';
import worker, { type Env } from '../worker/index';

/**
 * Lightweight in-memory D1 + R2 mock for testing the native Cloudflare Workers backend
 * without requiring external network or Cloud Run dependencies.
 */
function createMockEnv(): Env {
  const users = new Map<string, any>();
  const sessions = new Map<string, any>();
  const conversations = new Map<string, any>();
  const memories = new Map<string, any>();
  const r2Store = new Map<string, string>();

  const makeStatement = (sql: string, args: any[] = []) => ({
    bind(...bound: any[]) {
      return makeStatement(sql, bound);
    },
    async first<T = any>(): Promise<T | null> {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT 1')) return { ok: 1 } as any;
      if (normalized.includes('FROM users WHERE email = ?')) {
        const email = String(args[0]).toLowerCase();
        for (const u of users.values()) if (u.email === email) return u;
        return null;
      }
      if (normalized.includes('FROM sessions s LEFT JOIN users u')) {
        const sess = sessions.get(args[0]);
        if (!sess) return null;
        const u = users.get(sess.user_id);
        return { ...sess, user_role: u?.role || 'user', user_plan_id: u?.plan_id || 'free' } as any;
      }
      if (normalized.includes('FROM conversations WHERE id = ?')) {
        return conversations.get(args[0]) || null;
      }
      if (normalized.includes('FROM daily_usage')) {
        return { analysis_count: 0 } as any;
      }
      return null;
    },
    async all<T = any>(): Promise<{ results: T[] }> {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.includes('FROM conversations WHERE user_id = ?')) {
        const uid = args[0];
        const rows = [...conversations.values()].filter((c) => c.user_id === uid);
        return { results: rows as T[] };
      }
      if (normalized.includes('FROM memories WHERE user_id = ?')) {
        const uid = args[0];
        const rows = [...memories.values()]
          .filter((m) => m.user_id === uid)
          .map((m) => ({ ...m, userId: m.user_id }));
        return { results: rows as T[] };
      }
      return { results: [] };
    },
    async run() {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('INSERT INTO users')) {
        const [id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at, last_login_at, last_active_at] = args;
        users.set(id, { id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at, last_login_at, last_active_at });
      } else if (normalized.startsWith('INSERT INTO sessions')) {
        const [token_hash, user_id, email, display_name, is_guest, expires_at, created_at] = args;
        sessions.set(token_hash, { token_hash, user_id, email, display_name, is_guest, expires_at, created_at });
      } else if (normalized.startsWith('DELETE FROM sessions')) {
        sessions.delete(args[0]);
      } else if (normalized.startsWith('INSERT INTO conversations')) {
        const [id, user_id, title, turns_json, compressed_context_json, r2_key, created_at, updated_at, expires_at] = args;
        conversations.set(id, { id, user_id, title, turns_json, compressed_context_json, r2_key, created_at, updated_at, expires_at });
      } else if (normalized.startsWith('DELETE FROM conversations')) {
        conversations.delete(args[0]);
      } else if (normalized.startsWith('INSERT INTO memories')) {
        const [id, user_id, content, layer, source, confidence, created_at, expires_at] = args;
        memories.set(id, { id, user_id, content, layer, source, confidence, created_at, expires_at });
      } else if (normalized.startsWith('DELETE FROM memories')) {
        const existed = memories.has(args[0]) && memories.get(args[0]).user_id === args[1];
        if (existed) memories.delete(args[0]);
        return { success: true, meta: { changes: existed ? 1 : 0 } };
      }
      return { success: true, meta: { changes: 1 } };
    },
  });

  const db = {
    prepare: (sql: string) => makeStatement(sql),
    batch: async (stmts: any[]) => Promise.all(stmts.map((s) => s.run())),
  } as any;

  const bucket = {
    async put(key: string, value: any) {
      r2Store.set(key, typeof value === 'string' ? value : new TextDecoder().decode(value));
    },
    async get(key: string) {
      const val = r2Store.get(key);
      return val === undefined ? null : { text: async () => val };
    },
    async delete(key: string) {
      r2Store.delete(key);
    },
  } as any;

  return {
    DB: db,
    BUCKET: bucket,
    ASSETS: { fetch: async () => new Response('<html>SPA</html>', { status: 200 }) } as any,
    APP_ORIGIN: 'https://firekeeper.site',
  };
}

const env = createMockEnv();
const req = (path: string, init?: RequestInit) => new Request(`https://firekeeper.site${path}`, init);

// 1. Health check
{
  const res = await worker.fetch(req('/api/health'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.runtime, 'cloudflare-workers');
}

// 2. Register Alice & Bob (D1 Auth)
const register = async (email: string, password: string) => {
  const res = await worker.fetch(
    req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    }),
    env,
  );
  assert.equal(res.status, 201);
  return res.json();
};

const alice = await register('alice@firekeeper.site', 'secret-alice-123');
const bob = await register('bob@firekeeper.site', 'secret-bob-456');
assert.ok(alice.token && alice.user.uid);

// 3. Login with PBKDF2-SHA256 verification
{
  const badLogin = await worker.fetch(
    req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@firekeeper.site', password: 'wrong-password' }),
    }),
    env,
  );
  assert.equal(badLogin.status, 401);

  const okLogin = await worker.fetch(
    req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'alice@firekeeper.site', password: 'secret-alice-123' }),
    }),
    env,
  );
  assert.equal(okLogin.status, 200);
}

// 4. Conversations & strict cross-user ownership isolation
{
  const createRes = await worker.fetch(
    req('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ id: 'session-alice-1', title: 'Alice Strategy', turns: [] }),
    }),
    env,
  );
  assert.equal(createRes.status, 200);

  const bobRead = await worker.fetch(
    req('/api/conversations/session-alice-1', {
      headers: { Authorization: `Bearer ${bob.token}` },
    }),
    env,
  );
  assert.equal(bobRead.status, 403, 'Bob must be forbidden from reading Alice conversation');
}

// 5. Memory CRUD
{
  const addMem = await worker.fetch(
    req('/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({ content: 'Cloudflare D1 is primary DB', layer: 'Context' }),
    }),
    env,
  );
  assert.equal(addMem.status, 200);
  const { memory } = await addMem.json();

  const delMem = await worker.fetch(
    req(`/api/memory/${memory.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    }),
    env,
  );
  assert.equal(delMem.status, 200);
}

// 6. Unknown /api route returns explicit JSON 404
{
  const missing = await worker.fetch(req('/api/does-not-exist'), env);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'NOT_FOUND');
}

console.log('Cloudflare Workers + D1/R2 Auth, Conversations isolation, Memory, and Health checks passed.');
