/** A reference to one recorded chat turn, not a formal Decision Object. */
export const WORKSPACE_TURN_REVIEW_SCHEMA = 'FIRE_KEEPER_WORKSPACE_TURN_REVIEW_V1' as const;
export type WorkspaceTurnReviewRef = {
  schema: typeof WORKSPACE_TURN_REVIEW_SCHEMA;
  conversationId: string;
  executionId: string;
  auditHash: string;
  responseHash: string;
  questionHash: string;
};
const hash = /^[a-f0-9]{64}$/;
const id = /^[a-zA-Z0-9_-]{1,128}$/;
export function parseWorkspaceTurnReview(value: unknown): WorkspaceTurnReviewRef | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v.schema !== WORKSPACE_TURN_REVIEW_SCHEMA || typeof v.conversationId !== 'string' || !id.test(v.conversationId)
    || typeof v.executionId !== 'string' || !id.test(v.executionId)
    || typeof v.auditHash !== 'string' || !hash.test(v.auditHash)
    || typeof v.responseHash !== 'string' || !hash.test(v.responseHash)
    || typeof v.questionHash !== 'string' || !hash.test(v.questionHash)) return null;
  return { schema: WORKSPACE_TURN_REVIEW_SCHEMA, conversationId: v.conversationId, executionId: v.executionId,
    auditHash: v.auditHash, responseHash: v.responseHash, questionHash: v.questionHash };
}
