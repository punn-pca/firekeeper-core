import { ADVERSARIAL_VERIFIER_SYSTEM_PROMPT, parseAdversarialVerifierResult, adversarialResultToRelations, type AdversarialVerifierEvidence, type AdversarialVerifierResult } from '../../utils/adversarialVerifierContract';
export * from '../../utils/adversarialVerifierContract';

export interface AdversarialVerifierLlmOptions {
  provider?: string;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  ollamaBaseUrl?: string;
  signal?: AbortSignal;
}

/**
 * Production semantic verification boundary. Provider errors and malformed output
 * fail closed by returning no semantic relations; callers must keep the claim
 * UNVERIFIED rather than guessing from lexical overlap.
 */
export async function verifyClaimAgainstEvidence(
  claim: string,
  evidence: AdversarialVerifierEvidence[],
  llmOptions: AdversarialVerifierLlmOptions,
  invoke?: (prompt: string, options: any) => Promise<{ text: string }>
): Promise<{ result: AdversarialVerifierResult; relations: Array<{ evidenceId: string; relation: 'SUPPORTS' | 'CONTRADICTS' }> } | null> {
  const usableEvidence = (Array.isArray(evidence) ? evidence : []).filter((item) => item?.id && item?.content);
  if (!String(claim || '').trim() || usableEvidence.length === 0) return null;

  try {
    const call = invoke || (await import('./unifiedLlm')).callUnifiedLlmContent;
    const prompt = JSON.stringify({
      claim: String(claim).trim(),
      evidence: usableEvidence.map((item) => ({
        id: item.id,
        source: item.source || '',
        content: item.content,
        sourceUrl: item.sourceUrl || undefined,
        locator: item.locator || undefined,
        documentId: item.documentId || undefined,
      })),
      task: 'Decompose the claim into atomic propositions and test entailment, contradiction, silence, and unsupported paraphrase. Cite evidence only by the supplied evidence id.'
    });
    const response = await call(prompt, {
      ...llmOptions,
      systemInstruction: ADVERSARIAL_VERIFIER_SYSTEM_PROMPT,
      temperature: 0,
      maxOutputTokens: 1800,
    });
    const validEvidenceIds = new Set(usableEvidence.map((item) => item.id));
    const result = parseAdversarialVerifierResult(response.text, validEvidenceIds);
    return { result, relations: adversarialResultToRelations(result, validEvidenceIds) };
  } catch {
    return null;
  }
}
