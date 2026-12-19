import assert from 'node:assert/strict';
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
assert.deepEqual(member('nav details > summary').map((_, el) => member(el).text()).get(), ['คู่มือและเอกสาร', 'บัญชีและการตั้งค่า', 'เครื่องมือเพิ่มเติม']);
const destinations = ['home', 'chat', 'resources', 'plans', 'guide', 'docs', 'publication', 'punn-pca', 'whitepaper', 'about', 'settings', 'privacy-terms', 'memory', 'ai-passport', 'download-apk'];
for (const id of destinations) assert.equal(member(`[data-destination="${id}"]`).length, 1, id);
assert.equal(member('[data-destination="admin"]').length, 0);
assert.equal(member('nav a[href="https://www.facebook.com/punn.firekeeper"]').length, 0);
assert.equal(member('footer a:last-child[href="https://www.facebook.com/punn.firekeeper"]').text(), 'ติดต่อผู้สร้าง (PUNN)');
assert.equal(member('nav [data-destination="download-apk"]').length, 0);
assert.equal(member('nav + footer [data-destination="download-apk"]').text(), 'ดาวน์โหลด APK');
assert.equal(member(shortcuts + ' [data-destination="resources"]').attr('aria-label'), 'คลังหลักฐาน');
const drawer = readFileSync(new URL('../src/components/NavigationDrawer.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(drawer, />FIRE KEEPER<\/p>/);
assert.match(drawer, /footer className="shrink-0[^"]*safe-area-inset-bottom/);

const admin = render(true, 'whitepaper', true);
assert.equal(admin('nav details [data-destination="admin"]').length, 1);
assert.equal(admin('[aria-current="page"]').attr('data-destination'), 'whitepaper');
assert.match(admin('nav details').first().find('summary').text(), /หน้าปัจจุบัน/);
console.log('Right menu: four shortcuts in one row, bottom APK link, three closed groups, every destination retained, and admin permission unchanged.');
