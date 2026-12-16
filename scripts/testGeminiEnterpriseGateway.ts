import assert from 'node:assert/strict';
import express from 'express';
import { registerGeminiEnterpriseGateway } from '../src/server/integrations/geminiEnterpriseGateway';

function fakeDb() {
  const records = new Map<string, any>();
  const doc = (id: string) => ({
    async get() { const data = records.get(id); return { exists: data !== undefined, data: () => structuredClone(data) }; }
  });
  return {
    records,
    collection() { return { doc: (id: string) => ({ ...doc(id), id }) }; },
    async runTransaction(fn: any) {
      return fn({
        async get(ref: any) { return ref.get(); },
        set(ref: any, value: any) { records.set(ref.id, structuredClone(value)); }
      });
    }
  };
}

async function main() {
  process.env.GEMINI_ENTERPRISE_SERVICE_TOKEN = 'test-gemini-secret';
  process.env.GEMINI_ENTERPRISE_OWNER_UID = 'owner-1';
  const db: any = fakeDb();
  const app = express();
  app.use(express.json());
  registerGeminiEnterpriseGateway(app, { adminDb: db, firestoreAvailable: () => true });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address: any = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  const headers = { Authorization: 'Bearer test-gemini-secret', 'Content-Type': 'application/json' };
  const payload = {
    schemaVersion: 'firekeeper.gemini-enterprise.analysis.v1',
    source: 'gemini-enterprise',
    workflowId: 'wf-demo',
    eventId: 'evt-001',
    decisionContext: { question: 'Should we invest?', context: 'A test decision', constraints: ['No production action'] },
    analysis: {
      claims: [{ claimId: 'c1', text: 'Savings may be 40%', epistemicStatus: 'UNVERIFIED', sourceUri: null, sourceExcerpt: null }],
      assumptions: ['Pilot is representative'],
      hypotheses: ['Automation may reduce cost'],
      alternatives: ['Pilot first', 'Do not invest'],
      contradictions: ['Reported savings are unsupported'],
      risks: ['Operational disruption'],
      evidenceGaps: ['No pilot data'],
      recommendedNextChecks: ['Run a controlled pilot']
    }
  };

  try {
    let response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses`, {
      method: 'POST', headers: { ...headers, Authorization: 'Bearer wrong' }, body: JSON.stringify(payload)
    });
    assert.equal(response.status, 401);

    response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses`, { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal(response.status, 202);
    const created: any = await response.json();
    assert.equal(created.status, 'RECEIVED_PENDING_GOVERNANCE');
    assert.equal(created.governanceEvaluated, false);
    assert.equal(created.executionAuthorized, false);

    response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses`, { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as any).duplicate, true);

    const spoofed = structuredClone(payload) as any;
    spoofed.approved = true;
    response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses`, { method: 'POST', headers, body: JSON.stringify(spoofed) });
    assert.equal(response.status, 400, 'caller cannot set approval fields');

    const invalid = structuredClone(payload) as any;
    invalid.analysis.claims[0].epistemicStatus = 'FACTUAL';
    response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses`, { method: 'POST', headers, body: JSON.stringify(invalid) });
    assert.equal(response.status, 400, 'unsupported epistemic labels are rejected');

    response = await fetch(`${base}/api/integrations/gemini-enterprise/analyses/${created.analysisId}`, { headers });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as any).executionAuthorized, false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  console.log('Gemini Enterprise gateway contract tests passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
