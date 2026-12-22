import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { sha256Hex } from '../worker/lib/crypto';
import { callLlmOnce, resolveProviderConfig, streamLlmCompletion } from '../worker/lib/llm';
import { PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW, takeProviderDiagnosticAllowance } from '../worker/lib/providerDiagnostics';
import { pcaStreamRoutes } from '../worker/routes/pcaStream';
import type { WorkerEnv } from '../worker/types';

const sql = new DatabaseSync(':memory:');
for (const name of ['0001_init.sql', '0015_provider_diagnostics_rate_limit.sql']) {
  sql.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
}
const db = { prepare(query: string) {
  const statement = sql.prepare(query);
  let values: SQLInputValue[] = [];
  return {
    bind(...args: SQLInputValue[]) { values = args; return this; },
    async first() { return statement.get(...values) ?? null; },
    async run() { return { success: true, meta: { changes: statement.run(...values).changes } }; },
  };
}} as unknown as WorkerEnv['DB'];
const env = {
  DB: db,
  ASSETS: undefined as unknown as WorkerEnv['ASSETS'],
  DEEPSEEK_API_KEY: 'fixture-hosted-key',
  DEEPSEEK_BASE_URL: 'https://configured-provider.example.org/openai',
  OLLAMA_BASE_URL: 'https://configured-ollama.example.org/v1',
  LLM_CUSTOM_ENDPOINT_ORIGINS: 'https://approved-provider.example.org',
};
const ts = new Date().toISOString();
for (const [id, plan] of [['paid', 'byok'], ['free', 'free'], ['policy', 'byok']]) {
  sql.prepare("INSERT INTO users (id,email,password_hash,password_salt,plan_id,created_at,updated_at) VALUES (?,?,'fixture','fixture',?,?,?)")
    .run(id, id + '@example.org', plan, ts, ts);
}
for (const id of ['paid', 'free', 'guest', 'policy']) {
  sql.prepare('INSERT INTO sessions (token_hash,user_id,email,is_guest,expires_at,created_at) VALUES (?,?,?,?,?,?)')
    .run(await sha256Hex(id + '-test-token'), id, id + '@example.org', id === 'guest' ? 1 : 0, Date.now() + 360_000, ts);
}
sql.prepare('INSERT INTO account_policies (user_id,policy_json,updated_at) values (?,?,?)').run('policy',
  JSON.stringify({ allowedProviders: ['openai'], approvalRequired: false, restrictedTopics: [] }), ts);

const originalFetch = globalThis.fetch;
const originalClock = Date.now;
const fixtureClock = Math.floor(originalClock() / 60_000) * 60_000 + 1000;
Date.now = () => fixtureClock;
const requests: Array<{ url: string; credential: string | null }> = [];
let providerReply: () => Response = () => new Response('data: {"choices":[{"delta":{"content":"OK"}}]}');
globalThis.fetch = async (target, init) => {
  const url = String(target);
  const headers = new Headers(init?.headers);
  assert.equal(init?.redirect, 'manual');
  requests.push({ url, credential: headers.get('authorization') || headers.get('x-api-key') });
  if (url.includes('configured-ollama.example.org')) return Response.json({ models: [{ name: 'fixture-model' }] });
  return providerReply();
};

const request = (path: string, id?: string, body?: object) => pcaStreamRoutes.request(path, {
  method: body ? 'POST' : 'GET',
  headers: { 'Content-Type': 'application/json', ...(id ? { Authorization: `Bearer ${id}-test-token` } : {}) },
  body: body ? JSON.stringify(body) : undefined,
}, env);
const statusPath = '/api/ollama/status';
const connectionPath = '/api/llm/test-connection';
const provided = { provider: 'deepseek', apiKey: 'fixture-user-key' };

try {
  assert.equal((await request(statusPath)).status, 401);
  assert.equal((await request(statusPath, 'guest')).status, 401);
  assert.equal((await request(statusPath, 'free')).status, 403);
  assert.equal((await request(connectionPath, 'free', provided)).status, 403);
  assert.equal((await request(statusPath, 'policy')).status, 403);
  assert.equal((await request(connectionPath, 'policy', provided)).status, 403);
  const missing = await request(connectionPath, 'paid', { provider: 'deepseek' });
  assert.equal((await missing.json() as { error: string }).error, 'BYOK_KEY_REQUIRED_FOR_CONNECTION_TEST');
  assert.equal(requests.length, 0, 'policy/entitlement/missing user key must block outbound work');

  const direct = resolveProviderConfig(env, { provider: 'deepseek', customBaseUrl: 'https://api.deepseek.com/v1' });
  assert.equal(direct.baseUrl, env.DEEPSEEK_BASE_URL, 'worker-selected destination is used with server-managed credentials');
  assert.throws(() => resolveProviderConfig(env, { provider: 'openai', apiKey: 'fixture-user-key', customBaseUrl: 'https://unapproved-provider.example.org' }), /CUSTOM_PROVIDER_ORIGIN_NOT_APPROVED/);
  const allowed = resolveProviderConfig(env, { provider: 'custom', apiKey: 'fixture-user-key', customBaseUrl: 'https://approved-provider.example.org/v1' });
  assert.equal(allowed.usesByok, true);
  assert.equal(allowed.apiKey, 'fixture-user-key');

  const status = await request(statusPath, 'paid');
  assert.equal(status.status, 200);
  assert.deepEqual((await status.json() as { models: string[] }).models, ['fixture-model']);
  assert.deepEqual(requests[0], { url: 'https://configured-ollama.example.org/api/tags', credential: null });
  const accepted = await request(connectionPath, 'paid', provided);
  assert.equal(accepted.status, 200);
  assert.equal(requests[1]?.credential, 'Bearer fixture-user-key');
  assert.equal((await accepted.json() as { preview?: string }).preview, undefined);

  const attempts = await Promise.all(Array.from({ length: PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW + 2 }, () => request(statusPath, 'paid')));
  assert.equal(attempts.filter(res => res.status === 200).length, PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW - 2);
  const throttled = attempts.filter(res => res.status === 429);
  assert.equal(throttled.length, 4);
  assert.ok(throttled.every(res => Number(res.headers.get('retry-after')) > 0));
  assert.equal(requests.length, PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW);
  assert.equal((await takeProviderDiagnosticAllowance(db, 'paid', Date.now() + 61_000)).allowed, true);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM provider_diagnostic_limits WHERE user_id = ?').get('paid')?.n, 1, 'one row per account');

  const encode = new TextEncoder();
  const chunked = (source: string) => new Response(new ReadableStream({
    start(controller) {
      for (const byte of encode.encode(source)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }));
  providerReply = () => chunked('data: {"choices":[{"delta":{"content":"คำตอบ"}}]}\r\n\r\ndata: {"usage":{"total_tokens":23}}');
  const visible = await callLlmOnce(allowed, [{ role: 'user', content: 'Fixture only' }]);
  assert.equal(visible.text, 'คำตอบ');
  assert.equal(visible.totalTokens, 23);
  const anthropic = resolveProviderConfig(env, { provider: 'anthropic', apiKey: 'fixture-user-key' });
  providerReply = () => chunked('event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":4}}}\n\nevent: content_block_delta\ndata: {"type":"content_block_delta","delta":{"text":"ครบ"}}\n\nevent: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":5}}');
  const native = await callLlmOnce(anthropic, [{ role: 'user', content: 'Fixture only' }]);
  assert.equal(native.text, 'ครบ');
  assert.equal(native.totalTokens, 9);

  let cancelled = false;
  const openBody = new ReadableStream({
    start(c) { c.enqueue(encode.encode('data: {"choices":[{"delta":{"content":"first"}}]}\n\n')); },
    cancel() { cancelled = true; },
  });
  providerReply = () => new Response(openBody);
  for await (const _ of streamLlmCompletion(allowed, [{ role: 'user', content: 'Fixture only' }])) break;
  assert.equal(cancelled, true);
  assert.equal(openBody.locked, false);

  console.log('Provider diagnostics: entitlement, account policy, explicit BYOK, origin boundary, shared atomic rate limit, UTF-8, final frame and stream cleanup passed.');
} finally {
  globalThis.fetch = originalFetch;
  Date.now = originalClock;
  sql.close();
}
