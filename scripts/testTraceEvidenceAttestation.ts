import assert from 'node:assert/strict';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const trace = buildRealDecisionExecutionTrace({
  userInput: 'ช่วยตรวจสอบเอกสารแนบ',
  assistantOutput: 'ยังไม่มีหลักฐานที่ยืนยันข้อกล่าวอ้าง',
  startTimeIso: '2026-11-30T07:00:00.000Z',
  endTimeIso: '2026-11-30T07:00:05.000Z',
  pcaState: {
    llm_model: 'test-model',
    llm_provider: 'test-provider',
    start_time: '2026-11-30T07:00:00.000Z',
    end_time: '2026-11-30T07:00:05.000Z',
    execution_time_ms: 5000,
    trace: [],
    evidence_explorer: [],
    hypotheses: [],
    hypotheses_v2: [],
    sources_used: [],
    memories: [],
    confidence: 'UNKNOWN',
    attachment_metadata: {
      request_attachment_count: 1,
      parsed_chunk_count: 3,
      admitted_chunk_count: 0,
      rejected_chunk_count: 3,
    },
    document_retrieval_metadata: {
      explicitly_requested: false,
      retrieved_chunk_count: 0,
      admitted_chunk_count: 0,
      rejected_chunk_count: 0,
    },
    evidence_assessment_metadata: {
      admitted_count: 0,
      rejected_count: 3,
      verified_count: 0,
      status: 'ALL_REJECTED',
      rejected_items: [{
        id: 'ev-attachment-chunk-1',
        source: 'unrelated.txt',
        locator: 'unrelated.txt (Chunk 1)',
        reason: 'No sufficient lexical overlap.',
        matched_terms: 0,
        query_terms: 5,
      }],
    },
  } as any,
});

assert.equal(trace.steps[0].input_payload.attachments_count, 1);
assert.equal(trace.steps[0].input_payload.parsed_attachment_chunks, 3);
assert.equal(trace.steps[0].input_payload.admitted_attachment_chunks, 0);
assert.equal(trace.steps[0].input_payload.rejected_attachment_chunks, 3);

assert.equal(trace.steps[1].input_payload.persistent_documents_requested, false);
assert.equal(trace.steps[1].input_payload.persistent_document_chunks_retrieved, 0);
assert.equal(trace.steps[1].output_payload.episodic_isolation_status, 'NOT_ASSESSED');
assert.equal(trace.steps[1].output_payload.cross_topic_risk, 'NOT_ASSESSED');
assert.equal(
  trace.steps[1].data.items.find((item: any) => item.label === 'Episodic Isolation')?.value,
  'NOT_ASSESSED (no independent runtime attestation)',
);
assert.ok(!JSON.stringify(trace.steps[1]).includes('VERIFIED (Zero Contamination)'));

assert.equal(trace.steps[5].input_payload.admitted_count, 0);
assert.equal(trace.steps[5].input_payload.rejected_count, 3);
assert.equal(trace.steps[5].input_payload.assessment_status, 'ALL_REJECTED');
assert.ok(trace.steps[5].summary.includes('Rejected: 3'));
assert.equal(trace.steps[5].status_badge, 'NO_ADMISSIBLE_EVIDENCE');
assert.equal(trace.steps[5].data.rejected_evidence.length, 1);
assert.equal(trace.steps[5].data.rejected_evidence[0].source, 'unrelated.txt');

console.log('Trace evidence and context attestation tests passed.');
