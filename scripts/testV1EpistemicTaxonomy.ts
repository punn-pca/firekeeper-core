import assert from 'node:assert/strict';
import { PRIMARY_TAXONOMY_TAGS } from '../src/utils/taxonomyTokens';
import { PCA_EPISTEMIC_TAXONOMY_RULES } from '../src/server/services/pcaGovernance';

assert.deepEqual([...PRIMARY_TAXONOMY_TAGS], [
  'FACT', 'USER_CLAIM', 'UNKNOWN', 'INFERENCE', 'EVIDENCE', 'TRADE_OFF',
]);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[FACT\].*VERIFIED/s);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[USER_CLAIM\]/);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[UNKNOWN\]/);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[INFERENCE\]/);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[EVIDENCE\]/);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /\[TRADE_OFF\]/);
assert.match(PCA_EPISTEMIC_TAXONOMY_RULES, /Legacy labels.*legacy\/internal vocabulary/s);
console.log('PASS: FIRE KEEPER v1.0 exposes exactly six active epistemic tags.');
