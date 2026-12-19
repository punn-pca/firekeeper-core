import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { renderToStaticMarkup } from 'react-dom/server';
import { NavigationDrawerMenu } from '../src/components/NavigationDrawer';

const render = (isAdmin: boolean, activeTab: string, isLight = false) =>
  load(renderToStaticMarkup(<NavigationDrawerMenu isLight={isLight} isAdmin={isAdmin} activeTab={activeTab} navigate={() => undefined} />));

const member = render(false, 'chat');
const shortcuts = '[role="group"][aria-label="ทางลัด"]';
assert.match(member(shortcuts).attr('class') || '', /grid-cols-2/);
assert.deepEqual(member(shortcuts + ' button').map((_, el) => member(el).attr('data-destination')).get(), ['home', 'chat', 'resources', 'plans']);
assert.equal(member('[aria-current="page"]').attr('data-destination'), 'chat');
assert.equal(member('nav details').length, 3);
assert.equal(member('nav details[open]').length, 0);
assert.equal(new Set(member('nav details').map((_, el) => member(el).attr('name')).get()).size, 1);
assert.deepEqual(member('nav details > summary').map((_, el) => member(el).text()).get(), ['คู่มือและเอกสาร', 'บัญชีและการตั้งค่า', 'เครื่องมือเพิ่มเติม']);
const destinations = ['home', 'chat', 'resources', 'plans', 'guide', 'docs', 'publication', 'punn-pca', 'whitepaper', 'about', 'settings', 'privacy-terms', 'memory', 'ai-passport', 'download-apk'];
for (const id of destinations) assert.equal(member(`[data-destination="${id}"]`).length, 1, id);
assert.equal(member('[data-destination="admin"]').length, 0);
assert.equal(member('nav details a[href="https://www.facebook.com/punn.firekeeper"]').length, 1);
const admin = render(true, 'whitepaper', true);
assert.equal(admin('nav details [data-destination="admin"]').length, 1);
assert.equal(admin('[aria-current="page"]').attr('data-destination'), 'whitepaper');
assert.match(admin('nav details').first().find('summary').text(), /หน้าปัจจุบัน/);
console.log('Right menu: four shortcuts, three closed groups, every destination retained, and admin permission unchanged.');
