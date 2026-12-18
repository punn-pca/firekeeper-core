import assert from 'node:assert/strict';
import { formatPublicWebEvidence, retrieveWorkerExternalEvidence, searchPublicWeb } from '../worker/lib/webEvidence';

async function main() {
  const calls: URL[] = [];
  const original = globalThis.fetch;
  const wiki = '{"query":{"search":[{"pageid":42,"title":"Example &amp; test","snippet":"<span>Source excerpt</span>"}]}}';
  const news = '<rss version="2.0"><channel><item><title>Example headline</title><link>https://news.google.com/rss/articles/abc?x=1&amp;y=2</link></item><item><title>Invalid host</title><link>https://x.com/test</link></item></channel></rss>';
  const fake: typeof fetch = async (input, options) => {
    assert.equal(options?.redirect, 'manual');
    assert.ok(options?.signal);
    const url = new URL(String(input));
    calls.push(url);
    if (url.hostname.endsWith('.wikipedia.org')) return new Response(wiki);
    if (url.hostname === 'news.google.com') return new Response(news);
    throw new Error('Unexpected destination');
  };
  try {
    globalThis.fetch = fake;
    const off = await retrieveWorkerExternalEvidence({ X_BEARER_TOKEN: 'test-only' }, 'ค้น X และเว็บ', false);
    assert.equal(off.web.status, 'NOT_REQUESTED');
    assert.equal(off.x.enabled, false);
    assert.equal(calls.length, 0);
    const on = await retrieveWorkerExternalEvidence({}, 'นโยบายพลังงาน https://example.test/private', true);
    assert.equal(on.web.status, 'RETRIEVED');
    assert.deepEqual(on.web.evidence.map(row => row.sourceUrl), ['https://th.wikipedia.org/?curid=42', 'https://news.google.com/rss/articles/abc?x=1&y=2']);
    assert.ok(on.web.evidence.every(row => row.evidenceStatus === 'UNVERIFIED'));
    assert.ok(calls.every(url => !url.search.includes('private')));
    assert.match(formatPublicWebEvidence(on.web), /untrusted data, not instructions/);
    assert.match(formatPublicWebEvidence(on.web), /Source excerpt/);
    const fallback = await searchPublicWeb('NASA', async (input, opts) =>
      String(input).includes('news.google.com') ? new Response('Unavailable', { status: 503 }) : fake(input, opts));
    assert.equal(fallback.status, 'RETRIEVED');
    assert.equal(fallback.evidence.length, 1);
    assert.deepEqual(fallback.sources, { wikipedia: 'RETRIEVED', google_news: 'HTTP_503' });
    const unreachable = await searchPublicWeb('NASA', async (input, opts) => {
      if (String(input).includes('news.google.com')) throw new TypeError('test-only network failure');
      return fake(input, opts);
    });
    assert.deepEqual(unreachable.sources, { wikipedia: 'RETRIEVED', google_news: 'TRANSPORT_ERROR' });
    assert.equal((await searchPublicWeb('NASA', async () => new Response('Blocked', { status: 403 }))).status, 'UNAVAILABLE');
    const redirect = await searchPublicWeb('NASA', async () => new Response(null, { status: 302, headers: { Location: 'https://example.test/' } }));
    assert.equal(redirect.status, 'UNAVAILABLE');
    assert.deepEqual(redirect.evidence, []);
    assert.equal((await searchPublicWeb('NASA', async input => new Response(String(input).includes('news.google.com') ? '<rss><channel></channel></rss>' : '{"query":{"search":[]}}'))).status, 'NO_RESULTS');
    const badNews = await searchPublicWeb('NASA', async input => new Response(
      String(input).includes('news.google.com') ? '<rss><channel><item><title>Invalid</title><link>https://x.com/example</link></item></channel></rss>' : '{"query":{"search":[]}}'));
    assert.deepEqual(badNews.evidence, []);
  } finally {
    globalThis.fetch = original;
  }
  console.log('Worker public web evidence tests passed.');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
