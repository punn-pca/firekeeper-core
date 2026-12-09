import assert from 'node:assert/strict';
import { searchXEvidence, testXConnection } from '../worker/lib/xEvidence';

const originalFetch = globalThis.fetch;
const env = { X_BEARER_TOKEN: 'test-bearer-token' };

try {
  let requestedUrl = '';
  let authorization = '';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    authorization = new Headers(init?.headers).get('Authorization') || '';
    return new Response(JSON.stringify({
      data: [{ id: '123', text: 'A public post', author_id: 'u1', created_at: '2026-12-09T00:00:00Z' }],
      includes: { users: [{ id: 'u1', username: 'sample_user' }] },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const status = await testXConnection(env);
  assert.equal(status.status, 'CONNECTED');
  assert.equal(status.ok, true);
  assert.equal(authorization, 'Bearer test-bearer-token');
  assert.match(requestedUrl, /tweets\/search\/recent/);

  const search = await searchXEvidence(env, 'What is trending on X today?');
  assert.equal(search.evidence.length, 1);
  assert.equal(search.evidence[0].evidenceStatus, 'UNVERIFIED');
  assert.equal(search.evidence[0].sourceUrl, 'https://x.com/sample_user/status/123');

  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({}), { status: 403 });
  }) as typeof fetch;
  const forbidden = await testXConnection(env);
  assert.equal(forbidden.status, 'FORBIDDEN');
  const ordinary = await searchXEvidence(env, 'Explain the concept of governance.');
  assert.equal(ordinary.evidence.length, 0);
  assert.equal(calls, 1, 'non-X/non-current questions must not spend X API quota');

  const disabled = await searchXEvidence({ ...env, X_EVIDENCE_ENABLED: 'false' }, 'latest X posts');
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.evidence.length, 0);

  const missing = await testXConnection({});
  assert.equal(missing.status, 'NOT_CONFIGURED');

  console.log('X Worker evidence tests passed');
} finally {
  globalThis.fetch = originalFetch;
}
