export type CanonicalAnswerAlignment = 'MATCHED' | 'MISMATCH' | 'NOT_APPLICABLE';

export interface CanonicalReasoningObject {
  schema_version: 'PCA-CANONICAL-REASONING-v1';
  hypotheses: Array<{
    id: string;
    claim: string;
    evidence_ids: string[];
    prior: number | null;
    likelihood: number | null;
    posterior: number | null;
    status: string;
  }>;
  evidence: Array<{
    id: string;
    source: string;
    evidence_status: string;
  }>;
  answer_hypothesis_refs: string[];
  unresolved_answer_hypothesis_refs: string[];
  answer_alignment_status: CanonicalAnswerAlignment;
  logical: {
    extraction_status: string;
    premise_count: number;
    inference_step_count: number;
    validity: string;
    soundness: string;
  };
}

function canonicalHypothesisId(value: string): string | null {
  const match = value.toUpperCase().match(/^H-?(\d{1,3})$/);
  if (!match) return null;
  return `H-${String(Number(match[1])).padStart(3, '0')}`;
}

/**
 * Creates the single structured reasoning record consumed by Stage 11 and Trace.
 * Values are copied from runtime outputs; this function never invents evidence,
 * probabilities, logical verdicts, or hypotheses.
 */
export function buildCanonicalReasoningObject(input: {
  hypotheses?: unknown;
  evidence?: unknown;
  answer: string;
  logicalExtraction?: any;
  logicalValidation?: any;
}): CanonicalReasoningObject {
  const rawHypotheses = Array.isArray(input.hypotheses) ? input.hypotheses : [];
  const rawEvidence = Array.isArray(input.evidence) ? input.evidence : [];
  const hypotheses = rawHypotheses.map((item: any, index) => ({
    id: `H-${String(index + 1).padStart(3, '0')}`,
    claim: typeof item === 'string' ? item : String(item?.claim || ''),
    evidence_ids: Array.isArray(item?.evidenceIds) ? item.evidenceIds.filter((id: unknown): id is string => typeof id === 'string') : [],
    prior: typeof item?.prior === 'number' ? item.prior : null,
    likelihood: typeof item?.likelihood === 'number' ? item.likelihood : null,
    posterior: typeof item?.posterior === 'number' ? item.posterior : null,
    status: String(item?.status || 'UNASSESSED'),
  })).filter((item) => item.claim.length > 0);
  const evidence = rawEvidence.map((item: any) => ({
    id: String(item?.id || ''),
    source: String(item?.source || ''),
    evidence_status: String(item?.evidence_status || item?.verificationStatus || 'UNVERIFIED'),
  })).filter((item) => item.id.length > 0);
  const knownIds = new Set(hypotheses.map((item) => item.id));
  const answerRefs = new Set<string>();
  const referencePattern = /\bH(?:-?\d{1,3})\b/gi;
  for (const match of input.answer.matchAll(referencePattern)) {
    const normalized = canonicalHypothesisId(match[0]);
    if (normalized) answerRefs.add(normalized);
  }
  const answerHypothesisRefs = [...answerRefs].sort();
  const unresolved = answerHypothesisRefs.filter((id) => !knownIds.has(id));
  const extraction = input.logicalExtraction || {};
  const validation = input.logicalValidation || {};
  return {
    schema_version: 'PCA-CANONICAL-REASONING-v1',
    hypotheses,
    evidence,
    answer_hypothesis_refs: answerHypothesisRefs,
    unresolved_answer_hypothesis_refs: unresolved,
    answer_alignment_status: answerHypothesisRefs.length === 0
      ? 'NOT_APPLICABLE'
      : unresolved.length > 0 ? 'MISMATCH' : 'MATCHED',
    logical: {
      extraction_status: String(extraction.status || 'NOT_ATTEMPTED'),
      premise_count: Array.isArray(extraction.premises) ? extraction.premises.length : 0,
      inference_step_count: Array.isArray(extraction.inference_steps) ? extraction.inference_steps.length : 0,
      validity: String(validation.validity || 'NOT_ASSESSED'),
      soundness: String(validation.soundness || 'NOT_ASSESSED'),
    },
  };
}
