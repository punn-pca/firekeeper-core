import assert from 'node:assert/strict';
import express from 'express';
import { registerN8nGovernanceGateway } from '../src/server/integrations/n8nGateway';

type RecordMap = Map<string, any>;

function createFakeDb() {
  const records: RecordMap = new Map();
  const doc = (id: string) => ({
    async set(value: any) { records.set(id, structuredClone(value)); },
    async get() {
      const value = records.get(id);
      return { exists: value !== undefined, id, data: () => structuredClone(value) };
    }
  });
  return {
    records,
    collection() { return { doc }; },
    async runTransaction(fn: any) {
      return fn({
        async get(ref: any) { return ref.get(); },
        update(ref: any, patch: any) {
          const current = records.get(ref.__id);
          records.set(ref.__id, { ...current, ...structuredClone(patch) });
        }
      });
    }
  };
}

async function main() {
  process.env.N8N_SERVICE_TOKEN = 'test-service-secret';
  process.env.N8N_ALLOWED_APPROVER_UIDS = 'reviewer-1';
  const db: any = createFakeDb();

  // Decorate refs so the transaction fake can identify records.
  db.collection = () => ({
    doc(id: string) {
      const ref: any = {
        __id: id,
        async set(value: any) { db.records.set(id, structuredClone(value)); },
        async get() {
          const value = db.records.get(id);
          return { exists: value !== undefined, id, data: () => structuredClone(value) };
        }
      };
      return ref;
    }
  });

  const app = express();
  app.use(express.json());
  const requireAuth: any = (req: any, res: any, next: any) => {
    const uid = String(req.headers['x-test-user'] || '');
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    req.userId = uid;
    next();
  };
  registerN8nGovernanceGateway(app, {
    adminDb: db,
    firestoreAvailable: () => true,
    requireAuth
  });

  // Bind only to loopback; this is an in-process integration test and does not
  // need to expose its ephemeral port on external network interfaces.
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address: any = server.address();
  const base = `http://127.0.0.1:${address.port}`;

  try {
    let response = await fetch(`${base}/api/integrations/n8n/health`, {
      headers: { Authorization: 'Bearer wrong' }
    });
    assert.equal(response.status, 401, 'wrong service token must be rejected');

    response = await fetch(`${base}/api/integrations/n8n/decisions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-service-secret',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        workflowId: 'wf-1',
        eventId: 'evt-1',
        summary: 'Human review required',
        confidence: 0.99,
        risk: 'high',
        // Caller-controlled approver identities must never grant approval rights.
        allowedApproverUids: ['intruder']
      })
    });
    assert.equal(response.status, 201);
    const created: any = await response.json();
    assert.equal(created.status, 'PENDING');
    assert.equal(created.executionAuthorized, false);
    assert.equal(created.approvalRequired, true);
    const decisionId = created.decisionId;
    assert.deepEqual(db.records.get(decisionId).allowedApproverUids, ['reviewer-1']);

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/authorize-execution`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-service-secret' }
    });
    assert.equal(response.status, 409, 'pending decision must not execute');
    assert.equal((await response.json() as any).error, 'HUMAN_APPROVAL_REQUIRED');

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'intruder' }
    });
    assert.equal(response.status, 403, 'unlisted human must not approve');

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'intruder' }
    });
    assert.equal(response.status, 403, 'caller-supplied approver must not approve');

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'reviewer-1' }
    });
    assert.equal(response.status, 200);
    const approved: any = await response.json();
    assert.equal(approved.status, 'APPROVED');
    assert.equal(approved.executionAuthorized, true);

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/authorize-execution`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-service-secret' }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json() as any).executionAuthorized, true);

    response = await fetch(`${base}/api/integrations/n8n/decisions/${decisionId}/reject`, {
      method: 'POST',
      headers: { 'x-test-user': 'reviewer-1' }
    });
    assert.equal(response.status, 409, 'reviewed decision must be immutable');

    // A legacy pending record must not let its stored approver snapshot grant
    // rights to someone who is absent from the current server allowlist.
    db.records.set('legacy-pending', {
      id: 'legacy-pending',
      status: 'PENDING',
      allowedApproverUids: ['legacy-approver'],
      executionAuthorized: false
    });
    response = await fetch(`${base}/api/integrations/n8n/decisions/legacy-pending/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'legacy-approver' }
    });
    assert.equal(response.status, 403, 'legacy stored allowlist cannot override current server policy');
    assert.equal(db.records.get('legacy-pending').status, 'PENDING', 'unauthorized legacy record remains unapproved');

    // A change to the server allowlist takes effect immediately for already
    // pending records, even if the prior reviewer remains on the stored snapshot.
    db.records.set('revoked-pending', {
      id: 'revoked-pending',
      status: 'PENDING',
      allowedApproverUids: ['reviewer-1'],
      executionAuthorized: false
    });
    process.env.N8N_ALLOWED_APPROVER_UIDS = 'reviewer-2';
    response = await fetch(`${base}/api/integrations/n8n/decisions/revoked-pending/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'reviewer-1' }
    });
    assert.equal(response.status, 403, 'revoked reviewer cannot approve a previously pending record');
    assert.equal(db.records.get('revoked-pending').status, 'PENDING');
    process.env.N8N_ALLOWED_APPROVER_UIDS = 'reviewer-1';

    delete process.env.N8N_ALLOWED_APPROVER_UIDS;
    response = await fetch(`${base}/api/integrations/n8n/decisions`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-service-secret',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ workflowId: 'wf-2', eventId: 'evt-2', summary: 'No configured approvers', allowedApproverUids: ['intruder'] })
    });
    assert.equal(response.status, 503, 'request body cannot substitute for missing server-side approver configuration');
    assert.equal((await response.json() as any).error, 'N8N_APPROVERS_NOT_CONFIGURED');

    db.records.set('unconfigured-pending', {
      id: 'unconfigured-pending',
      status: 'PENDING',
      allowedApproverUids: ['reviewer-1'],
      executionAuthorized: false
    });
    response = await fetch(`${base}/api/integrations/n8n/decisions/unconfigured-pending/approve`, {
      method: 'POST',
      headers: { 'x-test-user': 'reviewer-1' }
    });
    assert.equal(response.status, 503, 'approval fails closed when current server approvers are not configured');
    assert.equal((await response.json() as any).error, 'N8N_APPROVERS_NOT_CONFIGURED');
    assert.equal(db.records.get('unconfigured-pending').status, 'PENDING');

    console.log('n8n governance gateway boundary tests passed');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
