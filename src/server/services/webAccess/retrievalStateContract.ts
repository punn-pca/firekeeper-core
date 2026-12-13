/**
 * Retrieval and verification are separate dimensions.
 * A successful fetch only means content was retrieved; it does not verify claims.
 */
import type { RetrievalState, VerificationState } from './types';

export interface RetrievalStateContract {
  retrievalState: RetrievalState;
  verificationState: VerificationState;
  retrievedAt: string | null;
  reason?: string;
}

export function createRetrievalStateContract(input: {
  retrievalState: RetrievalState;
  verificationState: VerificationState;
  retrievedAt?: string | null;
  reason?: string;
}): RetrievalStateContract {
  return {
    retrievalState: input.retrievalState,
    verificationState: input.verificationState,
    retrievedAt: input.retrievedAt ?? null,
    ...(input.reason ? { reason: input.reason } : {}),
  };
}
