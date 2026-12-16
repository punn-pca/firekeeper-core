/**
 * Explicitly separates source retrieval, content eligibility, and claim verification.
 * This layer never verifies claims; that must be performed by a separate verifier.
 */
import type { ContentEligibilityState, RetrievalState, RetrievalVerificationState } from './types';

export interface RetrievalStateContract {
  retrievalState: RetrievalState;
  contentEligibilityState: ContentEligibilityState;
  verificationState: RetrievalVerificationState;
  retrievedAt: string | null;
  reason?: string;
}

export function createRetrievalStateContract(input: RetrievalStateContract): RetrievalStateContract {
  if (input.retrievalState === 'SUCCEEDED' || input.retrievalState === 'PARTIAL') {
    if (!input.retrievedAt) throw new Error('A successful or partial retrieval requires an actual retrieval timestamp.');
  }
  if (input.verificationState !== 'NOT_PERFORMED') {
    throw new Error('Retrieval cannot assert claim verification; use a separate verification service.');
  }
  if (input.retrievalState === 'NO_RESULTS' || input.retrievalState === 'UNAVAILABLE' || input.retrievalState === 'FAILED') {
    if (input.contentEligibilityState !== 'NOT_EVALUATED') {
      throw new Error('Content eligibility cannot be evaluated when retrieval produced no usable page.');
    }
  }
  return { ...input, retrievedAt: input.retrievedAt ?? null };
}
