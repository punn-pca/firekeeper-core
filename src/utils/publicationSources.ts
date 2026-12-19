import { publicWebUrl } from './publicWebUrl';

export type PublicationSource = {
  id: string;
  source: string;
  sourceUrl: string;
  content: string;
};

/** Only recorded, build-time/runtime fetched excerpts qualify; links in model text cannot create a source. */
export function normalizePublicationSources(rows: readonly unknown[]): PublicationSource[] {
  const sources = new Map<string, PublicationSource>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const { id, source, sourceUrl, content } = row as Partial<PublicationSource>;
    const url = typeof sourceUrl === 'string' && publicWebUrl(sourceUrl);
    if (typeof id !== 'string' || !id.trim() || sources.has(id)
      || typeof source !== 'string' || !source.trim() || !url
      || typeof content !== 'string' || !content.trim()) continue;
    sources.set(id, { id, source, sourceUrl: url, content });
  }
  return [...sources.values()];
}

export function getPublishedTurnSources(state: {
  publication_sources?: unknown;
  claim_evidence_matrix?: unknown;
  web_evidence?: unknown;
  external_evidence?: unknown;
} | null | undefined): PublicationSource[] | undefined {
  if (Array.isArray(state?.publication_sources)) return normalizePublicationSources(state.publication_sources);
  // Older Worker turns may already contain their same-turn source rows. Never reconstruct from cited URLs alone.
  if (!Array.isArray(state?.claim_evidence_matrix)
    || (!Array.isArray(state?.web_evidence) && !Array.isArray(state?.external_evidence))) return undefined;
  return normalizePublicationSources([
    ...(Array.isArray(state?.web_evidence) ? state.web_evidence : []),
    ...(Array.isArray(state?.external_evidence) ? state.external_evidence : []),
  ]);
}
