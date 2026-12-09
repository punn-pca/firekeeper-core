import {
  ConversationRecord,
  ConversationSaveResult,
  ConversationStore,
  FirekeeperStoragePorts,
  MemoryStore,
} from './ports';
import {
  readConversationOwnership,
  saveOwnedConversation,
  deleteOwnedConversation,
} from '../services/conversationPersistence';
import { deleteOwnedMemory } from '../services/memoryPersistence';

/**
 * Compatibility adapter for the existing Firestore persistence services.
 *
 * This deliberately delegates to the already-tested transaction helpers:
 * ownership checks and writes remain in the same Firestore transaction.
 * It is not a Worker/D1 adapter and is not wired into production call sites.
 */
export class FirestoreConversationStore implements ConversationStore {
  constructor(private readonly db: any) {}

  async getOwned(userId: string, conversationId: string) {
    return readConversationOwnership(this.db, userId, conversationId);
  }

  async saveOwned(
    userId: string,
    conversation: ConversationRecord,
    expiresAt: Date,
  ): Promise<ConversationSaveResult> {
    return saveOwnedConversation(this.db, userId, conversation, expiresAt);
  }

  async deleteOwned(userId: string, conversationId: string): Promise<void> {
    return deleteOwnedConversation(this.db, userId, conversationId);
  }
}

export class FirestoreMemoryStore implements MemoryStore {
  constructor(private readonly db: any) {}

  async deleteOwned(userId: string, memoryId: string): Promise<boolean> {
    return deleteOwnedMemory(this.db, userId, memoryId);
  }
}

/** Partial adapter while migration domains are implemented incrementally. */
export type FirestoreMigrationAdapter = Pick<
  FirekeeperStoragePorts,
  'conversations' | 'memories'
>;

export function createFirestoreMigrationAdapter(db: any): FirestoreMigrationAdapter {
  return {
    conversations: new FirestoreConversationStore(db),
    memories: new FirestoreMemoryStore(db),
  };
}
