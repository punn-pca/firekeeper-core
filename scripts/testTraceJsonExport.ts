import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TraceJsonExportButton } from '../src/components/TraceJsonExportButton';
import { serializeTraceJson, traceJsonFilename } from '../src/utils/traceJsonExport';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const trace = buildRealDecisionExecutionTrace({userInput:'คำถามตัวอย่าง', assistantOutput:'คำตอบตัวอย่าง'});
const original = JSON.parse(JSON.stringify(trace));
for (const recorded of [true, false]) {
  const file = JSON.parse(serializeTraceJson(trace, recorded));
  assert.equal(file.export_schema, 'FIRE_KEEPER_TRACE_EXPORT_V1');
  assert.equal(file.trace_origin, recorded ? 'RECORDED_EXECUTION_TRACE' : 'RECONSTRUCTED_FROM_ANSWER');
  assert.equal(file.runtime_stages_present, Boolean(trace.runtime_stages?.length));
  assert.deepEqual(file.trace, original);
  assert.match(file.trace.provenance_hashes.output_sha256, /^[0-9a-f]{64}$/i);
}
assert.deepEqual(JSON.parse(JSON.stringify(trace)), original);
assert.equal(traceJsonFilename('../a:b'), 'FIRE_KEEPER_Execution_Trace____a_b.json');
assert.match(renderToStaticMarkup(createElement(TraceJsonExportButton, { trace, recorded: false })), /ส่งออก Trace JSON/);
console.log('Trace JSON export: origin, exact trace and full hash preserved, valid Thai JSON, safe filename, control rendered.');
