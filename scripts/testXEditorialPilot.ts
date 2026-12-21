import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { xEditorialRoutes } from '../worker/routes/xEditorial';
import { dispatchXEditorial, X_EDITORIAL_DRAFTS } from '../worker/services/xEditorial';
import type { WorkerEnv } from '../worker/types';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../migrations/0014_x_editorial_queue.sql', import.meta.url), 'utf8'));
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const actors = new Map(['member', 'admin', 'guest'].map(id => [hash(id), {
  user_id: id, email: id + '@example.test', user_role: id === 'admin' ? 'admin' : 'user',
  is_guest: id === 'guest' ? 1 : 0, expires_at: Date.now() + 86_400_000, user_plan_id: 'free',
}]));
const fakeD1 = { prepare(sql: string) {
  const statement = sql.includes('FROM sessions s') ? null : db.prepare(sql);
  return {
    bind(...args: SQLInputValue[]) {
      return {
        first: async () => statement ? statement.get(...args) ?? null : actors.get(String(args[0])) ?? null,
        run: async () => ({ meta: { changes: statement!.run(...args).changes } }),
      };
    },
    all: async () => ({ results: statement!.all() }),
  };
} };
const env: WorkerEnv = {
  DB: fakeD1 as unknown as WorkerEnv['DB'],
  ASSETS: {} as WorkerEnv['ASSETS'],
  DEPLOYMENT_ENV: 'staging',
  X_POST_QUEUE_ENABLED: 'true', X_POST_ACCOUNT_ID: '123',
  X_POST_USER_ACCESS_TOKEN: 'fake-token',
};
const path = '/api/admin/x/editorial';
const runAt = Math.ceil((Date.now() + 900_000) / 900_000) * 900_000;
const [first, second, third] = X_EDITORIAL_DRAFTS;
function req(suffix: '' | '/queue' | '/cancel', actor?: string, id = first.id as string, time = runAt, targetId = '123') {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (actor) headers.Authorization = 'Bearer ' + actor;
  return xEditorialRoutes.request(path + suffix, { method: suffix ? 'POST' : 'GET', headers,
    ...(suffix ? { body: JSON.stringify({ id, runAt: time, targetId }) } : {}),
  }, env);
}
for (const suffix of ['', '/queue', '/cancel'] as const) {
  assert.equal((await req(suffix)).status, 401);
  assert.equal((await req(suffix, 'guest')).status, 401);
  assert.equal((await req(suffix, 'member')).status, 403);
}
assert.equal((await req('', 'admin')).status, 200);
assert.equal((await req('/queue', 'admin', first.id, runAt, '456')).status, 409);
assert.equal((await req('/queue', 'admin', first.id)).status, 201);
let dryOutbound = 0;
await dispatchXEditorial({ ...env, DEPLOYMENT_ENV: 'production', X_POST_LIVE_ENABLED: 'true' }, async () => {
  dryOutbound++; throw new Error('Dry-run posts cannot be promoted merely by changing flags');
}, runAt);
assert.equal(dryOutbound, 0);
assert.equal((await req('/cancel', 'admin', first.id)).status, 200);
env.DEPLOYMENT_ENV = 'production';
env.X_POST_LIVE_ENABLED = 'true';
assert.equal((await req('/queue', 'admin', first.id)).status, 201);
assert.equal((await req('/queue', 'admin', first.id)).status, 409);
assert.equal((await req('/queue', 'admin', second.id)).status, 409);
assert.equal((await req('/queue', 'admin', second.id, runAt+900_000)).status, 201);
assert.equal((await req('/queue', 'admin', third.id, runAt+1_800_000)).status, 201);
assert.equal((await req('/cancel', 'admin', third.id)).status, 200);

let reads = 0, writes = 0, actingId = '123';
const mockX: typeof fetch = async (url, options) => {
  if (String(url).endsWith('/users/me')) { reads++; return Response.json({ data: { id: actingId } }); }
  assert.equal(String(url), 'https://api.x.com/2/tweets');
  writes++;
  assert.equal(new Headers(options?.headers).get('Idempotency-Key'), first.id);
  assert.equal(JSON.parse(String(options?.body)).text, first.text);
  return Response.json({ data: { id: '456789' } }, { status: 201 });
};
await dispatchXEditorial({ ...env, DEPLOYMENT_ENV: 'staging' }, mockX, runAt);
await dispatchXEditorial({ ...env, X_POST_LIVE_ENABLED: 'false' }, mockX, runAt);
assert.equal(reads, 0); assert.equal(writes, 0);
const live = { ...env, DEPLOYMENT_ENV: 'production', X_POST_LIVE_ENABLED: 'true' };
await Promise.all([dispatchXEditorial(live, mockX, runAt), dispatchXEditorial(live, mockX, runAt)]);
assert.equal(reads, 1); assert.equal(writes, 1);
const getJob = db.prepare('SELECT state, remote_id, outcome FROM x_editorial_queue WHERE id = ?');
assert.equal(getJob.get(first.id)?.remote_id, '456789');
actingId = 'not-the-account';
await dispatchXEditorial(live, mockX, runAt+900_000);
assert.equal(reads, 2); assert.equal(writes, 1);
assert.equal(getJob.get(second.id)?.outcome, 'account_mismatch');
await dispatchXEditorial(live, mockX, runAt+1_800_000);
assert.equal(getJob.get(third.id)?.state, 'cancelled');
assert.equal(writes, 1);
assert.equal((await req('/queue', 'admin', third.id, runAt+2_700_000)).status, 201);
let uncertainWrites = 0;
const uncertainX: typeof fetch = async url => {
  if (String(url).endsWith('/users/me')) return Response.json({ data: { id: '123' } });
  uncertainWrites++;
  throw new Error('Synthetic connection dropped after POST');
};
await dispatchXEditorial(live, uncertainX, runAt+2_700_000);
await dispatchXEditorial(live, uncertainX, runAt+2_700_001);
assert.equal(uncertainWrites, 1);
assert.equal(getJob.get(third.id)?.outcome, 'delivery_unconfirmed');
console.log('X editorial pilot: real admin middleware, SQLite queue, no-op dry run, one simulated publish, cancelled draft and blocked wrong account');
