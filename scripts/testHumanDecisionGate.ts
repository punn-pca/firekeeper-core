import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { humanDecisionRoutes, parseHumanDecision } from '../worker/routes/humanDecisions';
import { sha256Hex } from '../worker/lib/crypto';
import type { WorkerEnv } from '../worker/types';

async function main() {
  const db = new DatabaseSync(':memory:');
  for (const migration of ['0001_init', '0003_human_decisions', '0004_human_decision_actor', '0005_human_decision_integrity']) {
    db.exec(readFileSync('migrations/' + migration + '.sql', 'utf8'));
  }
  const adapter = {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      return { bind(...args: Array<string | number | null>) {
        return { first: async () => stmt.get(...args) ?? null, run: async () => { stmt.run(...args); return { success: true }; } };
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
  async function seed(id: string, actor: string, expires: string, approvalRequired = false) {
    const payload = JSON.stringify({ published_response_sha256: responseHash, human_agency_audit: { approval_required: approvalRequired } });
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
  const input = { responseHash, status: 'ACCEPTED', notes: '', selectedOption: 'Option A: defer deployment.', publishedResponse };
  const example = { ...input, auditHash: hashes['exec-1'] };
  assert.equal(parseHumanDecision({ ...example, status: 'VERIFIED' }), null);
  assert.equal(parseHumanDecision({ ...example, status: 'REQUEST_MORE_EVIDENCE' }), null);
  assert.equal(parseHumanDecision({ ...example, notes: 'x'.repeat(2001) }), null);
  assert.equal(parseHumanDecision({ ...example, selectedOption: 'Invented option' }), null);
  assert.equal(parseHumanDecision({ ...example, selectedOption: '' }), null);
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
  db.prepare('DELETE FROM account_policies WHERE user_id = ?').run('owner');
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
  assert.equal((await request('exec-2', 'owner-token', 'POST', { status: 'REQUEST_MORE_EVIDENCE', notes: 'Source?' })).status, 200);
  const guestResponse = await request('exec-3', 'guest-token', 'POST', { status: 'REJECTED', notes: 'Insufficient evidence' });
  assert.equal(guestResponse.status, 200);
  const guestReview = (await guestResponse.json() as any).review;
  assert.equal(guestReview.actorId, 'guest');
  assert.equal(guestReview.actorKind, 'GUEST');
  assert.equal(guestReview.actorDisplayName, null);
  assert.equal(guestReview.authorityScope, 'GUEST_SESSION');
  assert.equal((db.prepare("SELECT governance_status FROM pca_audit_logs WHERE id = 'exec-1'").get() as any).governance_status, 'ADVISORY_COMPLETED');
  assert.throws(() => db.prepare("UPDATE human_decisions SET notes = 'tampered' WHERE audit_id = 'exec-1'").run(), /immutable/);
  // Simulate corruption/mutation outside the app write path.
  db.exec('DROP TRIGGER human_decisions_no_update');
  db.prepare("UPDATE human_decisions SET notes = 'tampered' WHERE audit_id = 'exec-1'").run();
  assert.equal((await request('exec-1', 'owner-token')).status, 409);
  db.prepare("UPDATE pca_audit_logs SET payload_json = json_set(payload_json, '$.extra', 'tampered') WHERE id = 'tamper'").run();
  assert.equal((await request('tamper', 'owner-token', 'POST')).status, 409);
  db.prepare("INSERT INTO human_decisions (audit_id,actor_id,status,notes,created_at,response_hash) VALUES ('legacy','owner','ACCEPTED','',?,?)").run(now,responseHash);
  assert.equal((await (await request('legacy','owner-token')).json() as any).integrity, 'NOT_RECORDED');
  db.prepare("DELETE FROM pca_audit_logs WHERE id = 'exec-1'").run();
  assert.equal(db.prepare("SELECT * FROM human_decisions WHERE audit_id = 'exec-1'").get(), undefined);
  db.close();
  console.log('Human decision gate: exact option, identity/scope, policy, audit hash, decision hash, immutability and retention passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
