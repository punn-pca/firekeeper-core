import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { pcaStreamRoutes } from '../worker/routes/pcaStream';
import { sha256Hex } from '../worker/lib/crypto';
import { CLAIM_FIXTURES, fixtureOracle } from './fixtures/workerClaimFixtures';
import { geminiEnterpriseRoutes } from '../worker/routes/geminiEnterprise';
import { geminiEnterpriseA2aRoutes } from '../worker/routes/geminiEnterpriseA2a';
import type { WorkerAppEnv } from '../worker/types';

function fakeDb(plan = 'free') {
  const rows = new Map<string, any>();
  const workspaces = new Map([['ws-test', { owner_id: 'owner-1' }]]);
  const users = new Map([['owner-1', { id: 'owner-1', email: 'owner@example.test', display_name: 'Workspace Owner', role: 'user', plan_id: plan }]]);
  const requests = new Map<string, any>();
  const db: any = {
    auditRows: [] as Array<{ status: string; payload: any }>,
    failAudit: false,
    policy: null as null | { allowedProviders: string[]; restrictedTopics: string[]; approvalRequired: boolean },
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) { values = args; return this; },
        async first() {
          if (sql.includes('FROM sessions s')) return { user_id: 'owner-1', email: 'owner@example.test', display_name: 'Workspace Owner', is_guest: 0, expires_at: Date.now() + 60000, user_role: 'user', user_plan_id: plan };
          if (sql.includes('FROM workspaces')) return workspaces.get(String(values[0])) || null;
          if (sql.includes('FROM users')) return users.get(String(values[0])) || null;
          if (sql.includes('FROM gemini_enterprise_analyses')) return rows.get(String(values[0])) || null;
          if (sql.includes('FROM account_policies')) return db.policy ? { policy_json: JSON.stringify(db.policy), updated_at: 'fixture' } : null;
          if (sql.includes('FROM daily_usage')) return { analysis_count: 0 };
          if (sql.includes('FROM analysis_requests')) return requests.get(String(values[0])) || null;
          if (sql.includes('FROM pca_audit_logs')) return null;
          return null;
        },
        async all() { return { results: [] }; },
        async run() {
          if (sql.includes('INSERT INTO pca_audit_logs')) {
            if (db.failAudit) throw new Error('Synthetic audit failure');
            db.auditRows.push({ status: values[5], payload: JSON.parse(String(values[8])) });
            return { meta: { changes: 1 } };
          }
          if (sql.includes('INSERT OR IGNORE INTO gemini_enterprise_analyses')) {
            const [id, workspace_id, owner_id, workflow_id, event_id, payload_hash, payload_json, created_at, updated_at] = values;
            if (!rows.has(String(id))) {
              rows.set(String(id), {
                id, workspace_id, owner_id, workflow_id, event_id, payload_hash, payload_json,
                status: 'RECEIVED_PENDING_GOVERNANCE', governance_evaluated: 0, created_at, updated_at
              });
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.includes('UPDATE gemini_enterprise_analyses')) {
            const [payloadOrNow, maybeNow, id] = values;
            const row = rows.get(String(id));
            if (row) {
              if (sql.includes('SET payload_json')) {
                row.payload_json = payloadOrNow;
                row.status = 'GOVERNANCE_COMPLETED';
                row.governance_evaluated = 1;
                row.updated_at = maybeNow;
              } else {
                row.status = 'FAILED';
                row.updated_at = payloadOrNow;
              }
            }
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (sql.includes('INSERT INTO analysis_requests')) {
            const existing = requests.get(String(values[0]));
            if (existing && (existing.user_id !== values[1] || existing.status !== 'FAILED')) return { meta: { changes: 0 } };
            requests.set(String(values[0]), { id: values[0], user_id: values[1], status: 'PENDING' });
            return { meta: { changes: 1 } };
          }
          if (sql.includes('UPDATE analysis_requests')) {
            const row = requests.get(String(values[1]));
            if (row) row.status = sql.includes("status = 'COMPLETED'") ? 'COMPLETED' : 'FAILED';
            return { meta: { changes: row ? 1 : 0 } };
          }
          return { meta: { changes: 1 } };
        }
      };
    }
  };
  return db;
}

async function main() {
  const app = new Hono<WorkerAppEnv>();
  app.route('/', geminiEnterpriseRoutes);
  app.route('/', geminiEnterpriseA2aRoutes);
  app.route('/', pcaStreamRoutes);
  const env: any = { DB: fakeDb(), GEMINI_ENTERPRISE_SERVICE_TOKEN: 'test-secret', GEMINI_ENTERPRISE_WORKSPACE_ID: 'ws-test' };
  const payload = {
    schemaVersion: 'firekeeper.gemini-enterprise.analysis.v1',
    source: 'gemini-enterprise',
    workflowId: 'wf-test',
    eventId: 'event-1',
    decisionContext: { question: 'Should we invest?', context: 'Pilot data unavailable', constraints: ['No production action'] },
    analysis: {
      claims: [{ claimId: 'claim-1', text: 'Potential savings are 40%', epistemicStatus: 'UNVERIFIED', sourceUri: null, sourceExcerpt: null }],
      assumptions: ['Pilot represents production'],
      hypotheses: ['Automation may lower cost'],
      alternatives: ['Pilot first', 'Defer investment'],
      contradictions: ['Claim has no source'],
      risks: ['Operational disruption'],
      evidenceGaps: ['No pilot data'],
      recommendedNextChecks: ['Run a controlled pilot']
    }
  };

  let response = await app.request('/api/integrations/gemini-enterprise/analyses', {
    method: 'POST', headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  }, env);
  assert.equal(response.status, 401);

  response = await app.request('/api/integrations/gemini-enterprise/analyses', {
    method: 'POST', headers: { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  }, env);
  assert.equal(response.status, 202);
  const first: any = await response.json();
  assert.equal(first.governanceEvaluated, false);
  assert.equal(first.executionAuthorized, false);

  response = await app.request('/api/integrations/gemini-enterprise/analyses', {
    method: 'POST', headers: { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  }, env);
  assert.equal(response.status, 200);
  assert.equal((await response.json() as any).duplicate, true);

  const spoof = { ...payload, approved: true };
  response = await app.request('/api/integrations/gemini-enterprise/analyses', {
    method: 'POST', headers: { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' }, body: JSON.stringify(spoof)
  }, env);
  assert.equal(response.status, 400);

  const conflict = { ...payload, analysis: { ...payload.analysis, risks: ['Different payload'] } };
  response = await app.request('/api/integrations/gemini-enterprise/analyses', {
    method: 'POST', headers: { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' }, body: JSON.stringify(conflict)
  }, env);
  assert.equal(response.status, 409);

  response = await app.request(`/api/integrations/gemini-enterprise/analyses/${first.analysisId}`, {
    headers: { Authorization: 'Bearer test-secret' }
  }, env);
  assert.equal(response.status, 200);
  assert.equal((await response.json() as any).executionAuthorized, false);



  const originalFetch = globalThis.fetch;
  let providerCalls = 0;
  let tokenInfo: any = {
    aud: 'gemini-oauth-client.apps.googleusercontent.com',
    azp: 'gemini-oauth-client.apps.googleusercontent.com',
    sub: 'google-user-123',
    exp: String(Math.floor(Date.now() / 1000) + 3600),
    scope: 'openid https://www.googleapis.com/auth/userinfo.email'
  };
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) return Response.json(tokenInfo);
    providerCalls += 1;
    const body = [
      'data: ' + JSON.stringify({ choices: [{ delta: { content: '[INFERENCE] A2A PCA execution test result.\n[FACT] Unsupported model assertion.' } }] }),
      '',
      'data: [DONE]',
      '',
      ''
    ].join('\n');
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  const a2aEnv: any = {
    DB: env.DB,
    GEMINI_ENTERPRISE_WORKSPACE_ID: 'ws-test',
    GEMINI_ENTERPRISE_OAUTH_CLIENT_ID: 'gemini-oauth-client.apps.googleusercontent.com',
    GEMINI_ENTERPRISE_OAUTH_SUBJECT: 'google-user-123',
    GEMINI_ENTERPRISE_OAUTH_REQUIRED_SCOPES: 'openid https://www.googleapis.com/auth/userinfo.email',
    DEEPSEEK_API_KEY: 'server-test-provider-key'
  };

  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/card', {}, a2aEnv);
  assert.equal(response.status, 200);
  const card: any = await response.json();
  assert.equal(card.protocolVersion, '0.3.0');
  assert.equal(card.preferredTransport, 'HTTP+JSON');

  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-message-1', content: [{ text: 'Review this decision.' }] } })
  }, a2aEnv);

  assert.equal(response.status, 200);
  const a2aReply: any = await response.json();
  assert.equal(a2aReply.message.role, 'ROLE_AGENT');
  assert.equal(a2aReply.message.metadata.governanceStatus, 'GOVERNANCE_COMPLETED');
  assert.equal(a2aReply.message.metadata.governanceEvaluated, true);
  assert.equal(a2aReply.message.metadata.executionAuthorized, false);
  assert.equal(a2aReply.message.metadata.auditPersistenceStatus, 'PERSISTED');
  assert.equal(a2aReply.message.metadata.decisionAuthority, 'NO_AUTONOMOUS_APPROVAL_GRANTED');
  assert.equal(a2aReply.message.metadata.pcaState.confidence.global_score, null);
  assert.equal(providerCalls, 1);
  assert.match(a2aReply.message.content[0].text, /A2A PCA execution test result/);
  assert.match(a2aReply.message.content[0].text, /\[UNVERIFIED\] Unsupported model assertion/);
  assert.doesNotMatch(a2aReply.message.content[0].text, /\[FACT\]/);
  assert.equal(a2aReply.message.metadata.pcaState.claim_evidence_matrix.find((claim: any) => claim.claim_text.includes('Unsupported model assertion')).epistemic_tag, '[UNVERIFIED]');

  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-message-1', content: [{ text: 'Review this decision.' }] } })
  }, a2aEnv);
  assert.equal(response.status, 200);
  const replay: any = await response.json();
  assert.equal(replay.message.metadata.duplicate, true);
  assert.equal(replay.message.metadata.governanceEvaluated, true);
  assert.match(replay.message.content[0].text, /A2A PCA execution test result/);
  assert.equal(providerCalls, 1, 'idempotent replay must not invoke the provider again');

  // A configured Workspace must resolve to a real FIRE KEEPER owner in D1.
  const missingOwnerDb = fakeDb();
  await missingOwnerDb.prepare('UPDATE workspaces SET owner_id = ?').bind('missing-user').run();
  const originalPrepare = missingOwnerDb.prepare.bind(missingOwnerDb);
  missingOwnerDb.prepare = (sql: string) => {
    const statement = originalPrepare(sql);
    if (sql.includes('FROM workspaces')) {
      return {
        ...statement,
        async first() { return { owner_id: 'missing-user' }; }
      };
    }
    return statement;
  };
  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-missing-owner', content: [{ text: 'Must fail closed.' }] } })
  }, { ...a2aEnv, DB: missingOwnerDb });
  assert.equal(response.status, 503);


  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:stream', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-stream-not-supported', content: [{ text: 'Stream this.' }] } })
  }, a2aEnv);
  assert.equal(response.status, 501);

  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ configuration: { blocking: false }, taskId: 'async-task-1', message: { role: 'ROLE_USER', messageId: 'a2a-async-not-supported', content: [{ text: 'Start async task.' }] } })
  }, a2aEnv);
  assert.equal(response.status, 501);


  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'user', messageId: 'invalid-role', content: [{ text: 'Invalid' }] } })
  }, a2aEnv);
  assert.equal(response.status, 400);

  tokenInfo = { aud: 'unexpected-client.apps.googleusercontent.com', sub: 'google-user-123', exp: String(Math.floor(Date.now() / 1000) + 3600), scope: 'openid https://www.googleapis.com/auth/userinfo.email' };
  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong-audience-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-message-2', content: [{ text: 'Must reject' }] } })
  }, a2aEnv);
  assert.equal(response.status, 401);

  const wrongSubjectEnv = { ...a2aEnv, GEMINI_ENTERPRISE_OAUTH_SUBJECT: 'different-google-user' };
  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer wrong-subject-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-message-wrong-subject', content: [{ text: 'Must reject cross-user workspace access.' }] } })
  }, wrongSubjectEnv);
  assert.equal(response.status, 401);

  const missingSubjectEnv = { ...a2aEnv, GEMINI_ENTERPRISE_OAUTH_SUBJECT: '' };
  response = await app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST',
    headers: { Authorization: 'Bearer missing-subject-config', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: 'a2a-message-no-subject-config', content: [{ text: 'Must fail closed.' }] } })
  }, missingSubjectEnv);
  assert.equal(response.status, 401);

  // Cross-adapter adversarial regression through real Hono routes, mock transport and D1.
  const sharedDb = fakeDb('professional');
  const sharedEnv = { ...a2aEnv, DB: sharedDb, X_BEARER_TOKEN: 'synthetic-x-key' };
  tokenInfo = { aud: 'gemini-oauth-client.apps.googleusercontent.com', azp: 'gemini-oauth-client.apps.googleusercontent.com',
    sub: 'google-user-123', exp: String(Math.floor(Date.now() / 1000) + 3600), scope: 'openid https://www.googleapis.com/auth/userinfo.email' };
  const chosen = CLAIM_FIXTURES.filter(f => ['direct-price', 'added-number', 'explicit-contradiction', 'compound-partial'].includes(f.id));
  const generation = chosen.map(f => '[FACT] ' + f.claim + ' {{cite:x-42}}').join('\n');
  const xExcerpt = chosen.map(f => f.excerpt).join('\n');
  let semanticCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) return Response.json(tokenInfo);
    if (url.startsWith('https://api.x.com/2/tweets/search/recent')) {
      return Response.json({ data: [{ id: '42', text: xExcerpt, author_id: 'u1' }], includes: { users: [{ id: 'u1', username: 'fixture' }] } });
    }
    if (/wikipedia\.org\/w\/api\.php/.test(url)) return Response.json({ query: { search: [] } });
    if (url.startsWith('https://news.google.com/rss/search')) return new Response('<rss></rss>');
    assert.match(url, /^https:\/\/api\.deepseek\.com\//);
    const payload = JSON.parse(String(init?.body));
    const userMessage = payload.messages.find((m: any) => m.role === 'user')?.content;
    let output = generation;
    if (typeof userMessage === 'string' && userMessage.startsWith('{')) {
      const verifier = JSON.parse(userMessage);
      const fixture = chosen.find(f => f.claim === verifier.claim);
      assert.ok(fixture, 'verifier must receive exact claim text');
      assert.equal(verifier.evidence[0].id, 'x-42');
      assert.equal(verifier.evidence[0].content, xExcerpt);
      semanticCalls++;
      output = fixtureOracle(fixture).replaceAll('fixture-source', 'x-42');
    }
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: output } }] }) + '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  const webRequest = (id: string) => app.request('/api/pca/stream', {
    method: 'POST', headers: { Authorization: 'Bearer synthetic-session', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'latest pilot performance', webSearch: true, analysisRequestId: id }),
  }, sharedEnv);
  const a2aRequest = (id: string) => app.request('/api/integrations/gemini-enterprise/a2a/v1/message:send', {
    method: 'POST', headers: { Authorization: 'Bearer google-access-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { role: 'ROLE_USER', messageId: id, content: [{ text: 'latest pilot performance' }] } }),
  }, sharedEnv);
  const eventsOf = (raw: string) => raw.split('\n\n').filter(block => block.startsWith('event: ')).map(block => {
    const [event, data] = block.split('\n');
    return { type: event.slice(7), data: JSON.parse(data.slice(6)) };
  });
  const web = await webRequest('p1-web');
  assert.equal(web.status, 200);
  const events = eventsOf(await web.text());
  assert.ok(!events.some(e => e.type === 'error'));
  const complete = events.find(e => e.type === 'complete')?.data;
  assert.ok(complete);
  const webText = events.filter(e => e.type === 'token').map(e => e.data.token).join('');
  assert.equal(webText, complete.response);
  assert.ok(events.findIndex(e => e.type === 'state') < events.findIndex(e => e.type === 'token'));
  const a2a = await a2aRequest('p1-a2a');
  assert.equal(a2a.status, 200);
  const a2aResult: any = await a2a.json();
  const a2aText = a2aResult.message.content[0].text;
  const a2aState = a2aResult.message.metadata.pcaState;
  assert.equal(webText, a2aText, 'same source and verifier output must produce identical publication');
  assert.equal(semanticCalls, 8);
  assert.doesNotMatch(webText, /\[FACT\]/);
  assert.equal((webText.match(/\[EVIDENCE\]/g) || []).length, 1);
  assert.equal((webText.match(/\[UNVERIFIED\]/g) || []).length, 3);
  assert.deepEqual(complete.pcaState.claim_evidence_matrix, a2aState.claim_evidence_matrix);
  assert.deepEqual(complete.pcaState.claim_publication_review, a2aState.claim_publication_review);
  assert.deepEqual(complete.pcaState.claim_evidence_matrix.map((c: any) => c.status), ['SUPPORTED', 'UNTESTED', 'CONTRADICTED', 'PARTIAL']);
  assert.equal(await sha256Hex(webText), complete.pcaState.published_response_sha256);
  assert.equal(a2aState.published_response_sha256, complete.pcaState.published_response_sha256);
  assert.equal(sharedDb.auditRows.length, 2);
  for (const audit of sharedDb.auditRows) {
    assert.equal(audit.status, 'ADVISORY_COMPLETED');
    assert.equal(audit.payload.published_response_sha256, await sha256Hex(webText));
    assert.equal(audit.payload.confidence.global_score, null);
  }
  assert.equal(a2aResult.message.metadata.executionAuthorized, false);

  // Real adapters fail closed when the persisted audit is unavailable.
  sharedDb.failAudit = true;
  const failedEvents = eventsOf(await (await webRequest('p1-web-failed-audit')).text());
  assert.ok(failedEvents.some(e => e.type === 'error'));
  assert.ok(!failedEvents.some(e => e.type === 'token' || e.type === 'complete' || e.type === 'state'));
  const failedA2a = await a2aRequest('p1-a2a-failed-audit');
  assert.equal(failedA2a.status, 503);
  assert.doesNotMatch(await failedA2a.text(), /\[FACT\]|DEMO-A listed price/);
  assert.equal(sharedDb.auditRows.length, 2);

  // A prohibited generated phrase must never appear in either adapter output or durable success audit.
  sharedDb.failAudit = false;
  sharedDb.policy = { allowedProviders: ['deepseek'], restrictedTopics: ['confidential-marker'], approvalRequired: false };
  let restrictedCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) return Response.json(tokenInfo);
    if (url.startsWith('https://api.x.com/2/tweets/search/recent')) return Response.json({ data: [] });
    if (/wikipedia\.org\/w\/api\.php/.test(url)) return Response.json({ query: { search: [] } });
    if (url.startsWith('https://news.google.com/rss/search')) return new Response('<rss></rss>');
    assert.match(url, /^https:\/\/api\.deepseek\.com\//);
    restrictedCalls++;
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '[INFERENCE] CONFIDENTIAL_marker' } }] }) + '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  const blockedWeb = eventsOf(await (await webRequest('p1-web-restricted-output')).text());
  assert.ok(blockedWeb.some(e => e.type === 'error' && e.data.code === 'POLICY_TOPIC_RESTRICTED'));
  assert.ok(!blockedWeb.some(e => e.type === 'token' || e.type === 'complete' || e.type === 'state'));
  assert.doesNotMatch(JSON.stringify(blockedWeb), /CONFIDENTIAL_marker/);
  const blockedA2a = await a2aRequest('p1-a2a-restricted-output');
  assert.equal(blockedA2a.status, 403);
  assert.doesNotMatch(await blockedA2a.text(), /CONFIDENTIAL_marker/);
  assert.equal(restrictedCalls, 2, 'no second provider call for prohibited output');
  assert.equal(sharedDb.auditRows.length, 2);

  // Contextual search: capture the actual search transport query, not only resolver metadata.
  sharedDb.policy = null;
  const searchUrls: URL[] = [];
  let contextualProviderCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const dest = new URL(String(input));
    if (dest.hostname === 'api.x.com' || dest.hostname.endsWith('.wikipedia.org') || dest.hostname === 'news.google.com') {
      searchUrls.push(dest);
      if (dest.hostname === 'api.x.com') return Response.json({ data: [] });
      if (dest.hostname === 'news.google.com') return new Response('<rss></rss>');
      return Response.json({ query: { search: [] } });
    }
    assert.match(dest.href, /^https:\/\/api\.deepseek\.com\//);
    contextualProviderCalls++;
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '[INFERENCE] Advisory only.' } }] }) + '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  const contextualRequest = (id: string, question: string, history: Array<{ role: string; content: string }>, webSearch = true) =>
    app.request('/api/pca/stream', {
      method: 'POST', headers: { Authorization: 'Bearer synthetic-session', 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history, webSearch, analysisRequestId: id }),
    }, sharedEnv);
  const ctxEvents = eventsOf(await (await contextualRequest('context-resolved', 'แล้วกำไรของบริษัทนี้ล่าสุดเท่าไหร่', [
    { role: 'user', content: 'Apple ผลประกอบการ private-history-fixture' },
    { role: 'assistant', content: 'Microsoft assistant-only-fixture' },
  ])).text());
  assert.ok(ctxEvents.some(e => e.type === 'complete'), 'Resolved search completes normally');
  assert.ok(searchUrls.length > 0);
  assert.ok(searchUrls.every(url => decodeURIComponent(url.search).includes('Apple')));
  assert.ok(searchUrls.every(url => !/private-history-fixture|assistant-only-fixture|Microsoft/.test(decodeURIComponent(url.search))));
  const sent = searchUrls.length;
  const called = contextualProviderCalls;
  const ctxAmbiguous = eventsOf(await (await contextualRequest('context-ambiguous', 'ราคาเท่าไหร่',
    [{ role: 'user', content: 'เปรียบเทียบ Apple และ Microsoft' }])).text());
  assert.ok(ctxAmbiguous.some(e => e.type === 'complete' && e.data.status === 'CLARIFICATION_REQUIRED'));
  assert.equal(searchUrls.length, sent, 'Ambiguity must not trigger external retrieval');
  assert.equal(contextualProviderCalls, called, 'Ambiguity must not invoke the model');
  const offEvents = eventsOf(await (await contextualRequest('context-off', 'แล้วกำไรของบริษัทนี้ล่าสุดเท่าไหร่',
    [{ role: 'user', content: 'Apple ผลประกอบการ' }], false)).text());
  assert.ok(offEvents.some(e => e.type === 'complete'));
  assert.equal(searchUrls.length, sent, 'Explicit web-off must suppress all external retrieval');
  const workEvents = eventsOf(await (await contextualRequest('context-work', 'Review this proposal',
    [{ role: 'user', content: 'Apple' }])).text());
  assert.ok(workEvents.some(e => e.type === 'complete' && e.data.status !== 'CLARIFICATION_REQUIRED'));
  assert.equal(searchUrls.length, sent, 'Do not bind editing requests to unrelated history');

  globalThis.fetch = originalFetch;

  console.log('Gemini Enterprise Worker gateway tests passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
