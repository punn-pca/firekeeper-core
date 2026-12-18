// A returned source is a link for the reader, not a URL for the server to fetch.
export function publicWebUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 2048 || /[\s\u0000-\u001f\u007f\\]/.test(raw) || !/^https:\/\//i.test(raw)) return;
  try {
    const url = new URL(raw);
    const hostname = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
    if (!/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(hostname)) return;
    if (/\.(?:localhost|local|internal|invalid|test|example|onion)$/i.test(hostname)) return;
    return url.href;
  } catch {
    return;
  }
}
