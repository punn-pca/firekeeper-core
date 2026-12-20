import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BayesianProofPanel } from '../src/components/ExecutionTraceModal';
import { calculateExactBayesianPosterior } from '../src/utils/bayesianEngine';
import { buildRealDecisionExecutionTrace } from '../src/utils/executionTraceEngine';

const render = (proof: unknown) => renderToStaticMarkup(createElement(BayesianProofPanel, { proof, isLight: false }));
const noHypothesis = buildRealDecisionExecutionTrace({ userInput: 'ขอคำอธิบายทั่วไป', assistantOutput: 'คำอธิบายทั่วไป' });
assert.equal(noHypothesis.bayesian_proof.probability_status, 'NOT_APPLICABLE');

const empirical = calculateExactBayesianPosterior(0.5, 0.8, 0.2, {
  method: 'EMPIRICAL_RATE',
  sourceEvidenceIds: ['fixture-source'],
  sampleSize: 100,
});
const html = render(empirical);
assert.match(html, /Likelihood P\(E\|H\).*80\.0%/);
assert.match(html, /Marginal P\(E\).*50\.0%/);
assert.match(html, /Posterior P\(H\|E\).*80\.0%/);
assert.match(html, /Bayes Factor \(K\): 4\.00/);

// The engine bounds the posterior before storing it; the raw formula is not
// an exact equality with the stored value at the bounds.
const bounded = calculateExactBayesianPosterior(0.9, 0.99, 0.01, empirical.provenance);
assert.equal((0.9 * 0.99 / (0.9 * 0.99 + 0.1 * 0.01)).toFixed(4), '0.9989');
assert.equal(bounded.posterior, 0.99);
const boundedHtml = render(bounded);
assert.match(boundedHtml, /P\(H\|E\) = \[P\(E\|H\) × P\(H\)\] \/ P\(E\)<\/div>/);
assert.match(boundedHtml, /ค่าหลังปรับที่บันทึกไว้: 0\.9900/);

for (const missing of [
  undefined, null, {}, noHypothesis.bayesian_proof,
  calculateExactBayesianPosterior(0.4, 0.8, 0.2),
  { ...empirical, denominator: undefined },
  { ...empirical, posterior: NaN },
  { ...empirical, prior: '0.5' },
  { ...empirical, provenance_warnings: ['missing evidence'] },
]) {
  const rendered = render(missing);
  assert.match(rendered, /role="status"[^>]*>N\/A/);
  assert.doesNotMatch(rendered, /NaN|Infinity|\d\.[0-9]%|Substantial/);
}

const legacy = render({ ...empirical, likelihood_h: undefined, denominator: undefined, likelihood: 0.8, marginal_likelihood: 0.5 });
assert.match(legacy, /Likelihood P\(E\|H\).*80\.0%/);
const scenario = render({ ...empirical, probability_status: 'SCENARIO_ONLY' });
assert.match(scenario, /สถานการณ์สมมติเท่านั้น/);
console.log('Bayesian Proof panel: canonical/legacy fields, measured and scenario data, missing or uncalibrated inputs.');
