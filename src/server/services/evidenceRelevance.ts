/**
 * Conservative lexical relevance gate for request-scoped evidence.
 *
 * This is a retrieval filter, not semantic entailment or claim verification.
 * It must never promote evidence to VERIFIED.
 */
export type EvidenceRelevance = 'HIGH' | 'MEDIUM' | 'USER_SELECTED_SCOPE' | 'LOW' | 'IRRELEVANT';

export interface EvidenceRelevanceResult {
  relevance: EvidenceRelevance;
  reason: string;
  matched_terms: number;
  query_terms: number;
  coverage: number;
}

function terms(value: string): Set<string> {
  const normalized = String(value || '').normalize('NFKC').toLowerCase();
  const words = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  const result = new Set<string>();
  for (const word of words) {
    if (/^[\x00-\x7F]+$/.test(word)) {
      if (word.length > 2) result.add(word);
      continue;
    }
    // Thai and other scripts commonly omit spaces. Character trigrams provide
    // a conservative lexical overlap signal without claiming semantic meaning.
    const compact = word.replace(/\s+/g, '');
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
  sourceScope: 'USER_ATTACHMENT' | 'RETRIEVED' = 'RETRIEVED',
): EvidenceRelevanceResult {
  const queryTerms = terms(query);
  const contentTerms = terms(content);
  if (queryTerms.size === 0 || contentTerms.size === 0) {
    return { relevance: 'IRRELEVANT', reason: 'No usable query or evidence terms.', matched_terms: 0, query_terms: queryTerms.size, coverage: 0 };
  }

  const matched = [...queryTerms].filter((term) => contentTerms.has(term)).length;

  // A generic request to summarize/review an explicitly attached file makes
  // that attachment in-scope by user selection, not by semantic relevance.
  // Keep this distinct from HIGH/MEDIUM so clients cannot present it as a
  // query-match or factual verification.
  const genericDocumentRequest = /^\s*(?:please\s+)?(?:summari[sz]e|review|analy[sz]e|read|explain)\s+(?:this\s+)?(?:file|document)(?:\s+please)?[.!?\s]*$/i.test(query.trim())
    || /^\s*(?:ช่วย)?(?:สรุป|วิเคราะห์|อ่าน|อธิบาย)(?:เนื้อหา)?(?:ไฟล์|เอกสาร)(?:นี้)?(?:ให้หน่อย|ด้วย)?[.!?\s]*$/u.test(query.trim());
  if (intentType === 'DOCUMENT_ANALYSIS' && sourceScope === 'USER_ATTACHMENT' && genericDocumentRequest) {
    return { relevance: 'USER_SELECTED_SCOPE', reason: 'The user explicitly selected this attachment for a generic document-analysis request; no semantic relevance is claimed.', matched_terms: matched, query_terms: queryTerms.size, coverage: queryTerms.size ? matched / queryTerms.size : 0 };
  }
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
  return relevance === 'HIGH' || relevance === 'MEDIUM' || relevance === 'USER_SELECTED_SCOPE';
}
/**
 * Persistent user-owned documents are a separate memory surface. They are
 * retrieved only when the user explicitly requests their saved document
 * library; ordinary questions and current-turn attachments do not opt in.
 */
export function isExplicitDocumentLibraryRequest(query: string): boolean {
  return /(?:ค้นหา|ค้น|ดึง|อ้างอิง|ใช้ข้อมูลจาก|จาก).{0,36}(?:เอกสาร(?:ของฉัน|ที่บันทึกไว้|ในคลัง)|คลังเอกสาร|ไฟล์ที่เคยอัปโหลด|ฐานเอกสาร)/i.test(String(query || ''))
    || /(?:search|retrieve|look up|use|from).{0,48}(?:my documents|document library|uploaded files|knowledge base)/i.test(String(query || ''));
}
