import assert from 'node:assert/strict';
import { inspectGovernanceInput } from '../src/server/services/governanceInputInspection';

const inspected = inspectGovernanceInput(
  '[FACT] A claim. [INFERENCE] A deduction. [UNKNOWN] A gap. [QUARANTINE] An unverified claim.',
  true,
);

assert.equal(inspected.scope, 'TEXT_MARKER_INSPECTION_ONLY');
assert.equal(inspected.status, 'NOT_VERIFIED');
assert.deepEqual(inspected.markers, {
  fact: 1,
  inference: 1,
  unknown: 1,
  quarantine: 1,
});
assert.deepEqual(inspected.checks, {
  evidenceSourceVerification: 'NOT_PERFORMED',
  claimEvidenceLinkage: 'NOT_PERFORMED',
  executionTraceIntegrity: 'NOT_PERFORMED',
  isoIec42001Assessment: 'NOT_ASSESSED',
  nistAiRmfAssessment: 'NOT_ASSESSED',
  probabilityCalibration: 'NOT_ASSESSED',
});
assert.equal('overallScore' in inspected, false);
assert.equal('calibratedConfidence' in inspected, false);

const withoutTrace = inspectGovernanceInput('Plain text', false);
assert.equal(withoutTrace.checks.executionTraceIntegrity, 'NOT_PROVIDED');
assert.equal(withoutTrace.wordCount, 2);

console.log('Governance marker inspection boundary tests passed.');
