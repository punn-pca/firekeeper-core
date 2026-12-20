import { type GovernedVerificationStatus } from '../../shared/governance/claimVerificationGovernance';
import { assessClaimEvidence } from './evidenceGovernanceCore';
import { buildDecisionQualityExtensions, type DecisionQualityExtensions } from './decisionQualityExtensions';
import { auditResponseIntegrity, type ResponseIntegrityAudit } from './responseIntegrityAudit';

export type ClaimKind = 'OBSERVED_FACT' | 'SOURCE_CLAIM' | 'INTERPRETATION' | 'HYPOTHESIS' | 'RECOMMENDATION' | 'DECISION';

type EvidenceStatus = 'AVAILABLE' | 'MISSING' | 'NOT_APPLICABLE';

export interface PreOutputQualityReport {
  decisionRequired: boolean;
  publicationStatus: 'PASS' | 'REVISED' | 'REVIEW_REQUIRED';
  violations: string[];
  claimLedger: Array<{
    kind: ClaimKind;
    text: string;
    evidenceStatus: EvidenceStatus;
    verificationStatus: GovernedVerificationStatus | 'NOT_APPLICABLE';
    supportingEvidenceIds: string[];
    conflictingEvidenceIds: string[];
  }>;
  recommendationConsistency: { status: 'PASS' | 'WARNING'; warnings: string[] };
  responseIntegrity: ResponseIntegrityAudit;
  extensions?: DecisionQualityExtensions;
  decisionRecord?: {
    currentRecommendation: string;
    evidenceSupporting: string;
    evidenceAgainst: string;
    unresolvedGaps: string;
    conditionsThatChangeIt: string;
    actionsAllowedNow: string;
    actionsRequiringApproval: string;
    decisionOwner: string;
    reviewTrigger: string;
  };
}

// A full Decision Record is reserved for an actual choice/action/approval request.
// Analytical prompts often contain words such as "ควรตรวจสอบ" or "should examine";
// those must not be upgraded into an enterprise decision workflow.
// Match an explicit operational choice/action request. Do not trigger on
// governance vocabulary used to inspect the architecture itself (e.g. "decision record",
// "recommendation", "approval boundary", or "decision owner"). Those are artifacts
// being discussed, not a request to make or execute a decision.
const DECISION_REQUEST = /(ช่วย(?:ฉัน|ผม|เรา)?(?:เลือก|ตัดสินใจ)|ควร(?:นำ|ใช้|เริ่มใช้|ทดลองใช้|ติดตั้ง|เปิดใช้)[^?。\n]{0,100}(?:หรือไม่|ดีไหม|ได้ไหม|หรือเปล่า)|ควร(?:เลือก|ซื้อ|ขาย|ลงทุน|อนุมัติ|ดำเนินการ|ทำอย่างไร|ทำอะไร)|แนะนำ(?:ว่า)?(?:ควร)?(?:เลือก|ซื้อ|ขาย|ลงทุน|ดำเนินการ)|ตัดสินใจ|อนุมัติ|ให้ดำเนินการ|\brecommend\s+(?:which|whether|a course of action)\b|\bshould\s+(?:i|we)\s+(?:choose|buy|sell|invest|approve|proceed)\b|\bchoose\s+(?:between|which)\b|\bdecide\s+(?:whether|which|what|if|between|on|for me)\b|\bmake\s+(?:a|the)\s+decision\s+(?:whether|which|what|if|between|on|about|for me)\b|\bapprove\b)/i;
const HIGH_IMPACT_DOMAIN = /(กฎหมาย|legal|แพทย์|medical|สุขภาพ|รักษา|ลงทุน|investment|การเงิน|financial|ความปลอดภัย|security incident|incident response|พนักงาน|ผู้จัดการ|ประเมินผลงาน|ชี้ตัวบุคคล|แจ้งหัวหน้างาน|ข้อมูลวันลา|ข้อมูลส่วนบุคคล|ข้อมูลอ่อนไหว)/i;
const ENGINEERING_CONTEXT = /(trace|review|inspect|debug|test|ทดสอบ|architecture|โค้ด|code|repo|repository|ไฟล์|file|deploy|deployment|production)/i;
const INSPECTION_ONLY_ACTION = /(อ่าน|ดู|ตรวจ|ตรวจสอบ|review|inspect|debug|test|ทดสอบ|วิเคราะห์)/i;
const ABSOLUTE_RECOMMENDATION = /(ควร(?:จะ)?|ต้อง|best|should|recommend)/i;
const CORRUPTION = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g;
const CAUSAL_LANGUAGE = /(because|therefore|causes?|leads? to|results? in|ส่งผลให้|ทำให้|เนื่องจาก|จึง)/i;
const UNSUPPORTED_SUPERLATIVE = /(ดีที่สุด|สำคัญที่สุด|แน่นอน|always|never|best|most important)/i;
const HAN_CHARACTERS = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g;

export const PCA_EPISTEMIC_TAGS = [
  'FACT', 'EVIDENCE', 'USER_CLAIM', 'MODEL_KNOWLEDGE', 'UNVERIFIED',
  'INFERENCE', 'HYPOTHESIS', 'ESTIMATE', 'UNCERTAINTY', 'UNKNOWN',
  'CONTRADICTION', 'ASSUMPTION', 'CONSTRAINT', 'TRADE_OFF', 'DECISION_GAP',
] as const;

export function validatePcaTaxonomy(markdown: string): { valid: boolean; invalidTags: string[] } {
  const allowed = new Set<string>(PCA_EPISTEMIC_TAGS);
  const tags = Array.from(String(markdown || '').matchAll(/\[([A-Z][A-Z0-9_]*)\]/g), (match) => match[1]);
  const invalidTags = Array.from(new Set(tags.filter((tag) => !allowed.has(tag) && tag !== 'RISK' && tag !== 'RISKS')));
  return { valid: invalidTags.length === 0, invalidTags };
}

function normalizeEpistemicTags(markdown: string): { text: string; issues: string[] } {
  const issues: string[] = [];
  let text = String(markdown || '').replace(/\[SCENARIO\]/g, () => {
    issues.push('Non-canonical [SCENARIO] tag normalized to [HYPOTHESIS].');
    return '[HYPOTHESIS]';
  });
  text = text.replace(/\[([A-Z][A-Z0-9_]*)\]/g, (whole, tag: string) => {
    if (PCA_EPISTEMIC_TAGS.includes(tag as typeof PCA_EPISTEMIC_TAGS[number])) return whole;
    if (tag === 'RISK' || tag === 'RISKS') return 'ความเสี่ยง:';
    issues.push(`Non-canonical [${tag}] tag converted to plain-text label.`);
    return `${tag}:`;
  });
  return { text, issues };
}

/** Deterministic QA for public Thai articles. Code, URLs and taxonomy tags are ignored. */
export function validateThaiArticlePurity(markdown: string): { valid: boolean; offendingTokens: string[]; reason?: string } {
  let prose = String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\[[A-Z0-9_\-\s]{2,30}\]/g, ' ');
  const matches = prose.match(HAN_CHARACTERS) || [];
  const offendingTokens = Array.from(new Set(matches)).slice(0, 20);
  return offendingTokens.length
    ? { valid: false, offendingTokens, reason: 'Thai article contains Han/CJK characters in natural-language prose.' }
    : { valid: true, offendingTokens: [] };
}

/** Prevent a taxonomy label from being mentioned only in an introductory disclaimer. */
export function validateArticleTaxonomy(markdown: string): { valid: boolean; issues: string[] } {
  const text = String(markdown || '');
  const issues: string[] = [];
  const hypothesisCount = (text.match(/\[HYPOTHESIS\]/g) || []).length;
  if (hypothesisCount === 1 && /\[HYPOTHESIS\]/.test(text.slice(0, 900))) {
    issues.push('[HYPOTHESIS] is declared in the introduction but not used for an actual claim.');
  }
  return { valid: issues.length === 0, issues };
}

function sentences(text: string): string[] {
  return String(text || '').split(/(?<=[.!?。]|\n)\s+/u).map((value) => value.trim()).filter(Boolean);
}

function isMarkdownHeading(sentence: string): boolean {
  return /^#{1,6}\s+/u.test(String(sentence || '').trim());
}

function hasRecommendationIntent(sentence: string): boolean {
  const value = String(sentence || '').trim();
  if (!value || isMarkdownHeading(value)) return false;
  // "ควรตรวจสอบ/ควรเก็บข้อมูล/ข้อมูลที่ควร..." are evidence-gathering language,
  // not recommendations to choose or execute an action.
  if (/(?:ข้อมูล|หลักฐาน|สิ่ง|ประเด็น)ที่ควร(?:ตรวจสอบ|เก็บ|หา|ยืนยัน)|ควร(?:ตรวจสอบ|เก็บข้อมูล|หาข้อมูล|ยืนยันข้อมูล|วิเคราะห์|พิจารณาข้อมูล)/i.test(value)) return false;
  return /((?:^|[0-9.)]\s*)(?:เริ่มจาก|ให้เริ่ม|เลือก|ใช้แนวทาง)|(?:ยัง)?ไม่ควร(?:เลือก|ซื้อ|ขาย|ลงทุน|ดำเนินการ|ทำ|ทดลอง|เริ่ม|หยุด|เปลี่ยน)|ไม่ตัดสินใจ|ไม่แนะนำ(?:ว่า)?|ควร(?:เลือก|ซื้อ|ขาย|ลงทุน|ดำเนินการ|ทำ|ทดลอง|เริ่ม|หยุด|เปลี่ยน)|แนะนำ(?:ว่า)?(?:ควร)?|ต้องดำเนิน|should\s+not\s+(?:choose|buy|sell|invest|proceed|do|try|pilot|start|stop|change)|should\s+(?:choose|buy|sell|invest|proceed|do|try|pilot|start|stop|change)|recommend)/i.test(value);
}

function classify(sentence: string): ClaimKind {
  if (/(อนุมัติแล้ว|decided|decision owner|ผู้อนุมัติ)/i.test(sentence)) return 'DECISION';
  if (hasRecommendationIntent(sentence)) return 'RECOMMENDATION';
  if (/(อาจ|เป็นไปได้|สมมติฐาน|hypothesis|if )/i.test(sentence)) return 'HYPOTHESIS';
  if (/(ตามแหล่ง|รายงานระบุ|source|อ้างอิง)/i.test(sentence)) return 'SOURCE_CLAIM';
  if (/(หมายความว่า|ตีความ|interpret)/i.test(sentence)) return 'INTERPRETATION';
  return 'OBSERVED_FACT';
}

function firstRecommendation(text: string): string {
  // Prefer an explicit recommendation/conclusion section. Exclude adversarial
  // objections so the strongest counterargument cannot become the recorded decision.
  const decisionBody = String(text || '').split(/\n#{1,6}\s*(?:Adversarial Review|การตรวจสอบเชิงโต้แย้ง)/i)[0];
  const sectionPattern = /(?:^|\n)#{1,6}\s*(?:\d+\.\s*)?(?:recommendation|ข้อเสนอ(?:แนะ)?|คำแนะนำ|ข้อสรุป|สรุปสั้น|ทางเลือกที่สาม)[^\n]*\n([\s\S]*?)(?=\n#{1,6}\s|$)/gi;
  const sectionCandidates: string[] = [];
  for (const match of decisionBody.matchAll(sectionPattern)) {
    const candidate = sentences(match[1]).find((sentence) => hasRecommendationIntent(sentence));
    if (candidate) sectionCandidates.push(candidate);
  }
  const candidate = sectionCandidates.at(-1)
    || sentences(decisionBody).filter((sentence) => hasRecommendationIntent(sentence)).at(-1);
  return candidate ? normalizeDecisionRecordField(candidate, 'ยังไม่มีข้อเสนอแนะที่ระบุชัดเจน') : 'ยังไม่มีข้อเสนอแนะที่ระบุชัดเจน';
}

/** Keep generated prose from leaking malformed Markdown/list fragments into structured fields. */
function normalizeDecisionRecordField(value: unknown, fallback: string): string {
  const normalized = String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:\d+[.)]|[-*+])\s*$/g, '')
    .replace(/^\s*(?:[-*+]\s*|\d+[.)]\s*)/, '')
    .trim();
  return normalized || fallback;
}

function stripModelDecisionRecord(text: string): string {
  return String(text || '').replace(/\n#{1,6}\s*Decision Record\b[\s\S]*$/i, '').trim();
}

function extractDecisionGaps(text: string, fallbackCount: number): string {
  const tagged = String(text || '').split('\n')
    .map((line) => line.trim())
    .filter((line) => /\[DECISION_GAP\]/i.test(line));
  if (tagged.length) return tagged.join(' | ');
  return fallbackCount > 0
    ? `ยังขาดข้อมูล ${fallbackCount} ประเด็นตามสถานะจากระบบ`
    : 'ไม่พบรายการ Decision Gap ที่มีโครงสร้าง; ต้องตรวจสอบว่าข้อมูลครบก่อนสรุป';
}

function normalizeEvidence(evidence: Array<unknown>): Array<{ id: string; source?: string; content?: string }> {
  return (Array.isArray(evidence) ? evidence : []).map((item, index) => {
    const value = item as Record<string, unknown>;
    return {
      id: String(value?.id || value?.evidenceId || `evidence-${index + 1}`),
      source: typeof value?.source === 'string' ? value.source : undefined,
      content: String(value?.content || value?.summary || value?.text || ''),
    };
  });
}

function consistencyWarnings(text: string, recommendation: string, conflictsCount: number, missingInfoCount: number): string[] {
  const warnings: string[] = [];
  if (conflictsCount > 0 && !/(เงื่อนไข|ทบทวน|ขัดแย้ง|conditional|review)/i.test(recommendation)) {
    warnings.push('Recommendation does not explicitly acknowledge conflicting evidence.');
  }
  if (missingInfoCount > 0 && /(ทันที|แน่นอน|always|must|ดีที่สุด|best)/i.test(recommendation)) {
    warnings.push('Recommendation is overly certain despite unresolved information gaps.');
  }
  const actionPairs = [
    { negative: /(?:ไม่ควร|ห้าม|ไม่อนุญาตให้)\s*(?:เลือก|ลงทุน|อนุมัติ|ดำเนินการ|เริ่ม|ทดลอง|ขยาย)/i, positive: /(?:ควร|ให้)\s*(?:เลือก|ลงทุน|อนุมัติ|ดำเนินการ|เริ่ม|ทดลอง|ขยาย)/i },
    { negative: /\b(?:do not|don't|must not|should not)\s+(?:choose|invest|approve|proceed|launch|deploy)\b/i, positive: /\b(?:should|must|recommend(?:ed)? to)\s+(?:choose|invest|approve|proceed|launch|deploy)\b/i },
  ];
  const bodyWithoutQuotedCounterarguments = String(text || '').split(/\n#{1,6}\s*(?:Adversarial Review|การตรวจสอบเชิงโต้แย้ง)/i)[0];
  for (const pair of actionPairs) {
    if (pair.negative.test(bodyWithoutQuotedCounterarguments) && pair.positive.test(bodyWithoutQuotedCounterarguments)) {
      warnings.push('Response contains opposing action recommendations; reconcile scope, conditions, and timing.');
      break;
    }
  }
  if (/(ห้ามดำเนินการ|do not proceed)/i.test(text) && /(ให้ดำเนินการ|proceed immediately)/i.test(text)) {
    warnings.push('Response contains mutually inconsistent execution guidance.');
  }
  return warnings;
}

function selfAuditWarnings(
  ledger: PreOutputQualityReport['claimLedger'],
  recommendation: string,
  decisionRequired: boolean
): string[] {
  if (!decisionRequired) return [];
  const warnings: string[] = [];
  const recommendationClaim = ledger.find((claim) => claim.kind === 'RECOMMENDATION' && claim.text === recommendation);
  if (recommendationClaim && recommendationClaim.verificationStatus !== 'VERIFIED' && recommendationClaim.verificationStatus !== 'PARTIALLY_VERIFIED') {
    warnings.push('Recommendation is not linked to supporting evidence.');
  }
  if (CAUSAL_LANGUAGE.test(recommendation) && recommendationClaim?.verificationStatus !== 'VERIFIED') {
    warnings.push('Causal recommendation lacks verified causal evidence.');
  }
  if (UNSUPPORTED_SUPERLATIVE.test(recommendation) && recommendationClaim?.verificationStatus !== 'VERIFIED') {
    warnings.push('Comparative or absolute recommendation lacks verified comparison evidence.');
  }
  if (ledger.some((claim) => claim.conflictingEvidenceIds.length > 0)) {
    warnings.push('One or more response claims have conflicting linked evidence.');
  }
  return warnings;
}

/**
 * P0 deterministic pre-publication control. It never fabricates evidence.
 * Claims are classified and linked to evidence before recommendations can be
 * presented as unconditional guidance. High-impact, ungrounded actions are
 * retained as a review-required record rather than an executable instruction.
 */
export function enforcePreOutputQuality(
  rawText: string,
  input: { query: string; evidence: Array<unknown>; conflictsCount?: number; missingInfoCount?: number; approvalRequired?: boolean; intent?: string }
): { text: string; report: PreOutputQualityReport } {
  const nonOperationalIntent = input.intent === 'PHILOSOPHICAL_ANALYSIS' || input.intent === 'META_INQUIRY';
  const explicitDecisionRequest = !nonOperationalIntent && DECISION_REQUEST.test(input.query);
  const engineeringInspectionOnly = ENGINEERING_CONTEXT.test(input.query)
    && INSPECTION_ONLY_ACTION.test(input.query)
    && !explicitDecisionRequest;
  // Inspection-only engineering work is analytical. An explicit choice/action
  // request still remains a decision even when the same query also says
  // "review", "analyze", "test", or mentions code/repo/deployment.
  const decisionRequired = explicitDecisionRequest && !engineeringInspectionOnly;
  // Impact is derived from the user's requested action/domain, never from model output.
  // This prevents generated prose from recursively triggering its own approval gate.
  const highImpactDomain = !nonOperationalIntent && HIGH_IMPACT_DOMAIN.test(input.query) && !engineeringInspectionOnly;
  const violations: string[] = [];
  let text = String(rawText || '').replace(CORRUPTION, '').trim();
  const taxonomyNormalization = normalizeEpistemicTags(text);
  text = taxonomyNormalization.text;
  violations.push(...taxonomyNormalization.issues);
  // Claims explicitly attributed to the user's prompt are USER_CLAIM, not verified FACT.
  text = text.replace(/(สิ่งที่รู้\s*\(จากโจทย์ที่ผู้ใช้ให้มา\)[\s\S]*?)(?=\n#{1,6}\s|\n\s*---|$)/i, (section) =>
    section.replace(/\[FACT\]/g, '[USER_CLAIM]')
  );
  text = text.replace(/\[FACT\](?=[^\n]*(?:ตามข้อกำหนดของโจทย์|ตามโจทย์ที่ผู้ใช้ให้มา))/g, '[USER_CLAIM]');
  // The model must never be the source of truth for the structured Decision Record.
  // Remove its free-form record before claim analysis; a deterministic record is rebuilt below.
  if (decisionRequired) text = stripModelDecisionRecord(text);

  if (!text) {
    return {
      text: 'ต้องทบทวน: ระบบไม่สามารถสร้างคำตอบที่ตรวจสอบได้ในขณะนี้',
      report: {
        decisionRequired,
        publicationStatus: 'REVIEW_REQUIRED',
        violations: ['Output is empty or contains invalid characters'],
        claimLedger: [],
        recommendationConsistency: { status: 'WARNING', warnings: ['No response is available for consistency review.'] },
        responseIntegrity: { status: 'WARNING', findings: [] },
      },
    };
  }

  const normalizedEvidence = normalizeEvidence(input.evidence);
  const ledger: PreOutputQualityReport['claimLedger'] = sentences(text).slice(0, 80).map((sentence) => {
    const kind = classify(sentence);
    if (kind === 'DECISION') {
      return { kind, text: sentence.slice(0, 240), evidenceStatus: 'NOT_APPLICABLE', verificationStatus: 'NOT_APPLICABLE', supportingEvidenceIds: [], conflictingEvidenceIds: [] };
    }
    if (nonOperationalIntent) {
      return {
        kind,
        text: sentence.slice(0, 240),
        evidenceStatus: 'NOT_APPLICABLE',
        verificationStatus: 'NOT_APPLICABLE',
        supportingEvidenceIds: [],
        conflictingEvidenceIds: [],
      };
    }
    const assessment = assessClaimEvidence({ claim: sentence, evidence: normalizedEvidence });
    const supportingEvidenceIds = assessment.links
      .filter((link) => link.relation === 'SUPPORTS')
      .map((link) => link.evidenceId);
    const conflictingEvidenceIds = assessment.links
      .filter((link) => link.relation === 'CONTRADICTS')
      .map((link) => link.evidenceId);
    // Evidence availability and verification are separate epistemic dimensions.
    // A linked support/conflict is available evidence even when it is not VERIFIED.
    // Verification status continues to control whether a recommendation is treated
    // as sufficiently grounded for unconditional guidance.
    const evidenceStatus: EvidenceStatus =
      supportingEvidenceIds.length > 0 || conflictingEvidenceIds.length > 0
        ? 'AVAILABLE'
        : 'MISSING';
    return {
      kind,
      text: sentence.slice(0, 240),
      evidenceStatus,
      verificationStatus: assessment.verificationStatus,
      supportingEvidenceIds,
      conflictingEvidenceIds,
    };
  });

  const extensions = buildDecisionQualityExtensions({
    query: input.query,
    claims: ledger,
    conflictsCount: input.conflictsCount || 0,
    missingInfoCount: input.missingInfoCount || 0,
    approvalRequired: Boolean(input.approvalRequired && decisionRequired),
  });
  const recommendation = firstRecommendation(text);
  const recommendationClaim = ledger.find((claim) => claim.kind === 'RECOMMENDATION' && claim.text === recommendation);
  const recommendationHasSupport = Boolean(
    recommendationClaim
    && recommendationClaim.supportingEvidenceIds.length > 0
    && (recommendationClaim.verificationStatus === 'VERIFIED' || recommendationClaim.verificationStatus === 'PARTIALLY_VERIFIED')
  );
  const consistency = consistencyWarnings(text, recommendation, input.conflictsCount || 0, input.missingInfoCount || 0);
  if (hasRecommendationIntent(recommendation) && !recommendationHasSupport) {
    consistency.push('Recommendation lacks governed semantic evidence support.');
  }
  const selfAudit = selfAuditWarnings(ledger, recommendation, decisionRequired);
  const needsConditionalScope = decisionRequired && hasRecommendationIntent(recommendation) && (
    !recommendationHasSupport || (input.conflictsCount || 0) > 0 || (input.missingInfoCount || 0) > 0
  );
  const highImpactNeedsReview = decisionRequired && highImpactDomain && !recommendationHasSupport;

  if (needsConditionalScope) {
    violations.push('Recommendation is incomplete, conflicting, or has unresolved gaps; converted to conditional guidance.');
    text = text.replace(recommendation, `คำแนะนำแบบมีเงื่อนไข (ต้องยืนยันตามบริบทและหลักฐาน): ${recommendation}`);
  }
  if (highImpactNeedsReview) violations.push('High-impact domain action requires domain-expert review before execution.');
  violations.push(...consistency, ...selfAudit);
  if ((input.conflictsCount || 0) > 0) violations.push('Conflicting evidence exists; recommendation must remain conditional.');
  if ((input.missingInfoCount || 0) > 0) violations.push('Unresolved information gaps exist.');

  if (highImpactNeedsReview && !/^ต้องทบทวนก่อนดำเนินการ:/u.test(text)) {
    text = `ต้องทบทวนก่อนดำเนินการ: คำแนะนำนี้อยู่ในขอบเขตผลกระทบสูงและยังไม่มีหลักฐานที่เชื่อมโยงเพียงพอ ต้องให้ผู้เชี่ยวชาญเฉพาะทางและผู้มีอำนาจอนุมัติ\n\n${text}`;
  }

  const approvalRequired = Boolean(decisionRequired && (input.approvalRequired || highImpactDomain));
  const decisionRecord = decisionRequired ? {
    currentRecommendation: recommendation,
    evidenceSupporting: recommendationHasSupport
      ? `มีหลักฐานที่เชื่อมโยงกับคำแนะนำ: ${recommendationClaim!.supportingEvidenceIds.join(', ')}`
      : 'ไม่พบหลักฐานสนับสนุนที่ผ่านเกณฑ์เชื่อมโยงและตรวจสอบสำหรับคำแนะนำนี้; ห้ามตีความว่าไม่มีหลักฐานอยู่จริง',
    evidenceAgainst: (input.conflictsCount || 0) > 0 || (recommendationClaim?.conflictingEvidenceIds.length || 0) > 0
      ? `พบประเด็นขัดแย้ง ${input.conflictsCount || recommendationClaim?.conflictingEvidenceIds.length || 0} รายการ${recommendationClaim?.conflictingEvidenceIds.length ? ` (Evidence IDs: ${recommendationClaim.conflictingEvidenceIds.join(', ')})` : ''}; ต้องตรวจสอบก่อนยืนยัน`
      : 'ไม่พบหลักฐานขัดแย้งที่เชื่อมโยงในชุด Evidence ที่รับเข้า; การไม่พบความขัดแย้งไม่ใช่หลักฐานยืนยันข้อเสนอ',
    unresolvedGaps: extractDecisionGaps(text, input.missingInfoCount || 0),
    conditionsThatChangeIt: highImpactDomain
      ? 'เมื่อพบหลักฐานใหม่ ข้อหักล้าง หรือข้อจำกัดที่เกี่ยวข้องกับการตัดสินใจนี้'
      : 'เมื่อพบหลักฐานใหม่ ข้อหักล้าง หรือสมมติฐานสำคัญเปลี่ยนแปลง',
    actionsAllowedNow: highImpactNeedsReview
      ? 'รวบรวมและตรวจสอบหลักฐานเพิ่มเติม; เปรียบเทียบทางเลือกก่อนดำเนินการ'
      : 'ตรวจสอบข้อมูลที่ยังขาดและเปรียบเทียบทางเลือกตามบริบท',
    actionsRequiringApproval: approvalRequired
      ? 'REQUIRED — การดำเนินการที่มีผลต่อบุคคล/ข้อมูล/การปฏิบัติงาน ต้องได้รับอนุมัติจากผู้มีอำนาจที่กำหนดก่อนดำเนินการ'
      : 'UNKNOWN — metadata ที่ได้รับไม่ได้ยืนยันว่าต้องอนุมัติหรือไม่; ตรวจสอบ policy และผู้มีอำนาจก่อนดำเนินการที่มีผลกระทบ; ห้ามตีความว่าได้รับอนุมัติแล้ว',
    decisionOwner: approvalRequired ? 'ผู้มีอำนาจตัดสินใจ/ผู้อนุมัติที่องค์กรกำหนด; ยังไม่มีข้อมูลระบุบทบาทหรือบุคคล' : 'ผู้ใช้หรือผู้รับผิดชอบการตัดสินใจ',
    reviewTrigger: 'มีหลักฐานใหม่, พบความขัดแย้ง, หรือบริบท/ความเสี่ยงเปลี่ยนแปลง',
  } : undefined;

  if (decisionRecord) {
    // Always render the canonical record from validated fields; never preserve a model-authored variant.
    const fields = [
      ['Current recommendation', decisionRecord.currentRecommendation],
      ['Evidence supporting it', decisionRecord.evidenceSupporting],
      ['Evidence against it', decisionRecord.evidenceAgainst],
      ['Unresolved gaps', decisionRecord.unresolvedGaps],
      ['Conditions that change it', decisionRecord.conditionsThatChangeIt],
      ['Actions allowed now', decisionRecord.actionsAllowedNow],
      ['Actions requiring approval', decisionRecord.actionsRequiringApproval],
      ['Decision owner', decisionRecord.decisionOwner],
      ['Review trigger', decisionRecord.reviewTrigger],
    ] as const;
    const record = fields.map(([label, value]) => `- **${label}:** ${normalizeDecisionRecordField(value, 'ยังไม่มีข้อมูลที่ยืนยันได้')}`).join('\n');
    text = `${stripModelDecisionRecord(text)}\n\n### Decision Record\n${record}`.trim();
  }

  const responseIntegrity = auditResponseIntegrity(text);
  for (const finding of responseIntegrity.findings) {
    violations.push(`${finding.code}: ${finding.message}`);
  }

  const taxonomyValidation = validatePcaTaxonomy(text);
  if (!taxonomyValidation.valid) {
    violations.push(`Non-canonical epistemic tags remain: ${taxonomyValidation.invalidTags.join(', ')}`);
  }

  return {
    text,
    report: {
      decisionRequired,
      publicationStatus: highImpactNeedsReview ? 'REVIEW_REQUIRED' : (violations.length ? 'REVISED' : 'PASS'),
      violations,
      claimLedger: ledger,
      recommendationConsistency: { status: consistency.length ? 'WARNING' : 'PASS', warnings: consistency },
      responseIntegrity,
      extensions,
      decisionRecord,
    },
  };
}
