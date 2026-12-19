import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Hono } from 'hono';
import { PLAN_DEFINITIONS, getPlan } from '../src/config/plans';
import { resolveAuditRetentionDays } from '../worker/lib/auditRetention';
import { accountRoutes } from '../worker/routes/account';
import { adminRoutes } from '../worker/routes/admin';
import { pcaStreamRoutes } from '../worker/routes/pcaStream';
import { executePcaAnalysis } from '../worker/services/pcaExecutionService';
import { authRoutes } from '../worker/routes/auth';
import type { WorkerAppEnv } from '../worker/types';

const policy = Object.fromEntries(Object.values(PLAN_DEFINITIONS).map(p => [
  p.id, resolveAuditRetentionDays(p, false, '365'),
]));
assert.deepEqual(policy, { free: 7, byok: 30, professional: 365, team: 90, business: 365, enterprise: 365 });
assert.equal(resolveAuditRetentionDays(getPlan('enterprise'), false, '180'), 180);
assert.equal(resolveAuditRetentionDays(getPlan('enterprise'), true, '180'), 3);
for (const fallback of [undefined, '', '0', '-1', 'NaN', '99999999', '1.5']) {
  assert.equal(resolveAuditRetentionDays(getPlan('enterprise'), false, fallback), 365);
}

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
const db = { prepare(query: string) {
  const statement = sql.prepare(query);
  let values: SQLInputValue[] = [];
  return {
    bind(...args: SQLInputValue[]) { values = args; return this; },
    async all() { return { results: statement.all(...values) }; },
    async first() { return statement.get(...values) ?? null; },
    async run() { return { meta: { changes: statement.run(...values).changes } }; },
  };
}};
const app = new Hono<WorkerAppEnv>().route('/', authRoutes).route('/', accountRoutes).route('/', adminRoutes).route('/', pcaStreamRoutes);
const env = { DB: db as unknown as WorkerAppEnv['Bindings']['DB'], AUDIT_LOG_RETENTION_DAYS: '180', DEEPSEEK_API_KEY: 'test-only-no-live-call', ASSETS: { fetch: async () => { throw new Error('Unexpected assets request'); } } };
const call = (path: string, token?: string, data?: unknown) => app.request(path, {
  method: data === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: data === undefined ? undefined : JSON.stringify(data),
}, env);

const register = await call('/api/auth/register', undefined, { email: 'audit-fixture@example.test', password: 'fixture-only-pass' });
assert.equal(register.status, 201);
const free = await register.json() as { token: string; user: { uid: string } };
const guestResponse = await call('/api/auth/guest', undefined, {});
assert.equal(guestResponse.status, 200);
const guest = await guestResponse.json() as { token: string; userId: string };
const readPlan = async (token: string) => {
  const res = await call('/api/account/plan', token);
  assert.equal(res.status, 200);
  return await res.json() as { plan: string; isGuest: boolean; retention: { auditLogs: number } };
};
assert.equal((await readPlan(guest.token)).retention.auditLogs, 3);
assert.equal((await readPlan(free.token)).retention.auditLogs, 7);

const write = await call('/api/audit/decision', free.token, { execution_id: 'DEC-retention-fixture' });
assert.equal(write.status, 200);
const countDays = sql.prepare('SELECT ROUND(julianday(expires_at) - julianday(created_at), 4) AS days FROM pca_audit_logs WHERE execution_id = ?');
assert.equal(countDays.get('DEC-retention-fixture')?.days, 7);
const insert = sql.prepare(`INSERT INTO pca_audit_logs
  (id,user_id,execution_id,trace_id,model,integrity_hash,prev_hash,payload_json,created_at,expires_at)
  VALUES (?, ?, ?, 'test', 'fixture', 'fixture-only', 'fixture-only', '{}', ?, ?)`);
const old = '2000-01-01T00:00:00.000Z';
insert.run('expired', free.user.uid, 'DEC-fixture-expired', new Date(Date.now()+1000).toISOString(), old);
insert.run('other', 'other-user', 'DEC-fixture-other', old, '2099-01-01T00:00:00.000Z');
insert.run('null-expiry', free.user.uid, 'DEC-fixture-null', old, null);
const recent = await (await call('/api/audit/recent?limit=1', free.token)).json() as { logs: { id: string }[] };
assert.equal(recent.logs.length, 1);
assert.notEqual(recent.logs[0].id, 'expired', 'expired row cannot consume the limit');
const all = await (await call('/api/audit/recent', free.token)).json() as { logs: { id: string }[] };
assert.equal(all.logs.length, 2);
assert.ok(all.logs.some(({id}) => id === 'null-expiry'));
assert.ok(!all.logs.some(({id}) => id === 'other' || id === 'expired'));
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM pca_audit_logs').get()?.n, 4);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
insert.run('legacy', free.user.uid, 'DEC-fixture-legacy', daysAgo(8), daysAgo(-357));
const legacy = await (await call('/api/audit/recent', free.token)).json() as { logs: { id: string }[] };
assert.ok(legacy.logs.some(({id}) => id === 'legacy'), 'legacy row keeps its stored expiry');
assert.equal(countDays.get('DEC-fixture-legacy')?.days, 365);

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  assert.equal(new URL(String(input)).hostname, 'api.deepseek.com');
  return new Response('data: ' + JSON.stringify({
    choices: [{ delta: { content: '[FACT] Synthetic audit retention fixture.' } }],
    usage: { total_tokens: 12 },
  }) + '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
};
try {
  for (const [token, userId, days] of [[free.token, free.user.uid, 7], [guest.token, guest.userId, 3]] as const) {
    const stream = await call('/api/pca/stream', token, { question: 'Synthetic audit test', webSearch: false });
    assert.equal(stream.status, 200);
    const events = await stream.text();
    assert.match(events, /event: complete/);
    const stored = sql.prepare("SELECT execution_id FROM pca_audit_logs WHERE user_id = ? AND execution_id LIKE 'exec-%'").get(userId);
    assert.equal(countDays.get(String(stored?.execution_id))?.days, days);
  }
  const nonstream = await executePcaAnalysis({
    env, principal: { userId: free.user.uid, email: 'audit-fixture@example.test', role: 'user', planId: 'free', isGuest: false },
    question: 'Synthetic audit test without streaming', analysisRequestId: 'req-audit-test-nonstream', source: 'gemini-enterprise-a2a',
  });
  assert.equal(nonstream.auditPersistenceStatus, 'PERSISTED');
  assert.equal(countDays.get(nonstream.executionId)?.days, 7);
} finally {
  globalThis.fetch = originalFetch;
}

sql.prepare("UPDATE users SET plan_id = 'team' WHERE id = ?").run(free.user.uid);
assert.equal((await readPlan(free.token)).retention.auditLogs, 90);
sql.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(free.user.uid);
assert.equal((await readPlan(free.token)).retention.auditLogs, 180);
const lookup = await call('/api/admin/audit-lookup?reference=DEC-fixture-expired', free.token);
assert.equal(lookup.status, 200);
assert.equal((await lookup.json() as { result: unknown }).result, null);
const admin = await call('/api/admin/audit', free.token);
assert.equal(admin.status, 200);
assert.ok(!JSON.stringify(await admin.json()).includes('DEC-fixture-expired'));
sql.close();
console.log('Worker audit windows, D1 persistence, expiry, and isolation passed.');
