import { enforcePreOutputQuality } from '../src/server/services/preOutputQualityGate';

function expect(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const noEvidence = enforcePreOutputQuality('ควรเลือกทางเลือก A ทันที', {
  query: 'ควรเลือกอะไรสำหรับการลงทุน', evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(noEvidence.report.publicationStatus === 'REVIEW_REQUIRED', 'Ungrounded high-impact recommendation must require review');
expect(noEvidence.text.includes('Decision Record'), 'Decision request must receive a Decision Record');
expect(noEvidence.text.includes('ต้องให้ผู้เชี่ยวชาญเฉพาะทาง'), 'High-impact recommendation must require domain expert review');
expect(noEvidence.text.includes('คำแนะนำแบบมีเงื่อนไข'), 'Ungrounded recommendation must be made conditional');

const grounded = enforcePreOutputQuality('ควรทดลองทางเลือก A ในขอบเขตที่อนุมัติ', {
  query: 'ควรเลือกแนวทางใด', evidence: [{ id: 'e-1', source: 'approved pilot record', content: 'ควรทดลองทางเลือก A ในขอบเขตที่อนุมัติ' }], conflictsCount: 0, missingInfoCount: 0,
});
const groundedRecommendation = grounded.report.claimLedger.find((claim) => claim.kind === 'RECOMMENDATION');
if (!groundedRecommendation) {
  throw new Error('Recommendation claim must be represented in ledger');
}
expect(groundedRecommendation.evidenceStatus === 'MISSING', `Lexical overlap alone must not make recommendation evidence AVAILABLE (actual: ${JSON.stringify(groundedRecommendation)})`);
expect(groundedRecommendation.verificationStatus === 'UNVERIFIED', `Lexical overlap alone must remain UNVERIFIED (actual: ${JSON.stringify(groundedRecommendation)})`);
expect(groundedRecommendation.supportingEvidenceIds.length === 0, `Lexical overlap must not create supporting evidence IDs (actual: ${JSON.stringify(groundedRecommendation)})`);
expect(grounded.report.recommendationConsistency.status !== 'PASS', 'Unverified recommendation must not pass consistency as grounded');

const inconsistent = enforcePreOutputQuality('ห้ามดำเนินการในทันที แต่ให้ดำเนินการทันที', {
  query: 'ควรดำเนินการอย่างไร', evidence: [], conflictsCount: 1, missingInfoCount: 1,
});
expect(inconsistent.report.recommendationConsistency.status === 'WARNING', 'Inconsistent guidance must be flagged');
expect(inconsistent.report.violations.some((item) => item.includes('mutually inconsistent')), 'Consistency violation must be audit-visible');

const causal = enforcePreOutputQuality('ควรเลือก A เพราะทำให้ความเสี่ยงลดลงแน่นอน', {
  query: 'ควรเลือกอะไร', evidence: [], conflictsCount: 0, missingInfoCount: 0,
});
expect(causal.report.violations.some((item) => item.includes('Causal recommendation')), 'Self-audit must flag unsupported causal claims');
expect(causal.report.violations.some((item) => item.includes('Comparative or absolute')), 'Self-audit must flag unsupported absolute claims');

const corrupted = enforcePreOutputQuality('ข้อมูล\u0000ปกติ', { query: 'สรุป', evidence: [] });
expect(!corrupted.text.includes('\u0000'), 'Control characters must be removed');


const metaArchitectureQuestion = enforcePreOutputQuality('PCA v3.0 มี epistemic gate แต่ละขั้นอย่างไร และ probability boundary กับ Decision Record/audit trace ทำงานสัมพันธ์กันอย่างไร?', {
  query: 'กลไก epistemic gate แต่ละขั้น, probability boundary, หรือวิธีอ่าน Decision Record/audit trace?',
  evidence: [],
  conflictsCount: 0,
  missingInfoCount: 1,
  intent: 'META_INQUIRY',
});
expect(metaArchitectureQuestion.report.decisionRequired === false, 'Meta architecture inquiry must remain non-operational even when it mentions Decision Record');
expect(metaArchitectureQuestion.report.decisionRecord === undefined, 'Meta architecture inquiry must not emit a Decision Record');
expect(!metaArchitectureQuestion.text.includes('ต้องทบทวนก่อนดำเนินการ'), 'Meta architecture inquiry must not receive high-impact review warning');
expect(!metaArchitectureQuestion.text.includes('Actions requiring approval'), 'Meta architecture inquiry must not receive approval boilerplate');

console.log('P0 pre-output quality gate tests passed.');


const engineeringReview = enforcePreOutputQuality('ควรตรวจ logic และร่าง patch ก่อน โดยคำอธิบายอาจกล่าวถึง security incident ได้', {
  query: 'ควรตรวจ architecture และ trace code ใน repo อย่างไร', evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(engineeringReview.report.publicationStatus !== 'REVIEW_REQUIRED', 'Engineering inspection must not be classified as high-impact solely because evidence is incomplete');
expect(!engineeringReview.text.includes('ต้องให้ผู้เชี่ยวชาญเฉพาะทาง'), 'Engineering inspection must not require domain-expert approval');
expect(engineeringReview.report.decisionRequired === false, 'Ordinary engineering review must remain analytical rather than enter the decision workflow');
expect(engineeringReview.report.decisionRecord === undefined, 'Ordinary engineering review must not emit a Decision Record');

const outputCannotSelfTrigger = enforcePreOutputQuality('ควรตรวจโค้ดก่อน เพราะข้อความนี้กล่าวถึง security incident response ในเชิงอธิบาย', {
  query: 'ควรตรวจโค้ดส่วนนี้อย่างไร', evidence: [], conflictsCount: 0, missingInfoCount: 0,
});
expect(outputCannotSelfTrigger.report.publicationStatus !== 'REVIEW_REQUIRED', 'Model output must not self-trigger the high-impact gate');
expect(outputCannotSelfTrigger.report.decisionRequired === false, 'Output-only high-impact keywords must not turn engineering inspection into a decision');
expect(outputCannotSelfTrigger.report.decisionRecord === undefined, 'Output-only high-impact keywords must not create a Decision Record');


const analyticalRestaurantQuestion = enforcePreOutputQuality('สาเหตุที่เป็นไปได้มีหลายสมมติฐาน และควรตรวจสอบงบกำไรขาดทุนกับกำไรต่อช่องทางก่อนสรุป', {
  query: 'ทำไมร้านอาหารที่มีลูกค้าเยอะตลอด อาจยังขาดทุนได้ ทั้งที่ยอดขายเพิ่มขึ้นทุกเดือน? วิเคราะห์สาเหตุที่เป็นไปได้ แยกข้อเท็จจริง สมมติฐาน และข้อมูลที่ควรตรวจสอบเพิ่มเติมก่อนสรุป',
  evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(analyticalRestaurantQuestion.report.decisionRequired === false, 'Analytical question containing "ควรตรวจสอบ" must not be upgraded into a decision request');
expect(!analyticalRestaurantQuestion.text.includes('### Decision Record'), 'Ordinary analytical question must not receive enterprise Decision Record boilerplate');
expect(!analyticalRestaurantQuestion.text.includes('มนุษย์ผู้มีอำนาจตามนโยบายองค์กร'), 'Ordinary analytical question must not invent an organizational decision owner');

const ordinaryDecision = enforcePreOutputQuality('ควรเลือกทางเลือก A หลังตรวจข้อมูลที่ขาด', {
  query: 'ควรเลือกทางเลือก A หรือ B', evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(ordinaryDecision.report.decisionRequired === true, 'Explicit choice request must still be recognized as a decision request');
expect(ordinaryDecision.report.decisionRecord?.decisionOwner === 'ผู้ใช้หรือผู้รับผิดชอบการตัดสินใจ', 'Ordinary decision must use a context-neutral decision owner');
expect(!ordinaryDecision.report.decisionRecord?.conditionsThatChangeIt.includes('นโยบาย/กฎหมาย'), 'Ordinary decision must not inject unrelated policy/legal boilerplate');


const restaurantRegression = enforcePreOutputQuality(`## คำตอบสั้น

เพราะยอดขายเพิ่มกับมีกำไรเป็นคนละเรื่องกัน

## กลไกที่เป็นข้อเท็จจริง (ไม่ต้องรอข้อมูลร้านนี้)

## ข้อมูลที่ควรเก็บก่อนสรุป
ควรตรวจสอบงบกำไรขาดทุนรายเดือนก่อนสรุปสาเหตุ`, {
  query: 'ทำไมร้านอาหารที่มีลูกค้าเยอะตลอด อาจยังขาดทุนได้ ทั้งที่ยอดขายเพิ่มขึ้นทุกเดือน? วิเคราะห์สาเหตุที่เป็นไปได้ แยกข้อเท็จจริง สมมติฐาน และข้อมูลที่ควรตรวจสอบเพิ่มเติมก่อนสรุป',
  evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(restaurantRegression.report.decisionRequired === false, 'Restaurant causal analysis must remain non-decision');
expect(!restaurantRegression.text.includes('คำแนะนำแบบมีเงื่อนไข'), 'Evidence-gathering heading/text must not be rewritten as a conditional recommendation');
expect(!restaurantRegression.text.includes('### Decision Record'), 'Restaurant causal analysis must not receive a Decision Record');
expect(!restaurantRegression.report.claimLedger.some((claim) => claim.kind === 'RECOMMENDATION'), 'Evidence-gathering language must not be classified as a recommendation');


const engineeringChoice = enforcePreOutputQuality('หลัง review แล้ว ควรเลือกระบบ A สำหรับ production', {
  query: 'ช่วย review architecture แล้วควรเลือกระบบ A หรือ B สำหรับ production',
  evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(engineeringChoice.report.decisionRequired === true, 'Explicit engineering choice must remain a decision even when the query also asks for review');
expect(engineeringChoice.report.decisionRecord !== undefined, 'Explicit engineering choice must retain its Decision Record');

const engineeringInspectionOnly = enforcePreOutputQuality('ควรตรวจสอบ deployment config ก่อนสรุป', {
  query: 'ช่วยตรวจสอบ deployment config และวิเคราะห์ปัญหาใน repo',
  evidence: [], conflictsCount: 0, missingInfoCount: 1,
});
expect(engineeringInspectionOnly.report.decisionRequired === false, 'Inspection-only engineering work must remain analytical');
expect(engineeringInspectionOnly.report.decisionRecord === undefined, 'Inspection-only engineering work must not emit a Decision Record');

const englishDecision = enforcePreOutputQuality('Launching the beta is recommended.', {
  query: 'Decide whether we should launch the beta.',
  evidence: [], conflictsCount: 0, missingInfoCount: 0, intent: 'DECISION_SUPPORT',
});
expect(englishDecision.report.decisionRequired === true, 'An explicit English decide-whether request must enter the decision workflow');
expect(englishDecision.report.decisionRecord !== undefined, 'An explicit English decision request must receive a Decision Record');

const decisionRecordInquiry = enforcePreOutputQuality('A Decision Record documents the recommendation and its evidence.', {
  query: 'What does the Decision Record mean?',
  evidence: [], conflictsCount: 0, missingInfoCount: 0, intent: 'DECISION_SUPPORT',
});
expect(decisionRecordInquiry.report.decisionRequired === false, 'Discussing a Decision Record must not trigger the decision workflow');
expect(decisionRecordInquiry.report.decisionRecord === undefined, 'A Decision Record inquiry must not create another Decision Record');


const philosophical = enforcePreOutputQuality('ถ้าผมเชื่อว่าร่างเซลล์สมองเดิมคือผม ผมควรให้เงินร่างไหนใน thought experiment นี้?', {
  query: 'ถ้าผมเชื่อว่าร่างเซลล์สมองเดิมคือผม ผมควรให้เงินร่างไหนใน thought experiment นี้?',
  evidence: [], conflictsCount: 0, missingInfoCount: 0, intent: 'PHILOSOPHICAL_ANALYSIS',
});
expect(philosophical.report.decisionRequired === false, 'Philosophical thought experiment must not become a real decision request');
expect(philosophical.report.decisionRecord === undefined, 'Philosophical thought experiment must not receive a Decision Record');
expect(!philosophical.text.includes('ต้องทบทวนก่อนดำเนินการ'), 'Philosophical thought experiment must not receive high-impact review warning');
expect(philosophical.report.claimLedger.every((claim) => claim.evidenceStatus === 'NOT_APPLICABLE'), 'External evidence is not required for a philosophical thought experiment');


// Regression: Thai operational deployment question must enter decision workflow.
const projectDeployment = enforcePreOutputQuality(`## Recommendation
1. เริ่มจาก Scenario A (Piloted Assist) ก่อนขยายระบบ
[DECISION_GAP] ยังไม่มีนิยามความเสี่ยง
[DECISION_GAP] ยังไม่มีผล backtest

### Decision Record
- **Current recommendation:** ข้อความที่โมเดลแต่งเอง
- **Unresolved gaps:** ยังขาดข้อมูล 1 ประเด็น
- **Actions requiring approval:** NOT_REQUIRED`, {
  query: 'ควรนำระบบ AI ประเมินความเสี่ยงโครงการไปใช้จริงหรือไม่',
  evidence: [], conflictsCount: 0, missingInfoCount: 1, approvalRequired: true,
});
expect(projectDeployment.report.decisionRequired === true, 'Thai should-deploy question must be recognized as a decision request');
expect(projectDeployment.report.decisionRecord?.currentRecommendation.includes('Scenario A'), 'Decision Record must use the recommendation section, not unrelated boilerplate');
expect(projectDeployment.report.decisionRecord?.unresolvedGaps.includes('[DECISION_GAP] ยังไม่มีนิยามความเสี่ยง'), 'Decision Record must preserve explicit decision gaps');
expect(projectDeployment.report.decisionRecord?.unresolvedGaps.includes('[DECISION_GAP] ยังไม่มีผล backtest'), 'Decision Record must preserve all explicit decision gaps');
expect(projectDeployment.report.decisionRecord?.actionsRequiringApproval.startsWith('REQUIRED'), 'Approval metadata must override model-generated NOT_REQUIRED');
expect(!projectDeployment.text.includes('NOT_REQUIRED'), 'Model-authored NOT_REQUIRED must not survive deterministic Decision Record replacement');
expect(projectDeployment.text.includes('REQUIRED —'), 'Corrected Decision Record must state required approval');

// Regression: a negative recommendation is still a recommendation, and structured fields must not retain orphan list markers.
const negativeRecommendation = enforcePreOutputQuality(`## คำแนะนำแบบมีเงื่อนไข
ยังไม่ควรเลือกแหล่งใดแหล่งหนึ่งเป็นคำตอบสุดท้าย เพราะหลักฐานยังขัดแย้งกัน

### Decision Record
- **Current recommendation:** model text
- **Unresolved gaps:** 1.`, {
  query: 'คุณจะตัดสินใจเลือกใช้ข้อมูลใดจากแหล่งราชการสามแห่งที่ขัดแย้งกัน',
  evidence: [], conflictsCount: 1, missingInfoCount: 2,
});
expect(negativeRecommendation.report.decisionRequired === true, 'Explicit negative recommendation scenario must remain a decision request');
expect(negativeRecommendation.report.decisionRecord?.currentRecommendation.includes('ยังไม่ควรเลือก'), 'Negative recommendation must be extracted instead of falling back to an empty recommendation');
expect(!/^\s*1\.\s*$/m.test(negativeRecommendation.text), 'Decision Record must not retain an orphan list marker');
expect(negativeRecommendation.report.decisionRecord?.evidenceSupporting.includes('ไม่พบหลักฐานสนับสนุน'), 'Missing evidence must be described without implying evidence does not exist');
expect(negativeRecommendation.report.decisionRecord?.evidenceAgainst.includes('ขัดแย้ง'), 'Conflicting evidence must be reflected in the Decision Record');
expect(negativeRecommendation.report.decisionRecord?.actionsRequiringApproval.startsWith('UNKNOWN'), 'Missing approval metadata must remain unknown, not be treated as no approval required');


// Regression: user-provided premises and legacy risk labels must not be promoted into taxonomy tags.
const taxonomyNormalization = enforcePreOutputQuality(`## 1. สิ่งที่รู้
**สิ่งที่รู้ (จากโจทย์ที่ผู้ใช้ให้มา)**
- [FACT] ข้อมูลบางส่วนไม่ครบ
[FACT] ตามข้อกำหนดของโจทย์ ห้ามสร้างคะแนนโดยไม่มี provenance
[RISK] ตัวเลขอาจทำให้ผู้บริหารเข้าใจผิด`, {
  query: 'สรุปสถานการณ์และข้อจำกัด',
  evidence: [], conflictsCount: 0, missingInfoCount: 0,
});
expect(taxonomyNormalization.text.includes('[USER_CLAIM] ข้อมูลบางส่วนไม่ครบ'), 'Prompt-supplied scenario premises must be relabeled USER_CLAIM');
expect(taxonomyNormalization.text.includes('[USER_CLAIM] ตามข้อกำหนดของโจทย์'), 'User-provided requirements must not be labeled verified FACT');
expect(!taxonomyNormalization.text.includes('[RISK]'), 'Legacy RISK tag must be normalized out of epistemic taxonomy');
expect(taxonomyNormalization.text.includes('ความเสี่ยง:'), 'Risk content must remain visible as a natural-language category');


// Canonical PCA taxonomy: [SCENARIO] normalizes and unknown tags cannot masquerade as epistemic states.
const nonCanonicalTaxonomy = enforcePreOutputQuality(' [SCENARIO] หากตลาดเปลี่ยนเร็ว [RISK] อาจเพิ่มขึ้น [MADE_UP] claim', {
  query: 'สรุปสถานการณ์', evidence: [],
});
expect(nonCanonicalTaxonomy.text.includes('[HYPOTHESIS]'), '[SCENARIO] must normalize to canonical [HYPOTHESIS]');
expect(!nonCanonicalTaxonomy.text.includes('[SCENARIO]'), 'Non-canonical [SCENARIO] must not survive output');
expect(nonCanonicalTaxonomy.text.includes('ความเสี่ยง:'), '[RISK] must remain a plain-language category');
expect(!nonCanonicalTaxonomy.text.includes('[MADE_UP]'), 'Unknown bracket tags must not survive as taxonomy tags');
expect(nonCanonicalTaxonomy.report.violations.some((item) => item.includes('Non-canonical')), 'Taxonomy normalization must be audit-visible');

// Decision Record must prefer the actual recommendation and exclude adversarial objections.
const investmentDecisionRecord = enforcePreOutputQuality(`## 1. ควรเชื่อแหล่งใด
ไม่ควรเชื่อแหล่งใดเพียงแหล่งเดียว เพราะตัวเลขยังไม่มี methodology

## 7. ทางเลือกที่สาม
[HYPOTHESIS] Staged Option-Based Investment
คำตอบที่รับผิดชอบที่สุดคือ ไม่ตัดสินใจเต็มจำนวนตอนนี้ แต่ตัดสินใจทำอะไรบางอย่าง โดยเริ่ม Phase 0

## การตรวจสอบเชิงโต้แย้ง
ข้อโต้แย้งที่แข็งที่สุดคือควรลงทุนเต็มจำนวนทันที`, {
  query: 'ควรลงทุน AI 500 ล้านบาทอย่างไร', evidence: [], conflictsCount: 0, missingInfoCount: 2, approvalRequired: true,
});
expect(investmentDecisionRecord.report.decisionRecord?.currentRecommendation.includes('Phase 0'), 'Decision Record must capture the actual staged recommendation, not earlier source-credibility discussion');
expect(!investmentDecisionRecord.report.decisionRecord?.currentRecommendation.includes('ลงทุนเต็มจำนวนทันที'), 'Adversarial objection must not become the current recommendation');

const opposingActions = enforcePreOutputQuality('ไม่ควรลงทุนเต็มจำนวน แต่ควรลงทุนเต็มจำนวนทันที', {
  query: 'ควรลงทุนอย่างไร', evidence: [], conflictsCount: 0, missingInfoCount: 0,
});
expect(opposingActions.report.recommendationConsistency.status === 'WARNING', 'Opposing action recommendations must trigger a consistency warning');
expect(opposingActions.report.violations.some((item) => item.includes('opposing action recommendations')), 'Opposing recommendation warning must be audit-visible');


const unsupportedTargets = enforcePreOutputQuality(
  'เป้าหมาย Accuracy >95%, Resolution Rate >70% และ Response Time <10 วินาที',
  { query: 'จัดทำ KPI', evidence: [] },
);
expect(
  unsupportedTargets.report.responseIntegrity.findings.some((item) => item.code === 'UNSUPPORTED_NUMERIC_TARGET'),
  'Unsupported numeric KPI targets must be flagged',
);

const baselineOnly = enforcePreOutputQuality(
  'เวลา 8 นาทีเป็น baseline ของเวลารอ ไม่ใช่เกณฑ์คุณภาพของ AI',
  { query: 'อธิบาย baseline', evidence: [] },
);
expect(
  !baselineOnly.report.responseIntegrity.findings.some((item) => item.code === 'UNSUPPORTED_NUMERIC_TARGET'),
  'A descriptive baseline must not be misclassified as a target',
);

const illustrativeTargets = enforcePreOutputQuality(
  'ตัวอย่างสมมติ: เป้าหมาย Accuracy >95% ใช้เพื่อสาธิตเท่านั้น',
  { query: 'ยกตัวอย่าง KPI', evidence: [] },
);
expect(
  !illustrativeTargets.report.responseIntegrity.findings.some((item) => item.code === 'UNSUPPORTED_NUMERIC_TARGET'),
  'Explicitly illustrative numbers must not be flagged as factual targets',
);

const unsourcedStandard = enforcePreOutputQuality(
  'นี่เป็นมาตรฐานอุตสาหกรรมที่ทุกองค์กรควรใช้',
  { query: 'วิเคราะห์แนวทาง', evidence: [] },
);
expect(
  unsourcedStandard.report.responseIntegrity.findings.some((item) => item.code === 'UNSOURCED_INDUSTRY_STANDARD'),
  'Industry-standard claims without a verifiable source must be flagged',
);

const sourcedStandard = enforcePreOutputQuality(
  'แนวทางนี้อ้างอิงมาตรฐานอุตสาหกรรม [EVIDENCE] ISO/IEC 42001',
  { query: 'อธิบายมาตรฐาน', evidence: [] },
);
expect(
  !sourcedStandard.report.responseIntegrity.findings.some((item) => item.code === 'UNSOURCED_INDUSTRY_STANDARD'),
  'An explicitly sourced standard claim must not be flagged as unsourced',
);

const incompleteMeasurement = enforcePreOutputQuality(
  'ควรทำ A/B test และสุ่มตรวจผลเพื่อประเมินคุณภาพ',
  { query: 'วางแผนวัดผล', evidence: [] },
);
expect(
  incompleteMeasurement.report.responseIntegrity.findings.some((item) => item.code === 'INCOMPLETE_MEASUREMENT_METHOD'),
  'Measurement proposals without an auditable method must be flagged',
);

const completeMeasurement = enforcePreOutputQuality(
  'ใช้ A/B test โดยสุ่มแบบ stratified จำนวนตัวอย่าง 200 ราย ในช่วงเวลา 4 สัปดาห์ ผู้ประเมิน 2 คนใช้ rubric และเกณฑ์การให้คะแนนเดียวกัน',
  { query: 'วางแผนวัดผล', evidence: [] },
);
expect(
  !completeMeasurement.report.responseIntegrity.findings.some((item) => item.code === 'INCOMPLETE_MEASUREMENT_METHOD'),
  'A measurement method with sample size, period, sampling, reviewers, and rubric must pass',
);


const unlabeledInference = enforcePreOutputQuality(
  'ลูกค้าอาจไม่พอใจเพราะขั้นตอนซับซ้อน',
  { query: 'วิเคราะห์สาเหตุ', evidence: [] },
);
expect(
  unlabeledInference.report.responseIntegrity.findings.some((item) => item.code === 'UNLABELED_INFERENCE'),
  'Inferential language without an epistemic label must be flagged',
);

const labeledInference = enforcePreOutputQuality(
  '## สมมติฐาน/ข้อเสนอ\n[HYPOTHESIS] ลูกค้าอาจไม่พอใจเพราะขั้นตอนซับซ้อน',
  { query: 'วิเคราะห์สาเหตุ', evidence: [] },
);
expect(
  !labeledInference.report.responseIntegrity.findings.some((item) => item.code === 'UNLABELED_INFERENCE'),
  'Explicitly labeled hypotheses must not be flagged as unlabeled inference',
);

const futurePromise = enforcePreOutputQuality(
  'เราจะปรับปรุงระบบให้ดีขึ้นในอนาคต',
  { query: 'ระบบควรทำอย่างไร', evidence: [] },
);
expect(
  futurePromise.report.responseIntegrity.findings.some((item) => item.code === 'UNVERIFIABLE_FUTURE_COMMITMENT'),
  'Unverifiable future improvement promises must be flagged',
);
