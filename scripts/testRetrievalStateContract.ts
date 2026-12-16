import assert from 'node:assert/strict';
import { createRetrievalStateContract } from '../src/server/services/webAccess/retrievalStateContract';

const success = createRetrievalStateContract({ retrievalState: 'SUCCEEDED', contentEligibilityState: 'ELIGIBLE', verificationState: 'NOT_PERFORMED', retrievedAt: '2026-12-15T00:00:00.000Z' });
assert.equal(success.retrievalState, 'SUCCEEDED');
assert.equal(success.contentEligibilityState, 'ELIGIBLE');
assert.equal(success.verificationState, 'NOT_PERFORMED');

const fetchedButIneligible = createRetrievalStateContract({ retrievalState: 'SUCCEEDED', contentEligibilityState: 'INSUFFICIENT', verificationState: 'NOT_PERFORMED', retrievedAt: '2026-12-15T00:00:00.000Z', reason: 'Page fetched but extracted content is below threshold.' });
assert.equal(fetchedButIneligible.retrievalState, 'SUCCEEDED', 'Content quality must not rewrite retrieval outcome.');
assert.equal(fetchedButIneligible.contentEligibilityState, 'INSUFFICIENT');

const partial = createRetrievalStateContract({ retrievalState: 'PARTIAL', contentEligibilityState: 'INSUFFICIENT', verificationState: 'NOT_PERFORMED', retrievedAt: '2026-12-15T00:00:00.000Z' });
assert.equal(partial.retrievalState, 'PARTIAL');

for (const retrievalState of ['NO_RESULTS', 'UNAVAILABLE', 'FAILED'] as const) {
  const unavailable = createRetrievalStateContract({ retrievalState, contentEligibilityState: 'NOT_EVALUATED', verificationState: 'NOT_PERFORMED', retrievedAt: null });
  assert.equal(unavailable.contentEligibilityState, 'NOT_EVALUATED');
}

assert.throws(() => createRetrievalStateContract({ retrievalState: 'FAILED', contentEligibilityState: 'INSUFFICIENT', verificationState: 'NOT_PERFORMED', retrievedAt: null }));
console.log('Retrieval State Contract checks passed.');
