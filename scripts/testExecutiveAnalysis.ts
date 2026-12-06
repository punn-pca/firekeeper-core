import assert from 'node:assert/strict';
import { classifyEvidenceValidity, isExternallyVerifiedEvidence, mapHypothesesForDecision } from '../src/utils/executiveAnalysis';

const verified = {
  id: 'ev-1',
  source: 'Official report',
  content: 'Source-backed content',
  evidence_status: 'VERIFIED' as const,
  sourceUrl: 'https://example.org/report',
  type: 'Empirical' as const,
};
const retrievedOnly = {
  id: 'ev-2',
  source: 'Search result',
  content: 'Retrieved but not verified',
  evidence_status: 'UNVERIFIED' as const,
  sourceUrl: 'https://example.org/result',
  type: 'Empirical' as const,
};

assert.equal(isExternallyVerifiedEvidence(verified), true);
assert.equal(isExternallyVerifiedEvidence({ ...verified, sourceUrl: undefined }), false);
assert.equal(classifyEvidenceValidity([]), 'UNSUPPORTED');
assert.equal(classifyEvidenceValidity([retrievedOnly]), 'UNSUPPORTED');
assert.equal(classifyEvidenceValidity([verified]), 'FULLY_VALID');
assert.equal(classifyEvidenceValidity([verified, retrievedOnly]), 'PARTIALLY_VALID');

const hypotheses = mapHypothesesForDecision([{
  id: 'H1',
  claim: 'Hypothesis one',
  prior: 0.4,
  likelihood: 0.6,
  posterior: 0.5,
  rationale: 'Illustrative rationale',
  status: 'Under_Review',
}]);
assert.equal(hypotheses.length, 1);
assert.equal(hypotheses[0].id, 'H1');
assert.equal(hypotheses[0].qualitativeBasis, 'Illustrative rationale');
assert.equal('isRecommended' in (hypotheses[0] as any), false);
console.log('Executive analysis data contract tests passed.');
