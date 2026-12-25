import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selectOwnedConversationId } from '../src/utils/conversationSelection';
import { sanitizeConversationForFirestore } from '../src/utils/auditSanitizer';

const newest = { id: 'newest', userId: 'owner' };
const older = { id: 'older', userId: 'owner' };
const foreign = { id: 'foreign', userId: 'another-account' };
const cache = [newest, older, foreign];
assert.equal(selectOwnedConversationId(cache, 'owner', 'older'), 'older');
assert.equal(selectOwnedConversationId(cache, 'owner', 'older', 'newest'), 'older');
assert.equal(selectOwnedConversationId(cache, 'owner', 'removed', 'older'), 'older');
assert.equal(selectOwnedConversationId(cache, 'owner', 'foreign'), 'newest');
assert.equal(selectOwnedConversationId([foreign], 'owner', 'foreign'), null);
assert.equal(selectOwnedConversationId([newest, { id: 'guest-old', userId: 'guest' }], null, 'guest-old'), 'guest-old');
const frontend = readFileSync(new URL('../src/context/ConversationContext.tsx', import.meta.url), 'utf8');
assert.match(frontend, /selectOwnedConversationId\(orderedCache, nextUid, storedConversationId\)/);
assert.match(frontend, /selectOwnedConversationId\(finalSessions, nextUid, prevId, storedConversationId\)/);
console.log('Account hydration restores the same chat after a refresh and never selects a different account’s chat.');

const references = {
  execution_id: 'decision-fixture',
  integrity_hash: 'a'.repeat(64),
  published_response_sha256: 'b'.repeat(64),
};
const response = { role: 'assistant', content: '[INFERENCE] ขอข้อมูลเพิ่ม', pcaState: { ...references, secretKey: 'fixture-only' } };
const stored = JSON.parse(JSON.stringify(sanitizeConversationForFirestore({ turns: [response] }))).turns[0];
for (const [name, val] of Object.entries(references)) assert.equal(stored.pcaState[name], val);
assert.equal(stored.content, response.content);
assert.equal(stored.pcaState.secretKey, undefined);
const legacy = sanitizeConversationForFirestore({ turns: [{ ...response, pcaState: { ...references, integrity_hash: undefined } }] }).turns[0];
assert.equal(legacy.pcaState.execution_id, undefined);
console.log('Stored chat keeps the review references but never creates an incomplete reference or persists sensitive keys.');
