import "./testGuideAndDocs";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from 'cheerio';
import { LiveDecisionDemo } from '../src/components/LiveDecisionDemo';

const html = renderToStaticMarkup(<LiveDecisionDemo surface="" muted="" />);
const $ = load(html);
assert.equal($('#firekeeper-case').length, 1);
assert.match($('#case-title').text(), /Cloudflare Free/);
assert.match($('#firekeeper-case').text(), /ใช้ Free ต่อก่อน/);
assert.equal($('[aria-label="มุมมองผลวิเคราะห์ตัวอย่าง"] button').length, 3);
assert.equal($('button[aria-controls="case-demo-answer"]').attr('aria-pressed'), 'true');
assert.ok($('#case-demo-trace').is('[hidden]'));
assert.equal($('#case-demo-answer .taxonomy-badge').length, 12);
assert.equal($('#case-demo-answer button[aria-pressed]').length, 4);
assert.match($('#case-demo-answer button[aria-controls="case-demo-evidence"]').text(), /ข้ออ้างไหน/);
assert.match($('#case-demo-answer').text(), /โจทย์จากผู้ใช้/);
assert.match($('#case-demo-trace').text(), /DeepSeek-V3[\s\S]*7\.22 วินาที[\s\S]*N\/A/);
assert.match($('#case-demo-evidence').text(), /12 ข้ออ้าง ผูกลิงก์กับ 3 ข้อจาก 2 แหล่ง/);
assert.equal($('#case-demo-evidence li').length, 3);
assert.equal($('#case-demo-evidence li a[href*="/d1/"]').length, 1);
assert.equal(new Set($('a[href^="https://developers.cloudflare.com/"]').map((_, a) => $(a).attr('href')).get()).size, 2);
assert.match($('#firekeeper-case').text(), /CPU ต่อคำขอหรือหน่วยความจำ/);
assert.match($('#firekeeper-case').text(), /ไม่ใช่การอนุมัติจริง/);
assert.match($('#case-demo-evidence').text(), /UNVERIFIED/);
assert.doesNotMatch(html, /\b(?:823|3,406|687|3,066)\b|16:08:|FIRE-KEEPER-Transcript|\.json"|\[object Object\]/);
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
console.log('Live decision landing: sourced limits, no raw account metrics, no API calls, legacy demos still reachable.');

const library = readFileSync(new URL('../src/components/FirekeeperPublicationPage.tsx', import.meta.url), 'utf8');
const books = library.match(/const BOOKS: PublicationBook\[\] = \[([\s\S]*?)\];/)?.[1] ?? '';
assert.deepEqual([...books.matchAll(/id: '([^']+)'/g)].map(match => match[1]), ['theory', 'sacred-flame']);

const finalCta = source.match(/<section id="try"[\s\S]*?<\/section>/)?.[0] ?? '';
assert.match(finalCta, /<a href="\/home"[^>]*>เริ่มวิเคราะห์ฟรี\s/);
assert.doesNotMatch(finalCta, /onClick=\{start\}/);

const overview = readFileSync(new URL('../src/components/Home.tsx', import.meta.url), 'utf8');
for (const page of [source, overview]) {
  assert.match(page, /import \{ firekeeperHeroCopy \} from '\.\.\/content\/firekeeperHeroCopy'/);
  for (const key of ['label', 'title', 'accent', 'description']) {
    assert.ok(page.includes('{firekeeperHeroCopy.' + key + '}'));
  }
}
