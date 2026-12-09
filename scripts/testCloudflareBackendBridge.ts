import assert from 'node:assert/strict';
import worker, { type Env } from '../worker/index';

const request = (url: string, init?: RequestInit) => new Request(url, init);

{
  const response = await worker.fetch(request('https://firekeeper.site/api/pca/stream', {
    method: 'POST',
    headers: {
      authorization: 'Bearer test-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ message: 'hello' }),
  }), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'BACKEND_ORIGIN_NOT_CONFIGURED' });
}

{
  let capturedUrl = '';
  let capturedMethod = '';
  let capturedAuthorization = '';
  let capturedBody = '';
  const fakeFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const upstream = input instanceof Request ? input : new Request(input, init);
    capturedUrl = upstream.url;
    capturedMethod = upstream.method;
    capturedAuthorization = upstream.headers.get('authorization') || '';
    capturedBody = await upstream.text();
    return new Response('event: message\\ndata: {"ok":true}\\n\\n', {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
  }) as typeof fetch;

  try {
    const env: Env = { BACKEND_ORIGIN: 'https://legacy-backend.example' };
    const response = await worker.fetch(request('https://firekeeper.site/api/pca/stream?mode=normal', {
      method: 'POST',
      headers: {
        authorization: 'Bearer preserved-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ message: 'hello' }),
    }), env);

    assert.equal(capturedUrl, 'https://legacy-backend.example/api/pca/stream?mode=normal');
    assert.equal(capturedMethod, 'POST');
    assert.equal(capturedAuthorization, 'Bearer preserved-token');
    assert.deepEqual(JSON.parse(capturedBody), { message: 'hello' });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/event-stream');
    assert.match(await response.text(), /data: {"ok":true}/);
  } finally {
    globalThis.fetch = fakeFetch;
  }
}

for (const BACKEND_ORIGIN of [
  'http://legacy-backend.example',
  'https://user:pass@legacy-backend.example',
  'https://legacy-backend.example/path',
  'not-a-url',
]) {
  const response = await worker.fetch(
    request('https://firekeeper.site/api/health'),
    { BACKEND_ORIGIN },
  );
  assert.equal(response.status, 503, `must reject unsafe origin: ${BACKEND_ORIGIN}`);
}

{
  const response = await worker.fetch(
    request('https://firekeeper.site/assets/app.js'),
    { BACKEND_ORIGIN: 'https://legacy-backend.example' },
  );
  assert.equal(response.status, 404);
}

console.log('Cloudflare API bridge routing, auth-header forwarding, streaming and origin validation passed.');
