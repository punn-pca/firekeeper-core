import assert from 'node:assert/strict';
import { createFirestoreMigrationAdapter } from '../src/server/storage/firestoreAdapter';

// Small Firestore transaction fake: writes are committed only after callback success.
const records = new Map<string, any>();
const ref = (id: string) => ({ id, get: async () => ({
  exists: records.has(id),
  data: () => records.get(id),
}) });
const db = {
  collection: (name: string) => ({
    doc: (id: string) => ({ ...ref(id), collectionName: name }),
  }),
  runTransaction: async (callback: (tx: any) => Promise<any>) => {
    const writes: Array<() => void> = [];
    const tx = {
      get: async (documentRef: any) => ({
        exists: records.has(documentRef.id),
        data: () => records.get(documentRef.id),
      }),
      create: (documentRef: any, value: any) => writes.push(() => {
        assert.equal(records.has(documentRef.id), false);
        records.set(documentRef.id, value);
      }),
      set: (documentRef: any, value: any) => writes.push(() => records.set(documentRef.id, value)),
      delete: (documentRef: any) => writes.push(() => records.delete(documentRef.id)),
    };
    const result = await callback(tx);
    writes.forEach((write) => write());
    return result;
  },
};

const storage = createFirestoreMigrationAdapter(db);
const expiresAt = new Date(Date.now() + 60_000);
await storage.conversations.saveOwned('alice', {
  id: 'conversation-1',
  userId: 'spoofed',
  title: 'private',
}, expiresAt);
assert.equal(records.get('conversation-1').userId, 'alice');
assert.equal((await storage.conversations.getOwned('bob', 'conversation-1')).authorized, false);
assert.equal((await storage.conversations.getOwned('alice', 'conversation-1')).exists, true);
await assert.rejects(
  storage.conversations.deleteOwned('bob', 'conversation-1'),
  (error: any) => error.code === 'CONVERSATION_FORBIDDEN',
);
assert.equal(records.has('conversation-1'), true);
await storage.conversations.deleteOwned('alice', 'conversation-1');
assert.equal(records.has('conversation-1'), false);

records.set('memory-1', { userId: 'alice', value: 'secret' });
records.set('memory-2', { userId: 'bob', value: 'other' });
assert.equal(await storage.memories.deleteOwned('alice', 'memory-2'), false);
assert.equal(records.has('memory-2'), true);
assert.equal(await storage.memories.deleteOwned('alice', 'memory-1'), true);
assert.equal(records.has('memory-1'), false);

console.log('Firestore storage adapter ownership contract tests passed.');
