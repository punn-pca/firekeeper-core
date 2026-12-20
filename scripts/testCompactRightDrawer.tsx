import assert from 'node:assert/strict';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { NavigationDrawerMenu } from '../src/components/NavigationDrawer';

const render = (isAdmin: boolean, activeTab: string, isLight = false) =>
  load(renderToStaticMarkup(<NavigationDrawerMenu isLight={isLight} isAdmin={isAdmin} activeTab={activeTab} navigate={() => undefined} />));

const member = render(false, 'chat');
const shortcuts = '[role="group"][aria-label="ทางลัด"]';
assert.match(member(shortcuts).attr('class') || '', /grid-cols-4/);
assert.deepEqual(member(shortcuts + ' button').map((_, el) => member(el).attr('data-destination')).get(), ['home', 'chat', 'resources', 'plans']);
assert.equal(member('[aria-current="page"]').attr('data-destination'), 'chat');
assert.equal(member('nav details').length, 3);
assert.equal(member('nav details[open]').length, 0);
assert.equal(new Set(member('nav details').map((_, el) => member(el).attr('name')).get()).size, 1);
assert.deepEqual(member('nav details > summary').map((_, el) => member(el).text()).get(), ['คู่มือและเอกสาร', 'เครื่องมือและห้องทดลอง', 'สำหรับนักพัฒนา']);
const destinations = ['home', 'chat', 'resources', 'plans', 'guide', 'docs', 'publication', 'punn-pca', 'whitepaper', 'about', 'settings', 'privacy-terms', 'memory', 'ai-passport', 'developers', 'download-apk'];
for (const id of destinations) assert.equal(member(`[data-destination="${id}"]`).length, 1, id);
assert.equal(member('[data-destination="admin"]').length, 0);
const direct = 'nav [role="group"][aria-label="บัญชีและเครื่องมือหลัก"]';
assert.deepEqual(member(direct + ' button').map((_, el) => member(el).attr('data-destination')).get(), ['memory', 'settings']);
assert.equal(member(direct + ' [data-destination="memory"]').text(), 'ความจำและบริบท');
assert.equal(member(direct + ' [data-destination="settings"]').text(), 'บัญชีและการตั้งค่า');
assert.equal(member('nav details [data-destination="settings"], nav details [data-destination="memory"]').length, 0);
assert.equal(member('footer a:last-child[href="/about"]:not([target])').text(), 'ติดต่อผู้สร้าง (PUNN)');
assert.equal(member('nav [data-destination="download-apk"]').length, 0);
assert.equal(member('nav + footer [data-destination="download-apk"]').text(), 'ดาวน์โหลด APK');
assert.equal(member(shortcuts + ' [data-destination="resources"]').attr('aria-label'), 'คลังหลักฐาน');
const drawer = readFileSync(new URL('../src/components/NavigationDrawer.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(drawer, />FIRE KEEPER<\/p>/);
assert.match(drawer, /footer className="shrink-0[^"]*safe-area-inset-bottom/);

assert.equal(member('[data-destination="flood-ai"]').length, 0);
assert.equal(render(false, 'flood-ai')('[aria-current="page"]').length, 0);
const floodAdmin = render(true, 'flood-ai');
assert.equal(floodAdmin('[aria-current="page"]').attr('data-destination'), 'flood-ai');
assert.match(floodAdmin('nav details:has([data-destination="flood-ai"]) > summary').text(), /หน้าปัจจุบัน/);
for (const id of ['developers']) {
  const page = render(false, id);
  assert.equal(page('[aria-current="page"]').attr('data-destination'), id);
  assert.match(page(`nav details:has([data-destination="${id}"]) > summary`).text(), /หน้าปัจจุบัน/);
  assert.equal(page('[data-destination="admin"]').length, 0);
}

const admin = render(true, 'whitepaper', true);
assert.equal(admin(direct + ' [data-destination="admin"]').length, 1);
assert.equal(admin('[aria-current="page"]').attr('data-destination'), 'whitepaper');
assert.match(admin('nav details').first().find('summary').text(), /หน้าปัจจุบัน/);
const founder = readFileSync(new URL('../src/components/AboutPunnPage.tsx', import.meta.url), 'utf8');
const photo = founder.match(/<img\s+src="(\/images\/firekeeper-founder\.webp)"/)?.[1];
assert.ok(photo);
const image = await sharp(readFileSync(new URL(`../public${photo}`, import.meta.url))).metadata();
assert.equal(image.format, 'webp');
assert.equal(image.width, 840);
assert.equal(image.height, 840);
console.log('Right menu: one-row shortcuts, direct memory/settings, admin restriction, profile contact link, valid founder portrait, and bottom APK link.');
