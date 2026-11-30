import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStageAttestation } from '../src/utils/stageAttestation';
import { buildRealDecisionExecutionTrace, verifyDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const emptyAttestation = buildStageAttestation([], {
  hypothesesRequired: false,
  evidenceRequired: false,
  riskOptionsRequired: false,
  humanBoundaryRequired: false,
});
const hypothesesNotRequired = emptyAttestation.stages.find((stage) => stage.stage_id === 'COMPETING_HYPOTHESES');
assert.equal(hypothesesNotRequired?.status, 'NOT_ASSESSED');
assert.equal(hypothesesNotRequired?.execution_status, 'NOT_APPLICABLE');
assert.equal(emptyAttestation.user_facing_disclosures.length, 2, 'Required stages without runtime events must be disclosed as NOT_ASSESSED.');
assert.ok(emptyAttestation.user_facing_disclosures.some((item) => item.includes('intent-and-scope')));
assert.ok(emptyAttestation.user_facing_disclosures.some((item) => item.includes('evidence-and-context')));
assert.ok(emptyAttestation.deferred_capabilities.some((item) => item.capability_id === 'BAYESIAN_POSTERIOR_CALIBRATION'));

const runtimeEvents = [
  { stage: 'INTENT_DEFINITION', stage_number: 1, start_time_ms: 1000, end_time_ms: 1100, duration_ms: 100, executionType: 'RULE_CHECK', output: { intent: 'ANALYZE' } },
  { stage: 'EVIDENCE_EVALUATION', stage_number: 6, start_time_ms: 1200, end_time_ms: 1350, duration_ms: 150, executionType: 'HEURISTIC_EVAL', output: { admitted: 2, rejected: 1 } },
  { stage: 'HYPOTHESIS_FORMATION', stage_number: 7, start_time_ms: 1400, end_time_ms: 1401, duration_ms: 1, executionType: 'RULE_CHECK', output: { status: 'STUB', hypotheses: [], reason: 'Deferred' } },
  { stage: 'RISK_CRITIQUE_ANALYSIS', stage_number: 8, start_time_ms: 1500, end_time_ms: 1600, duration_ms: 100, executionType: 'RULE_CHECK', output: { conflicts: [], missing_signals: [] } },
  { stage: 'STRATEGIC_OPTIONS', stage_number: 9, start_time_ms: 1700, end_time_ms: 1800, duration_ms: 100, executionType: 'RULE_CHECK', output: { bayesian_status: 'NOT_IMPLEMENTED' } },
  { stage: 'CONTINUOUS_IMPROVEMENT', stage_number: 12, start_time_ms: 1900, end_time_ms: 1950, duration_ms: 50, executionType: 'AUDIT_LOGIC', output: { approval_status: 'ADVISORY_ONLY' } },
];

const attestation = buildStageAttestation(runtimeEvents, {
  hypothesesRequired: true,
  evidenceRequired: true,
  riskOptionsRequired: true,
  humanBoundaryRequired: true,
});
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'INTENT_SCOPE')?.status, 'PARTIAL');
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'EVIDENCE_CONTEXT')?.status, 'PARTIAL');
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'COMPETING_HYPOTHESES')?.status, 'STUB');
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'COMPETING_HYPOTHESES')?.execution_status, 'EXECUTED');
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'RISK_OPTIONS')?.status, 'PARTIAL');
assert.equal(attestation.stages.find((stage) => stage.stage_id === 'HUMAN_BOUNDARY')?.status, 'PARTIAL');
assert.ok(attestation.user_facing_disclosures.some((item) => item.includes('direct model-generated analysis')));
assert.ok(!attestation.stages.some((stage) => stage.status === 'PROVEN'));
assert.ok(!JSON.stringify(attestation).includes('private output text'));

const failedAttestation = buildStageAttestation([
  { stage: 'RISK_CRITIQUE_ANALYSIS', stage_number: 8, output: { error: 'stage failed' } },
]);
assert.equal(failedAttestation.stages.find((stage) => stage.stage_id === 'RISK_OPTIONS')?.execution_status, 'FAILED');

const noRuntimeTrace = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบการทำงานของระบบ',
  assistantOutput: 'ผลลัพธ์ตัวอย่าง',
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
    confidence: 'สูง',
    stage_attestation_context: {
      hypotheses_required: false,
      evidence_required: true,
      risk_options_required: true,
      human_boundary_required: true,
    },
  } as any,
});
assert.equal(noRuntimeTrace.overall_confidence, 'UNKNOWN');
assert.equal(noRuntimeTrace.summary_metrics.bayesian_status, 'NOT_IMPLEMENTED');
assert.equal(noRuntimeTrace.bayesian_proof.probability_status, 'NOT_IMPLEMENTED');
assert.equal(noRuntimeTrace.integrity_report.overall_integrity, 'VERIFIED', 'Trace hash integrity may be valid independently of process execution.');
assert.equal(noRuntimeTrace.integrity_report.process_integrity, 'NOT_ASSESSED');
assert.equal(noRuntimeTrace.integrity_report.epistemic_validity, 'UNVERIFIED');
assert.equal(noRuntimeTrace.integrity_report.execution_status, 'PARTIAL');
assert.ok(noRuntimeTrace.steps.every((step) => step.status === 'SKIPPED'));
assert.ok(noRuntimeTrace.steps.every((step) => step.status_badge === 'NOT_ASSESSED'));
assert.ok(noRuntimeTrace.steps.every((step) => step.duration_ms === null && step.started_at === null));
assert.equal(verifyDecisionExecutionTrace(noRuntimeTrace).overall_verified, true, 'Hash integrity can be valid while process status remains NOT_ASSESSED.');

const withRuntimeTrace = buildRealDecisionExecutionTrace({
  userInput: 'ช่วยวิเคราะห์สมมติฐาน 2 ข้อ',
  assistantOutput: 'คำตอบพร้อมข้อจำกัด',
  startTimeIso: '2026-11-30T07:00:00.000Z',
  endTimeIso: '2026-11-30T07:00:05.000Z',
  pcaState: {
    llm_model: 'test-model',
    llm_provider: 'test-provider',
    start_time: '2026-11-30T07:00:00.000Z',
    end_time: '2026-11-30T07:00:05.000Z',
    execution_time_ms: 5000,
    trace: runtimeEvents,
    evidence_explorer: [],
    hypotheses: [],
    hypotheses_v2: [],
    sources_used: [],
    memories: [],
    confidence: 'สูง',
    stage_attestation_context: {
      hypotheses_required: true,
      evidence_required: true,
      risk_options_required: true,
      human_boundary_required: true,
    },
    evidence_assessment_metadata: {
      status: 'PARTIAL',
      admitted_count: 1,
      rejected_count: 1,
      verified_count: 0,
    },
  } as any,
});
assert.equal(withRuntimeTrace.stage_attestation?.stages.find((stage) => stage.stage_id === 'EVIDENCE_CONTEXT')?.status, 'PARTIAL');
assert.ok(withRuntimeTrace.stage_attestation?.stages.find((stage) => stage.stage_id === 'EVIDENCE_CONTEXT')?.supporting_runtime_events.some((event) => event.record_source === 'REQUEST_METADATA'));
assert.equal(withRuntimeTrace.stage_attestation?.stages.find((stage) => stage.stage_id === 'COMPETING_HYPOTHESES')?.status, 'STUB');
assert.equal(withRuntimeTrace.steps[0].status, 'COMPLETED');
assert.equal(withRuntimeTrace.steps[0].duration_ms, 100);
assert.equal(withRuntimeTrace.steps[6].status_badge, 'STUB');
assert.equal(withRuntimeTrace.integrity_report.process_integrity, 'NOT_ASSESSED');
assert.equal(withRuntimeTrace.bayesian_proof.prior, null);
assert.equal(withRuntimeTrace.bayesian_proof.posterior, null);
assert.equal(verifyDecisionExecutionTrace(withRuntimeTrace).overall_verified, true);

const tampered = structuredClone(withRuntimeTrace);
tampered.stage_attestation!.stages[0].reason = 'tampered';
assert.equal(verifyDecisionExecutionTrace(tampered).overall_verified, false, 'Canonical trace hash must cover stage attestation.');

const serverSource = readFileSync('server.ts', 'utf8');
assert.ok(!serverSource.includes('buildDynamicACH('), 'The active v1.0 request path must not run legacy full ACH.');
assert.ok(!serverSource.includes('calculateStrictCalibratedConfidence('), 'The active v1.0 request path must not run Bayesian confidence calibration.');
assert.ok(serverSource.includes("status: 'STUB'"), 'Explicit hypothesis requests must record the deferred stage as STUB.');
assert.ok(serverSource.includes("bayesian_status: 'NOT_IMPLEMENTED'"), 'Strategic options must disclose that Bayesian scoring is not implemented.');
assert.ok(serverSource.includes('buildStageAttestation(state.trace'), 'Final response disclosures must derive from runtime stage attestation.');

const traceUiSource = readFileSync('src/components/ExecutionTraceModal.tsx', 'utf8');
assert.ok(traceUiSource.includes('Stage Attestation'), 'Trace UI must expose stage attestation.');
assert.ok(traceUiSource.includes('Probability & Calibration Status'), 'Trace UI must show deferred probability capability status.');
assert.ok(!traceUiSource.includes('WORM (Write Once, Read Many)'), 'Trace UI must not claim WORM storage.');
assert.ok(!traceUiSource.includes('Exact Mathematical Bayesian Proof'), 'Trace UI must not present deferred Bayesian math as active.');
const auditUiSource = readFileSync('src/components/AuditChainViewer.tsx', 'utf8');
assert.ok(!auditUiSource.includes('AUDITED_AND_VERIFIED'), 'Hash validity must not be labelled as process audit verification.');
assert.ok(!auditUiSource.includes("Date.parse(s.started_at || new Date().toISOString())"), 'Missing stage timestamps must not be replaced with current time.');
assert.ok(auditUiSource.includes('NOT_ASSESSED'), 'Audit viewer must show missing runtime events as NOT_ASSESSED.');

console.log('Runtime stage attestation tests passed.');
