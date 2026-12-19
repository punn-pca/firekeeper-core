import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { humanDecisionRoutes, parseHumanDecision } from '../worker/routes/humanDecisions';
import { sha256Hex } from '../worker/lib/crypto';
import type { WorkerEnv } from '../worker/types';

async function main() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('migrations/0001_init.sql', 'utf8'));
  db.exec(readFileSync('migrations/0003_human_decisions.sql', 'utf8'));
  db.exec(readFileSync('migrations/0004_human_decision_actor.sql', 'utf8'));
  // Exercise actual SQL and auth middleware through Hono, with D1's small binding surface.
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
  const auditHash = 'a'.repeat(64);
  const responseHash = await sha256Hex('Published advisory output');
  for (const [token, actor, guest] of [['owner-token', 'owner', 0], ['other-token', 'other', 0], ['guest-token', 'guest', 1]] as const) {
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(await sha256Hex(token), actor, actor + '@test.invalid', actor, guest, Date.now() + 86_400_000, now);
  }
  function seed(id: string, actor: string, expires: string, hash = auditHash) {
    db.prepare(`INSERT INTO pca_audit_logs (id,user_id,execution_id,trace_id,model,governance_status,integrity_hash,prev_hash,payload_json,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, actor, id, 'trace', 'test', 'ADVISORY_COMPLETED', hash, 'GENESIS', JSON.stringify({ published_response_sha256: responseHash }), now, expires);
  }
  seed('exec-1', 'owner', future);
  seed('exec-2', 'owner', future);
  seed('exec-3', 'guest', future);
  seed('expired', 'owner', '2000-01-01T00:00:00.000Z');
  const input = { auditHash, responseHash, status: 'ACCEPTED', notes: '' };
  assert.equal(parseHumanDecision({ ...input, status: 'VERIFIED' }), null);
  assert.equal(parseHumanDecision({ ...input, status: 'REQUEST_MORE_EVIDENCE' }), null);
  assert.equal(parseHumanDecision({ ...input, notes: 'x'.repeat(2001) }), null);
  async function request(id: string, token: string, method = 'GET', body = input) {
    const path = '/api/audit/' + id + '/human-decision' + (method === 'GET' ? '?' + new URLSearchParams({ auditHash: body.auditHash, responseHash: body.responseHash }) : '');
    return humanDecisionRoutes.request(path, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }, env);
  }
  assert.equal((await request('exec-1', 'invalid')).status, 401);
  assert.equal((await request('exec-1', 'other-token')).status, 404);
  assert.equal((await request('exec-1', 'other-token', 'POST')).status, 404);
  assert.equal((await request('expired', 'owner-token', 'POST')).status, 404);
  assert.equal((await request('exec-1', 'owner-token', 'POST', { ...input, responseHash: 'b'.repeat(64) })).status, 404);
  assert.deepEqual(await (await request('exec-1', 'owner-token')).json(), { review: null });
  const forged = { ...input, actorId: 'other', actorDisplayName: 'AI', actorKind: 'GUEST' };
  const accepted = await request('exec-1', 'owner-token', 'POST', forged);
  assert.equal(accepted.status, 200);
  const saved = (await accepted.json() as any).review;
  assert.equal(saved.actorId, 'owner');
  assert.equal(saved.actorDisplayName, 'owner');
  assert.equal(saved.actorKind, 'ACCOUNT');
  // Later session profile changes cannot rewrite the original review identity.
  db.prepare("UPDATE sessions SET display_name = 'renamed' WHERE user_id = 'owner'").run();
  assert.equal((await request('exec-1', 'owner-token', 'POST')).status, 200);
  const reread = (await (await request('exec-1', 'owner-token')).json() as any).review;
  assert.equal(reread.actorDisplayName, 'owner');
  assert.equal((await request('exec-1', 'owner-token', 'POST', { ...input, status: 'REJECTED', notes: 'Risk' })).status, 409);
  assert.equal((await (await request('exec-1', 'owner-token')).json() as any).review.status, 'ACCEPTED');
  assert.equal((await request('exec-2', 'owner-token', 'POST', { ...input, status: 'REQUEST_MORE_EVIDENCE', notes: 'Source?' })).status, 200);
  const guestResponse = await request('exec-3', 'guest-token', 'POST', { ...input, status: 'REJECTED', notes: 'Insufficient evidence' });
  assert.equal(guestResponse.status, 200);
  const guestReview = (await guestResponse.json() as any).review;
  assert.equal(guestReview.actorId, 'guest');
  assert.equal(guestReview.actorKind, 'GUEST');
  assert.equal(guestReview.actorDisplayName, null);
  assert.equal((db.prepare('SELECT governance_status FROM pca_audit_logs WHERE id = ?').get('exec-1') as any).governance_status, 'ADVISORY_COMPLETED');
  db.prepare('DELETE FROM pca_audit_logs WHERE id = ?').run('exec-1');
  assert.equal(db.prepare('SELECT * FROM human_decisions WHERE audit_id = ?').get('exec-1'), undefined);
  db.close();
  console.log('Human decision gate: ownership, expiry, exact hash, three outcomes, immutability and cascade passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
