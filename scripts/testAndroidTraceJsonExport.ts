import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AndroidTraceJsonExportUnavailable, downloadTraceJson, serializeTraceJson, traceJsonFilename } from '../src/utils/traceJsonExport';
import { parseAndroidTraceJsonExport, parseAndroidReportExport, saveAndroidTraceJsonExport } from '../mobile/src/screens/androidReportExport';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const screen = readFileSync(new URL('../mobile/src/screens/WebFirekeeperScreen.tsx', import.meta.url), 'utf8');
assert.match(screen, /__FIREKEEPER_ANDROID_TRACE_JSON_V1__ = true/);
assert.match(screen, /FIREKEEPER_EXPORT_HTML_V1' \|\| data\?\.type === 'FIREKEEPER_EXPORT_TRACE_JSON_V1'/);
assert.ok(screen.includes('!isAndroidReportExportPage(latestUrl.current) || !isAndroidReportExportPage(url)'));
assert.ok(screen.includes('saveAndroidTraceJsonExport(jsonReport, storage)'));
assert.ok(screen.includes("else if (traceJson) Alert.alert('ยกเลิกการบันทึก'"));
const trace = buildRealDecisionExecutionTrace({userInput:'คำถามตัวอย่าง', assistantOutput:'คำตอบตัวอย่าง'});
// Exercise the real button's download entry point and the native parser/save boundary.
const globals = globalThis as unknown as { window?: unknown; document?: unknown; setTimeout: typeof setTimeout };
const originalWindow = globals.window;
const originalDocument = globals.document;
const originalTimeout = globals.setTimeout;
const posted: string[] = [];
const secondTrace = buildRealDecisionExecutionTrace({userInput:'คำถามรอบสอง', assistantOutput:'คำตอบรอบสอง'});
try {
  globals.window = { __FIREKEEPER_ANDROID_EXPORT_V1__: true,
    __FIREKEEPER_ANDROID_TRACE_JSON_V1__: true, ReactNativeWebView: { postMessage: (value: string) => posted.push(value) } };
  globals.document = { createElement: () => { throw Error('A native export must not use a Blob'); } };
  downloadTraceJson(trace, true);
  downloadTraceJson(secondTrace, false);
  assert.equal(posted.length, 2);
  for (const [index, expected, recorded] of [[0, trace, true], [1, secondTrace, false]] as const) {
    const msg = JSON.parse(posted[index]);
    assert.equal(msg.type, 'FIREKEEPER_EXPORT_TRACE_JSON_V1');
    assert.equal(msg.filename, traceJsonFilename(expected.execution_id));
    assert.equal(msg.json, serializeTraceJson(expected, recorded));
    const decoded = JSON.parse(msg.json);
    assert.deepEqual(decoded.trace, JSON.parse(JSON.stringify(expected)));
    assert.ok(!msg.json.includes(index === 0 ? 'คำถามรอบสอง' : 'คำถามตัวอย่าง'), 'Do not export sibling turn');
    const report = parseAndroidTraceJsonExport('https://firekeeper.site/chat', msg);
    assert.ok(report);
    assert.equal(report.json, msg.json);
    assert.equal(report.baseName + '.json', msg.filename);
    for (const page of ['https://firekeeper.site.evil.test/chat','https://firekeeper.site:444/chat','file:///android_asset/web/index.html','https://firekeeper.site@evil.test/chat']) {
      assert.equal(parseAndroidTraceJsonExport(page, msg), null);
    }
    for (const mutation of [{ filename: '../escape.json' }, { json: '' }, { json: 'x'.repeat(8 * 1024 * 1024 + 1) },
      { json: '{' }, { json: JSON.stringify({ ...decoded, trace_origin: 'ACTUAL_RUN' }) }, { type: 'FIREKEEPER_EXPORT_HTML_V1' }]) {
      assert.equal(parseAndroidTraceJsonExport('https://firekeeper.site/chat', { ...msg, ...mutation }), null);
    }
    assert.equal(parseAndroidReportExport('https://firekeeper.site/chat', msg), null);
    const calls: unknown[][] = [];
    const storage = {
      pickDirectory: async () => 'content://selected-folder',
      createFile: async (...args: [string, string, string]) => { calls.push(args); return 'content://new-trace'; },
      write: async (uri: string, contents: string) => { calls.push(['write', uri, contents]); },
      remove: async (uri: string) => { calls.push(['remove', uri]); },
    };
    assert.equal(await saveAndroidTraceJsonExport(report, storage), true);
    assert.deepEqual(calls, [['content://selected-folder', report.baseName, 'application/json'], ['write', 'content://new-trace', msg.json]]);
    calls.length = 0;
    assert.equal(await saveAndroidTraceJsonExport(report, { ...storage, pickDirectory: async () => null }), false);
    assert.deepEqual(calls, []);
    await assert.rejects(saveAndroidTraceJsonExport(report, { ...storage, write: async () => { throw Error('write failed'); } }));
    assert.deepEqual(calls, [['content://selected-folder', report.baseName, 'application/json'], ['remove', 'content://new-trace']]);
  }
  globals.window = { __FIREKEEPER_ANDROID_EXPORT_V1__: true, ReactNativeWebView: { postMessage: () => { throw Error('Old wrapper does not support JSON'); } } };
  assert.throws(() => downloadTraceJson(trace, true), AndroidTraceJsonExportUnavailable);
  globals.window = { __FIREKEEPER_ANDROID_TRACE_JSON_V1__: true, ReactNativeWebView: { postMessage: () => { throw Error('bridge failed'); } } };
  assert.throws(() => downloadTraceJson(trace, true), AndroidTraceJsonExportUnavailable);
  // Plain browser continues using a local Blob with the same JSON bytes and filename.
  globals.window = {};
  let clicked = false;
  const link = { href: '', download: '', click: () => { clicked = true; }, remove: () => {} };
  globals.document = { createElement: () => link, body: { appendChild: () => {} } };
  globals.setTimeout = (() => 0) as unknown as typeof setTimeout;
  downloadTraceJson(secondTrace, false);
  assert.ok(clicked);
  assert.equal(link.download, traceJsonFilename(secondTrace.execution_id));
  const response = await fetch(link.href);
  assert.equal(await response.text(), serializeTraceJson(secondTrace, false));
  URL.revokeObjectURL(link.href);
} finally {
  if (originalWindow === undefined) delete globals.window;
  else globals.window = originalWindow;
  if (originalDocument === undefined) delete globals.document;
  else globals.document = originalDocument;
  globals.setTimeout = originalTimeout;
}
console.log('Trace JSON native bridge: same-turn payloads, origin and hash, fixed MIME, cancellation/write failure, trusted origin, old-wrapper error, browser fallback.');
