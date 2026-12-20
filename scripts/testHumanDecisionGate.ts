import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { humanDecisionRoutes, parseHumanDecision, resolveHumanDecisionFollowup, parseOutcome } from '../worker/routes/humanDecisions';
import { sha256Hex } from '../worker/lib/crypto';
import type { WorkerEnv } from '../worker/types';

async function main() {
  const db = new DatabaseSync(':memory:');
  for (const migration of ['0001_init', '0003_human_decisions', '0004_human_decision_actor', '0005_human_decision_integrity', '0006_human_decision_versions', '0007_human_decision_outcomes']) {
    db.exec(readFileSync('migrations/' + migration + '.sql', 'utf8'));
  }
  const adapter = {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      return { bind(...args: Array<string | number | null>) {
        return { first: async () => stmt.get(...args) ?? null, all: async () => ({ results: stmt.all(...args) }), run: async () => { stmt.run(...args); return { success: true }; } };
      } };
    },
  };
  const env = { DB: adapter } as unknown as WorkerEnv;
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const publishedResponse = 'Option A: defer deployment. Option B: proceed after validation.';
  const responseHash = await sha256Hex(publishedResponse);
  const hashes: Record<string, string> = {};
  for (const [token, actor, guest] of [['owner-token', 'owner', 0], ['other-token', 'other', 0], ['guest-token', 'guest', 1]] as const) {
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(await sha256Hex(token), actor, actor + '@test.invalid', actor, guest, Date.now() + 86_400_000, now);
  }
  async function seed(id: string, actor: string, expires: string, approvalRequired = false, metadata = {}) {
    const payload = JSON.stringify({ published_response_sha256: responseHash, human_agency_audit: { approval_required: approvalRequired }, ...metadata });
    const hash = await sha256Hex(`GENESIS|${id}|${actor}|${now}|${payload}`);
    hashes[id] = hash;
    db.prepare(`INSERT INTO pca_audit_logs (id,user_id,execution_id,trace_id,model,governance_status,integrity_hash,prev_hash,payload_json,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, actor, id, 'trace', 'test', 'ADVISORY_COMPLETED', hash, 'GENESIS', payload, now, expires);
  }
  await seed('exec-1', 'owner', future);
  await seed('exec-2', 'owner', future);
  await seed('exec-3', 'guest', future);
  await seed('formal', 'owner', future, true);
  await seed('current-policy', 'owner', future);
  await seed('expired', 'owner', '2000-01-01T00:00:00.000Z');
  await seed('tamper', 'owner', future);
  await seed('legacy', 'owner', future);
  await seed('conditional', 'owner', future);
  const input = { responseHash, status: 'ACCEPTED', notes: '', expectedVersion: 0, expectedDecisionHash: null, selectedOption: 'Option A: defer deployment.', publishedResponse };
  const example = { ...input, auditHash: hashes['exec-1'] };
  assert.equal(parseHumanDecision({ ...example, status: 'VERIFIED' }), null);
  assert.equal(parseHumanDecision({ ...example, status: 'REQUEST_MORE_EVIDENCE' }), null);
  assert.equal(parseHumanDecision({ ...example, notes: 'x'.repeat(2001) }), null);
  assert.equal(parseHumanDecision({ ...example, selectedOption: 'Invented option' }), null);
  assert.equal(parseHumanDecision({ ...example, selectedOption: '' }), null);
  assert.equal(parseHumanDecision({ ...example, status: 'CONDITIONAL', notes: 'Reason', conditions: '' }), null);
  async function request(id: string, token: string, method = 'GET', overrides: Record<string, unknown> = {}) {
    const body = { ...input, auditHash: hashes[id], ...overrides };
    const path = '/api/audit/' + id + '/human-decision' + (method === 'GET' ? '?' + new URLSearchParams({ auditHash: String(body.auditHash), responseHash: String(body.responseHash) }) : '');
    return humanDecisionRoutes.request(path, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }, env);
  }
  assert.equal((await request('exec-1', 'invalid')).status, 401);
  assert.equal((await request('exec-1', 'other-token')).status, 404);
  assert.equal((await request('exec-1', 'other-token', 'POST')).status, 404);
  assert.equal((await request('expired', 'owner-token', 'POST')).status, 404);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { responseHash: 'b'.repeat(64) })).status, 404);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { publishedResponse: publishedResponse + ' modified' })).status, 409);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { selectedOption: 'Invented option' })).status, 400);
  assert.equal((await request('exec-3', 'guest-token', 'POST')).status, 403);
  assert.equal((await request('formal', 'owner-token', 'POST')).status, 403);
  db.prepare('INSERT INTO account_policies VALUES (?, ?, ?)').run('owner', JSON.stringify({ approvalRequired: true }), now);
  assert.equal((await request('current-policy', 'owner-token', 'POST')).status, 403);
  // A corrupt persisted policy must never turn an approval into a personal acceptance.
  db.prepare('UPDATE account_policies SET policy_json = ? WHERE user_id = ?').run('{', 'owner');
  assert.equal((await request('current-policy', 'owner-token', 'POST')).status, 503);
  const unavailable = await (await request('current-policy', 'owner-token')).json() as any;
  assert.equal(unavailable.permission.canAccept, false);
  assert.equal(unavailable.permission.reason, 'POLICY_STORAGE_UNAVAILABLE');
  db.prepare('DELETE FROM account_policies WHERE user_id = ?').run('owner');
  const traceFixture = {
    trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
    trace: [{ stage: 'model_reasoning', status: 'COMPLETED', start_time_ms: 1000, end_time_ms: 1200, duration_ms: 200, output: { notForDisplay: 'test' } }],
    publication_sources: [{ id: 'S-1', source: 'Public source', sourceUrl: 'https://example.org/doc', content: 'Recorded excerpt' }],
    claim_evidence_matrix: [{ claim_id: 'C-1', claim_text: 'Recorded claim', evidence_links: [{ evidence_id: 'S-1' }] }],
    question: 'Not part of the public projection',
  };
  await seed('trace', 'owner', future, false, traceFixture);
  await seed('trace-expired', 'owner', '2000-01-01T00:00:00.000Z', false, traceFixture);
  function traceRequest(id: string, token: string, response = responseHash) {
    const query = new URLSearchParams({ auditHash: hashes[id], responseHash: response });
    return humanDecisionRoutes.request('/api/audit/' + id + '/turn-trace?' + query, { headers: { authorization: 'Bearer ' + token } }, env);
  }
  const recordedTrace = await traceRequest('trace', 'owner-token');
  assert.equal(recordedTrace.status, 200);
  assert.equal(recordedTrace.headers.get('cache-control'), 'private, no-store');
  const traceBody = await recordedTrace.json() as any;
  assert.deepEqual(traceBody.publication_sources, traceFixture.publication_sources);
  assert.deepEqual(traceBody.claim_evidence_matrix, traceFixture.claim_evidence_matrix);
  assert.equal(traceBody.trace[0].duration_ms, 200);
  assert.deepEqual(traceBody.trace[0].output, {});
  assert.ok(!('question' in traceBody), 'Do not expose the rest of the audit payload');
  assert.equal((await traceRequest('trace', 'other-token')).status, 404);
  assert.equal((await traceRequest('trace-expired', 'owner-token')).status, 404);
  assert.equal((await traceRequest('trace', 'owner-token', 'c'.repeat(64))).status, 404);
  assert.equal((await traceRequest('legacy', 'owner-token')).status, 404);
  const pending = await (await request('exec-1', 'owner-token')).json() as any;
  assert.equal(pending.review, null);
  assert.equal(pending.permission.canAccept, true);
  const accepted = await request('exec-1', 'owner-token', 'POST', { actorId: 'other', actorDisplayName: 'AI', actorKind: 'GUEST', authorityScope: 'WORKSPACE_ADMIN', decisionHash: 'fake' });
  assert.equal(accepted.status, 200);
  const receipt = await accepted.json() as any;
  assert.equal(receipt.integrity, 'MATCH');
  const saved = receipt.review;
  assert.equal(saved.actorId, 'owner');
  assert.equal(saved.actorDisplayName, 'owner');
  assert.equal(saved.actorKind, 'ACCOUNT');
  assert.equal(saved.authorityScope, 'ACCOUNT_OWNER');
  assert.equal(saved.selectedOption, input.selectedOption);
  assert.match(saved.decisionHash, /^[a-f0-9]{64}$/);
  db.prepare("UPDATE sessions SET display_name = 'renamed' WHERE user_id = 'owner'").run();
  assert.equal((await request('exec-1', 'owner-token', 'POST')).status, 200);
  const reread = await (await request('exec-1', 'owner-token')).json() as any;
  assert.equal(reread.review.actorDisplayName, 'owner');
  assert.equal(reread.review.decisionHash, saved.decisionHash);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { selectedOption: 'Option B: proceed after validation.' })).status, 409);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { status: 'REJECTED', notes: 'Risk' })).status, 409);
  assert.equal((await request('conditional', 'owner-token', 'POST', { status: 'REVOKED', notes: 'Invalid first revocation' })).status, 400);
  const conditionalResponse = await request('conditional', 'owner-token', 'POST', { status: 'CONDITIONAL', notes: 'Risk', conditions: 'Obtain written approval' });
  assert.equal(conditionalResponse.status, 200);
  const conditional = (await conditionalResponse.json() as any).review;
  assert.equal(conditional.status, 'CONDITIONAL');
  assert.equal(conditional.conditions, 'Obtain written approval');
  assert.equal(conditional.version, 1);
  const revoke = { status: 'REVOKED', notes: 'Condition not met', expectedVersion: 1, expectedDecisionHash: conditional.decisionHash };
  const revokedResponse = await request('conditional', 'owner-token', 'POST', revoke);
  assert.equal(revokedResponse.status, 200);
  const revoked = await revokedResponse.json() as any;
  assert.equal(revoked.review.version, 2);
  assert.equal(revoked.review.previousDecisionHash, conditional.decisionHash);
  assert.equal(revoked.history[0].status, 'CONDITIONAL');
  assert.equal(revoked.history[1].status, 'REVOKED');
  assert.equal((await request('conditional', 'owner-token', 'POST', revoke)).status, 200);
  assert.equal((await request('conditional', 'owner-token', 'POST', { ...revoke, notes: 'Stale edit' })).status, 409);
  const followResponse = await request('exec-2', 'owner-token', 'POST', { status: 'REQUEST_MORE_EVIDENCE', notes: 'Source?' });
  assert.equal(followResponse.status, 200);
  const follow = (await followResponse.json() as any).review;
  const ref = { executionId: 'exec-2', auditHash: hashes['exec-2'], responseHash, decisionHash: follow.decisionHash, version: follow.version };
  assert.equal((await resolveHumanDecisionFollowup(env.DB, 'owner', ref))?.decision_hash, follow.decisionHash);
  assert.equal(await resolveHumanDecisionFollowup(env.DB, 'other', ref), null);
  assert.equal(await resolveHumanDecisionFollowup(env.DB, 'owner', { ...ref, decisionHash: 'f'.repeat(64) }), null);
  const revised = await request('exec-2', 'owner-token', 'POST', { status: 'REJECTED', notes: 'Supersede request', expectedVersion: follow.version, expectedDecisionHash: follow.decisionHash });
  assert.equal(revised.status, 200);
  assert.equal(await resolveHumanDecisionFollowup(env.DB, 'owner', ref), null);
  const guestResponse = await request('exec-3', 'guest-token', 'POST', { status: 'REJECTED', notes: 'Insufficient evidence' });
  assert.equal(guestResponse.status, 200);
  const guestReview = (await guestResponse.json() as any).review;
  assert.equal(guestReview.actorId, 'guest');
  assert.equal(guestReview.actorKind, 'GUEST');
  assert.equal(guestReview.actorDisplayName, null);
  assert.equal(guestReview.authorityScope, 'GUEST_SESSION');
  const guestAfterRefresh = await (await request('exec-3', 'guest-token')).json() as any;
  assert.equal(guestAfterRefresh.review.decisionHash, guestReview.decisionHash);
  assert.equal(guestAfterRefresh.review.status, 'REJECTED');
  assert.equal(guestAfterRefresh.permission.reason, 'ACCOUNT_REQUIRED');
  assert.equal((db.prepare("SELECT governance_status FROM pca_audit_logs WHERE id = 'exec-1'").get() as any).governance_status, 'ADVISORY_COMPLETED');
  // Dashboard reports own retained decisions only; outcomes remain self-reported.
  const dashboard = async (token: string, offset = '0') => humanDecisionRoutes.request('/api/human-decisions?offset='+offset, { headers: { authorization: 'Bearer '+token } }, env);
  assert.equal((await dashboard('invalid')).status, 401);
  assert.equal((await dashboard('owner-token','-1')).status, 400);
  const ownerPage = await (await dashboard('owner-token')).json() as any;
  assert.ok(ownerPage.records.some((r:any)=>r.executionId==='exec-1'));
  assert.ok(!ownerPage.records.some((r:any)=>r.executionId==='exec-3'||r.executionId==='expired'));
  assert.deepEqual((await (await dashboard('other-token')).json() as any).records, []);
  // The receipt does not copy source text, even when a matching audit exists.
  await seed('source-one', 'owner', future, false, { ...traceFixture,
    question: 'Archived question for turn one',
    web_evidence: [{ content: 'fixture raw web input' }],
    human_decision_followup: { execution_id: 'original-parent', decision_hash: 'private-reference', version: 1 },
  });
  await seed('source-two', 'owner', future, false, { question: 'Distinct question for turn two' });
  assert.equal((await request('source-one', 'owner-token', 'POST')).status, 200);
  assert.equal((await request('source-two', 'owner-token', 'POST')).status, 200);
  const privateList = await dashboard('owner-token');
  assert.equal(privateList.headers.get('cache-control'), 'private, no-store');
  const listData = await privateList.json() as any;
  const listed = listData.records.find((r: any) => r.executionId === 'source-one');
  assert.equal(listed.auditHash, hashes['source-one']);
  assert.equal(listed.responseHash, responseHash);
  for (const key of ['question','followup','trace','publication_sources','claim_evidence_matrix','context']) assert.ok(!(key in listed), key);
  async function sourceRequest(id: string, token: string, ref = hashes[id], response = responseHash) {
    return humanDecisionRoutes.request('/api/audit/'+id+'/human-decision/source?'+new URLSearchParams({auditHash:ref,responseHash:response}),
      { headers: { authorization: 'Bearer '+token } }, env);
  }
  assert.equal((await sourceRequest('source-one','invalid')).status,401);
  assert.equal((await sourceRequest('source-one','other-token')).status,404);
  assert.equal((await sourceRequest('source-one','owner-token',hashes['source-two'])).status,404);
  assert.equal((await sourceRequest('source-one','owner-token',hashes['source-one'],'b'.repeat(64))).status,404);
  assert.equal((await sourceRequest('trace','owner-token')).status,404, 'A source without a decision is not a decision source');
  const writesBeforeSourceReads = db.prepare('SELECT total_changes() AS count').get()?.count;
  const source = await sourceRequest('source-one','owner-token');
  assert.equal(source.status,200);
  assert.equal(source.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await source.json(),{
    sourceCount:1, claimCount:1,
    trace:[{stage:'model_reasoning',status:'COMPLETED',durationMs:200}],
  });
  assert.deepEqual(await (await sourceRequest('source-two','owner-token')).json(),{
    sourceCount:null, claimCount:null, trace:null,
  });
  assert.equal(db.prepare('SELECT total_changes() AS count').get()?.count, writesBeforeSourceReads);
  db.prepare("UPDATE pca_audit_logs SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = 'source-one'").run();
  assert.equal((await sourceRequest('source-one','owner-token')).status,404);
  assert.equal((await sourceRequest('source-two','owner-token')).status,200);
  const outcomeInput = { id:'outcome-test-00000001',auditHash:hashes['conditional'],responseHash,
    decisionVersion:1, decisionHash:conditional.decisionHash,status:'MIXED',notes:'Observed result',observedOn:'2026-12-18' };
  const postOutcome = (token: string, overrides:Record<string,unknown>={}) => humanDecisionRoutes.request('/api/audit/conditional/human-decision/outcomes',{
    method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    body:JSON.stringify({...outcomeInput,...overrides})
  },env);
  assert.equal(parseOutcome({...outcomeInput,observedOn:'2026-02-30'}),null);
  assert.equal((await postOutcome('other-token')).status,404);
  assert.equal((await postOutcome('guest-token')).status,401);
  assert.equal((await postOutcome('owner-token',{decisionVersion:2,decisionHash:revoked.review.decisionHash})).status,400);
  const outcomeRes=await postOutcome('owner-token',{actorId:'other',source:'VERIFIED'});
  assert.equal(outcomeRes.status,200);
  const outcomeData=await outcomeRes.json() as any;
  assert.equal(outcomeData.report.actorId,'owner');
  assert.equal(outcomeData.report.source,'USER_REPORTED');
  assert.equal(outcomeData.report.decisionVersion,1);
  assert.equal(outcomeData.outcomeIntegrity,'MATCH');
  assert.equal((await postOutcome('owner-token')).status,200);
  assert.equal((await postOutcome('owner-token',{notes:'Change prior report'})).status,409);
  const afterOutcome = await (await dashboard('owner-token')).json() as any;
  const tracked=afterOutcome.records.find((r:any)=>r.executionId==='conditional');
  assert.equal(tracked.history[tracked.history.length-1].status,'REVOKED');
  assert.equal(tracked.outcomes.length,1);
  assert.throws(()=>db.prepare("UPDATE human_decision_outcomes SET notes='tamper'").run(),/immutable/);
  assert.throws(()=>db.prepare("DELETE FROM human_decision_outcomes").run(),/retention/);
  db.exec('DROP TRIGGER human_decision_outcomes_no_update');
  db.prepare("UPDATE human_decision_outcomes SET notes='tampered'").run();
  const corrupt=await (await dashboard('owner-token')).json() as any;
  assert.equal(corrupt.records.find((r:any)=>r.executionId==='conditional').outcomeIntegrity,'MISMATCH');
  assert.deepEqual(corrupt.records.find((r:any)=>r.executionId==='conditional').outcomes,[]);
  assert.throws(() => db.prepare("UPDATE human_decisions SET notes = 'tampered' WHERE audit_id = 'exec-1'").run(), /immutable/);
  assert.throws(() => db.prepare("DELETE FROM human_decisions WHERE audit_id = 'conditional' AND version = 2").run(), /retain all versions/);
  db.prepare("DELETE FROM pca_audit_logs WHERE id='conditional'").run();
  assert.equal(db.prepare("SELECT * FROM human_decision_outcomes WHERE audit_id='conditional'").get(),undefined);
  // Simulate corruption/mutation outside the app write path.
  db.exec('DROP TRIGGER human_decisions_no_update');
  db.prepare("UPDATE human_decisions SET notes = 'tampered' WHERE audit_id = 'exec-1'").run();
  assert.equal((await request('exec-1', 'owner-token')).status, 409);
  assert.equal((await sourceRequest('exec-1','owner-token')).status,409);
  db.prepare("UPDATE pca_audit_logs SET payload_json = json_set(payload_json, '$.extra', 'tampered') WHERE id = 'tamper'").run();
  assert.equal((await request('tamper', 'owner-token', 'POST')).status, 409);
  db.prepare("INSERT INTO human_decisions (audit_id,version,actor_id,status,notes,created_at,response_hash,hash_version) VALUES ('legacy',1,'owner','ACCEPTED','',?,?,1)").run(now,responseHash);
  assert.equal((await (await request('legacy','owner-token')).json() as any).integrity, 'NOT_RECORDED');
  assert.equal((await sourceRequest('legacy','owner-token')).status,404, 'Do not reconstruct source for an unverified legacy receipt');
  db.prepare("DELETE FROM pca_audit_logs WHERE id = 'exec-1'").run();
  assert.equal(db.prepare("SELECT * FROM human_decisions WHERE audit_id = 'exec-1'").get(), undefined);
  db.close();
  console.log('Human decision gate: exact option, policy, integrity, conditional approval, revocation, append-only versions, stale conflict, follow-up linkage, and private source-on-demand passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
