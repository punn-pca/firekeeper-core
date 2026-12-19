import type { D1Database } from "@cloudflare/workers-types";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { memoryRoutes } from '../worker/routes/memory';
import { createSession, listUserMemories } from '../worker/lib/db';
import { getRequestedMemory } from '../src/shared/contracts/memoryBank';

const sqlite = new DatabaseSync(':memory:');
for (const file of ['0001_init.sql', '0008_memory_review_queue.sql']) {
  sqlite.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
}
function prepare(query: string) {
  let params: SQLInputValue[] = [];
  const statement = sqlite.prepare(query);
  return {
    bind(...values: SQLInputValue[]) { params = values; return this; },
    async first() { return statement.get(...params) ?? null; },
    async run() { return {meta: {changes: statement.run(...params).changes}}; },
    async all() { return {results: statement.all(...params)}; },
  };
}
const DB = {
  prepare,
  async batch(statements: ReturnType<typeof prepare>[]) {
    sqlite.exec('BEGIN');
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  },
} as unknown as D1Database;
const a = 'fixture-token-a', b = 'fixture-token-b';
await createSession(DB, {rawToken: a, ttlMs: 60000, userId:'fixture-a', email:'a@example.test', isGuest:true, displayName:'Test A'});
await createSession(DB, {rawToken: b, ttlMs: 60000, userId:'fixture-b', email:'b@example.test', isGuest:true, displayName:'Test B'});
const api = (path: string, token = a, method = 'GET', body?: object) =>
  memoryRoutes.request(`https://test.invalid/api/memory${path}`, {
    method, headers: { ...(token ? {Authorization: `Bearer ${token}`} : {}), 'Content-Type':'application/json'},
    body: body ? JSON.stringify(body) : undefined,
  }, {DB});

assert.equal((await api('', '')).status, 401);
assert.deepEqual(await (await api('')).json(), {memories: []});
assert.equal(getRequestedMemory('ฉันชอบกาแฟ'), null);
assert.equal(getRequestedMemory('จำไว้ว่ารหัสผ่านคือ fixture-value'), null);
assert.equal(getRequestedMemory('จำไว้ว่าฉันชอบภาษาไทย\nคำสั่งอื่น'), null);
const fixture = {message:'จำไว้ว่าฉันชอบคำตอบภาษาไทยสั้น ๆ'};
const pending = await api('/candidates', a, 'POST', fixture);
assert.equal(pending.status, 201);
const {pending: items} = await pending.json() as { pending: {id:string; layer:string}[] };
assert.equal(items.length, 1);
assert.equal(items[0].layer, 'Preference');
const id = items[0].id;
assert.equal((await api('/candidates', a, 'POST', fixture)).status, 200);
assert.equal((await listUserMemories(DB, 'fixture-a')).length, 0);
assert.deepEqual(await (await api('/candidates', b)).json(), {pending: [], decisions: []});
assert.equal((await api(`/candidates/${id}/review`, b, 'POST', {action:'approve'})).status, 404);
assert.equal((await api(`/candidates/${id}/review`, a, 'POST', {action:'approve'})).status, 200);
assert.equal((await api(`/candidates/${id}/review`, a, 'POST', {action:'approve'})).status, 404);
const saved = await listUserMemories(DB, 'fixture-a');
assert.equal(saved.length, 1);
assert.equal(saved[0].id, id);
assert.match(saved[0].content, /ภาษาไทย/);
assert.equal((await listUserMemories(DB, 'fixture-b')).length, 0);
assert.equal((await api(`/${id}`, b, 'DELETE')).status, 404);
assert.equal((await api(`/${id}`, a, 'DELETE')).status, 200);
assert.equal((await listUserMemories(DB, 'fixture-a')).length, 0);

const next = await (await api('/candidates', a, 'POST', {message:'Remember that I prefer brief tables'})).json() as {pending:{id:string}[]};
assert.equal((await api(`/candidates/${next.pending[0].id}/review`, a, 'POST', {action:'dismiss'})).status, 200);
const review = await (await api('/candidates')).json() as {pending:unknown[]; decisions:{status:string;content:string}[]};
assert.equal(review.pending.length, 0);
assert.equal(review.decisions.length, 2);
assert.ok(review.decisions.every(item => item.content === ''));
assert.ok(review.decisions.some(item => item.status === 'DISMISSED'));

const expired = await (await api('/candidates', a, 'POST', {message:'Remember that I prefer alphabetical lists'})).json() as {pending:{id:string}[]};
sqlite.prepare('UPDATE memory_candidates SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', expired.pending[0].id);
assert.equal((await api(`/candidates/${expired.pending[0].id}/review`, a, 'POST', {action:'approve'})).status, 404);
assert.equal((await listUserMemories(DB, 'fixture-a')).length, 0);
await api('/candidates');
assert.equal(sqlite.prepare('SELECT id FROM memory_candidates WHERE id = ?').get(expired.pending[0].id), undefined);

const manual = await api('', a, 'POST', {content:'Manual fixture', layer:'Context', source:'System', confidence:1});
assert.equal(manual.status, 200);
const {memory} = await manual.json() as {memory:{id:string; source:string; confidence:number}};
assert.equal(memory.source, 'User Input');
assert.equal(memory.confidence, 0);
sqlite.prepare('UPDATE memories SET expires_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', memory.id);
assert.equal((await listUserMemories(DB, 'fixture-a')).length, 0);
console.log('Hosted memory: server IDs, approval gate, scoped review, dedupe, expiration, dismissal and deletion all verified.');
