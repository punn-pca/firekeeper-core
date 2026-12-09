import assert from 'node:assert/strict';
import { createWorkerTraceEntry } from '../worker/lib/trace';

const context = createWorkerTraceEntry({
  stage: 'context_hydration',
  startedAtMs: 1_000,
  endedAtMs: 1_250,
  status: 'COMPLETED',
  output: { memories_used: 2, documents_used: 3 },
});
assert.equal(context.stage, 'context_hydration');
assert.equal(context.stage_number, 1);
assert.equal(context.status, 'COMPLETED');
assert.equal(context.attempted, true);
assert.equal(context.duration_ms, 250);
assert.equal(context.executionType, 'CONTEXT_RETRIEVAL');

const model = createWorkerTraceEntry({
  stage: 'model_reasoning',
  startedAtMs: 2_000,
  endedAtMs: 2_900,
  status: 'FAILED',
  output: { error: 'provider_timeout' },
});
assert.equal(model.stage_number, 2);
assert.equal(model.status, 'FAILED');
assert.equal(model.duration_ms, 900);
assert.equal(model.executionType, 'LLM_GENERATION');
assert.ok(model.timestamp);
console.log('PASS: Cloudflare Worker trace entries preserve real stage identity, status, and timing.');
