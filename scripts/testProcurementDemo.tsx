import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProcurementDemo } from '../src/components/ProcurementDemo';

const html = renderToStaticMarkup(<ProcurementDemo isLight={false} onTry={() => undefined} />);
assert.match(html, /id="decision-record"/);
assert.ok(html.includes('เดโมใช้ข้อมูลจำลอง'));
assert.equal([...html.matchAll(/<details[ >]/g)].length, 2);
for (const field of ['DEMO-A', 'DEMO-B', '42,000 บาท', '45,000 บาท', 'รอข้อมูลเพิ่ม · ยังไม่อนุมัติ', 'ยังไม่ระบุการรับประกัน']) {
  assert.ok(html.includes(field), field);
}
const download = html.match(/href="data:text\/plain;charset=utf-8,([^"]+)"/);
assert.ok(download);
const record = decodeURIComponent(download[1]);
assert.ok(record.includes('DEMO-A | 42,000 บาท'));
assert.ok(record.includes('DEMO-B | 45,000 บาท'));
assert.ok(record.includes('ต้นทุนรวมของ A: ยังไม่ทราบ'));
assert.ok(record.includes('ยังไม่อนุมัติ'));
assert.ok(html.includes('mailto:hello@firekeeper.site?subject='));

const landing = readFileSync(new URL('../src/components/LandingPage.tsx', import.meta.url), 'utf8');
assert.ok(landing.includes('href="#decision-record"'));
assert.ok(landing.indexOf('<ProcurementDemo ') < landing.indexOf('id="conceptual-foundation"'));
console.log('Procurement demo fixtures, source disclosures, download and landing entry verified.');
