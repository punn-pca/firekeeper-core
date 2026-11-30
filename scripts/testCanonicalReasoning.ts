import assert from 'node:assert/strict';
import { buildCanonicalReasoningObject } from '../src/utils/canonicalReasoning';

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

const noHypothesisRefs = buildCanonicalReasoningObject({
  hypotheses: [],
  answer: 'คำตอบทั่วไป ไม่มีการกล่าวถึงสมมติฐาน',
});
assert.equal(noHypothesisRefs.answer_alignment_status, 'NOT_APPLICABLE');
assert.equal(noHypothesisRefs.logical.extraction_status, 'NOT_ATTEMPTED');
assert.equal(noHypothesisRefs.logical.validity, 'NOT_ASSESSED');

console.log('Canonical reasoning alignment tests passed.');
