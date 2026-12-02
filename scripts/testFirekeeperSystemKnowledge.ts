import assert from 'node:assert/strict';
import {
  hasFirekeeperSystemIntent,
  retrieveFirekeeperSystemKnowledge,
  formatFirekeeperSystemKnowledge,
} from '../src/server/services/firekeeperSystemKnowledge';

assert.equal(hasFirekeeperSystemIntent('FIREKEEPER คืออะไร'), true);
assert.equal(hasFirekeeperSystemIntent('ระบบนี้ทำงานอย่างไร'), true);
assert.equal(hasFirekeeperSystemIntent('วันนี้อากาศเป็นอย่างไร'), false);

const identity = retrieveFirekeeperSystemKnowledge('FIREKEEPER คืออะไร');
assert.equal(identity.intent, true);
assert.ok(identity.sections.length > 0, 'Firekeeper system knowledge must retrieve at least one section');
assert.ok(formatFirekeeperSystemKnowledge(identity.sections).includes('FIREKEEPER'), 'Retrieved context must contain canonical Firekeeper knowledge');

const pca = retrieveFirekeeperSystemKnowledge('PCA มีกี่ขั้นตอน');
assert.equal(pca.intent, true);
assert.ok(pca.sections.some(section => /PCA|12|Stage/i.test(section.content)), 'PCA query must retrieve PCA/12-stage knowledge');

console.log('Firekeeper System Knowledge tests passed.');
