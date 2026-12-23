import { normalizePublicationSources } from '../../src/utils/publicationSources';
import { governWorkerResponse, UNCALIBRATED_CONFIDENCE } from '../lib/claimPublicationGate';
import { callLlmOnce, UNIFIED_MODEL_STANDARD_ID, type ResolvedProviderConfig } from '../lib/llm';
import { sha256Hex } from '../lib/crypto';
import { assertThaiPublication, repairThaiPublication } from './pcaThaiLanguageGate';
import { preserveCloudflareIncidentWindow, standardizeModelResponse } from './pcaPromptService';

export const PCA_ADVISORY_GOVERNANCE_STATUS = 'ADVISORY_COMPLETED' as const;

/**
 * Single publication boundary for every Worker entry point. The output, tags,
 * claim matrix, confidence and hash come from the same post-review text.
 * HTTP adapters must persist auditFields before returning or streaming text.
 */
export async function preparePcaPublication(input: {
  providerConfig: ResolvedProviderConfig;
  rawText: string;
  question?: string;
  reasoningCharacters: number;
  modelTokens: number;
  disableModelFallback?: boolean;
  sources: Parameters<typeof governWorkerResponse>[1];
}) {
  const standardized = standardizeModelResponse(input.rawText);
  const question = input.question ?? '';
  const language = await repairThaiPublication(standardized.text, question, (system, prompt, signal) =>
    callLlmOnce(input.providerConfig, [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      { temperature: 0, maxTokens: 3000, signal, disableModelFallback: true }));
  const groundedText = preserveCloudflareIncidentWindow(language.text, question);
  const sources = normalizePublicationSources(input.sources);
  const governed = await governWorkerResponse(groundedText, sources, (system, prompt, signal) =>
    callLlmOnce(input.providerConfig, [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      { temperature: 0, maxTokens: 1800, signal, disableModelFallback: input.disableModelFallback }));
  assertThaiPublication(governed.text, question);
  const detectedTags = standardizeModelResponse(governed.text).detectedTags;
  const tagsNormalized = standardized.tagsNormalized || governed.text !== groundedText;
  const thinkStripped = standardized.thinkStripped || input.reasoningCharacters > 0;
  const auditFields = {
    claim_evidence_matrix: governed.claims,
    publication_sources: sources.map(source => ({ ...source, content: source.content.slice(0, 1000) })),
    claim_publication_review: governed.review,
    confidence: UNCALIBRATED_CONFIDENCE,
    published_response_sha256: await sha256Hex(governed.text),
    published_response_characters: governed.text.length,
    governance_status: PCA_ADVISORY_GOVERNANCE_STATUS,
  };
  return {
    text: governed.text,
    totalTokens: input.modelTokens + language.tokens + governed.verifierTokens,
    governanceStatus: PCA_ADVISORY_GOVERNANCE_STATUS,
    auditFields,
    taxonomyMetadata: {
      detected_taxonomy_tags: detectedTags,
      tags_normalized: tagsNormalized,
      think_scratchpad_stripped: thinkStripped,
    },
    traceOutput: {
      standard_id: UNIFIED_MODEL_STANDARD_ID,
      taxonomy_tags_count: detectedTags.length,
      tags_normalized: tagsNormalized,
      think_stripped: thinkStripped,
      incident_window_corrected: groundedText !== language.text,
      thai_language_repaired: language.repaired,
      language_repair_tokens: language.tokens,
      claim_review_policy: governed.review.policy,
      claim_review_attempted: governed.review.attempted,
      claim_review_completed: governed.review.completed,
      claim_review_independent: governed.review.independent_verification,
    },
  };
}
