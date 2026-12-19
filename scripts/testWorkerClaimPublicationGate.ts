import assert from 'node:assert/strict';
import { governWorkerResponse, UNCALIBRATED_CONFIDENCE } from '../worker/lib/claimPublicationGate';
import { readFileSync } from 'node:fs';

const source = { id: 'r1', source: 'Study', sourceUrl: 'https://www.example.org/report', content: 'The pilot reduced processing time; cost savings were not measured.' };
const output = (verdict: string, evidenceIds = ['r1']) => JSON.stringify({
  entailment: verdict === 'ENTAILED' ? [{ subclaim: 'The pilot reduced processing time.', evidenceIds, explanation: 'The excerpt states this directly.' }] : [],
  contradiction: verdict === 'CONTRADICTED' ? [{ subclaim: 'Costs were measured.', evidenceIds, explanation: 'The excerpt explicitly says not measured.' }] : [],
  silence: verdict === 'NEUTRAL' || verdict === 'PARTIALLY_ENTAILED' ? [{ subclaim: '30% lower cost', missingInformation: 'Cost measurement', explanation: 'Not in excerpt.' }] : [],
  paraphrase_failures: [],
  reasoning: { supportedComponents: verdict === 'ENTAILED' ? ['Reduced time'] : [], unsupportedComponents: verdict === 'NEUTRAL' ? ['30% cost reduction'] : [], contradictedComponents: verdict === 'CONTRADICTED' ? ['Measured cost'] : [], overallVerdict: verdict }
});
const run = (text: string, verdict: string) => governWorkerResponse(text, [source], async (_system, prompt) => {
  assert.equal(JSON.parse(prompt).evidence[0].id, 'r1');
  return { text: output(verdict), totalTokens: 10 };
});
const unsupported = await run('[FACT] Costs fell 30%. {{cite:r1}}', 'NEUTRAL');
assert.match(unsupported.text, /^\[UNVERIFIED\]/);
assert.equal(unsupported.claims[0].status, 'UNTESTED');
assert.equal(unsupported.claims[0].epistemic_tag, '[UNVERIFIED]');
assert.equal(unsupported.claims[0].evidence_links[0].relation, 'CONTEXTUAL');
assert.equal(unsupported.verifierTokens, 10);
const supported = await run('[FACT] The pilot reduced processing time. {{cite:r1}}', 'ENTAILED');
assert.match(supported.text, /^\[EVIDENCE\]/);
assert.equal(supported.claims[0].status, 'SUPPORTED');
assert.equal(supported.claims[0].epistemic_tag, '[EVIDENCE]');
assert.equal(supported.claims[0].confidence_score, null);
assert.equal(supported.review.independent_verification, false);
const partial = await run('[FACT] The pilot reduced time and costs 30%. {{cite:r1}}', 'PARTIALLY_ENTAILED');
assert.equal(partial.claims[0].status, 'PARTIAL');
assert.match(partial.text, /^\[UNVERIFIED\]/);
const conflict = await run('[FACT] Costs were measured. {{cite:r1}}', 'CONTRADICTED');
assert.equal(conflict.claims[0].status, 'CONTRADICTED');
assert.match(conflict.text, /^\[UNVERIFIED\]/);
for (const invoke of [async () => ({ text: 'not JSON' }), async () => ({ text: output('ENTAILED', ['invented']) }), async () => { throw new Error('provider unavailable'); }]) {
  const failed = await governWorkerResponse('[FACT] Savings. {{cite:r1}}', [source], invoke);
  assert.equal(failed.claims[0].status, 'UNTESTED');
  assert.match(failed.text, /^\[UNVERIFIED\]/);
}
let calls = 0;
const noCitation = await governWorkerResponse('[FACT] Unlinked.\n**[FACT]** Inline.\n[EVIDENCE] Invented {{cite:unknown}}\n```text\n[FACT] code\n```', [source], async () => { calls++; return { text: output('ENTAILED') }; });
assert.equal(calls, 0);
assert.equal(noCitation.text, '[UNVERIFIED] Unlinked.\n**[UNVERIFIED]** Inline.\n[UNVERIFIED] Invented\n```text\n[FACT] code\n```');
const noSources = await governWorkerResponse('[FACT] Unlinked.', [], async () => { throw new Error('must not call'); });
assert.equal(noSources.text, '[UNVERIFIED] Unlinked.');
assert.equal(noSources.claims[0].epistemic_tag, '[UNVERIFIED]');
const many = await governWorkerResponse(Array.from({ length: 45 }, (_, i) => '[FACT] Claim ' + i + '. {{cite:r1}}').join('\n'), [source], async () => ({ text: output('ENTAILED') }));
assert.equal(many.review.attempted, 4);
assert.doesNotMatch(many.text, /\[FACT\]/);
assert.equal(many.text.match(/\[EVIDENCE\]/g)?.length, 4);
assert.equal(many.text.match(/\[UNVERIFIED\]/g)?.length, 41);
assert.deepEqual(UNCALIBRATED_CONFIDENCE, { calibrated_level: 'N/A', global_score: null, calibration_status: 'NOT_CALIBRATED' });
for (const path of ['../worker/routes/pcaStream.ts', '../worker/services/pcaExecutionService.ts']) {
  const route = readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.ok(route.indexOf('await preparePcaPublication(') < route.indexOf('await persistPcaAuditAndUsage('));
  assert.ok(route.includes('...publication.auditFields'));
  assert.ok(route.includes('governanceStatus: publication.governanceStatus'));
  assert.doesNotMatch(route, /global_score:\s*(?:0\.82|0\.72)/);
}
const publication = readFileSync(new URL('../worker/services/pcaPublicationService.ts', import.meta.url), 'utf8');
assert.ok(publication.includes('confidence: UNCALIBRATED_CONFIDENCE'));
assert.ok(publication.includes('claim_evidence_matrix: governed.claims'));
const recent = readFileSync(new URL('../src/hooks/useRecentDecisions.ts', import.meta.url), 'utf8');
assert.doesNotMatch(recent, /global_score|status: PcaDecision\['status'\] = 'VERIFIED'/);
console.log('PASS: Worker claim publication boundary, semantic review failure, cap, and null confidence.');
