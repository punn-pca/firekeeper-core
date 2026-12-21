import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import {
  createEmptyOwnedConversation, getActiveOwnedConversation, listOwnedTrash, purgeOwnedConversation,
  restoreOwnedConversation, sweepConversationTrash, trashOwnedConversation, updateOwnedConversation,
} from '../worker/lib/conversationLifecycle';
import { conversationRoutes } from '../worker/routes/conversations';
import { sha256Hex } from '../worker/lib/crypto';
import { listUserConversations } from '../worker/lib/db';

const sqlite = new DatabaseSync(':memory:');
for (const migration of ['0001_init', '0013_conversation_trash']) {
  sqlite.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), 'utf8'));
}
function adapt(sqlite: DatabaseSync): D1Database {
return {
  prepare(sql: string) {
    let values: SQLInputValue[] = [];
    const stmt = sqlite.prepare(sql);
    const q = {
      bind(...args: SQLInputValue[]) { values = args; return q; },
      async first() { return stmt.get(...values) ?? null; },
      async all() { return { results: stmt.all(...values) }; },
      async run() { return { meta: { changes: stmt.run(...values).changes } }; },
    };
    return q;
  },
} as unknown as D1Database;
}
const db = adapt(sqlite);
const objects = new Map<string, string>();
let countReads = 0;
let failR2Delete = false;
let whileWriting: null | (() => Promise<void>) = null;
const r2 = {
  async get(key: string) {
    countReads++;
    return objects.has(key) ? { text: async () => objects.get(key) } : null;
  },
  async put(key: string, value: string) {
    objects.set(key, value);
    if (whileWriting) await whileWriting();
  },
  async delete(key: string) {
    if (failR2Delete) throw new Error('synthetic R2 outage');
    objects.delete(key);
  },
} as unknown as R2Bucket;

const absolute = (offset: number) => new Date(Date.now() + offset).toISOString();
const create = (id: string, expiresAt: string | null = absolute(24 * 3600_000)) =>
  createEmptyOwnedConversation(db, 'alice', id, 'Synthetic title', absolute(0), expiresAt);
const day = 24 * 3600_000;
const id = 'owned';
const originalExpiry = absolute(day);
assert.ok(await create(id, originalExpiry));
const baseline = await getActiveOwnedConversation(db, r2, 'alice', id);
assert.ok(baseline);
const revised = await updateOwnedConversation(db, r2, baseline.row, {
  ...baseline.conversation, turns: [{ id: 'synthetic-turn', content: 'x'.repeat(410_000) }],
}, originalExpiry);
assert.ok(revised);
assert.equal(objects.size, 1);
assert.equal(await getActiveOwnedConversation(db, r2, 'bob', id), null);
assert.equal(countReads, 0, 'non-owner must not fetch offloaded content');
assert.equal(await trashOwnedConversation(db, 'bob', id), null);
assert.equal(await purgeOwnedConversation(db, r2, 'bob', id), 'NOT_FOUND');
const item = await trashOwnedConversation(db, 'alice', id);
assert.equal(item?.recoverUntil, originalExpiry);
assert.deepEqual(Object.keys((await listOwnedTrash(db, 'alice'))[0]).sort(), ['id', 'recoverUntil', 'title']);
assert.deepEqual(await listOwnedTrash(db, 'bob'), []);
assert.equal((await listUserConversations(db, r2, 'alice', true)).length, 0);
assert.equal(await getActiveOwnedConversation(db, r2, 'alice', id), null);
assert.equal(await create(id), null, 'stale create cannot open or replace trashed chat');
assert.equal(await updateOwnedConversation(db, r2, baseline.row, baseline.conversation, originalExpiry), null);
assert.equal(await restoreOwnedConversation(db, r2, 'bob', id), null);
const restored = await restoreOwnedConversation(db, r2, 'alice', id);
assert.equal(restored?.expires_at, originalExpiry);
assert.equal(restored?.turns[0].id, 'synthetic-turn');
assert.equal((await listOwnedTrash(db, 'alice')).length, 0);
const sameId = await getActiveOwnedConversation(db, r2, 'alice', id);
assert.ok(sameId);
assert.equal(sameId.row.trash_generation, 2);
assert.equal(await updateOwnedConversation(db, r2, baseline.row, baseline.conversation, originalExpiry), null);

failR2Delete = true;
assert.equal(await purgeOwnedConversation(db, r2, 'alice', id), 'CLEANUP_PENDING');
assert.equal(await create(id), null, 'fresh-looking replay of prior create is fenced');
assert.equal(await getActiveOwnedConversation(db, r2, 'alice', id), null);
assert.equal(objects.size, 1);
failR2Delete = false;
await sweepConversationTrash(db, r2);
assert.equal(objects.size, 0);
assert.equal(sqlite.prepare('SELECT count(*) AS n FROM conversation_r2_cleanup').get()?.n, 0);

assert.ok(await create('long-retention', absolute(60 * day)));
const long = await trashOwnedConversation(db, 'alice', 'long-retention');
assert.ok(long && Date.parse(long.recoverUntil) <= Date.now() + 30 * day);
assert.ok(await create('expiring'));
await trashOwnedConversation(db, 'alice', 'expiring');
sqlite.prepare('UPDATE conversations SET trash_expires_at = ? WHERE id = ?').run(absolute(-1), 'expiring');
assert.equal(await restoreOwnedConversation(db, r2, 'alice', 'expiring'), null);
assert.ok(!(await listOwnedTrash(db, 'alice')).some(item => item.id === 'expiring'));
await create('legacy-expired', absolute(-day));
await sweepConversationTrash(db, r2);
assert.equal(sqlite.prepare('SELECT id FROM conversations WHERE id = ?').get('expiring'), undefined);
assert.equal((await getActiveOwnedConversation(db, r2, 'alice', 'legacy-expired')), null);
assert.ok(sqlite.prepare('SELECT id FROM conversations WHERE id = ?').get('legacy-expired'), 'no historical sweep');
assert.equal(await createEmptyOwnedConversation(db, 'alice', 'stale', 'Synthetic', absolute(-day), originalExpiry), null);

assert.ok(await create('race'));
const race = await getActiveOwnedConversation(db, r2, 'alice', 'race');
assert.ok(race);
whileWriting = async () => {
  assert.equal(await purgeOwnedConversation(db, r2, 'alice', 'race'), 'CLEANUP_PENDING');
};
assert.equal(await updateOwnedConversation(db, r2, race.row, {
  ...race.conversation, turns: [{ content: 'x'.repeat(410_000) }],
}, originalExpiry), null);
whileWriting = null;
assert.equal(objects.size, 0, 'in-flight upload not adopted after permanent deletion');
assert.equal(await create('race'), null);
console.log('Conversation trash: owner scope, recovery window, unchanged TTL, stale writes, synthetic R2 retries and cleanup passed.');

const oldDb = new DatabaseSync(':memory:');
oldDb.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
const oldToken = 'synthetic-old-schema-owner-token';
oldDb.prepare(`INSERT INTO sessions (token_hash,user_id,email,is_guest,expires_at,created_at)
  VALUES (?, 'classic-owner', 'old-schema-fixture@example.test', 0, ?, ?)`)
  .run(await sha256Hex(oldToken), Date.now() + day, absolute(0));
const oldEnv = { DB: adapt(oldDb), CONVERSATION_TRASH_ENABLED: 'false' };
const oldCall = (path: string, method = 'GET', body?: unknown) => conversationRoutes.request(
  'http://example.test' + path,
  {
    method, headers: { authorization: `Bearer ${oldToken}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, oldEnv,
);
const oldBase = '/api/conversations';
const oldId = oldBase + '/legacy-chat';
assert.equal((await oldCall(oldBase)).status, 200, 'legacy list does not need migration 0013');
assert.equal((await oldCall(oldBase, 'POST', { id: 'legacy-chat', turns: [{ content: 'synthetic existing contract' }] })).status, 200);
assert.equal((await oldCall(oldId)).status, 200);
assert.equal((await oldCall(oldId, 'PATCH', { title: 'renamed synthetic old chat' })).status, 200);
assert.equal((await (await oldCall(oldId)).json()).conversation.title, 'renamed synthetic old chat');
assert.equal((await oldCall(oldBase + '/trash')).status, 404);
assert.equal((await oldCall(oldId + '/trash', 'POST')).status, 404);
assert.equal((await oldCall(oldId + '/restore', 'POST')).status, 404);
assert.equal((await oldCall(oldId, 'DELETE')).status, 200);
assert.equal((await oldCall(oldId)).status, 404);
console.log('Flag off: unchanged list/create/get/update/delete on pre-0013 schema passed.');

const ownerToken = 'synthetic-new-schema-owner-token';
sqlite.prepare(`INSERT INTO sessions (token_hash,user_id,email,is_guest,expires_at,created_at)
  VALUES (?, 'alice', 'new-schema-fixture@example.test', 0, ?, ?)`)
  .run(await sha256Hex(ownerToken), Date.now() + day, absolute(0));
const appEnv = { DB: db, BUCKET: r2, CONVERSATION_TRASH_ENABLED: 'true' };
const appCall = (path: string, method = 'GET', body?: unknown) => conversationRoutes.request(
  'http://example.test' + path,
  {
    method, headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, appEnv,
);
const apiId = 'session-' + crypto.randomUUID();
const apiChat = oldBase + '/' + apiId;
const empty = { id: apiId, created_at: absolute(0), turns: [] };
assert.equal((await (await appCall(oldBase)).json()).trashEnabled, true);
assert.equal((await appCall(oldBase, 'POST', { ...empty, turns: [{ content: 'must not import' }] })).status, 400);
assert.equal((await appCall(oldBase, 'POST', empty)).status, 200);
assert.equal((await appCall(apiChat, 'PATCH', { appendTurns: [{ id: 'api-turn', content: 'fixture' }] })).status, 200);
const apiBeforeTrash = (await (await appCall(apiChat)).json()).conversation;
assert.equal((await appCall(apiChat + '/trash', 'POST')).status, 200);
assert.equal((await appCall(apiChat)).status, 404);
assert.equal((await appCall(apiChat + '/export')).status, 404);
assert.equal((await appCall(apiChat, 'PATCH', { title: 'late' })).status, 404);
assert.ok((await (await appCall(oldBase + '/trash')).json()).items.some(item => item.id === apiId));
assert.equal((await appCall(apiChat + '/restore', 'POST')).status, 200);
assert.deepEqual((await (await appCall(apiChat)).json()).conversation, apiBeforeTrash);
assert.equal((await appCall(apiChat, 'DELETE')).status, 200);
assert.equal((await appCall(oldBase, 'POST', empty)).status, 409);
console.log('Flag on: fresh empty create, reject transcript POST, move/restore/purge and stale HTTP retries passed.');
