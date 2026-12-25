import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';

const preview = process.argv.includes('--preview');
const directory = process.argv.find(a => a.startsWith('--dir='))?.slice(6) || 'dist/client';
const origin = 'https://firekeeper.site';
const read = name => readFileSync(join(directory, name), 'utf8');
const robots = read('robots.txt');
const sitemap = read('sitemap.xml');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([,value]) => new URL(value));
assert.equal(new Set(urls.map(x => x.href)).size, urls.length);
assert.ok(urls.length >= 10);
for (const url of urls) {
  assert.equal(url.origin, origin);
  assert.ok(!url.hash && !url.search);
  assert.doesNotMatch(url.pathname, /^\/(api|home|chat|memory|admin|admin-dashboard|resources)(\/|$)/);
  const html = read(url.pathname === '/' ? 'index.html' : `${url.pathname.slice(1)}.html`);
  const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(canonical, [url.href]);
  assert.equal((html.match(/<meta name="robots"/g)||[]).length, 1);
  assert.ok(html.includes(preview ? 'content="noindex, nofollow"' : 'content="index, follow,'));
}
assert.ok(read('privacy.html').includes('rel="canonical" href="https://firekeeper.site/privacy-terms"'));
assert.ok(read('chat.html').includes('content="noindex, nofollow"'));
assert.ok(!read('chat.html').includes('rel="canonical"'));
if (preview) {
  assert.match(robots, /^User-agent: \*\nDisallow: \/\n$/);
} else {
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
  for (const item of ['Disallow: /api$', 'Disallow: /api/', 'Disallow: /admin$', 'Disallow: /admin/']) assert.ok(robots.includes(item));
}
console.log(`Verified ${urls.length} canonical output pages and ${preview ? 'preview noindex' : 'production'} robots policy.`);

// This is the cold public entry, not the total size of optional feature chunks.
// A renamed or manually split but still eager chunk counts toward the same
// budget. The browser smoke test separately covers runtime requests.
const entryHtml = read('index.html');
const startupScripts = new Set([
  ...[...entryHtml.matchAll(/<script\b[^>]*\bsrc="(\/assets\/[^"]+\.js)"[^>]*>/g)].map(match => match[1]),
  ...[...entryHtml.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="(\/assets\/[^"]+\.js)"[^>]*>/g)].map(match => match[1]),
]);
assert.ok(startupScripts.size > 0, 'missing public entry scripts');
const startupGzipBytes = [...startupScripts].reduce((total, asset) =>
  total + gzipSync(readFileSync(join(directory, asset.slice(1)))).length, 0);
assert.ok(startupGzipBytes <= 225_000, `public entry gzip budget exceeded: ${startupGzipBytes} B`);
assert.ok([...startupScripts].every(asset => !/\/(?:markdown|pdf|exportUtils|MessageBubble)-/.test(asset)),
  'markdown, PDF, Trace/report rendering must not be initial public preloads');
assert.doesNotMatch(entryHtml, /<link\b[^>]*\bhref="\/assets\/markdown-[^"]+\.css"/);
console.log(`Cold public entry: ${startupScripts.size} initial JS assets, ${startupGzipBytes} gzip bytes.`);
