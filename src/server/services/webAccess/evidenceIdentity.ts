/**
 * Stable identifier for a retrieved web source. The identifier is derived from
 * its canonical URL (or title + publisher fallback), not its array position.
 * Two independent 32-bit FNV-1a passes provide a compact deterministic key.
 */
export function createStableWebEvidenceId(sourceUrl: string, title = '', publisher = ''): string {
  const identity = String(sourceUrl || '').trim() || `${publisher.trim()}|${title.trim()}`;
  const input = identity.toLowerCase();
  const hash32 = (seed: number): number => {
    let hash = seed >>> 0;
    for (let index = 0; index < input.length; index++) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  };
  const high = hash32(0x811c9dc5).toString(16).padStart(8, '0');
  const low = hash32(0x9e3779b9).toString(16).padStart(8, '0');
  return `web-${high}${low}`;
}

