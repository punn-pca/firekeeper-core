import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { geminiEnterpriseRoutes } from '../worker/routes/geminiEnterprise';
import { geminiEnterpriseA2aRoutes } from '../worker/routes/geminiEnterpriseA2a';
import type { WorkerAppEnv } from '../worker/types';

function fakeDb() {
  const rows = new Map<string, any>();
  const workspaces = new Map([['ws-test', { owner_id: 'owner-1' }]]);
  const users = new Map([['owner-1', { id: 'owner-1', email: 'owner@example.test', display_name: 'Workspace Owner', role: 'user', plan_id: 'free' }]]);
  const requests = new Map<string, any>();
  const db: any = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) { values = args; return this; },
        async first() {
          if (sql.includes('FROM workspaces')) return workspaces.get(String(values[0])) || null;
          if (sql.includes('FROM users')) return users.get(String(values[0])) || null;
          if (sql.includes('FROM gemini_enterprise_analyses')) return rows.get(String(values[0])) || null;
          if (sql.includes('FROM account_policies')) return null;
          if (sql.includes('FROM daily_usage')) return { analysis_count: 0 };
          if (sql.includes('FROM analysis_requests')) return requests.get(String(values[0])) || null;
          if (sql.includes('FROM pca_audit_logs')) return null;
          return null;
        },
        async all() { return { results: [] }; },
        async run() {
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

  globalThis.fetch = originalFetch;

  console.log('Gemini Enterprise Worker gateway tests passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
