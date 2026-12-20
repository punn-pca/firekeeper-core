import assert from 'node:assert/strict';
import { generateHtmlChatReport, exportToHtmlReport } from '../src/utils/exportUtils';
import type { ExportOptions } from '../src/utils/exportUtils';
import { sha256 } from '../src/utils/executionTraceEngine';
import type { ConversationTurn, PCAState } from '../src/types';

const turn = (id: string, content: string): ConversationTurn => ({
  role: 'assistant', content,
  pcaState: { execution_id: id, integrity_hash: 'a'.repeat(64), published_response_sha256: sha256(content) } as unknown as PCAState,
});
const q1 = { role: 'user', content: 'คำถามแรก <b>ต้องเป็นข้อความ</b>' } satisfies ConversationTurn;
const q2 = { role: 'user', content: 'คำถามที่สอง' } satisfies ConversationTurn;
const a1 = turn('DEC-FIRST', 'คำตอบแรก');
const a2 = turn('DEC-SECOND', 'คำตอบที่สอง');
const calls: string[] = [];
const fetchRecordedTrace: typeof fetch = async url => {
  const path = new URL(String(url), 'https://example.test');
  calls.push(path.pathname);
  assert.equal(path.searchParams.get('auditHash'), 'a'.repeat(64));
  if (path.pathname.includes('DEC-SECOND')) return Response.json({ error: 'AUDIT_NOT_FOUND' }, { status: 404 });
  assert.equal(path.searchParams.get('responseHash'), sha256(a1.content));
  return Response.json({
    trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS', llm_model: 'test-model', execution_time_ms: 320,
    trace: [{ stage: 'RECORDED_FIRST', status: 'COMPLETED', start_time_ms: 100, end_time_ms: 125 }, { stage: 'UNMEASURED_STAGE' }],
    publication_sources: [
      { id: 'E-1', source: 'Source first', sourceUrl: 'https://example.org/source', content: 'Fixture excerpt' },
      { id: 'E-2', source: 'Invalid source', sourceUrl: 'javascript:ignored', content: 'Fixture excerpt' },
    ],
    claim_evidence_matrix: [{ claim_id: 'C-1', claim_text: 'Claim first', status: 'UNVERIFIED', evidence_links: [{ evidence_id: 'E-1' }] }],
  });
};
const options: ExportOptions = {
  includeConversation: true, includePcaState: true, includeMemories: false, includeTrace: true,
  offlineChat: { startIndex: 0, fetchRecordedTrace },
};
const pair = await generateHtmlChatReport([q1, a1], null, [], options, 'First answer');
assert.match(pair, /คำถามแรก &lt;b&gt;ต้องเป็นข้อความ&lt;\/b&gt;/);
assert.ok(pair.indexOf('คำถามแรก') < pair.indexOf('คำตอบแรก'));
assert.match(pair, /<details[^>]+data-offline-trace="recorded">/);
assert.match(pair, /DEC-FIRST/);
assert.match(pair, /RECORDED_FIRST<\/strong> · COMPLETED · 25 ms/);
assert.match(pair, /UNMEASURED_STAGE<\/strong> · N\/A · N\/A/);
assert.match(pair, /href="https:\/\/example.org\/source"/);
assert.match(pair, /Claim first/);
assert.doesNotMatch(pair, /Invalid source|DEC-SECOND|คำถามที่สอง|คำตอบที่สอง|<script\b/i);
assert.deepEqual(calls, ['/api/audit/DEC-FIRST/turn-trace']);

calls.length = 0;
const full = await generateHtmlChatReport([q1, a1, q2, a2], null, [], options, 'Whole conversation');
assert.deepEqual(calls, ['/api/audit/DEC-FIRST/turn-trace', '/api/audit/DEC-SECOND/turn-trace']);
assert.ok(full.indexOf('คำตอบแรก') < full.indexOf('RECORDED_FIRST'));
assert.ok(full.indexOf('RECORDED_FIRST') < full.indexOf('คำถามที่สอง'));
assert.ok(full.indexOf('คำตอบที่สอง') < full.indexOf('ไม่พบบันทึก Trace'));
assert.equal(full.match(/RECORDED_FIRST/g)?.length, 1);

calls.length = 0;
const mismatch = await generateHtmlChatReport([q1, { ...a1, content: 'changed answer' }], null, [], options);
assert.match(mismatch, /คำตอบไม่ตรงกับฉบับที่บันทึก/);
assert.equal(calls.length, 0);

// Real public HTML exporter calls the same Android bridge with the offline
// question + correct Trace in the delivered file bytes.
const g = globalThis as unknown as { window?: unknown };
const originalWindow = g.window;
let payload = '';
try {
  g.window = { __FIREKEEPER_ANDROID_EXPORT_V1__: true, ReactNativeWebView: { postMessage: (p: string) => { payload = p; } } };
  await exportToHtmlReport([q1, a1], null, [], options, 'Android-transcript');
  const delivered = JSON.parse(payload);
  assert.equal(delivered.type, 'FIREKEEPER_EXPORT_HTML_V1');
  assert.equal(delivered.filename, 'Android-transcript.html');
  assert.match(delivered.html, /คำถามแรก/);
  assert.match(delivered.html, /RECORDED_FIRST/);
  assert.doesNotMatch(delivered.html, /คำถามที่สอง/);
} finally {
  if (originalWindow === undefined) delete g.window;
  else g.window = originalWindow;
}
console.log('Standalone HTML export preserves question, exact historical Trace, unavailable/mismatch state, and Android delivery.');
