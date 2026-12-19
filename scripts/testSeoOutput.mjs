import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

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
