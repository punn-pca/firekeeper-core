import assert from 'node:assert/strict';
import type { ConversationSession } from '../src/types';
import { canRetryNewConversation, conversationDeleteMode } from '../src/utils/conversationSavePolicy';
import { resolveAuthorizedApiEndpoint } from '../src/config/authFetch';

const now = Date.parse('2026-12-22T12:00:00Z');
const empty: ConversationSession = {
  id: 'new', userId: 'fixture-owner', title: 'Fixture',
  created_at: new Date(now - 50).toISOString(), updated_at: new Date(now - 50).toISOString(), turns: [],
};
assert.equal(canRetryNewConversation(empty, 'fixture-owner', true, now), true);
assert.equal(canRetryNewConversation(empty, 'other', true, now), false);
assert.equal(canRetryNewConversation(empty, 'fixture-owner', null, now), false);
assert.equal(canRetryNewConversation(empty, 'fixture-owner', false, now), false);
assert.equal(canRetryNewConversation(undefined, 'fixture-owner', true, now), false);
assert.equal(canRetryNewConversation({ ...empty, expires_at: new Date(now + 5_000).toISOString() }, 'fixture-owner', true, now), false);
assert.equal(canRetryNewConversation({ ...empty, turns: [{ content: 'saved', role: 'user' }] }, 'fixture-owner', true, now), false);
assert.equal(canRetryNewConversation({ ...empty, created_at: new Date(now - 600_000).toISOString() }, 'fixture-owner', true, now), false);

assert.equal(conversationDeleteMode('fixture-owner', false, true), 'trash');
assert.equal(conversationDeleteMode('fixture-owner', true, true), 'permanent');
assert.equal(conversationDeleteMode('fixture-owner', false, false), 'permanent');
assert.equal(conversationDeleteMode('fixture-owner', false, null), null);
assert.equal(conversationDeleteMode('fixture-owner', false, true, true), 'local');

assert.equal(resolveAuthorizedApiEndpoint('/api/conversations?limit=2'), '/api/conversations?limit=2');
assert.throws(() => resolveAuthorizedApiEndpoint('https://example.test/api/conversations'));
assert.throws(() => resolveAuthorizedApiEndpoint('/publication'));
Object.defineProperty(globalThis, 'window', { value: { location: { protocol: 'file:', origin: 'null' } }, configurable: true });
assert.equal(resolveAuthorizedApiEndpoint('/api/conversations?limit=2'), 'https://firekeeper.site/api/conversations?limit=2');
delete (globalThis as any).window;

console.log('Chat lifecycle: bounded owned retry, explicit delete modes and relative-only authenticated API verified.');
