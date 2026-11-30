import assert from 'node:assert/strict';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const orphanAttachment = {
  id: 'ev-attachment-chunk-1',
  source: 'WMS-contract.pdf',
  locator: 'Chunk 1, page 2',
  content: 'Contract clause unrelated to this request.',
  evidence_status: 'UNVERIFIED',
  provenance: 'WMS-contract.pdf',
};

const trace = buildRealDecisionExecutionTrace({
  userInput: 'ช่วยแนะนำการซื้อ AI วิเคราะห์ลูกค้า',
  assistantOutput: 'ควรประเมิน use case และความเสี่ยงก่อนเลือกซื้อ',
  startTimeIso: '2026-11-30T07:00:00.000Z',
  endTimeIso: '2026-11-30T07:00:10.000Z',
  pcaState: {
    attachments: [],
    evidence_explorer: [orphanAttachment],
    memories: [],
    hypotheses_v2: [],
    trace: [],
  } as any,
});

const stage1 = trace.steps[0];
const stage2 = trace.steps[1];
const stage5 = trace.steps[4];
const stage7 = trace.steps[6];
const stage11 = trace.steps[10];

assert.equal(stage1.input_payload.attachments_count, 0);
assert.equal(trace.summary_metrics.attachment_count_mismatch, true,
  'Attachment evidence without request attachment metadata must be flagged.');
assert.equal(trace.integrity_report.process_integrity, 'FAILED',
  'Attachment lineage mismatch must fail process integrity.');
assert(trace.integrity_report.warnings.some((warning) => warning.includes('attachment-derived chunks')),
  'The trace must explain the attachment provenance mismatch.');

const isolation = stage2.data.items.find((item: any) => item.label === 'Episodic Isolation');
assert(!String(isolation?.value).includes('VERIFIED'),
  'The trace must not claim zero contamination without an isolation audit.');
assert.equal(stage2.data.items.find((item: any) => item.label === 'Working Memory State')?.value,
  'NOT_REPORTED_BY_RUNTIME');

assert.equal(stage5.output_payload.answer_argument_audit, 'NOT_AVAILABLE_FROM_RUNTIME');
assert.equal(stage7.status_badge, 'NOT_REPORTED_BY_RUNTIME',
  'A skipped/unreported ACH stage must not be represented as executed with zero hypotheses.');
assert.equal(stage11.status_badge, 'REVIEW_INCOMPLETE');
assert.equal(stage11.output_payload.logical_extraction_status, 'NOT_ATTEMPTED');
assert(trace.steps.every((step: any) => step.duration_ms === 0),
  'Unmeasured stage timing must not be synthesized from percentages.');
assert(trace.steps.every((step: any) => step.data.timing_source === 'NOT_REPORTED_BY_RUNTIME'));

const measured = buildRealDecisionExecutionTrace({
  userInput: 'ขอวิเคราะห์สมมติฐาน',
  assistantOutput: 'ยังไม่สรุป',
  startTimeIso: '2026-11-30T07:00:00.000Z',
  endTimeIso: '2026-11-30T07:00:01.000Z',
  pcaState: {
    evidence_explorer: [],
    hypotheses_v2: [{ id: 'h1', claim: 'H1', prior: 0.5, status: 'Unconfirmed' }],
    trace: [{ stage: 'HYPOTHESIS_FORMATION', stage_number: 7, start_time_ms: 1796022000000, end_time_ms: 1796022000250 }],
  } as any,
});
assert.equal(measured.steps[6].duration_ms, 250,
  'When runtime timing exists, preserve the measured duration.');
assert.equal(measured.steps[6].data.timing_source, 'BACKEND_RUNTIME_MEASURED');
console.log('PASS: execution trace reports runtime-backed status, evidence provenance, and timing only.');
