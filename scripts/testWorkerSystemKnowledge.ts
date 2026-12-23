import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { classifySystemKnowledge, retrieveSystemKnowledge } from '../worker/services/pcaSystemKnowledgeService';
import { SOURCE_COMMIT, SOURCE_SHA256, KNOWLEDGE_MARKDOWN, CANONICAL_REFERENCES } from '../worker/generated/firekeeperSystemKnowledge';
import { readRecordedSystemKnowledge, projectSystemKnowledgeTraceOutput } from '../src/utils/recordedSystemKnowledge';
import { resolveOfflineTurnTrace, renderOfflineTurnTrace } from '../src/utils/offlineTurnTrace';
import { sha256 } from '../src/utils/executionTraceEngine';

assert.equal(KNOWLEDGE_MARKDOWN, readFileSync('docs/FIREKEEPER_KNOWLEDGE_BASE.md','utf8'));
assert.equal(SOURCE_SHA256, createHash('sha256').update(JSON.stringify({ markdown: KNOWLEDGE_MARKDOWN, snippets: CANONICAL_REFERENCES })).digest('hex'));
const q = (question: string, implicit = true) => retrieveSystemKnowledge(classifySystemKnowledge(question, implicit));
const identity = q('FIRE KEEPER คืออะไร');
assert.equal(identity.trace.system_knowledge_route, 'INTERNAL_ONLY');
assert.ok(identity.sources.some(s => s.id.startsWith('FK-SYS-1-')));
const stages = q('PCA มีกี่ขั้นตอน');
assert.ok(stages.sources.some(s => s.content.includes('EVIDENCE_EVALUATION`, `HYPOTHESIS_FORMATION')));
assert.ok(stages.sources.some(s => s.content.includes('CONTINUOUS_IMPROVEMENT')));
assert.ok(q('FIRE KEEPER มีแท็กอะไรบ้าง').sources.some(s => s.content.includes('[DECISION_GAP]') && s.id.startsWith('FK-SYS-19-')));
assert.ok(stages.text.includes('not proof of 12 runtime operations'));
assert.ok(stages.sources.length < 18);
const docs = KNOWLEDGE_MARKDOWN.split('\n');
for (const source of [...identity.sources,...stages.sources]) {
  const lines = source.sourceUrl.match(/#L(\d+)-L(\d+)$/)!;
  assert.ok(source.sourceUrl.includes(SOURCE_COMMIT));
  const sourcePath = source.sourceUrl.split(SOURCE_COMMIT + '/')[1].split('#')[0];
  const sourceLines = readFileSync(sourcePath, 'utf8').split('\n');
  assert.equal(source.content, sourceLines.slice(Number(lines[1])-1,Number(lines[2])).join('\n'));
  assert.ok(source.content.length <= 1000);
  assert.ok(!source.id.startsWith('FK-SYS-12-'));
}
for (const question of ['ข่าวล่าสุดเกี่ยวกับ FIRE KEEPER','เปรียบเทียบ FIRE KEEPER กับ ChatGPT']) assert.equal(q(question).trace.system_knowledge_route,'MIXED_EXTERNAL');
for (const question of ['วันนี้อากาศเป็นอย่างไร','governance ของบริษัทอื่น','PCA principal component analysis ลดมิติ']) assert.equal(q(question).sources.length,0);
assert.equal(q('ระบบนี้ทำงานอย่างไร',false).sources.length,0);
assert.ok(q('คุณคือใคร').sources.length);
const live = q('ตอนนี้ FIRE KEEPER เปิด X API อยู่ไหม');
assert.equal(live.trace.system_knowledge_runtime_status_verified,false);
assert.ok(live.sources.every(s => /^FK-SYS-(13|17)-/.test(s.id)));
assert.ok(live.text.includes('current status is not established'));
const recorded = {stage:'context_hydration',status:'COMPLETED',start_time_ms:1,end_time_ms:8,output:identity.trace};
const projected = projectSystemKnowledgeTraceOutput(recorded);
assert.deepEqual(projected, identity.trace);
assert.equal(readRecordedSystemKnowledge({ ...recorded, output:{...identity.trace,system_knowledge_count:99}}),undefined);
assert.deepEqual(projectSystemKnowledgeTraceOutput({...recorded,stage:'model_reasoning'}),{});
const response = 'คำตอบจากเอกสาร';
const offline = await resolveOfflineTurnTrace({content:response,pcaState:{
  trace_scope:'CLOUDFLARE_WORKER_EXECUTED_STEPS',trace:[recorded],publication_sources:identity.sources,claim_evidence_matrix:[],published_response_sha256:sha256(response),
}} as any);
assert.match(renderOfflineTurnTrace(offline),/คลังความรู้ FIRE KEEPER/);
assert.ok(renderOfflineTurnTrace(offline).includes(SOURCE_COMMIT));
console.log('PASS: bundled canonical RAG, isolated routing, exact source lines, current-status boundary, recorded and offline Trace.');
