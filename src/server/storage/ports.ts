/**
 * Domain-level persistence contracts for the Cloudflare migration.
 *
 * These interfaces intentionally describe FIREKEEPER use-cases, not Firestore's
 * collection/query API. Implementations must preserve ownership checks,
 * atomicity, idempotency, and audit invariants documented in
 * docs/CLOUDFLARE_WORKERS_MIGRATION.md.
 *
 * This file is a contract foundation only. Existing Firestore call sites are
 * not switched to these ports until an adapter and parity tests exist.
 */

export type StorageTimestamp = string | Date;
export type StorageRecord = Record<string, unknown>;

export interface ConversationRecord extends StorageRecord {
  id: string;
  userId: string;
  updated_at?: string;
  expiresAt?: StorageTimestamp;
}

export interface ConversationSaveResult {
  conversation: ConversationRecord;
  reassigned: boolean;
}

export interface ConversationStore {
  getOwned(userId: string, conversationId: string): Promise<{
    authorized: boolean;
    exists: boolean;
    conversation?: ConversationRecord;
  }>;
  saveOwned(userId: string, conversation: ConversationRecord, expiresAt: Date): Promise<ConversationSaveResult>;
  deleteOwned(userId: string, conversationId: string): Promise<void>;
}

export interface MemoryStore {
  deleteOwned(userId: string, memoryId: string): Promise<boolean>;
}

export interface DocumentResourceChunk extends StorageRecord {
  id: string;
  documentId: string;
  ownerId: string;
  chunkIndex: number;
  content: string;
}

export interface DocumentResourceSummary extends StorageRecord {
  id: string;
  filename: string;
  mimeType: string;
  kind: string;
  authorityScore: number;
  chunkCount: number;
  createdAt: string;
}

export interface DocumentResourceStore {
  save(ownerId: string, input: {
    filename: string;
    mimeType: string;
    kind?: unknown;
    authorityScore?: number;
    chunks: Array<{ content: string; locator: string; chunkIndex: number }>;
  }): Promise<DocumentResourceSummary>;
  list(ownerId: string): Promise<DocumentResourceSummary[]>;
  delete(ownerId: string, documentId: string): Promise<void>;
  retrieve(ownerId: string, query: string, maxResults?: number): Promise<DocumentResourceChunk[]>;
}

export interface AccountEntitlement {
  userId: string;
  planId: string;
  billingStatus?: string;
  billingPastDue?: boolean;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}

export interface AccountStore {
  getAccount(userId: string): Promise<StorageRecord | null>;
  updateAccount(userId: string, patch: StorageRecord): Promise<void>;
  getEntitlement(userId: string): Promise<AccountEntitlement | null>;
}

export interface BillingEventStore {
  /** Apply only if the event is newer and idempotency key has not been applied. */
  applyIfNewer(userId: string, eventId: string, eventCreatedAt: number, patch: StorageRecord): Promise<boolean>;
}

export interface GovernanceStore {
  getPolicy(userId: string): Promise<StorageRecord | null>;
  getWorkspace(workspaceId: string): Promise<StorageRecord | null>;
  getApproval(approvalId: string): Promise<StorageRecord | null>;
  transitionApproval(approvalId: string, expectedState: string, nextState: string, actorId: string): Promise<boolean>;
}

export interface AuditStore {
  append(record: StorageRecord): Promise<void>;
  getById(id: string): Promise<StorageRecord | null>;
  listForUser(userId: string, limit: number): Promise<StorageRecord[]>;
}

export interface UsageStore {
  reserveAnalysis(userId: string, requestId: string, units: number): Promise<boolean>;
  completeAnalysis(userId: string, requestId: string, result: StorageRecord): Promise<boolean>;
  failAnalysis(userId: string, requestId: string, reason: string): Promise<boolean>;
  incrementDailyCounter(date: string, counter: string, amount: number): Promise<void>;
}

export interface RateLimitStore {
  consume(key: string, now: number, windowMs: number, maxRequests: number): Promise<{
    allowed: boolean;
    remaining: number;
    resetAt: number;
  }>;
}

export interface IdentityProvider {
  verifyAccessToken(token: string): Promise<{
    subject: string;
    email?: string;
    displayName?: string;
    provider: string;
  }>;
}

export interface SessionStore {
  create(userId: string, sessionId: string, expiresAt: Date): Promise<void>;
  get(sessionId: string): Promise<{ userId: string; expiresAt: Date } | null>;
  revoke(sessionId: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}

export interface FirekeeperStoragePorts {
  conversations: ConversationStore;
  memories: MemoryStore;
  documents: DocumentResourceStore;
  accounts: AccountStore;
  billing: BillingEventStore;
  governance: GovernanceStore;
  audit: AuditStore;
  usage: UsageStore;
  rateLimits: RateLimitStore;
  sessions: SessionStore;
}
