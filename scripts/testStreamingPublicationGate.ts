import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const route = readFileSync(new URL('../worker/routes/pcaStream.ts', import.meta.url), 'utf8');
const modelService = readFileSync(new URL('../worker/services/pcaModelExecutionService.ts', import.meta.url), 'utf8');
const auditService = readFileSync(new URL('../worker/services/pcaAuditService.ts', import.meta.url), 'utf8');

const generationLoop = modelService.indexOf('for await (const chunk of streamLlmCompletion');
const rawBuffer = modelService.indexOf('rawText += chunk.token', generationLoop);
const returnedRawText = modelService.indexOf('return { rawText, reasoningCharacters, totalTokens }', rawBuffer);
const executeCall = route.indexOf('const modelExecution = await executePcaModel(');
const publicationService = readFileSync(new URL('../worker/services/pcaPublicationService.ts', import.meta.url), 'utf8');
const claimGate = route.indexOf('await preparePcaPublication(', executeCall);
const auditPersist = route.indexOf('persistPcaAuditAndUsage({', claimGate);
const statePublish = route.indexOf("formatSse('state', pcaState)", auditPersist);
const tokenPublish = route.indexOf("formatSse('token', { token, totalTokens })", statePublish);
const completePublish = route.indexOf("formatSse('complete', {", tokenPublish);
const auditWrite = auditService.indexOf('appendAuditLog(');

assert.ok(generationLoop >= 0, 'shared model service must own the provider streaming loop');
assert.ok(rawBuffer > generationLoop, 'provider output must be buffered in the model service');
assert.ok(returnedRawText > rawBuffer, 'model service must return buffered raw output without publishing it');
assert.ok(claimGate > executeCall, 'shared publication service must follow model execution');
assert.ok(auditWrite >= 0, 'shared audit service must persist the audit record');
assert.ok(publicationService.indexOf('await governWorkerResponse(') > publicationService.indexOf('standardizeModelResponse(input.rawText)'), 'semantic review must follow taxonomy standardization');
assert.ok(auditPersist > claimGate, 'audit persistence must follow claim publication gate');
assert.ok(route.includes('const finalGeneratedText = publication.text'), 'published text must come from the gate');
assert.ok(statePublish > auditPersist, 'state must publish after persisted audit');
assert.ok(tokenPublish > statePublish, 'token events must publish only after audit persistence');
assert.ok(completePublish > tokenPublish, 'complete event must follow standardized token publication');

const rawLoop = modelService.slice(generationLoop, returnedRawText);
assert.ok(!rawLoop.includes("formatSse('token'"), 'raw provider loop must never emit token events');

console.log('PASS: Streaming Publication Gate — shared model execution buffers raw output; standardized text is published only after governance audit persistence.');
