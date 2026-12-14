import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../worker/routes/pcaStream.ts', import.meta.url), 'utf8');
const generationLoop = source.indexOf('for await (const chunk of streamLlmCompletion');
const rawBuffer = source.indexOf('rawGeneratedText += chunk.token', generationLoop);
const standardize = source.indexOf('standardizeModelResponse(rawGeneratedText)', generationLoop);
const auditPersist = source.indexOf('pcaState.integrity_hash = auditRecord.integrityHash', standardize);
const statePublish = source.indexOf("formatSse('state', pcaState)", auditPersist);
const tokenPublish = source.indexOf("formatSse('token', { token, totalTokens })", statePublish);
const completePublish = source.indexOf("formatSse('complete', {", tokenPublish);

assert.ok(generationLoop >= 0, 'provider streaming loop must exist');
assert.ok(rawBuffer > generationLoop, 'provider output must be buffered');
assert.ok(standardize > rawBuffer, 'standardization must follow generation');
assert.ok(auditPersist > standardize, 'audit persistence must follow standardization');
assert.ok(statePublish > auditPersist, 'state must publish after persisted audit');
assert.ok(tokenPublish > statePublish, 'token events must publish only after audit persistence');
assert.ok(completePublish > tokenPublish, 'complete event must follow standardized token publication');

const loopEnd = source.indexOf('\n      }', rawBuffer);
const rawLoop = source.slice(generationLoop, standardize);
assert.ok(!rawLoop.includes("formatSse('token'"), 'raw provider loop must never emit token events');

console.log('PASS: Streaming Publication Gate — raw provider output is buffered; standardized text is published only after audit persistence.');
