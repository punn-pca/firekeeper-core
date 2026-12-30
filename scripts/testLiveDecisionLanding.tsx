import "./testGuideAndDocs";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from 'cheerio';
import { LiveDecisionDemo } from '../src/components/LiveDecisionDemo';
import { createHash } from 'node:crypto';
import { solarGuestDemo } from '../src/content/solarGuestDemo';

const html = renderToStaticMarkup(<LiveDecisionDemo muted="" />);
const $ = load(html);
assert.equal($('#firekeeper-case').length, 1);
assert.match($('#case-title').text(), /โซลาร์เซลล์/);
assert.match($('#firekeeper-case').text(), /Guest Mode/);
assert.match($('#firekeeper-case').text(), /ข้อมูลสมมติ/);
assert.equal($('[aria-label="มุมมองผลวิเคราะห์ตัวอย่าง"] button').length, 3);
assert.equal($('button[aria-controls="case-demo-answer"]').attr('aria-pressed'), 'true');
assert.ok($('#case-demo-trace').is('[hidden]'));
assert.equal($('#case-demo-answer .taxonomy-badge').length, 4);
assert.equal($('#case-demo-answer table[aria-label] tbody tr').length, 3);
assert.equal($('#case-demo-answer th[scope="col"]').length, 4);
assert.equal($('#case-demo-answer button[aria-pressed]').length, 4);
assert.equal($('#case-demo-answer button[aria-pressed][disabled]').length, 2);
assert.match($('#case-demo-answer button[aria-controls="case-demo-evidence"]').text(), /ข้ออ้างใดมีหลักฐาน/);
assert.match($('#case-demo-answer').text(), /โจทย์จากผู้ใช้/);
assert.match($('#case-demo-answer').text(), /115,000[\s\S]*3\.26 ปี[\s\S]*89,000[\s\S]*4\.94 ปี[\s\S]*149,000[\s\S]*3\.28 ปี/);
assert.match($('#case-demo-answer').text(), /ชะลอเพื่อเก็บข้อมูล/);
assert.match($('#case-demo-answer').text(), /ไม่ใช่ข้อพิสูจน์ว่าผู้ขายกล่าวเท็จ/);
assert.match($('#case-demo-trace').text(), /9\.151 วินาที[\s\S]*9\.012 วินาที[\s\S]*10\.791 วินาที/);
assert.equal($('#case-demo-trace ol li').length, 3);
assert.match($('#case-demo-trace').text(), /PARTIAL_RUNTIME_TRACE[\s\S]*N\/A/);
assert.match($('#case-demo-evidence').text(), /13 รายการข้ออ้าง[\s\S]*UNTESTED[\s\S]*0 แหล่ง/);
assert.equal($('#case-demo-evidence a[href]').length, 0);
assert.equal($('#case-demo-evidence li').length, 3);
assert.match($('#firekeeper-case').text(), /ไม่ใช่การอนุมัติจริง/);
assert.match($('#case-demo-evidence').text(), /ไม่มีลิงก์หลักฐานภายนอก/);
assert.equal(createHash('sha256').update(solarGuestDemo.answer).digest('hex'), solarGuestDemo.sha256);
assert.equal(solarGuestDemo.claims.length, solarGuestDemo.claimCount);
assert.equal(solarGuestDemo.claimStatuses.UNTESTED, solarGuestDemo.claimCount);
assert.equal(solarGuestDemo.sourceCount, 0);
assert.equal(solarGuestDemo.linkedClaims, 0);
assert.equal(solarGuestDemo.independentVerification, false);
assert.equal(solarGuestDemo.trace.length, 3);
assert.equal(solarGuestDemo.approvalStatus, 'ADVISORY_ONLY');
assert.equal($('#case-demo-trace code').text(), solarGuestDemo.sha256);
assert.doesNotMatch(html, /FIRE-KEEPER-Transcript|\[object Object\]|Cloudflare Free ต่อได้ไหม/);
const source = readFileSync(new URL('../src/components/LandingPage.tsx', import.meta.url), 'utf8');
assert.ok(source.indexOf('<LiveDecisionDemo ') < source.indexOf('<ProcurementDemo '));
assert.match(source, /href="#firekeeper-case"/);
assert.match(source, /href="\/plans"/);
assert.match(source, /details\.open = true/);
const demo = readFileSync(new URL('../src/components/LiveDecisionDemo.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(source + demo, /\bfetch\s*\(|\bXMLHttpRequest\b/);
const nav = source.match(/<nav aria-label="เมนูหลัก"[\s\S]*?<\/nav>/)?.[0] ?? '';
assert.match(nav, /grid w-full grid-cols-3/);
assert.match(source, /const navButton = '[^']*min-h-12/);
assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map(m => m[1]), ['#firekeeper-case', '/plans', '/docs']);
assert.doesNotMatch(nav, /overflow-x-auto/);
console.log('Live decision landing: exact recorded Guest synthetic solar transcript SHA, actual untested/no-source evidence and partial trace, no API calls, legacy demos reachable.');

const library = readFileSync(new URL('../src/components/FirekeeperPublicationPage.tsx', import.meta.url), 'utf8');
const books = library.match(/const BOOKS: PublicationBook\[\] = \[([\s\S]*?)\];/)?.[1] ?? '';
assert.deepEqual([...books.matchAll(/id: '([^']+)'/g)].map(match => match[1]), ['theory', 'sacred-flame']);

const finalCta = source.match(/<section id="try"[\s\S]*?<\/section>/)?.[0] ?? '';
assert.match(finalCta, /<a href="\/home"[^>]*>เริ่มวิเคราะห์ฟรี\s/);
assert.doesNotMatch(finalCta, /onClick=\{start\}/);

const overview = readFileSync(new URL('../src/components/Home.tsx', import.meta.url), 'utf8');
assert.ok(overview.indexOf('คำถามตัวอย่าง</h2>') < overview.indexOf('aria-label="เอกสารแนวคิดและรากฐานทฤษฎี"'));
for (const page of [source, overview]) {
  assert.match(page, /import \{ firekeeperHeroCopy \} from '\.\.\/content\/firekeeperHeroCopy'/);
  for (const key of ['label', 'title', 'accent', 'description']) {
    assert.ok(page.includes('{firekeeperHeroCopy.' + key + '}'));
  }
}

// The expanded real-answer transcript must badge actual recorded tokens, not
// convert them into new tags or rewrite any of the recorded response text.
import SolarGuestTranscript from '../src/components/SolarGuestTranscript';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { rehypeTaxonomyBadges } from '../src/utils/rehypeTaxonomyBadges';
import { INFORMATION_TAXONOMY_LIST } from '../src/utils/taxonomyTokens';
const transcript = load(renderToStaticMarkup(<SolarGuestTranscript />));
const plainTranscript = load(renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml>{solarGuestDemo.answer}</ReactMarkdown>));
assert.equal(transcript('.markdown-body').text(), plainTranscript('body').text());
assert.equal(transcript('.fk-taxonomy-markdown-badge').length, [...solarGuestDemo.answer.matchAll(/\[[A-Z_]+\]/g)].length);
assert.equal(createHash('sha256').update(solarGuestDemo.answer).digest('hex'), solarGuestDemo.sha256);
const tags = INFORMATION_TAXONOMY_LIST.map(meta => meta.label);
assert.equal(tags.length, 16);
const articleMarkdown = tags.map((tag, i) => i % 2 ? '**' + tag + '** example' : tag + ' example').join('\n\n')
  + '\n\n[NOT_A_TAG] `[FACT]` [link](https://example.invalid/path) [unsafe](javascript:alert(1))';
const articleFixture = load(renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeTaxonomyBadges]}>{articleMarkdown}</ReactMarkdown>));
assert.deepEqual(articleFixture('.fk-taxonomy-markdown-badge').map((_i, el) => articleFixture(el).text()).get(), tags);
assert.equal(articleFixture('code .fk-taxonomy-markdown-badge').length, 0);
assert.equal(articleFixture('code').text(), '[FACT]');
assert.equal(articleFixture('a[href="https://example.invalid/path"]').length, 1);
assert.equal(articleFixture('a[href^="javascript:"]').length, 0);
assert.match(articleFixture('body').text(), /\[NOT_A_TAG\]/);
console.log('Recorded demo and public article Markdown: canonical 16 styles, exact text/hash, code and URL safety preserved.');
