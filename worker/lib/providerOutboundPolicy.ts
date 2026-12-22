/**
 * Worker fetch does not offer a per-request DNS-pinned resolver. Do not
 * accept arbitrary DNS destinations from a request: only provider origins
 * and independently operator-approved origins can be used.
 */
export function parseProviderBaseUrl(raw: string): URL {
  let url: URL;
  try {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 2048) throw new Error();
    url = new URL(trimmed);
  } catch {
    throw new Error('INVALID_PROVIDER_BASE_URL');
  }
  const labels = url.hostname.split('.');
  const suffix = labels.at(-1) || '';
  const dnsHostname = labels.length > 1
    && labels.every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
    && /[a-z]/i.test(suffix)
    && !['localhost', 'local', 'internal', 'home', 'lan', 'onion', 'invalid', 'test'].includes(suffix);
  if (
    url.protocol !== 'https:' || !dnsHostname || url.port ||
    url.username || url.password || url.search || url.hash
  ) {
    throw new Error('UNSAFE_PROVIDER_BASE_URL');
  }
  return url;
}

export function approvedProviderOrigins(raw: string | undefined): ReadonlySet<string> {
  const origins = new Set<string>();
  for (const item of (raw || '').split(',')) {
    if (!item.trim()) continue;
    const parsed = parseProviderBaseUrl(item);
    if (parsed.pathname !== '/') throw new Error('INVALID_PROVIDER_ORIGIN_CONFIGURATION');
    origins.add(parsed.origin);
  }
  return origins;
}
