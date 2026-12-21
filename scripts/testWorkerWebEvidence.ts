import assert from 'node:assert/strict';
import { formatPublicWebEvidence, retrieveWorkerExternalEvidence, searchPublicWeb } from '../worker/lib/webEvidence';

import { preserveCloudflareIncidentWindow } from '../worker/services/pcaPromptService';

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
    const off = await retrieveWorkerExternalEvidence({ X_BEARER_TOKEN: 'test-only', TAVILY_API_KEY: 'mock-key' }, 'ค้น X และเว็บ', 'off');
    assert.equal(off.web.status, 'NOT_REQUESTED');
    assert.equal(off.x.enabled, false);
    assert.equal(calls.length, 0);
    const on = await retrieveWorkerExternalEvidence({}, 'นโยบายพลังงาน https://example.test/private', 'configured');
    assert.equal(on.web.status, 'RETRIEVED');
    assert.deepEqual(on.web.evidence.map(row => row.sourceUrl), ['https://th.wikipedia.org/?curid=42', 'https://news.google.com/rss/articles/abc?x=1&y=2']);
    assert.ok(on.web.evidence.every(row => row.evidenceStatus === 'UNVERIFIED'));
    assert.ok(calls.every(url => !url.search.includes('private')));
    assert.match(formatPublicWebEvidence(on.web), /untrusted data, not instructions/);
    assert.match(formatPublicWebEvidence(on.web), /Source excerpt/);
    calls.length = 0;
    const free = await retrieveWorkerExternalEvidence({ X_BEARER_TOKEN: 'mock-paid-x', TAVILY_API_KEY: 'mock-paid-tavily' }, 'นโยบายพลังงาน https://example.test/private', 'public-only');
    assert.equal(free.web.status, 'RETRIEVED');
    assert.equal(free.x.enabled, false);
    assert.deepEqual(calls.map(url => url.hostname).sort(), ['news.google.com', 'th.wikipedia.org']);
    assert.ok(calls.every(url => !url.search.includes('private')));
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
    const tavilyCalls: string[] = [];
    const tavilyMock: typeof fetch = async (input, opts) => {
      const dest = String(input);
      tavilyCalls.push(new URL(dest).hostname);
      if (dest !== 'https://api.tavily.com/search') {
        assert.equal(new Headers(opts?.headers).has('Authorization'), false);
        return fake(input, opts);
      }
      assert.equal(opts?.method, 'POST');
      assert.equal(opts?.redirect, 'manual');
      assert.ok(opts?.signal);
      assert.equal(new Headers(opts?.headers).get('Authorization'), 'Bearer mock-key');
      assert.deepEqual(JSON.parse(String(opts?.body)), { query: 'นโยบายพลังงาน', topic: 'general',
        search_depth: 'basic', max_results: 4, auto_parameters: false, include_answer: false, include_raw_content: false, language: 'th' });
      return Response.json({ results: [
        { url: 'https://www.eppo.go.th/report', title: 'ข้อมูลพลังงาน', content: 'หลักฐานจากเว็บไซต์' },
        { url: 'javascript:alert(1)', title: 'Invalid', content: 'Bad' },
        { url: 'https://127.0.0.1/secret', title: 'Local', content: 'Bad' },
        { url: 'https://user:pass@some-domain.org/report', title: 'Credentialed', content: 'Bad' },
      ] });
    };
    const primary = await searchPublicWeb('นโยบายพลังงาน https://example.test/private', tavilyMock, 'mock-key');
    assert.deepEqual(tavilyCalls, ['api.tavily.com']);
    assert.deepEqual(primary.sources, { tavily: 'RETRIEVED', wikipedia: 'NOT_USED', google_news: 'NOT_USED' });
    assert.deepEqual(primary.evidence.map(item => item.sourceUrl), ['https://www.eppo.go.th/report']);
    assert.equal(primary.evidence[0].evidenceStatus, 'UNVERIFIED');
    // A configured search with X explicitly disabled must never reach X,
    // even when its credentials exist and the question would match X routing.
    const disabledXCalls: string[] = [];
    globalThis.fetch = async input => {
      const host = new URL(String(input)).hostname;
      disabledXCalls.push(host);
      assert.equal(host, 'api.tavily.com');
      return Response.json({ results: [
        { url: 'https://www.eppo.go.th/report', title: 'Energy policy', content: 'General web evidence' },
      ] });
    };
    const disabledX = await retrieveWorkerExternalEvidence(
      { X_EVIDENCE_ENABLED: 'false', X_BEARER_TOKEN: 'test-only', TAVILY_API_KEY: 'mock-key' },
      'ข่าวล่าสุดบน X เรื่องนโยบายพลังงาน', 'configured',
    );
    assert.equal(disabledX.x.enabled, false);
    assert.deepEqual(disabledX.x.evidence, []);
    assert.equal(disabledX.web.status, 'RETRIEVED');
    assert.deepEqual(disabledXCalls, ['api.tavily.com']);
    for (const [status, wanted] of [[432, 'QUOTA_EXHAUSTED'], [429, 'HTTP_429'], [302, 'HTTP_302']] as const) {
      const order: string[] = [];
      const result = await searchPublicWeb('นโยบายพลังงาน', async (input, opts) => {
        const host = new URL(String(input)).hostname;
        order.push(host);
        return host === 'api.tavily.com'
          ? new Response(null, { status, headers: { Location: 'https://elsewhere.example/' } })
          : fake(input, opts);
      }, 'mock-key');
      assert.deepEqual(order, ['api.tavily.com', 'th.wikipedia.org']);
      assert.deepEqual(result.sources, { tavily: wanted, wikipedia: 'RETRIEVED', google_news: 'NOT_USED' });
      assert.match(formatPublicWebEvidence(result), /Wikipedia fallback/);
    }
    const official = 'https://www.bot.or.th/th/news';
    const secondary = 'https://some-news.co.th/story';
    const lookalike = 'https://bot.or.th.some-news.co.th/story';
    const preferred = await searchPublicWeb('ขออ้างอิงหน้าประกาศของ ธปท.', async (input, opts) => {
      assert.equal(String(input), 'https://api.tavily.com/search');
      assert.deepEqual(JSON.parse(String(opts?.body)).include_domains, ['bot.or.th']);
      assert.equal(JSON.parse(String(opts?.body)).include_domains_mode, 'prefer');
      assert.equal(JSON.parse(String(opts?.body)).language, 'th');
      return Response.json({ results: [secondary, lookalike, official].map(url => ({url, title: 'Title', content: 'Excerpt'})) });
    }, 'mock-key');
    assert.deepEqual(preferred.evidence.map(x => x.sourceUrl), [official, secondary, lookalike]);
    const cloudflareCase = 'Cloudflare Workers Free: D1 มี 3 เหตุการณ์ exceededResources วันที่ 10 ธ.ค. ไม่พบซ้ำใน 3,066 คำขอหลังจากนั้น';
    const officialCalls: string[] = [];
    const cloudflareMock = (d1Available: boolean): typeof fetch => async (url, opts) => {
      const dest = new URL(String(url));
      officialCalls.push(dest.href);
      assert.equal(dest.origin, 'https://developers.cloudflare.com');
      assert.equal(dest.search, '');
      assert.equal(new Headers(opts?.headers).has('Authorization'), false);
      const content = dest.pathname.startsWith('/workers/')
        ? '| Feature | Workers Free | Workers Paid |\n| [Requests](#daily-requests) | 100,000/day | No limit |\n| CPU time per HTTP request | 10 ms | 5 min (default: 30 seconds) |'
        : '| Metric | Workers Free | Workers Paid |\n| Rows read | 5 million / day | 25 billion / month |\n| Rows written | 100,000 / day | 50 million / month |';
      return dest.pathname.startsWith('/d1/') && !d1Available ? new Response(null, { status: 503 }) : new Response(content);
    };
    globalThis.fetch = cloudflareMock(true);
    const cf = await retrieveWorkerExternalEvidence({ TAVILY_API_KEY: 'mock-key', X_BEARER_TOKEN: 'test-only' }, cloudflareCase, 'configured');
    assert.equal(cf.x.enabled, false);
    assert.deepEqual(officialCalls.sort(), [
      'https://developers.cloudflare.com/d1/platform/pricing/index.md',
      'https://developers.cloudflare.com/workers/platform/limits/index.md',
    ]);
    assert.deepEqual(cf.web.evidence.map(x => x.id), ['cf-doc-workers', 'cf-doc-d1']);
    assert.ok(cf.web.evidence.every(x => x.evidenceStatus === 'UNVERIFIED'));
    assert.match(formatPublicWebEvidence(cf.web), /Workers=RETRIEVED; D1=RETRIEVED/);
    assert.match(formatPublicWebEvidence(cf.web), /5 million \/ day/);
    assert.match(formatPublicWebEvidence(cf.web), /100,000\/day/);
    const partial = await searchPublicWeb(cloudflareCase, cloudflareMock(false), 'mock-key');
    assert.equal(partial.status, 'RETRIEVED');
    assert.deepEqual(partial.evidence.map(x => x.id), ['cf-doc-workers']);
    assert.match(formatPublicWebEvidence(partial), /D1=HTTP_503/);
    const inaccurate = '[INFERENCE] แนะนำอยู่ Free ต่อ เพราะเหตุการณ์เกิดครั้งเดียวใน 3,066 คำขอ';
    const corrected = preserveCloudflareIncidentWindow(inaccurate, cloudflareCase);
    assert.match(corrected, /พบ 3 เหตุการณ์ในช่วงแรก และไม่พบซ้ำใน 3,066 คำขอถัดมา/);
    assert.equal(preserveCloudflareIncidentWindow(inaccurate.replace('3,066', '900'), cloudflareCase), inaccurate.replace('3,066', '900'));
    assert.equal(preserveCloudflareIncidentWindow(inaccurate, 'Cloudflare Workers Free'), inaccurate);
    assert.equal(preserveCloudflareIncidentWindow(corrected, cloudflareCase), corrected);
    const failed = await searchPublicWeb('NASA', async () => new Response('Unavailable', { status: 503 }), 'mock-key');
    assert.equal(failed.status, 'UNAVAILABLE');
    assert.deepEqual(failed.evidence, []);
  } finally {
    globalThis.fetch = original;
  }
  console.log('Worker public web evidence tests passed.');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
