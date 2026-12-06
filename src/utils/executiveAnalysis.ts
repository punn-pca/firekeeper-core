import type { EvidenceItem, HypothesisV2 } from '../types';
import type { DecisionObject } from '../shared/contracts/decision';

export function isExternallyVerifiedEvidence(item: Partial<EvidenceItem>): boolean {
  return item.evidence_status === 'VERIFIED'
    && Boolean(item.source?.trim())
    && Boolean(item.content?.trim())
    && Boolean(item.sourceUrl || item.url || item.locator);
}

export function classifyEvidenceValidity(
  items: Array<Partial<EvidenceItem>> | null | undefined,
): 'FULLY_VALID' | 'PARTIALLY_VALID' | 'UNSUPPORTED' {
  if (!Array.isArray(items) || items.length === 0) return 'UNSUPPORTED';
  const verifiedCount = items.filter(isExternallyVerifiedEvidence).length;
  if (verifiedCount === 0) return 'UNSUPPORTED';
  return verifiedCount === items.length ? 'FULLY_VALID' : 'PARTIALLY_VALID';
}

export function mapHypothesesForDecision(
  hypotheses: HypothesisV2[] | null | undefined,
): NonNullable<DecisionObject['hypotheses']> {
  if (!Array.isArray(hypotheses)) return [];
  return hypotheses.map((hypothesis) => ({
    id: hypothesis.id,
    claim: hypothesis.claim,
    prior: hypothesis.prior,
    likelihood: hypothesis.likelihood,
    posterior: hypothesis.posterior,
    qualitativeBasis: hypothesis.rationale,
  }));
}
