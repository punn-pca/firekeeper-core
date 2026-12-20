import assert from 'node:assert/strict';
import fs from 'node:fs';

const serverSource = fs.readFileSync(new URL('../server.ts', import.meta.url), 'utf8');

const attachmentStart = serverSource.indexOf('parsedAttachmentChunks.forEach');
assert(attachmentStart >= 0, 'Attachment evidence adapter must exist.');
const attachmentBlock = serverSource.slice(attachmentStart, attachmentStart + 2200);
assert(attachmentBlock.includes("evidence_status: 'UNVERIFIED'"), 'Attachment content must enter evidence evaluation as UNVERIFIED.');
assert(attachmentBlock.includes('credibilityScore: undefined'), 'Attachment credibility must start unmeasured rather than high by default.');
assert(attachmentBlock.includes('strength: undefined'), 'Attachment strength must remain unmeasured until explicit verification.');
assert(!attachmentBlock.includes('credibilityScore: 0.99') && !attachmentBlock.includes('credibilityScore: 0.8'),
  'Attachment upload must not imply a fabricated source credibility score.');

const publicationStart = serverSource.indexOf('publicationKnowledge.forEach');
assert(publicationStart >= 0, 'Publication evidence adapter must exist.');
const publicationBlock = serverSource.slice(publicationStart, publicationStart + 2600);
assert(publicationBlock.includes("evidence_status: 'UNVERIFIED'"), 'Official publication claims must remain UNVERIFIED by default.');
assert(publicationBlock.includes("sourceType: 'OFFICIAL_PUBLICATION'"), 'Publication provenance type must remain explicit.');
assert(publicationBlock.includes('content_hash: chunk.hash'), 'Publication integrity hash must remain preserved.');


const pcaEngineSource = fs.readFileSync(new URL('../src/server/services/pcaEngine.ts', import.meta.url), 'utf8');
assert(pcaEngineSource.includes('/(^|\\s)x(\\s|$)/'),
  'X search intent must detect a standalone X token separated by whitespace.');
assert(pcaEngineSource.includes("status: xResult.status"),
  'The X provider outcome must be preserved in the retrieval result.');

const xProviderSource = fs.readFileSync(new URL('../src/server/services/xEvidenceProvider.ts', import.meta.url), 'utf8');
for (const status of ['NOT_CONFIGURED', 'SUCCEEDED', 'NO_RESULTS', 'FAILED']) {
  assert(xProviderSource.includes(status), `X provider must expose the ${status} capability state.`);
}

assert(serverSource.includes('RUNTIME SOURCE CAPABILITY STATUS'),
  'The model must receive source capability status on every request.');
assert(serverSource.includes('xSearchStatus.status'),
  'The model runtime context must distinguish X provider outcomes.');

const governedPromptSource = fs.readFileSync(new URL('../src/shared/governance/governedPrompt.ts', import.meta.url), 'utf8');
assert(governedPromptSource.includes('[USER_PROVIDED]') && governedPromptSource.includes('[RETRIEVED]'),
  'Governed prompt must distinguish user-provided and retrieved material from verified facts.');

console.log('Evidence source adapter and capability-awareness checks passed.');
