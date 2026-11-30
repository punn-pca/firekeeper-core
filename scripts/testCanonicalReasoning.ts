import assert from 'node:assert/strict';
import { buildCanonicalReasoningObject } from '../src/utils/canonicalReasoning';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const aligned = buildCanonicalReasoningObject({
  hypotheses: [{ claim: 'H1 claim' }, { claim: 'H2 claim' }, { claim: 'H3 claim' }],
  evidence: [{ id: 'E1', source: 'test', evidence_status: 'UNVERIFIED' }],
  answer: 'วิเคราะห์ H1, H2 และ H3',
  logicalExtraction: { status: 'EXTRACTED', premises: [{}], inference_steps: [{}] },
  logicalValidation: { validity: 'VALID', soundness: 'UNDETERMINED' },
});
assert.equal(aligned.hypotheses.length, 3);
assert.deepEqual(aligned.answer_hypothesis_refs, ['H-001', 'H-002', 'H-003']);
assert.equal(aligned.answer_alignment_status, 'MATCHED');
assert.equal(aligned.logical.validity, 'VALID');
assert.equal(aligned.evidence[0].evidence_status, 'UNVERIFIED');

const mismatch = buildCanonicalReasoningObject({
  hypotheses: [{ claim: 'Only H1 exists' }],
  answer: 'เปรียบเทียบ H1, H2 และ H3',
});
assert.equal(mismatch.answer_alignment_status, 'MISMATCH');
assert.deepEqual(mismatch.unresolved_answer_hypothesis_refs, ['H-002', 'H-003']);
const mismatchTrace = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบ H1, H2 และ H3',
  assistantOutput: 'เปรียบเทียบ H1, H2 และ H3',
  pcaState: {
    canonical_reasoning: mismatch,
    hypotheses_v2: [{ claim: 'Only H1 exists', evidenceIds: [] }],
    evidence_explorer: [],
    logical_argument_extraction: { status: 'NOT_ATTEMPTED', premises: [], inference_steps: [] },
    runtime_validation: { isValid: false, repairApplied: true, repairAttempts: 1, violations: ['still invalid'] },
    evidence_availability: 'PROCESS_FAILED',
    evidence_verification_state: 'UNVERIFIED',
  } as any,
});
assert.equal(mismatchTrace.summary_metrics.generated_hypotheses, 1);
assert.equal(mismatchTrace.summary_metrics.evidence_acquisition_status, 'PROCESS_FAILED');
assert.equal(mismatchTrace.summary_metrics.evidence_verification_state, 'UNVERIFIED');
assert.equal(mismatchTrace.steps[10].output_payload.answer_alignment_status, 'MISMATCH');
assert.deepEqual(mismatchTrace.steps[10].output_payload.unresolved_answer_hypothesis_refs, ['H-002', 'H-003']);
assert.equal(mismatchTrace.steps[10].output_payload.runtime_validation_status, 'REVIEW_REQUIRED');
assert.equal(mismatchTrace.steps[10].output_payload.deterministic_repair_applied, true);
assert.equal(mismatchTrace.steps[10].output_payload.deterministic_repair_attempts, 1);

const noHypothesisRefs = buildCanonicalReasoningObject({
  hypotheses: [],
  answer: 'คำตอบทั่วไป ไม่มีการกล่าวถึงสมมติฐาน',
});
assert.equal(noHypothesisRefs.answer_alignment_status, 'NOT_APPLICABLE');
assert.equal(noHypothesisRefs.logical.extraction_status, 'NOT_ATTEMPTED');
assert.equal(noHypothesisRefs.logical.validity, 'NOT_ASSESSED');

console.log('Canonical reasoning alignment tests passed.');
