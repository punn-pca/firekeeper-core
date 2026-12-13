import assert from 'node:assert/strict';
import { createRetrievalStateContract } from '../src/server/services/webAccess/retrievalStateContract';

const succeeded = createRetrievalStateContract({
  retrievalState: 'SUCCEEDED',
  verificationState: 'NOT_PERFORMED',
  retrievedAt: '2026-12-13T00:00:00.000Z',
});
assert.equal(succeeded.retrievalState, 'SUCCEEDED');
assert.equal(succeeded.verificationState, 'NOT_PERFORMED', 'Successful retrieval must not imply claim verification.');

const partial = createRetrievalStateContract({
  retrievalState: 'PARTIAL',
  verificationState: 'INSUFFICIENT_EVIDENCE',
  reason: 'Some pages were retrieved, but none met the content threshold.',
});
assert.equal(partial.retrievedAt, null, 'Missing retrieval timestamps must remain null, not be fabricated.');
assert.equal(partial.verificationState, 'INSUFFICIENT_EVIDENCE');
assert.match(partial.reason || '', /content threshold/);

const unavailable = createRetrievalStateContract({
  retrievalState: 'UNAVAILABLE',
  verificationState: 'INSUFFICIENT_EVIDENCE',
});
assert.equal(unavailable.retrievalState, 'UNAVAILABLE');

console.log('Retrieval State Contract checks passed.');
