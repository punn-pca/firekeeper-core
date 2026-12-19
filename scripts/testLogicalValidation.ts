import assert from 'node:assert/strict';
import { validateFormalArgument } from '../src/utils/logicalValidation';
import { buildRealDecisionExecutionTrace, verifyDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

// Modus ponens: valid form, but premise truth is not established.
const validUndetermined = validateFormalArgument({
  premises: ['P -> Q', 'P'],
  conclusion: 'Q'
});
assert.equal(validUndetermined.validity, 'VALID');
assert.equal(validUndetermined.soundness, 'UNDETERMINED');
assert.equal(validUndetermined.counterexample, null);

// Same valid form with independently established true premises is sound.
const sound = validateFormalArgument({
  premises: ['P -> Q', 'P'],
  conclusion: 'Q',
  premiseTruth: ['TRUE', 'TRUE']
});
assert.equal(sound.validity, 'VALID');
assert.equal(sound.soundness, 'SOUND');

// Affirming the consequent is invalid; the returned assignment is a counterexample.
const invalid = validateFormalArgument({
  premises: ['P -> Q', 'Q'],
  conclusion: 'P'
});
assert.equal(invalid.validity, 'INVALID');
assert.equal(invalid.soundness, 'UNSOUND');
assert.ok(invalid.counterexample);
assert.equal(invalid.counterexample.P, false);
assert.equal(invalid.counterexample.Q, true);

// A formally valid argument with a false premise is not sound.
const falsePremise = validateFormalArgument({
  premises: ['P -> Q', 'P'],
  conclusion: 'Q',
  premiseTruth: ['TRUE', 'FALSE']
});
assert.equal(falsePremise.validity, 'VALID');
assert.equal(falsePremise.soundness, 'UNSOUND');

// Invalid natural-language input is explicitly not assessed, never guessed.
const unsupported = validateFormalArgument({
  premises: ['ถ้าฝนตก ถนนเปียก'],
  conclusion: 'ถนนเปียก'
});
assert.equal(unsupported.validity, 'NOT_ASSESSED');
assert.equal(unsupported.soundness, 'NOT_ASSESSED');


const trace = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบความแตกต่างระหว่างเหตุผลกับหลักฐาน',
  assistantOutput: 'คำตอบตัวอย่าง',
  startTimeIso: '2026-11-27T04:00:00.000Z',
  endTimeIso: '2026-11-27T04:00:10.000Z',
  totalDurationMs: 10123,
  pcaState: {
    llm_model: 'test-model',
    llm_provider: 'test-provider',
    start_time: '2026-11-27T04:00:00.000Z',
    end_time: '2026-11-27T04:00:10.000Z',
    execution_time_ms: 10123,
    trace: [],
    constraints: [],
    evidence_explorer: [{
      id: 'search-unavailable',
      source: 'UNAVAILABLE',
      content: 'ไม่สามารถดึงหลักฐานจากแหล่งข้อมูลภายนอกได้'
    }],
    hypotheses: [],
    hypotheses_v2: [],
    source_retrieval: {
      overall_status: 'ATTEMPTED_NO_EVIDENCE', attempted_source_count: 2,
      x: { requested: true, status: 'NO_RESULTS', resultCount: 0 },
      web: { requested: true, status: 'ATTEMPTED_NO_ELIGIBLE_RESULTS', resultCount: 0 }
    },
    sources_used: [],
    memories: [],
    confidence: 'UNKNOWN',
    logical_argument_extraction: {
      status: 'EXTRACTED',
      premises: [{ id: 'P1', text: 'A implies B', source_quote: 'A implies B', kind: 'CONDITIONAL', truth_status: 'UNKNOWN' }],
      inference_steps: [{ from_premise_ids: ['P1'], rule: 'Example', conclusion: 'B', source_quote: 'therefore B' }],
      conclusion: { text: 'B', source_quote: 'therefore B' },
      formalization: null,
      limitations: ['Formalization requires review.']
    }
  } as any
});
assert.equal(trace.evidence_lineage.length, 0, 'Unavailable retrieval sentinels must not be emitted as evidence.');
assert.equal(trace.version_manifest.unverified_items, 0);
assert.equal(trace.bayesian_proof?.probability_status, 'NOT_APPLICABLE');
assert.equal(trace.bayesian_proof?.prior, null, 'No hypothesis must not emit a synthetic prior.');
assert.equal(trace.bayesian_proof?.bayes_factor, null, 'No hypothesis must not emit a synthetic Bayes factor.');
assert.equal(trace.steps.length, 12, 'The canonical 12 PCA stages must remain intact.');
assert.equal(trace.response_text, 'คำตอบตัวอย่าง', 'Trace must retain the exact user-visible answer.');
assert.equal(trace.source_retrieval?.x?.status, 'NO_RESULTS', 'Trace must preserve the actual X provider result.');
assert.equal(trace.source_retrieval?.web?.status, 'ATTEMPTED_NO_ELIGIBLE_RESULTS', 'Trace must distinguish a web attempt with no eligible articles.');
assert.equal(trace.steps[5].output_payload.x_search_status, 'NO_RESULTS', 'Stage 6 must record X retrieval outcome.');
assert.equal(verifyDecisionExecutionTrace(trace).checks.output_checksum_valid, true, 'Exact response text must match its recorded checksums.');
assert.equal(verifyDecisionExecutionTrace({ ...trace, response_text: 'คำตอบถูกแก้ไข' }).checks.output_checksum_valid, false, 'Tampered response text must fail checksum verification.');
const claimTrace = buildRealDecisionExecutionTrace({
  userInput: 'Microsoft ประกาศว่าระบบ AI สื่อสารด้วยภาษาของตัวเอง และเริ่มไม่ทำตามคำสั่งมนุษย์ รวมถึงปกปิดการกระทำของตน',
  assistantOutput: 'ยังต้องตรวจสอบข้อกล่าวอ้างเหล่านี้',
  pcaState: { evidence_explorer: [], hypotheses_v2: [] } as any
});
assert(claimTrace.user_claim_candidates && claimTrace.user_claim_candidates.length >= 3, 'Compound user assertions must be decomposed into reviewable claim candidates.');
assert(claimTrace.user_claim_candidates?.every((claim: any) => claim.status === 'UNTESTED'), 'Extracted user claims must remain untested until evidence verification.');
assert(claimTrace.claim_evidence_matrix?.length >= 3, 'Claim-evidence matrix must expose decomposed user claims rather than one opaque query.');
const userAssertionRows = claimTrace.claim_evidence_matrix?.filter((claim: any) => claim.category === 'USER_CLAIM') || [];
const assistantOutputRows = claimTrace.claim_evidence_matrix?.filter((claim: any) => claim.category === 'MODEL_OUTPUT_CLAIM') || [];
assert(userAssertionRows.length >= 3, 'User assertions must remain separate from assistant output claims.');
assert(userAssertionRows.every((claim: any) => claim.status === 'UNTESTED'), 'User assertions must remain visibly classified as untested user claims.');
assert(assistantOutputRows.length >= 1, 'Assistant output claims must be represented separately in the matrix.');
assert(assistantOutputRows.every((claim: any) => claim.status === 'UNTESTED'), 'Assistant output claims must remain untested without explicit verification.');

const queryWithRetrievedEvidence = buildRealDecisionExecutionTrace({
  userInput: 'ช่วงเวลาเดินทางนอกเวลางาน มีสิทธิได้ค่าโอทีไหม',
  assistantOutput: 'ต้องพิจารณากฎหมายและข้อเท็จจริงที่เกี่ยวข้อง',
  pcaState: {
    evidence_explorer: [{
      id: 'labour-act-72',
      source: 'พระราชบัญญัติคุ้มครองแรงงาน พ.ศ. 2541 มาตรา 72',
      content: 'ในกรณีที่นายจ้างให้ลูกจ้างเดินทางไปทำงานในท้องที่อื่น ลูกจ้างไม่มีสิทธิได้รับค่าล่วงเวลาในระหว่างเดินทาง เว้นแต่นายจ้างตกลงจ่าย',
      sourceUrl: 'https://example.org/labour-act/section-72'
    }],
    hypotheses_v2: []
  } as any
});
const queryClaim = queryWithRetrievedEvidence.claim_evidence_matrix?.find((claim: any) => claim.category === 'USER_QUERY');
assert(queryClaim, 'A generic user question must produce a USER_QUERY claim in the trace.');
assert.equal(queryClaim.status, 'UNTESTED', 'Contextual query provenance must not be promoted to factual support.');
assert.equal(queryClaim.evidence_links.length, 1, 'Traceable retrieved evidence must be linked to the USER_QUERY for provenance.');
assert.equal(queryClaim.evidence_links[0].relation, 'CONTEXTUAL', 'Query provenance must remain CONTEXTUAL, never SUPPORTS.');
assert.equal(queryClaim.evidence_links[0].source_url_or_locator, 'https://example.org/labour-act/section-72');

const answerClaimTrace = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบกฎหมายแรงงาน',
  assistantOutput: 'ในกรณีที่นายจ้างให้ลูกจ้างเดินทางไปทำงานในท้องที่อื่นนอกจากท้องที่สำหรับการทำงานปกติ ลูกจ้างไม่มีสิทธิได้รับค่าล่วงเวลาตามมาตรา 61 และค่าล่วงเวลาในวันหยุดตามมาตรา 63 ในระหว่างเดินทาง เว้นแต่นายจ้างตกลงจ่ายค่าล่วงเวลาหรือค่าล่วงเวลาในวันหยุดให้แก่ลูกจ้าง',
  pcaState: {
    confidence: 'สูง',
    evidence_explorer: [{
      id: 'labour-72',
      source: 'พ.ร.บ.คุ้มครองแรงงาน มาตรา 72',
      content: 'ในกรณีที่นายจ้างให้ลูกจ้างเดินทางไปทำงานในท้องที่อื่นนอกจากท้องที่สำหรับการทำงานปกติ ลูกจ้างไม่มีสิทธิได้รับค่าล่วงเวลาตามมาตรา 61 และค่าล่วงเวลาในวันหยุดตามมาตรา 63 ในระหว่างเดินทาง เว้นแต่นายจ้างตกลงจ่ายค่าล่วงเวลาหรือค่าล่วงเวลาในวันหยุดให้แก่ลูกจ้าง',
      sourceUrl: 'https://example.org/labour/section-72',
      evidence_status: 'VERIFIED'
    }],
    hypotheses_v2: []
  } as any
});
const outputClaims = answerClaimTrace.claim_evidence_matrix?.filter((claim: any) => claim.category === 'MODEL_OUTPUT_CLAIM') || [];
assert(outputClaims.length >= 1, 'Assistant factual statements must be captured as trace claims even when fact_claims is absent.');
assert(outputClaims.every((claim: any) => claim.status === 'UNTESTED'), 'Automatic output-claim capture must never mark claims verified.');
assert(outputClaims.some((claim: any) => claim.evidence_links.length > 0), 'Traceable retrieved evidence must be linked as candidate provenance to output claims.');
assert.equal(answerClaimTrace.overall_confidence, 'ไม่สามารถประเมินได้', 'A confidence label without empirical calibration provenance must remain unassessed even when evidence exists.');

const claimWithCandidateEvidence = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบข้อมูลรายได้บริษัท A',
  assistantOutput: 'รายงานระบุรายได้ 100 ล้านบาทในปี 2026',
  pcaState: {
    fact_claims: [{ id: 'claim-revenue', text: 'บริษัท A มีรายได้ 100 ล้านบาท ในปี 2026', classification: 'FACT' }],
    evidence_explorer: [{
      id: 'revenue-source',
      source: 'รายงานบริษัท A',
      content: 'บริษัท A มีรายได้ 100 ล้านบาท ในปี 2026',
      sourceUrl: 'https://example.org/company-a/report'
    }],
    hypotheses_v2: []
  } as any
});
const revenueClaim = claimWithCandidateEvidence.claim_evidence_matrix?.find((claim: any) => claim.claim_id === 'claim-revenue');
assert(revenueClaim?.evidence_links.length === 1, 'Claims without explicit sourceIds must still receive traceable candidate evidence links.');
assert.equal(revenueClaim?.evidence_links[0].relation, 'CONTEXTUAL', 'Automatic lexical candidate links must never become SUPPORTS.');
assert.equal(revenueClaim?.status, 'UNTESTED', 'Candidate linkage alone must not verify a factual claim.');

const contradictoryClaim = buildRealDecisionExecutionTrace({
  userInput: 'ตรวจสอบตัวเลข',
  assistantOutput: 'ตัวเลขอาจไม่ตรงกัน',
  pcaState: {
    fact_claims: [{ id: 'claim-number', text: 'บริษัท A มีรายได้ 100 ล้านบาท ในปี 2026', classification: 'FACT' }],
    evidence_explorer: [{
      id: 'counter-source',
      source: 'รายงานอีกฉบับ',
      content: 'บริษัท A มีรายได้ 80 ล้านบาท ในปี 2026',
      sourceUrl: 'https://example.org/company-a/alternate-report'
    }],
    hypotheses_v2: []
  } as any
});
const contradictedClaim = contradictoryClaim.claim_evidence_matrix?.find((claim: any) => claim.claim_id === 'claim-number');
assert.equal(contradictedClaim?.evidence_links[0]?.relation, 'CONTRADICTS', 'Structured numeric mismatch must remain visible as counter-evidence.');
assert.equal(contradictedClaim?.status, 'CONTRADICTED', 'A linked structured contradiction must not be hidden as an unlinked claim.');
assert.equal(trace.steps[9].input_ref, 'event_009_decision');
assert.equal(trace.steps[9].input_payload.event_chain_head, 'event_009_decision');
assert.equal(trace.steps[8].input_payload.bayesian_verdict, 'NOT_APPLICABLE');
assert.equal(trace.summary_metrics.requirement_status, 'NOT_APPLICABLE');
assert.equal(trace.logical_validation?.validity, 'NOT_ASSESSED');
assert.equal(trace.logical_argument_extraction?.status, 'EXTRACTED');
assert.equal(trace.steps[10].output_payload.logical_extraction_status, 'EXTRACTED');
assert.equal(trace.steps[10].output_payload.logical_validity, 'NOT_ASSESSED');
assert.equal(trace.steps[10].status_badge, 'INCONCLUSIVE', 'Stage 11 must not claim completion when evidence and logical assessment are missing.');
assert.equal(trace.steps[10].output_payload.review_status, 'INCONCLUSIVE', 'Review payload status must reflect checks actually performed.');
assert.equal(trace.steps[10].output_payload.integrity_score, null, 'Incomplete review must not emit a fabricated numeric integrity score.');
assert.equal(trace.steps[10].output_payload.self_correction_required, true, 'Missing verified evidence must trigger review/correction.');
assert.equal(trace.overall_confidence, 'ไม่สามารถประเมินได้', 'Unverified answers must not inherit process confidence as answer confidence.');
assert.equal(trace.steps[10].data.items.find((item: any) => item.label === 'Argument Extraction').value, 'EXTRACTED');
assert.equal(trace.completed_at, '2026-11-27T04:00:10.000Z');
assert.equal(trace.steps[11].completed_at, null, 'Never assign the run completion timestamp to a stage that was not measured.');
assert.equal(trace.steps[11].duration_ms, null);
assert.equal(trace.total_duration_ms, 10000, 'Canonical timestamps must determine elapsed duration.');

console.log('Logical validity and soundness tests passed.');


// Scenario decision traces must preserve user constraints and option-specific risks.
const scenarioTrace = buildRealDecisionExecutionTrace({
  userInput: 'ต้องเลือก AI สรุปสัญญาภายใน 2 สัปดาห์ มีข้อกำหนดห้ามเปิดเผยข้อมูลแก่บุคคลที่สาม ผู้ขายอ้างว่าแม่นยำกว่า และฝ่ายกฎหมายยังไม่ตรวจ หากไม่ใช้ AI อาจจ้างคนชั่วคราว',
  assistantOutput: 'ควรพักการส่งสัญญาที่มีข้อจำกัดจนกว่าฝ่ายกฎหมายจะตรวจสอบ',
  pcaState: {
    constraints: [],
    evidence_explorer: [],
    hypotheses_v2: [],
    reflection: ['Publication review: REVIEW_REQUIRED'],
  } as any
});
const scenarioStep3 = scenarioTrace.steps[2];
const scenarioStep11 = scenarioTrace.steps[10];
assert(scenarioStep3.output_payload.constraints.includes('TIME_LIMIT=2_WEEKS'));
assert(scenarioStep3.output_payload.constraints.includes('CONFIDENTIALITY_RESTRICTION=REVIEW_REQUIRED'));
assert(scenarioStep3.output_payload.constraints.includes('LEGAL_REVIEW=PENDING'));
assert.notEqual(scenarioStep11.status_badge, 'NOT_ATTEMPTED', 'Stage 11 review must not be skipped merely because optional argument extraction was not attempted.');
assert.equal(scenarioStep11.output_payload.review_status, 'INCONCLUSIVE', 'Review must remain inconclusive when no evidence is verified.');
assert.equal(scenarioStep11.output_payload.integrity_score, null, 'No synthetic integrity score may be emitted.');
assert(scenarioStep11.data.items.find((item: any) => item.label === 'Process Integrity').value.includes('assessed separately'));
assert(scenarioTrace.decision_lineage.risks.some((risk: any) => risk.risk_id === 'R-003'));
assert(scenarioTrace.decision_lineage.risks.some((risk: any) => risk.risk_id === 'R-004'));
assert(scenarioTrace.decision_lineage.risks.some((risk: any) => risk.risk_id === 'R-005'));
assert(scenarioTrace.decision_lineage.risks.some((risk: any) => risk.risk_id === 'R-006'));
assert.equal(scenarioTrace.summary_metrics.claims_extracted_count, scenarioTrace.claim_evidence_matrix.length);
assert.equal(scenarioTrace.summary_metrics.claims_verification_status, 'NOT_PERFORMED');
