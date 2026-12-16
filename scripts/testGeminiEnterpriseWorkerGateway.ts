import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { geminiEnterpriseRoutes } from '../worker/routes/geminiEnterprise';
import type { WorkerAppEnv } from '../worker/types';

function fakeDb() {
  const rows = new Map<string, any>();
  const workspaces = new Map([['ws-test', { owner_id: 'owner-1' }]]);
  const db: any = {
    prepare(sql: string) {
      let values: unknown[] = [];
      return {
        bind(...args: unknown[]) { values = args; return this; },
        async first() {
          if (sql.includes('FROM workspaces')) return workspaces.get(String(values[0])) || null;
          if (sql.includes('FROM gemini_enterprise_analyses')) return rows.get(String(values[0])) || null;
          return null;
        },
        async run() {
          if (sql.includes('INSERT OR IGNORE')) {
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
          return { meta: { changes: 0 } };
        }
      };
    }
  };
  return db;
}

async function main() {
  const app = new Hono<WorkerAppEnv>();
  app.route('/', geminiEnterpriseRoutes);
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

  console.log('Gemini Enterprise Worker gateway tests passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
