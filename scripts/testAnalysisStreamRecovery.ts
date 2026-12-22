import assert from 'node:assert/strict';
import { formatUnfinishedAnswer, getUnfinishedAnswer, readAnalysisStream } from '../src/utils/readAnalysisStream.ts';

const encoder = new TextEncoder();
const token = 'event: token\ndata: {"token":"คำตอบ [DONE] ยังไม่จบ"}\n\n';
const complete = 'event: complete\ndata: {"response":"คำตอบเต็ม"}';
const signal = () => new AbortController().signal;
const makeReader = (chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(chunk);
    controller.close();
  },
}).getReader();

const frames: string[] = [];
const bytes = encoder.encode(token.replaceAll('\n', '\r\n') + complete);
const success = await readAnalysisStream(
  makeReader(Array.from(bytes, byte => Uint8Array.of(byte))), signal(), frame => {
    frames.push(frame);
    return frame.startsWith('event: complete');
  },
);
assert.equal(success, 'complete');
assert.equal(frames.length, 2);
assert.ok(frames[0].includes('คำตอบ [DONE] ยังไม่จบ'));
assert.equal(frames[1], complete);

const partial: string[] = [];
assert.equal(await readAnalysisStream(makeReader([encoder.encode(token)]), signal(), frame => {
  partial.push(frame);
  return false;
}), 'interrupted');
assert.equal(partial.length, 1);

const readFailure = new Error('connection dropped');
let pulls = 0;
const stream = new ReadableStream<Uint8Array>({
  pull(controller) {
    if (pulls++ === 0) controller.enqueue(encoder.encode(token));
    else controller.error(readFailure);
  },
}, { highWaterMark: 0 });
let receivedOnError = false;
await assert.rejects(readAnalysisStream(stream.getReader(), signal(), () => {
  receivedOnError = true;
  return false;
}), readFailure);
assert.ok(receivedOnError);

const abort = new AbortController();
abort.abort();
let cancelled = false;
const pending = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
assert.equal(await readAnalysisStream(pending.getReader(), abort.signal, () => false), 'cancelled');
assert.ok(cancelled);

assert.equal(getUnfinishedAnswer('คำตอบสมบูรณ์'), null);
for (const cancelled of [false, true]) {
  const preview = getUnfinishedAnswer(formatUnfinishedAnswer('คำตอบบางส่วน', cancelled));
  assert.equal(preview?.text, 'คำตอบบางส่วน');
  assert.ok(preview?.label);
}

console.log('Chat stream regression: complete, fragmented Thai/CRLF, early EOF, reader error and cancellation passed.');
