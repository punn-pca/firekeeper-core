import { EvidenceItem, DecisionRelevance, CounterfactualImpact, ConflictRecord } from '../../types';

/**
 * PCA v3.0 Epistemic Analysis Service.
 * Deterministic checks identify review candidates; they do not perform semantic
 * verification or promote evidence to FACT/VERIFIED.
 */

export function evaluateDecisionRelevance(query: string, item: EvidenceItem): DecisionRelevance {
  const q = query.toLowerCase();
  const text = item.content.toLowerCase();
  const keywords = q.split(/\s+/).filter(t => t.length > 3);
  let matches = 0;
  for (const keyword of keywords) if (text.includes(keyword)) matches++;
  const overlap = keywords.length > 0 ? matches / keywords.length : 0;
  const hasUrgentModifier = /(must|required|essential|critical|mandatory|necessary|ควร|ต้อง|จำเป็น)/i.test(text);
  if (overlap > 0.7 || (overlap >= 0.2 && hasUrgentModifier)) return 'CRITICAL';
  if (overlap > 0.2) return 'RELEVANT';
  return 'NON_CRITICAL';
}

/** Qualitative counterfactual heuristic; not a calibrated impact estimate. */
export function performCounterfactualAudit(item: EvidenceItem): CounterfactualImpact {
  if (item.relevance === 'CRITICAL') {
    if (typeof item.credibilityScore === 'number' && item.credibilityScore > 80) return 'DECISION_CRITICAL';
    return 'HIGH_IMPACT';
  }
  if (item.relevance === 'RELEVANT') return 'LOW_IMPACT';
  return 'NO_IMPACT';
}

const OPPOSING_TERMS: Array<{ positive: string[]; negative: string[] }> = [
  { positive: ['ปลอดภัย'], negative: ['ไม่ปลอดภัย', 'อันตราย'] },
  { positive: ['safe'], negative: ['unsafe', 'dangerous'] },
  { positive: ['ใช่'], negative: ['ไม่ใช่'] },
  { positive: ['yes'], negative: ['no'] },
  { positive: ['อนุมัติ'], negative: ['ไม่อนุมัติ', 'ปฏิเสธ'] },
  { positive: ['approved'], negative: ['rejected', 'denied'] },
  { positive: ['เพิ่มขึ้น', 'เพิ่ม'], negative: ['ลดลง', 'ลด'] },
  { positive: ['increase', 'increased', 'rising'], negative: ['decrease', 'decreased', 'falling'] },
  { positive: ['สูง'], negative: ['ต่ำ'] },
  { positive: ['high'], negative: ['low'] },
  { positive: ['มี'], negative: ['ไม่มี'] },
  { positive: ['present', 'exists'], negative: ['absent', 'missing'] },
  { positive: ['จริง'], negative: ['เท็จ', 'ไม่จริง'] },
  { positive: ['true'], negative: ['false'] }
];

const STOP_WORDS = new Set([
  // Function words and generic operational language are not useful for
  // establishing that two statements concern the same subject.
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'during', 'while',
  'in', 'on', 'at', 'by', 'to', 'of', 'as', 'it', 'its', 'a', 'an',
  'normal', 'operation', 'operations', 'system', 'currently',
  'เป็น', 'และ', 'หรือ', 'ของ', 'ที่', 'ใน', 'ได้', 'ให้', 'จาก',
  'โดย', 'ว่า', 'ซึ่ง', 'แต่'
]);

function tokenizeEvidence(text: string): string[] {
  return String(text || '')
    .toLocaleLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .split(/[\s,.;:!?()[\]{}"'“”‘’/\\|]+/)
    .map(token => token.trim())
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token));
}

function hasTerm(tokens: Set<string>, term: string): boolean {
  // Whole-token matching prevents negated Thai phrases and safe/unsafe
  // English words from accidentally matching both sides of a polarity pair.
  return tokens.has(term);
}

/**
 * Detects a possible contradiction between two evidence items.
 * Requires an explicit opposing-term signal plus at least two shared context
 * tokens. The result is a review candidate, never a verified semantic finding.
 */
export function detectConflicts(itemA: EvidenceItem, itemB: EvidenceItem): ConflictRecord | null {
  if (!itemA?.content?.trim() || !itemB?.content?.trim() || itemA.id === itemB.id) return null;

  const tokensA = new Set(tokenizeEvidence(itemA.content));
  const tokensB = new Set(tokenizeEvidence(itemB.content));
  const sharedContext = [...tokensA].filter(token => tokensB.has(token) && !OPPOSING_TERMS.some(pair =>
    pair.positive.includes(token) || pair.negative.includes(token)
  ));
  if (sharedContext.length < 2) return null;

  const opposingSignal = OPPOSING_TERMS.some(({ positive, negative }) => {
    const aPositive = positive.some(term => hasTerm(tokensA, term));
    const aNegative = negative.some(term => hasTerm(tokensA, term));
    const bPositive = positive.some(term => hasTerm(tokensB, term));
    const bNegative = negative.some(term => hasTerm(tokensB, term));
    return (aPositive && bNegative && !aNegative && !bPositive) ||
      (aNegative && bPositive && !aPositive && !bNegative);
  });
  if (!opposingSignal) return null;

  const decisionCritical = itemA.relevance === 'CRITICAL' || itemB.relevance === 'CRITICAL';
  return {
    id: `conflict-${itemA.id}-${itemB.id}`,
    sourceA: itemA.source,
    sourceB: itemB.source,
    type: 'CONTRADICTION',
    severity: decisionCritical ? 'HIGH' : 'MEDIUM',
    description: `Potential contradiction candidate: opposing wording appears with shared context (${sharedContext.slice(0, 6).join(', ')}). This lexical signal requires semantic or human review and does not establish which item is correct.`,
    impactOnDecision: decisionCritical ? 'HIGH' : 'MEDIUM',
    resolutionStatus: 'UNDER_REVIEW'
  };
}
