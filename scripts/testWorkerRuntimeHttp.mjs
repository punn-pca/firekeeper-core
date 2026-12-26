import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { readWranglerConfig } from './readWranglerConfig.mjs';
import { floodFixtureSql, testFloodWorkerRuntime } from './fixtures/floodWorkerFixture.mjs';
import { N8N_FIXTURE, n8nFixtureSql, testN8nWorkerRuntime } from './fixtures/n8nWorkerFixture.mjs';

// Real local workerd + D1 smoke test. Never use --remote or deploy, and never
// reuse the developer's persisted D1 state. No provider or Stripe calls.
const config = readWranglerConfig('wrangler.jsonc');
assert.equal(config.main, 'worker/index.ts');
assert.ok(config.d1_databases.some(db => db.binding === 'DB'));
assert.ok(config.d1_databases.every(db => db.remote !== true), 'Smoke test must not bind remote D1');
assert.ok(existsSync('dist/client/index.html'), 'Run npm run build first');

const state = await mkdtemp(join(tmpdir(), 'firekeeper-worker-http-'));
const wrangler = join(process.cwd(), 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const environment = { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' };
const reservation = createServer().listen(0, '127.0.0.1');
await once(reservation, 'listening');
const address = reservation.address();
assert(address && typeof address !== 'string');
const port = String(address.port);
await new Promise(resolve => reservation.close(resolve));

let child;
let closed;
let output = '';
function stop(signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform !== 'win32') process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {}
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  const migration = spawnSync(process.execPath, [
    wrangler, 'd1', 'migrations', 'apply', 'DB', '--local',
    '--persist-to', state, '--config', 'wrangler.jsonc',
  ], { env: environment, encoding: 'utf8', timeout: 120_000 });
  assert.equal(migration.status, 0, 'Local D1 migration failed: ' +
    (migration.stdout || '').slice(-2000) + (migration.stderr || '').slice(-2000));

  // Seed only the isolated local D1 with synthetic sessions/audits; never production.
  const fixtureFile = join(state,'n8n-fixture.sql');
  await writeFile(fixtureFile,n8nFixtureSql()+'\n'+floodFixtureSql());
  const seeded = spawnSync(process.execPath,[wrangler,'d1','execute','DB','--local','--persist-to',state,'--config','wrangler.jsonc','--file',fixtureFile],
    {env:environment,encoding:'utf8',timeout:120_000});
  assert.equal(seeded.status,0,'Local D1 fixture seed failed: '+(seeded.stdout||'').slice(-2000)+(seeded.stderr||'').slice(-2000));

  child = spawn(process.execPath, [
    wrangler, 'dev', 'scripts/fixtures/workerRuntimeEntry.ts', '--local', '--ip', '127.0.0.1', '--port', port,
    '--persist-to', state, '--config', 'wrangler.jsonc', '--var', 'ADMIN_EMAILS:worker-policy-smoke@example.test',
    '--var','CONVERSATION_TRASH_ENABLED:true',
    '--var','FLOOD_LAB_ENABLED:true','--var','FLOOD_WEATHER_MODE:noncommercial','--var','DEEPSEEK_API_KEY:synthetic-deepseek-local-only',
    '--var','N8N_GATEWAY_ENABLED:true','--var','N8N_SERVICE_TOKEN:'+N8N_FIXTURE.service,
    '--var','N8N_WORKSPACE_ID:'+N8N_FIXTURE.workspace,'--var','N8N_ALLOWED_APPROVER_UIDS:'+N8N_FIXTURE.reviewer+','+N8N_FIXTURE.late,
  ], { env: environment, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  closed = once(child, 'close');
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', data => { output = (output + data.toString()).slice(-6000); });
  }

  const base = 'http://127.0.0.1:' + port;
  const call = (path, { method = 'GET', token, body } = {}) => fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(8000),
  });
  const deadline = Date.now() + 90_000;
  while (true) {
    try {
      const ping = await fetch(base + '/api/health', { signal: AbortSignal.timeout(750) });
      if (ping.ok) {
        const health = await ping.json();
        assert.equal(health.runtime, 'cloudflare-workers');
        assert.equal(health.storage.d1, true);
        break;
      }
    } catch {}
    if (child.exitCode !== null || child.signalCode !== null || Date.now() > deadline) {
      throw new Error('Local Worker did not become healthy: ' + output);
    }
    await pause(200);
  }

  assert.equal((await call('/healthz')).status, 200);
  assert.equal((await call('/')).status, 200);
  const missing = await call('/api/unknown-smoke-endpoint');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'NOT_FOUND');
  assert.equal(missing.headers.get('cache-control'), 'no-store');
  assert.equal((await call('/api/system/diagnostics')).status, 401);
  const crossOrigin=await fetch(base+'/api/auth/guest',{method:'POST',headers:{Origin:'https://unrelated.workers.dev','Content-Type':'application/json'},body:'{}'});
  assert.equal(crossOrigin.status,403);
  assert.equal(crossOrigin.headers.get('access-control-allow-origin'),null);
  const localPreflight=await fetch(base+'/api/auth/guest',{method:'OPTIONS',headers:{Origin:'http://localhost:5173','Access-Control-Request-Method':'POST'}});
  assert.equal(localPreflight.status,204);
  assert.equal(localPreflight.headers.get('access-control-allow-origin'),'http://localhost:5173');
  assert.equal((await call('/api/test/create-user-token', {method:'POST',body:{}})).status,404,'Legacy test auth is intentionally unavailable in Worker');
  assert.equal((await call('/api/billing/webhook', {method:'POST',body:{}})).status,400,'Raw webhook without configuration must fail closed');

  async function guest() {
    const response = await call('/api/auth/guest', { method: 'POST', body: {} });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(typeof data.token, 'string');
    const planResponse = await call('/api/account/plan', { token: data.token });
    assert.equal(planResponse.status, 200);
    const plan = await planResponse.json();
    assert.equal(plan.isGuest, true);
    assert.equal(plan.dailyLimit, 5);
    return data.token;
  }
  const firstGuest = await guest();
  const secondGuest = await guest();
  const id = 'session-' + crypto.randomUUID();
  const created = await call('/api/conversations', {
    method: 'POST', token: firstGuest, body: { id, title: 'Local smoke only', created_at: new Date().toISOString(), turns: [] },
  });
  assert.equal(created.status, 200);
  assert.equal((await call('/api/conversations/' + id, { token: firstGuest })).status, 200);
  assert.equal((await call('/api/conversations/' + id, { token: secondGuest })).status, 404);
  const isolated = await call('/api/conversations', { token: secondGuest });
  assert.equal(isolated.status, 200);
  assert.equal((await isolated.json()).conversations.length, 0);

  const register = await call('/api/auth/register', {
    method: 'POST', body: { email: 'worker-smoke@example.test', password: 'fixture-only-password' },
  });
  assert.equal(register.status, 201);
  const member = await register.json();
  const plan = await (await call('/api/account/plan', { token: member.token })).json();
  assert.equal(plan.isGuest, false);
  assert.equal(plan.dailyLimit, 20);
  assert.equal((await call('/api/audit/decision', { token: member.token, method: 'POST', body: {} })).status, 400);
  const memberId = 'session-' + crypto.randomUUID();
  const emptyMemberChat = { id: memberId, title: 'Local trash smoke', created_at: new Date().toISOString(), turns: [] };
  const memberChat = '/api/conversations/' + memberId;
  assert.equal((await call('/api/conversations/trash', { token: firstGuest })).status, 403);
  assert.equal((await call('/api/conversations', { method: 'POST', token: member.token, body: emptyMemberChat })).status, 200);
  const edited = await call(memberChat, { method: 'PATCH', token: member.token, body: {
    appendTurns: [{ id: 'smoke-turn', role: 'user', content: 'Synthetic test only' }],
  } });
  assert.equal(edited.status, 200);
  const beforeTrash = (await edited.json()).conversation;
  assert.equal((await call(memberChat + '/trash', { method: 'POST', token: member.token })).status, 200);
  assert.equal((await call(memberChat, { token: member.token })).status, 404);
  assert.equal((await call(memberChat + '/export', { token: member.token })).status, 404);
  assert.equal((await call(memberChat, { method: 'PATCH', token: member.token, body: { title: 'Late autosave' } })).status, 404);
  const trash = await call('/api/conversations/trash', { token: member.token });
  const { items } = await trash.json();
  assert.equal(items.length, 1);
  assert.equal(items[0].recoverUntil, beforeTrash.expires_at);
  assert.equal(Object.hasOwn(items[0], 'turns'), false);
  const restore = await call(memberChat + '/restore', { method: 'POST', token: member.token });
  assert.equal(restore.status, 200);
  const afterTrash = (await restore.json()).conversation;
  assert.equal(afterTrash.expires_at, beforeTrash.expires_at);
  assert.deepEqual(afterTrash.turns, beforeTrash.turns);
  assert.equal((await call(memberChat, { method: 'DELETE', token: member.token })).status, 200);
  assert.equal((await call('/api/conversations', { method: 'POST', token: member.token, body: emptyMemberChat })).status, 409);
  assert.equal((await call(memberChat + '/restore', { method: 'POST', token: member.token })).status, 404);
  const inspection = await call('/api/governance/verify-integrity', {
    token: member.token, method: 'POST', body: { content: '[FACT] Unverified smoke fixture' },
  });
  assert.equal(inspection.status, 200);
  const inspected = await inspection.json();
  assert.equal(inspected.qualityScore.overallScore, null);
  assert.equal(inspected.compliance.iso42001Compliant, null);
  assert.equal(inspected.qualityScore.calibrationStatus, 'NOT_CALIBRATED');
  // Only the isolated test Worker recognizes this synthetic admin email.
  const adminRegister = await call('/api/auth/register', {
    method: 'POST', body: { email: 'worker-policy-smoke@example.test', password: 'fixture-only-password' },
  });
  assert.equal(adminRegister.status, 201);
  const admin = await adminRegister.json();
  // Actual local D1/Worker public article envelope, no external provider call.
  const articleSlug = 'public-article-envelope-fixture';
  const articleTitle = 'Synthetic public article';
  const articleMarkdown = '# Synthetic article\n\nLocal test only.';
  const articlePublish = await call('/api/admin/articles/publish', {
    method: 'POST', token: admin.token, body: { slug: articleSlug, title: articleTitle, markdown: articleMarkdown },
  });
  assert.equal(articlePublish.status, 200);
  assert.equal((await articlePublish.json()).publicUrl, '/publication?article=' + articleSlug);
  const articleList = await call('/api/public/articles');
  assert.equal(articleList.status, 200);
  const { success: listed, articles } = await articleList.json();
  assert.equal(listed, true);
  assert.ok(articles.some(article => article.slug === articleSlug));
  const articleDetail = await call('/api/public/articles/' + articleSlug);
  assert.equal(articleDetail.status, 200);
  const { success: found, article } = await articleDetail.json();
  assert.equal(found, true);
  assert.equal(article.slug, articleSlug);
  assert.equal(article.title, articleTitle);
  assert.equal(article.markdown, articleMarkdown);
  assert.ok(Number.isFinite(Date.parse(article.publishedAt)));
  assert.equal((await call('/api/public/articles/nonexistent-article-fixture')).status, 404);

  const savedPolicy = await call('/api/admin/policy', {
    method: 'PUT', token: admin.token, body: { allowedProviders: ['deepseek'], restrictedTopics: ['confidential-marker'], approvalRequired: false },
  });
  assert.equal(savedPolicy.status, 200);
  for (const extra of [
    { question: 'CONFIDENTIAL marker' },
    { history: [{ role: 'assistant', content: 'CONFIDENTIAL_marker' }] },
    { compressedContext: { summary: 'confidential marker' } },
    { attachments: [{ name: 'fixture.txt', type: 'text/plain', textContent: 'confidential-marker' }] },
  ]) {
    const blocked = await call('/api/pca/stream', {
      method: 'POST', token: admin.token, body: { question: 'Review this proposal', provider: 'deepseek', ...extra },
    });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).error, 'POLICY_TOPIC_RESTRICTED');
  }
  const compressed = await call('/api/compress-context', {
    method: 'POST', token: admin.token, body: { history: [{ role: 'user', content: 'confidential marker' }], provider: 'deepseek' },
  });
  assert.equal(compressed.status, 403);
  assert.equal((await compressed.json()).error, 'POLICY_TOPIC_RESTRICTED');
  const resolve = (token, body) => call('/api/contextual-search/resolve', { method: 'POST', token, body });
  const followup = { question: 'แล้วกำไรของบริษัทนี้ล่าสุดเท่าไหร่', history: [{ role: 'user', content: 'Apple ผลประกอบการ' }] };
  assert.equal((await resolve(undefined, followup)).status, 401);
  assert.equal((await resolve(firstGuest, followup)).status, 401);
  assert.equal((await resolve(member.token, followup)).status, 403, 'Compatibility route retains BYOK entitlement');
  const context = await resolve(admin.token, followup);
  assert.equal(context.status, 200);
  const resolved = await context.json();
  assert.equal(resolved.user_query, followup.question);
  assert.match(resolved.search_query, /Apple/);
  assert.equal(resolved.ambiguity, false);
  const assistantOnly = await resolve(admin.token, { ...followup, history: [{ role: 'assistant', content: 'Apple' }] });
  assert.equal(assistantOnly.status, 200);
  assert.equal((await assistantOnly.json()).ambiguity, true, 'Do not derive external searches from model assertions');
  assert.equal((await resolve(admin.token, { question: 42 })).status, 400);
  const deniedResolution = await resolve(admin.token, { ...followup, history: [{ role: 'user', content: 'confidential marker' }] });
  assert.equal(deniedResolution.status, 403);
  const ambiguous = await call('/api/pca/stream', {
    method: 'POST', token: admin.token, body: { question: 'ราคาเท่าไหร่', provider: 'deepseek', webSearch: true, history: [{ role: 'user', content: 'เปรียบเทียบ Apple และ Microsoft' }], analysisRequestId: 'local-clarification' },
  });
  assert.equal(ambiguous.status, 200);
  const clarification = await ambiguous.text();
  assert.match(clarification, /CLARIFICATION_REQUIRED/);
  assert.doesNotMatch(clarification, /event: state/);
  assert.match(clarification, /"search_query":""/);
  const afterDenied = await (await call('/api/account/plan', { token: admin.token })).json();
  assert.equal(afterDenied.dailyUsed, 0);
  // The real Worker route must hydrate bundled self-knowledge even when web search is on.
  for (const [question, expected, actor, webSearch] of [['FIRE KEEPER คืออะไร','FK-SYS-1-1',member.token,true], ['PCA มีกี่ขั้นตอน','FK-SYS-3-1',member.token,true], ['FIRE KEEPER คืออะไร','FK-SYS-1-1',firstGuest,false]]) {
    const answer = await call('/api/pca/stream', {
      method: 'POST', token: actor, body: { question, provider: 'deepseek', webSearch, analysisRequestId: 'local-rag-' + expected + '-' + webSearch },
    });
    const sse = await answer.text();
    assert.equal(answer.status, 200, sse);
    assert.doesNotMatch(sse, /event: error|CLARIFICATION_REQUIRED/);
    const frame = sse.match(/event: complete\r?\ndata: (.+)/);
    assert.ok(frame, 'RAG turn must complete');
    const result = JSON.parse(frame[1]);
    const state = result.pcaState;
    assert.equal(state.web_search_status, 'NOT_REQUESTED');
    assert.equal(state.requested_web_search_scope, webSearch ? 'public-only' : undefined);
    assert.equal(state.web_search_scope, 'off');
    assert.equal(state.web_evidence.length, 0);
    const step = state.trace.find(x => x.stage === 'context_hydration');
    assert.equal(step.output.system_knowledge_count, state.publication_sources.length);
    assert.ok(step.output.system_knowledge_source_ids.split(',').includes(expected));
    assert.equal(step.output.system_knowledge_runtime_status_verified, false);
    const cited = state.claim_evidence_matrix[0].evidence_links[0];
    assert.equal(cited.evidence_id, expected);
    assert.match(cited.source_url_or_locator, /github\.com\/punn-pca\/firekeeper-core\/blob\/[a-f0-9]{40}\/docs\/(?:FIREKEEPER_KNOWLEDGE_BASE|FIRE_KEEPER_SPEC)\.md#L/);
    assert.ok(result.fullResponse.includes(cited.source_url_or_locator));
    assert.ok(state.publication_sources.every(source => source.id.startsWith('FK-SYS-')));
    const trace = await call('/api/audit/' + state.execution_id + '/turn-trace?auditHash=' + state.integrity_hash + '&responseHash=' + state.published_response_sha256, {token:actor});
    assert.equal(trace.status, 200);
    const restored = await trace.json();
    assert.equal(restored.trace.find(x => x.stage === 'context_hydration').output.system_knowledge_source_ids, step.output.system_knowledge_source_ids);
    assert.equal(restored.publication_sources.length, state.publication_sources.length);
  }
  await testFloodWorkerRuntime(call, assert, firstGuest, admin.token, member.token);
  await testN8nWorkerRuntime(call, assert);
  console.log('Local Worker HTTP, D1 migration/auth, isolation and governance smoke test passed.');
} finally {
  if (child) {
    stop('SIGTERM');
    const timeout = setTimeout(() => stop('SIGKILL'), 8000);
    await closed;
    clearTimeout(timeout);
  }
  await rm(state, { recursive: true, force: true });
}
