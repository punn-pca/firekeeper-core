import assert from 'node:assert/strict';
import {
  formatMarkdownToChatTranscriptHtml,
  generateActiveWidgetsHtmlReport,
  generateHtmlChatReport,
  parseMarkdownToHtml,
  renderEvidenceSourceForExport,
} from '../src/utils/exportUtils';

const content = 'Thai: ชุดตัวอย่าง “ไฟล์” <sample> 3 & 4';
const safeContent = 'Thai: ชุดตัวอย่าง “ไฟล์” &lt;sample&gt; 3 &amp; 4';
assert.ok(parseMarkdownToHtml(content).includes(safeContent));
assert.ok(parseMarkdownToHtml(`| Notes |\n| --- |\n| ${content} |`).includes(safeContent));
assert.ok(!parseMarkdownToHtml(content).includes('<sample>'));

const locator = renderEvidenceSourceForExport({ locator: 'Appendix <sample>, page 2' });
assert.equal(locator, 'Appendix &lt;sample&gt;, page 2');
const http = renderEvidenceSourceForExport({ sourceUrl: 'https://example.org/docs?one=1&two=2' });
assert.match(http, /href="https:\/\/example\.org\/docs\?one=1&amp;two=2"/);
assert.match(http, /rel="noopener noreferrer"/);
assert.doesNotMatch(renderEvidenceSourceForExport({ sourceUrl: 'https://example.org/Chapter "Two"' }), /<a\b/);

const transcript = formatMarkdownToChatTranscriptHtml(
  'Plain `a_b < 3` then `item_two` and literal ___TR_INLINE_CODE_0___.\n\n' +
  '| code | notes |\n| --- | --- |\n| `item_three` | **bold** |\n\n' +
  '```text\nExample <sample> & value\n```\n\n[docs](https://example.org/some_file_name?one=1&two=2)'
);
for (const sample of ['<code class="transcript-inline-code">a_b &lt; 3</code>', '<code class="transcript-inline-code">item_two</code>',
  '<code class="transcript-inline-code">item_three</code>', '<pre><code>Example &lt;sample&gt; &amp; value</code></pre>']) {
  assert.ok(transcript.includes(sample), sample);
}
assert.match(transcript, /href="https:\/\/example\.org\/some_file_name\?one=1&amp;two=2"/);

const report = await generateHtmlChatReport([{ role: 'user', content }], null, [], {
  includeConversation: true, includePcaState: false, includeMemories: false, includeTrace: false,
  offlineChat: {},
});
assert.match(report, /Content-Security-Policy/);
assert.match(report, /script-src 'none'/);
assert.match(report, /style-src 'unsafe-inline'; font-src 'none'; img-src data:/);
assert.doesNotMatch(report, /<link\b|@import|@font-face|url\s*\(/i);
assert.doesNotMatch(report, /<script\b|\son\w+=|<sample>/i);
assert.ok(report.includes(safeContent));
assert.match(report, /<\/style>\s*<\/head>\s*<body[\s>]/);
assert.match(report, /<\/body>\s*<\/html>$/);
const canonicalTags = 'FACT EVIDENCE USER_CLAIM MODEL_KNOWLEDGE UNVERIFIED INFERENCE HYPOTHESIS ESTIMATE SCENARIO UNCERTAINTY UNKNOWN CONTRADICTION ASSUMPTION CONSTRAINT TRADE_OFF DECISION_GAP'.split(' ');
const tagged = formatMarkdownToChatTranscriptHtml(canonicalTags.map(tag => '[' + tag + ']').join(' '));
assert.equal(tagged.match(/class="taxonomy-badge taxonomy-badge-/g)?.length, 16);

const dedicated = await generateActiveWidgetsHtmlReport(
  { understanding: content } as never, ['executive_summary'], 'architect', 'A & B <sample>', content
);
assert.match(dedicated, /Content-Security-Policy/);
assert.doesNotMatch(dedicated, /<script\b|\son\w+=|<sample>/i);
assert.ok(dedicated.includes(safeContent));
console.log('Static HTML escapes text/attributes, keeps inline code/link formatting, and contains no executable script.');
