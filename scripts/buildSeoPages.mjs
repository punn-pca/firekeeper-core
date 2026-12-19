import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const origin = 'https://firekeeper.site';
const aliases = {
  '/book': '/publication', '/pca': '/punn-pca', '/about-punn': '/about',
  '/developer': '/developers', '/getting-started': '/guide',
  '/privacy': '/privacy-terms', '/terms': '/privacy-terms', '/security': '/privacy-terms',
};
const appPaths = ['/home', '/chat', '/memory', '/admin', '/admin-dashboard', '/resources', '/document-resources'];

function renderHead(html, publicPath, noindex) {
  const pattern = /<head>([\s\S]*?)<\/head>/i;
  if (!pattern.test(html)) throw new Error('Missing HTML head in the production entry point');
  return html.replace(pattern, (_head, contents) => {
    const cleaned = contents
      .replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>\s*/gi, '')
      .replace(/<meta\b(?=[^>]*\b(?:name|property)=["'](?:robots|og:url|twitter:url)["'])[^>]*>\s*/gi, '');
    const url = publicPath ? `${origin}${publicPath}` : null;
    const robots = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
    return `<head>${cleaned}    <meta name="robots" content="${robots}" />\n` +
      (url ? `    <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n    <meta name="twitter:url" content="${url}" />\n` : '') + '</head>';
  });
}

export function writeSeoPages(directory, previewNoindex = false) {
  const read = name => readFileSync(join(directory, name), 'utf8');
  const write = (name, content) => writeFileSync(join(directory, name), content);
  const paths = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, raw]) => {
    const url = new URL(raw);
    if (url.origin !== origin || url.search || url.hash || !/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(url.pathname)) {
      throw new Error(`Invalid canonical sitemap URL: ${raw}`);
    }
    return url.pathname;
  });
  if (!paths.includes('/') || new Set(paths).size !== paths.length) throw new Error('Missing or duplicate canonical sitemap URL');
  const html = read('index.html');
  for (const pathname of paths) write(pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`, renderHead(html, pathname, previewNoindex));
  for (const [pathname, canonical] of Object.entries(aliases)) {
    if (!paths.includes(canonical) || paths.includes(pathname)) throw new Error(`Conflicting canonical alias: ${pathname}`);
    write(`${pathname.slice(1)}.html`, renderHead(html, canonical, previewNoindex));
  }
  for (const pathname of appPaths) {
    if (paths.includes(pathname)) throw new Error(`Workspace route in sitemap: ${pathname}`);
    write(`${pathname.slice(1)}.html`, renderHead(html, null, true));
  }
  if (previewNoindex) write('robots.txt', 'User-agent: *\nDisallow: /\n');
}
