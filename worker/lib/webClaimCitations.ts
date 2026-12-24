import type { ClaimEvidenceItem, EvidenceLink } from '../../src/utils/claimEvidenceMatrix';
import { isClaimIntroHeading } from '../../src/utils/claimHeading';
import { publicWebUrl } from '../../src/utils/publicWebUrl';
import { normalizeTaxonomyType } from '../../src/utils/taxonomyTokens';

type RetrievedSource = { id: string; source: string; sourceUrl: string; content: string };
const marker = /\{\{cite:([^{}\n]{1,100})\}\}/gi;
const taggedClaim = /^\s*(?:[-+*]\s+|\d+[.)]\s+)?\s*\[([A-Z_]+)\]\s+(.+)$/;
const inlineLink = /\[[^\]\n]+\]\(<?(https:\/\/[^\s>)]+)>?\)/gi;

export function formatClaimCitationGuide(items: RetrievedSource[]): string {
  if (!items.length) return '';
  return [
    'CITATION SYNTAX (not epistemic tags): for a claim that actually uses an excerpt, put its exact {{cite:ID}} at the end of the same tagged claim line. Do not cite an entire section or append citations to uncited facts. A retrieved citation is not independent verification. Do not invent IDs or URLs.',
    JSON.stringify(items.map(({ id, source, sourceUrl }) => ({ id, source, sourceUrl }))),
  ].join('\n');
}

export function resolveWebClaimCitations(response: string, retrieved: RetrievedSource[]): {
  text: string;
  claims: ClaimEvidenceItem[];
  claimLineIndexes: number[];
} {
  const evidence = new Map<string, RetrievedSource>();
  const urls = new Map<string, string>();
  for (const item of retrieved) {
    const url = publicWebUrl(item.sourceUrl);
    if (!url) continue;
    evidence.set(item.id, { ...item, sourceUrl: url });
    if (!urls.has(url)) urls.set(url, item.id);
  }
  const claims: ClaimEvidenceItem[] = [];
  const claimLineIndexes: number[] = [];
  let fence: string | null = null;
  const text = response.split('\n').map((line, lineIndex) => {
    const fenceMatch = line.trimStart().match(/^`{3,}|^~{3,}/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[0];
      else if (fence[0] === fenceMatch[0][0] && fenceMatch[0].length >= fence.length && line.trim() === fenceMatch[0]) fence = null;
      return line;
    }
    if (fence) return line;
    const clean = line.replace(marker, '').trimEnd();
    if (claims.length >= 40) return clean;
    const match = clean.match(taggedClaim);
    const tag = match && normalizeTaxonomyType(match[1]);
    if (!tag || !match) return clean;
    // Only citations on the same tagged statement; never inherit a nearby sources list.
    const ids = new Set([
      ...Array.from(line.matchAll(marker), m => m[1].trim()),
      ...Array.from(clean.matchAll(inlineLink), m => urls.get(publicWebUrl(m[1]) || '') || ''),
    ].filter(id => evidence.has(id)));
    const claimText = match[2].replace(inlineLink, m => m.slice(1, m.indexOf(']'))).trim();
    if (!claimText || isClaimIntroHeading(claimText)) return clean;
    const links: EvidenceLink[] = Array.from(ids).map(id => {
      const item = evidence.get(id)!;
      return { evidence_id: id, source_name: item.source, source_url_or_locator: item.sourceUrl,
        relation: 'CONTEXTUAL', relevance_score: null, credibility_score: null, citation_quote: item.content.slice(0, 200) };
    });
    claimLineIndexes.push(lineIndex);
    claims.push({
      claim_id: `CLM-WEB-${claims.length + 1}`, claim_text: claimText,
      category: tag === 'FACT' ? 'FACT' : tag === 'INFERENCE' ? 'INFERENCE' : tag === 'HYPOTHESIS' ? 'HYPOTHESIS' : 'MODEL_OUTPUT_CLAIM',
      epistemic_tag: `[${tag}]`, status: 'UNTESTED', confidence_score: null,
      supporting_evidence_count: 0, counter_evidence_count: 0, evidence_links: links,
      verification_rationale: links.length ? 'เชื่อมกับแหล่งที่อ้างในข้อนี้ ไม่ใช่การยืนยันข้อเท็จจริงโดยอิสระ' : 'ไม่พบการอ้างถึงแหล่งที่ดึงมาในข้อนี้',
    });
    const existing = new Set(Array.from(clean.matchAll(inlineLink), m => publicWebUrl(m[1])));
    const added = links.filter(link => !existing.has(link.source_url_or_locator)).map((link, i) =>
      `[แหล่ง ${i + 1}](<${link.source_url_or_locator}>)`);
    return [clean, ...added].filter(Boolean).join(' ');
  }).join('\n');
  return { text, claims, claimLineIndexes };
}
