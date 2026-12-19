import assert from 'node:assert/strict';
import { resolveWebClaimCitations, formatClaimCitationGuide } from '../worker/lib/webClaimCitations';
import { standardizeModelResponse } from '../worker/services/pcaPromptService';

const original = 'https://www.bot.or.th/th/news-and-media/news/news-20261117.html';
const other = 'https://www.tmd.go.th/weather';
const src = [
  { id: 'tavily-0', source: 'ธปท.', sourceUrl: original, content: 'ประกาศวันหยุดกรณีพิเศษ วันที่ 16 ธันวาคม 2569' },
  { id: 'tavily-1', source: 'กรมอุตุนิยมวิทยา', sourceUrl: other, content: 'ข้อมูลอากาศ' },
  { id: 'unsafe', source: 'Bad', sourceUrl: 'https://example.org@127.0.0.1/x', content: 'Unsafe URL' }
];

const model = [
  '[UNVERIFIED] ประกาศระบุวันที่ 16 ธันวาคม 2569 {{cite:tavily-0}} {{cite:tavily-0}}',
  '[INFERENCE] ยังไม่ยืนยันผลกระทบต่อสาขา {{cite:invented}} {{cite:unsafe}}',
  `[EVIDENCE] รายงานฉบับที่สอง [เปิดรายงาน](${other})`,
  '[EVIDENCE] ข้ออ้างพร้อม [URL ที่แต่ง](https://invalid-link.org/guess)',
  'Sources only: {{cite:tavily-1}}',
  '```text',
  '[FACT] ไม่ใช่ข้ออ้าง {{cite:tavily-0}}',
  '```',
].join('\n');
assert.match(formatClaimCitationGuide(src), /tavily-0/);
const r = resolveWebClaimCitations(standardizeModelResponse(model).text, src);
assert.equal(r.claims.length, 4);
assert.deepEqual(r.claims.map(c => c.evidence_links.map(e => e.source_url_or_locator)), [[original], [], [other], []]);
assert.ok(r.claims.every(c => c.status === 'UNTESTED' && c.confidence_score === null));
assert.equal(r.claims[0].evidence_links[0].relation, 'CONTEXTUAL');
assert.match(r.text, /\[แหล่ง 1\]\(<https:\/\/www.bot.or.th/);
assert.doesNotMatch(r.text, /cite:invented|cite:unsafe|Sources only:.*cite:/);
assert.match(r.text, /`{3}text\n\[FACT\] ไม่ใช่ข้ออ้าง \{\{cite:tavily-0\}\}/);
assert.equal(resolveWebClaimCitations('[FACT] ไม่มีแหล่ง {{cite:tavily-0}}', []).claims[0].status, 'UNTESTED');
assert.equal(resolveWebClaimCitations('[FACT] ไม่มีแหล่ง {{cite:tavily-0}}', []).text, '[FACT] ไม่มีแหล่ง');

console.log('Worker claim-to-retrieval citations passed.');
