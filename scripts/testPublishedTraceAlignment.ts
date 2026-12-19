import assert from 'node:assert/strict';
import { governWorkerResponse } from '../worker/lib/claimPublicationGate';
import { createWorkerTraceEntry } from '../worker/lib/trace';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';
import { normalizePublicationSources } from '../src/utils/publicationSources';
import type { PCAState } from '../src/types';

const sources = normalizePublicationSources([
  { id: 'cloudflare-workers', source: 'Workers docs', sourceUrl: 'https://developers.cloudflare.com/workers/platform/limits/', content: 'Free: 100,000 requests/day.' },
  { id: 'cloudflare-d1', source: 'D1 docs', sourceUrl: 'https://developers.cloudflare.com/d1/platform/pricing/', content: 'Free: 5 million rows read per day.' },
  { id: 'bad', source: 'Not a public source', sourceUrl: 'http://localhost/', content: 'No.' },
]);
assert.equal(sources.length, 2);
const governed = await governWorkerResponse([
  '[FACT] Workers Free: 100,000 requests/day {{cite:cloudflare-workers}}',
  '[FACT] D1 Free: 5 million rows read/day {{cite:cloudflare-d1}}',
  '[USER_CLAIM] There were three incidents; no repeat in 3,066 subsequent requests.',
].join('\n'), sources, async () => { throw Error('deadline exceeded fixture'); });
assert.equal(governed.review.attempted, 2);
assert.equal(governed.review.completed, 0);
assert.match(governed.text, /\[UNVERIFIED\].*100,000/);
assert.match(governed.text, /\[UNVERIFIED\].*5 million/);

const start = Date.parse('2026-12-19T05:18:52.000Z');
const recorded = [
  createWorkerTraceEntry({ stage: 'context_hydration', startedAtMs: start + 1, endedAtMs: start + 121, status: 'COMPLETED' }),
  createWorkerTraceEntry({ stage: 'model_reasoning', startedAtMs: start + 121, endedAtMs: start + 500, status: 'COMPLETED' }),
  createWorkerTraceEntry({ stage: 'epistemic_standardization', startedAtMs: start + 500, endedAtMs: start + 550, status: 'COMPLETED' }),
];
const options = {
  userInput: 'Cloudflare Free decision',
  assistantOutput: governed.text,
  totalDurationMs: 550,
  startTimeIso: new Date(start).toISOString(),
  endTimeIso: new Date(start + 550).toISOString(),
};
const state = {
  execution_id: 'DEC-SYNTHETIC-SAVED', publication_sources: sources, claim_evidence_matrix: governed.claims,
  trace: recorded, trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
} as unknown as Partial<PCAState>;
const trace = buildRealDecisionExecutionTrace({ ...options, pcaState: state });
const exported = JSON.parse(JSON.stringify(trace));
assert.equal(exported.execution_id, state.execution_id);
assert.equal(exported.response_text, governed.text);
assert.equal(exported.summary_metrics.evidence_count, 2);
assert.equal(exported.evidence_lineage.length, 2);
assert.equal(exported.summary_metrics.claims_extracted_count, 3);
assert.equal(exported.summary_metrics.claims_evaluated_count, 0);
assert.equal(exported.summary_metrics.verified_claims_count, 0);
assert.deepEqual(exported.claim_evidence_matrix, governed.claims);
assert.deepEqual(exported.runtime_stages.map((stage: any) => stage.duration_ms), [120, 379, 50]);
assert.ok(exported.steps.every((stage: any) => stage.duration_ms === null && stage.timing_source === 'NOT_RECORDED'));
for (const source of exported.evidence_lineage) {
  assert.equal(source.evidence_status, 'UNVERIFIED');
  const claim = exported.claim_evidence_matrix.find((c: any) => c.evidence_links.some((l: any) => l.evidence_id === source.evidence_id));
  assert.equal(claim.evidence_links[0].source_url_or_locator, source.document_url_or_locator);
  assert.equal(claim.status, 'UNTESTED');
  assert.match(claim.verification_rationale, /failed or timed out/);
}
assert.equal(trace.integrity_report?.checksum_status, 'VALID');
assert.ok(!trace.integrity_report?.warnings?.some(w => w.includes('No evidence source')));

const historical = buildRealDecisionExecutionTrace({ ...options, pcaState: { ...state, publication_sources: undefined, web_evidence: sources } });
assert.deepEqual(historical.evidence_lineage.map(item => item.evidence_id), sources.map(source => source.id));
const noRecords = buildRealDecisionExecutionTrace({ ...options, pcaState: { ...state, publication_sources: [] } });
assert.equal(noRecords.evidence_lineage.length, 0, 'Never create evidence from the URLs written by a model');
console.log('Published Trace alignment verified: 2 exact sources, 3 claims, no false verification or synthetic step timings.');

const noEndTime = buildRealDecisionExecutionTrace({ ...options, totalDurationMs: undefined, endTimeIso: undefined, pcaState: null });
assert.equal(noEndTime.total_duration_ms, null, 'Opening saved chat is not a measurement of analysis time');
