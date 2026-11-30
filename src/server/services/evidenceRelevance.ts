/**
 * Conservative lexical relevance gate for request-scoped evidence.
 *
 * This is a retrieval filter, not semantic entailment or claim verification.
 * It must never promote evidence to VERIFIED.
 */
export type EvidenceRelevance = 'HIGH' | 'MEDIUM' | 'LOW' | 'IRRELEVANT';

export interface EvidenceRelevanceResult {
  relevance: EvidenceRelevance;
  reason: string;
  matched_terms: number;
  query_terms: number;
  coverage: number;
}

function terms(value: string): Set<string> {
  const normalized = String(value || '').normalize('NFKC').toLowerCase();
  const words = normalized.match(/[\\p{L}\\p{N}]+/gu) || [];
  const result = new Set<string>();
  for (const word of words) {
    if (/^[\\x00-\\x7F]+$/.test(word)) {
      if (word.length > 2) result.add(word);
      continue;
    }
    // Thai and other scripts commonly omit spaces. Character trigrams provide
    // a conservative lexical overlap signal without claiming semantic meaning.
    const compact = word.replace(/\\s+/g, '');
    if (compact.length <= 3) result.add(compact);
    else {
      for (let i = 0; i <= compact.length - 3; i++) result.add(compact.slice(i, i + 3));
    }
  }
  return result;
}

export function assessEvidenceRelevance(
  content: string,
  query: string,
  intentType = 'GENERAL',
): EvidenceRelevanceResult {
  const queryTerms = terms(query);
  const contentTerms = terms(content);
  if (queryTerms.size === 0 || contentTerms.size === 0) {
    return { relevance: 'IRRELEVANT', reason: 'No usable query or evidence terms.', matched_terms: 0, query_terms: queryTerms.size, coverage: 0 };
  }

  const matched = [...queryTerms].filter((term) => contentTerms.has(term)).length;
  const coverage = matched / queryTerms.size;

  // Meta-inquiry keywords count only when they occur in BOTH the query and
  // evidence. The query must not be allowed to validate itself.
  if (intentType === 'META_INQUIRY') {
    const metaKeywords = ['trace', 'reasoning', 'stage', 'runtime', 'logic', 'confidence', 'bayesian', 'intent', 'evidence', 'governance'];
    const queryMeta = metaKeywords.filter((term) => query.toLowerCase().includes(term));
    const matchedMeta = queryMeta.filter((term) => content.toLowerCase().includes(term)).length;
    if (matchedMeta >= 2) {
      return { relevance: 'HIGH', reason: 'Multiple runtime/governance terms occur in both query and evidence.', matched_terms: matchedMeta, query_terms: Math.max(queryMeta.length, 1), coverage: matchedMeta / Math.max(queryMeta.length, 1) };
    }
  }

  // DOCUMENT_ANALYSIS is not a relevance exemption: unrelated non-empty files
  // must not be admitted merely because the user asked to analyze a document.
  if (matched >= 3 && coverage >= 0.2) {
    return { relevance: 'HIGH', reason: 'Strong lexical overlap with the request.', matched_terms: matched, query_terms: queryTerms.size, coverage };
  }
  if (matched >= 2 && coverage >= 0.08) {
    return { relevance: 'MEDIUM', reason: 'Partial lexical overlap with the request.', matched_terms: matched, query_terms: queryTerms.size, coverage };
  }
  return {
    relevance: 'IRRELEVANT',
    reason: 'No sufficient lexical overlap; retained only as a rejected retrieval diagnostic.',
    matched_terms: matched,
    query_terms: queryTerms.size,
    coverage,
  };
}

export function isAdmissibleEvidenceRelevance(relevance: EvidenceRelevance): boolean {
  return relevance === 'HIGH' || relevance === 'MEDIUM';
}
