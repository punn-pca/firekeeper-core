import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bubble = readFileSync(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
const pane = (id: string, next: string) => bubble.slice(bubble.indexOf("id={paneId + '-" + id + "'}"), bubble.indexOf(next));
assert.match(bubble, /useState<'answer' \| 'evidence' \| 'trace'>\('answer'\)/);
assert.match(bubble, /\['answer', 'คำตอบ', Flame\], \['evidence', 'ที่มาและหลักฐาน', Globe2\], \['trace', 'Trace', Activity\]/);
assert.match(pane('answer', "id={paneId + '-evidence'}"), /published_response_sha256[\s\S]*<HumanDecisionGate/);
assert.match(pane('evidence', "id={paneId + '-trace'}"), /traceableProvenanceItems\.map[\s\S]*href=\{resolvedUrl\}/);
assert.match(pane('trace', 'Assistant Footer'), /pcaState\?\.execution_trace\?\.runtime_stages[\s\S]*N\/A[\s\S]*setIsTraceModalOpen\(true\)/);
const exportHelpers = readFileSync(new URL('../src/utils/exportUtils.ts', import.meta.url), 'utf8');
assert.match(exportHelpers, /\[data-answer-pane\]\[hidden\]'\)\.forEach\(\(pane\) => pane\.removeAttribute\('hidden'\)/);
console.log('Real chat panes keep the answer, authorization, canonical evidence and existing Trace; reports include all panes.');
