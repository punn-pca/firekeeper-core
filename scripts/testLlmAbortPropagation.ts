import assert from 'node:assert/strict';
import fs from 'node:fs';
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

const app = fs.readFileSync('src/App.tsx', 'utf8');
const readerRead = app.indexOf('const { done, value } = await reader.read();');
const abortCatch = app.indexOf('} catch (error) {', readerRead);
const readerFinally = app.indexOf('} finally {', abortCatch);
const streamHandling = app.slice(readerRead, readerFinally);
assert.ok(readerRead >= 0 && abortCatch > readerRead && readerFinally > abortCatch);
assert.match(streamHandling, /abortController\.signal\.aborted[\s\S]*error\.name === 'AbortError'/);
assert.match(streamHandling, /isAbortedByผู้ใช้ = true/);
assert.match(streamHandling, /if \(!isAbortedByผู้ใช้ && !isStreamComplete && buffer\.trim\(\)\)/);
assert.ok(app.indexOf('addTurnToActive(', readerFinally) > readerFinally, 'received partial output must reach conversation persistence after abort');

console.log('Unified LLM abort propagation passed.');
