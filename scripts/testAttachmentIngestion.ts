import assert from 'node:assert/strict';
import {
  estimateAttachmentTokens,
  splitAttachmentIntoChunks,
  rerankAndFilterEvidence,
} from '../src/server/services/pcaEngine';

const small = [
  'เอกสารฉบับทดสอบ',
  'วงเงินอนุมัติ 15,000,000 บาท',
  'ข้อ 2.1 ต้องดำเนินการก่อนวันที่ 30 ธันวาคม',
].join('\\n');
const smallChunks = splitAttachmentIntoChunks(small, 'small.txt', 'text/plain');
assert.equal(smallChunks.length, 1, 'Small documents must bypass RAG chunking');
assert.equal(smallChunks[0].content, small, 'Full-document injection must preserve all source text and line breaks');
assert.ok(smallChunks[0].content.includes('15,000,000'), 'Grouped numbers must remain intact');

const large = Array.from({ length: 140 }, (_, i) =>
  `ข้อ ${i + 1} การตรวจสอบเอกสารและวงเงิน 15,000,000 บาท ต้องดำเนินการตามขั้นตอนที่กำหนด\\n`
).join('');
assert.ok(estimateAttachmentTokens(large) > 4000, 'Large fixture must exceed the full-document threshold');
const largeChunks = splitAttachmentIntoChunks(large, 'large.txt', 'text/plain');
assert.ok(largeChunks.length > 1, 'Large documents must be chunked');
assert.ok(largeChunks.every((chunk) => chunk.content.length <= 3200), 'Chunks should remain bounded near the configured size');
assert.ok(largeChunks.every((chunk) => chunk.content.includes('15,000,000')), 'Chunk boundaries must not split grouped numeric values');
assert.ok(largeChunks.some((chunk, i) => i > 0 && largeChunks[i - 1].content.slice(-200) === chunk.content.slice(0, 200)), 'Adjacent chunks should retain overlap');

const retrievalChunks = Array.from({ length: 20 }, (_, i) => ({
  source: 'large.txt',
  content: i === 10 ? 'target evidence query critical clause' : `background clause number ${i}`,
  mimeType: 'text/plain',
  chunkIndex: i,
  locator: `large.txt (Chunk ${i + 1})`,
}));
const retrieval = rerankAndFilterEvidence(retrievalChunks, 'target evidence query', 12);
assert.ok(retrieval.totalSelected >= 8 && retrieval.totalSelected <= 12, 'Retriever should return a bounded 8–12 chunk context');
assert.ok(retrieval.selected.some((chunk) => chunk.chunkIndex === 9), 'Retriever should include the preceding neighboring chunk');
assert.ok(retrieval.selected.some((chunk) => chunk.chunkIndex === 11), 'Retriever should include the following neighboring chunk');
assert.deepEqual(
  retrieval.selected.map((chunk) => chunk.chunkIndex),
  [...retrieval.selected].map((chunk) => chunk.chunkIndex).sort((a, b) => a - b),
  'Retrieved chunks should be restored to source order'
);

console.log('[Attachment Ingestion] PASS: full-document bypass, source preservation, sentence-aware chunks, numeric integrity, overlap, and neighbor retrieval');
