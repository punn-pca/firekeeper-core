import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { finishXOAuth, startXOAuth, xConnection } from '../worker/services/xEditorialOAuth';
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
const fakeD1 = {
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    db.exec('BEGIN'); try {
      const result = [];
      for (const statement of statements) result.push(await statement.run());
      db.exec('COMMIT');
      return result;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  },
  prepare(sql: string) {
  const statement = sql.includes('FROM sessions s') ? null : db.prepare(sql);
  return {
    bind(...args: SQLInputValue[]) {
      return {
        first: async () => statement ? statement.get(...args) ?? null : actors.get(String(args[0])) ?? null,
        run: async () => ({ meta: { changes: statement!.run(...args).changes } }),
      };
    },
    all: async () => ({ results: statement!.all() }),
    run: async () => ({ meta: { changes: statement!.run().changes } }),
    first: async () => statement!.get() ?? null,
  };
} };
const env: WorkerEnv = {
  DB: fakeD1 as unknown as WorkerEnv['DB'],
  ASSETS: {} as WorkerEnv['ASSETS'],
  DEPLOYMENT_ENV: 'staging',
  X_POST_QUEUE_ENABLED: 'true', APP_ORIGIN: 'https://example.test',
  X_CLIENT_ID: 'synthetic-client', X_CLIENT_SECRET: 'synthetic-client-secret',
  X_POST_TOKEN_KEY_B64: Buffer.alloc(32, 42).toString('base64'),
  X_POST_OAUTH_REDIRECT_URI: 'https://example.test/api/admin/x/editorial/oauth/callback',
};
const path = '/api/admin/x/editorial';
const runAt = Math.ceil((Date.now() + 900_000) / 900_000) * 900_000;
const [first, second, third] = X_EDITORIAL_DRAFTS;
function req(suffix: string, actor?: string, id = first.id as string, time = runAt, targetId = '123') {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (actor) headers.Authorization = 'Bearer ' + actor;
  return xEditorialRoutes.request(path + suffix, { method: suffix ? 'POST' : 'GET', headers,
    ...(suffix ? { body: JSON.stringify({ id, runAt: time, targetId }) } : {}),
  }, env);
}
for (const suffix of ['', '/queue', '/cancel', '/oauth/start', '/oauth/disconnect'] as const) {
  assert.equal((await req(suffix)).status, 401);
  assert.equal((await req(suffix, 'guest')).status, 401);
  assert.equal((await req(suffix, 'member')).status, 403);
}
assert.equal((await req('', 'admin')).status, 200);
let grantCalls = 0;
let username = 'another_user';
const grantHttp: typeof fetch = async (url, options) => {
  if (String(url).endsWith('/oauth2/token')) {
    grantCalls++;
    const body = new URLSearchParams(String(options?.body));
    assert.equal(body.get('grant_type'), 'authorization_code');
    assert.equal(body.get('redirect_uri'), env.X_POST_OAUTH_REDIRECT_URI);
    assert.ok(body.get('code_verifier'));
    return Response.json({ access_token:'test-access', refresh_token:'test-initial-refresh', token_type:'bearer' });
  }
  assert.ok(String(url).endsWith('/users/me'));
  return Response.json({data:{id:'123',username}});
};
const wrongFlow = new URL(await startXOAuth(env, 'admin')).searchParams;
assert.equal(wrongFlow.get('code_challenge_method'), 'S256');
assert.ok(wrongFlow.get('scope')?.includes('offline.access'));
const wrongState = wrongFlow.get('state')!;
await assert.rejects(finishXOAuth(env, 'other-admin', wrongState, 'test-code', grantHttp), /x_state_invalid/);
assert.equal(grantCalls, 0);
await assert.rejects(finishXOAuth(env, 'admin', wrongState, 'test-code', grantHttp), /account_mismatch/);
assert.equal(await xConnection(env), null);
await assert.rejects(finishXOAuth(env, 'admin', wrongState, 'test-code', grantHttp), /x_state_invalid/);
assert.equal(grantCalls, 1);
username = 'Punn_Firekeeper';
const chosenState = new URL(await startXOAuth(env, 'admin')).searchParams.get('state')!;
assert.deepEqual(await finishXOAuth(env, 'admin', chosenState, 'test-code', grantHttp), {id:'123',username:'punn_firekeeper'});
const linked = await xConnection(env);
assert.ok(linked);
assert.ok(!linked.refresh_cipher.includes('test-initial-refresh'));
const info = JSON.stringify(await (await req('', 'admin')).json());
assert.ok(!info.includes(linked.refresh_cipher));
assert.ok(info.includes('punn_firekeeper'));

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
  if (String(url).endsWith('/oauth2/token')) {
    const body = new URLSearchParams(String(options?.body));
    assert.equal(body.get('grant_type'), 'refresh_token');
    assert.equal(body.get('refresh_token'), writes ? 'test-rotated-refresh' : 'test-initial-refresh');
    return Response.json({access_token:'test-access',refresh_token:'test-rotated-refresh',token_type:'Bearer'});
  }
  if (String(url).endsWith('/users/me')) { reads++; return Response.json({ data: { id: actingId, username: 'punn_firekeeper' } }); }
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
  if (String(url).endsWith('/oauth2/token')) return Response.json({access_token:'test-access',token_type:'bearer'});
  if (String(url).endsWith('/users/me')) return Response.json({ data: { id: '123', username:'punn_firekeeper' } });
  uncertainWrites++;
  throw new Error('Synthetic connection dropped after POST');
};
await dispatchXEditorial(live, uncertainX, runAt+2_700_000);
await dispatchXEditorial(live, uncertainX, runAt+2_700_001);
assert.equal(uncertainWrites, 1);
assert.equal((await req('/oauth/disconnect', 'member')).status, 403);
assert.equal((await req('/oauth/disconnect', 'admin')).status, 200);
assert.equal(await xConnection(env), null);
assert.equal(getJob.get(third.id)?.outcome, 'delivery_unconfirmed');
console.log('X editorial pilot: admin boundaries, SQLite queue, OAuth state/replay, encrypted rotation, account allowlist, disconnect and no duplicate sends');
