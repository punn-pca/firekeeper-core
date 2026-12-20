/** Lexical policy check only; this is not semantic classification or image OCR. */
export function findRestrictedTopic(policy: { restrictedTopics: readonly string[] } | null, texts: readonly string[]): string | null {
  if (!policy || !policy.restrictedTopics.length) return null;
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[-_\s]+/g, ' ').trim();
  const corpus = texts.map(normalize);
  return policy.restrictedTopics.find(topic => {
    const normalized = normalize(topic);
    return normalized !== '' && corpus.some(text => text.includes(normalized));
  }) ?? null;
}
