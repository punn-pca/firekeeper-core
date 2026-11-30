import assert from 'node:assert/strict';
import { runBoundedValidationRepair, type RuntimeValidationTrace } from '../src/server/services/pcaRuntimeController';

const passTrace: RuntimeValidationTrace = {
  schema: 'PASS',
  policy: 'PASS',
  language: 'PASS',
  responseProportionality: 'PASS',
  identity: 'PASS',
  violations: [],
};
const repairedTrace: RuntimeValidationTrace = {
  ...passTrace,
  policy: 'REVISED',
  violations: ['Deterministic cleanup applied'],
};

let calls = 0;
const repaired = runBoundedValidationRepair('raw output', (candidate) => {
  calls += 1;
  if (candidate === 'raw output') {
    return {
      isValid: false,
      violations: ['Repeated token'],
      repairedText: 'clean output',
      trace: repairedTrace,
    };
  }
  return {
    isValid: true,
    violations: [],
    repairedText: candidate,
    trace: passTrace,
  };
});
assert.equal(repaired.text, 'clean output');
assert.equal(repaired.isValid, true);
assert.equal(repaired.repairApplied, true);
assert.equal(repaired.attempts, 1);
assert.equal(calls, 2);

let cappedCalls = 0;
const capped = runBoundedValidationRepair('bad', (candidate) => {
  cappedCalls += 1;
  return {
    isValid: false,
    violations: ['Still invalid'],
    repairedText: candidate === 'bad' ? 'still bad' : 'still bad',
    trace: repairedTrace,
  };
}, 1);
assert.equal(capped.text, 'still bad');
assert.equal(capped.isValid, false);
assert.equal(capped.attempts, 1);
assert.equal(capped.repairApplied, true);
assert.equal(cappedCalls, 2);

const noRepair = runBoundedValidationRepair('blocked', () => ({
  isValid: false,
  violations: ['No deterministic repair available'],
  repairedText: 'blocked',
  trace: repairedTrace,
}));
assert.equal(noRepair.isValid, false);
assert.equal(noRepair.attempts, 0);
assert.equal(noRepair.repairApplied, false);

console.log('Bounded deterministic validation repair tests passed.');
