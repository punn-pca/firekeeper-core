import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readAnalysisStream } from '../src/utils/readAnalysisStream';
import { callUnifiedLlmContent } from '../src/server/services/unifiedLlm';

const originalFetch = globalThis.fetch;
const controller = new AbortController();
let requests = 0;

try {
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    requests++;
    assert.equal(init?.signal, controller.signal);
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    });
  }) as typeof fetch;
  const request = callUnifiedLlmContent('test', {
    provider: 'deepseek', model: 'deepseek-chat', apiKey: 'test-key', signal: controller.signal,
  });
  controller.abort(new DOMException('Client disconnected', 'AbortError'));
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(requests, 1, 'An aborted upstream call must not be retried');
  await assert.rejects(callUnifiedLlmContent('test', {
    provider: 'deepseek', model: 'deepseek-chat', apiKey: 'test-key', signal: controller.signal,
  }), { name: 'AbortError' });
  assert.equal(requests, 1, 'An already-aborted request must not reach the provider');
} finally {
  globalThis.fetch = originalFetch;
}

const clientAbort = new AbortController();
const encoder = new TextEncoder();
let readerCancelled = false;
const clientStream = new ReadableStream<Uint8Array>({
  start(stream) { stream.enqueue(encoder.encode('event: token\ndata: partial\n\n')); },
  cancel() { readerCancelled = true; },
});
const received: string[] = [];
assert.equal(await readAnalysisStream(clientStream.getReader(), clientAbort.signal, frame => {
  received.push(frame);
  clientAbort.abort();
  return false;
}), 'cancelled');
assert.deepEqual(received, ['event: token\ndata: partial']);
assert.ok(readerCancelled, 'user cancellation releases the reader');

const app = fs.readFileSync('src/App.tsx', 'utf8');
const streamHandling = app.slice(app.indexOf('await readAnalysisStream('), app.indexOf('// Handle final text resolution'));
assert.match(streamHandling, /outcome === 'cancelled'/);
assert.match(streamHandling, /abortController\.signal\.aborted[\s\S]*error\.name === 'AbortError'/);
assert.ok(app.indexOf('addTurnToActive(', app.indexOf('// Handle final text resolution')) > 0, 'received partial output must reach conversation persistence after abort');

console.log('Unified LLM abort propagation passed.');
