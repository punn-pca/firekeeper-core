import assert from 'node:assert/strict';
import { parseAndroidReportExport, saveAndroidReportExport } from '../mobile/src/screens/androidReportExport';
import { requestAndroidReportExport } from '../src/utils/androidReportExport';
import { downloadTextFile } from '../src/utils/exportUtils';

const html = '<!doctype html><meta charset="utf-8"><p>ทดสอบ 🔥</p>';
const file = 'FIRE-KEEPER-รายงาน.html';
const message = { type: 'FIREKEEPER_EXPORT_HTML_V1', filename: file, html };
let posted = '';
const send = (payload: string) => { posted = payload; };

assert.equal(requestAndroidReportExport(file, html, {}), false);
assert.equal(requestAndroidReportExport(file, html, { ReactNativeWebView: { postMessage: send } }), false);
assert.equal(requestAndroidReportExport(file, html, {
  __FIREKEEPER_ANDROID_EXPORT_V1__: true,
  ReactNativeWebView: { postMessage: send },
}), true);
assert.deepEqual(JSON.parse(posted), message);

// Exercise the same download handoff used by the chat Export button.
const globals = globalThis as unknown as { window?: unknown; document?: unknown };
const originalWindow = globals.window;
const originalDocument = globals.document;
try {
  globals.window = { __FIREKEEPER_ANDROID_EXPORT_V1__: true, ReactNativeWebView: { postMessage: send } };
  globals.document = { createElement: () => { throw Error('Android must not use a Blob download'); } };
  assert.equal(downloadTextFile(file, html, 'text/html;charset=utf-8'), 'android');
  assert.deepEqual(JSON.parse(posted), message);
  const link = { href: '', download: '', click: () => { clicked = true; } };
  let clicked = false;
  globals.window = {};
  globals.document = {
    createElement: () => link,
    body: { appendChild: () => {}, removeChild: () => {} },
  };
  assert.equal(downloadTextFile(file, html, 'text/html;charset=utf-8'), 'browser');
  assert.ok(clicked);
  assert.equal(link.download, file);
  assert.match(link.href, /^blob:/);
} finally {
  if (originalWindow === undefined) delete globals.window;
  else globals.window = originalWindow;
  if (originalDocument === undefined) delete globals.document;
  else globals.document = originalDocument;
}


const report = parseAndroidReportExport('https://firekeeper.site/chat', JSON.parse(posted));
assert.equal(parseAndroidReportExport('file:///android_asset/web/index.html#chat', message), null);
assert.deepEqual(report, { baseName: 'FIRE-KEEPER-รายงาน', html });
assert.deepEqual(parseAndroidReportExport('https://firekeeper.site/chat', message), report);
assert.equal(parseAndroidReportExport('https://accounts.google.com/', message), null);
assert.equal(parseAndroidReportExport('https://firekeeper.site.example.org/', message), null);
assert.equal(parseAndroidReportExport('file:///android_asset/web/guide.html', message), null);
assert.equal(parseAndroidReportExport('https://firekeeper.site/chat', { ...message, html: '' }), null);
assert.equal(parseAndroidReportExport('https://firekeeper.site/chat', { ...message, type: 'OTHER' }), null);

const calls: unknown[][] = [];
const storage = {
  pickDirectory: async () => 'content://selected-folder',
  createFile: async (...args: [string, string, string]) => { calls.push(args); return 'content://new-report'; },
  write: async (uri: string, contents: string) => { calls.push(['write', uri, contents]); },
  remove: async (uri: string) => { calls.push(['remove', uri]); },
};

void (async () => {
  assert.ok(report);
  assert.equal(await saveAndroidReportExport(report, storage), true);
  assert.deepEqual(calls, [
    ['content://selected-folder', 'FIRE-KEEPER-รายงาน', 'text/html'],
    ['write', 'content://new-report', html],
  ]);
  calls.length = 0;
  assert.equal(await saveAndroidReportExport(report, { ...storage, pickDirectory: async () => null }), false);
  assert.deepEqual(calls, []);
  await assert.rejects(saveAndroidReportExport(report, { ...storage, write: async () => { throw Error('provider write failed'); } }));
  assert.deepEqual(calls, [
    ['content://selected-folder', 'FIRE-KEEPER-รายงาน', 'text/html'],
    ['remove', 'content://new-report'],
  ]);
  console.log('Android HTML export bridge kept Thai text intact, saved locally, handled cancellation/write failure, and preserved browser fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
