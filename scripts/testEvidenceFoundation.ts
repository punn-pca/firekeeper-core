import assert from 'node:assert/strict';
import { buildProvenanceRecords } from '../src/server/services/webAccess/retrievalValidator';
import { createStableWebEvidenceId } from '../src/server/services/webAccess/evidenceIdentity';
import type { EventGroup } from '../src/server/services/webAccess/types';

const event: EventGroup = {
  event_id: 'evt-001',
  topic: 'Company revenue',
  cross_checked: false,
  key_facts: [
    'Company revenue was 100 million USD in 2026',
    'The board approved a merger with Northwind Robotics'
  ],
  sources: [
    {
      evidence_id: 'ev-support',
      publisher: 'Annual report',
      sourceDomain: 'example.com',
      url: 'https://example.com/annual-report',
      retrieval_timestamp: '2026-12-13T00:00:00.000Z',
      extracted_content: 'Company revenue was 100 million USD in 2026 according to the annual report.',
      title: 'Annual report',
      content_quality: 0.9
    },
    {
      evidence_id: 'ev-conflict',
      publisher: 'Financial filing',
      sourceDomain: 'filings.example',
      url: 'https://filings.example/company',
      retrieval_timestamp: '2026-12-13T00:00:00.000Z',
      extracted_content: 'Company revenue was 90 million USD in 2026 according to the filing.',
      title: 'Financial filing',
      content_quality: 0.9
    },
    {
      evidence_id: 'ev-neutral',
      publisher: 'Local news',
      sourceDomain: 'news.example',
      url: 'https://news.example/meeting',
      retrieval_timestamp: '2026-12-13T00:00:00.000Z',
      extracted_content: 'The company postponed a community meeting in Bangkok.',
      title: 'Community meeting',
      content_quality: 0.8
    }
  ]
};

const provenance = buildProvenanceRecords([event]);
const revenueClaim = provenance[0];
assert.deepEqual(
  revenueClaim.evidence_ids,
  ['ev-support', 'ev-conflict'],
  'Claim provenance must include only non-neutral candidate links, not every source in its event group.'
);
assert.deepEqual(
  revenueClaim.evidence_relations,
  [
    { evidenceId: 'ev-support', relation: 'CONTEXTUAL' },
    { evidenceId: 'ev-conflict', relation: 'CONTRADICTS' }
  ],
  'Claim-level provenance must preserve contextual and contradiction candidates.'
);
assert.equal(revenueClaim.linking_method, 'CONSERVATIVE_DISCOVERY_ONLY');
assert.equal(revenueClaim.verification_status, 'unverified');
assert.equal(revenueClaim.confidence, 'UNMEASURED');

const officeClaim = provenance[1];
assert.deepEqual(officeClaim.evidence_ids, [], 'Unrelated sources must not be attached to a claim.');
assert.deepEqual(officeClaim.source_urls, [], 'Unrelated source URLs must not leak into claim provenance.');

const canonicalUrl = 'https://example.com/report?id=1';
assert.equal(
  createStableWebEvidenceId(canonicalUrl, 'Report', 'Publisher'),
  createStableWebEvidenceId(canonicalUrl, 'Different title', 'Different publisher'),
  'Stable evidence IDs must be based on canonical source identity, not result position or title.'
);
assert.notEqual(
  createStableWebEvidenceId(canonicalUrl),
  createStableWebEvidenceId('https://example.com/other'),
  'Different canonical URLs must produce different evidence IDs.'
);
assert.equal(
  createStableWebEvidenceId('', 'Report', 'Publisher'),
  createStableWebEvidenceId('', 'Report', 'Publisher'),
  'Fallback identity must be deterministic when no canonical URL is available.'
);

console.log('Evidence Foundation claim mapping and stable identity checks passed.');
