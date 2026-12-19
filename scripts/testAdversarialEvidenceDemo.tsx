import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdversarialEvidenceDemo, AdversarialEvidenceDemoView } from '../src/components/AdversarialEvidenceDemo';
import {
  EVIDENCE_DEMO_CASES, EVIDENCE_DEMO_VERSION, DEMO_RELATION_LABELS,
  INITIAL_EVIDENCE_DEMO_STATE, createEvidenceDemoRecord, evidenceDemoReducer,
} from '../src/data/adversarialEvidenceDemo';
import { governWorkerResponse } from '../worker/lib/claimPublicationGate';
import { fixtureOracle } from './fixtures/workerClaimFixtures';
import { load } from 'cheerio';

const initial = renderToStaticMarkup(<AdversarialEvidenceDemo isLight={false} onTry={() => undefined} />);
const initialDom = load(initial);
assert.equal(initialDom('#evidence-demo').length, 1);
assert.equal(initialDom('label[for="evidence-demo-case"]').length, 1);
assert.equal(initialDom('#evidence-demo-case option').length, 4);
assert.equal(initialDom('#evidence-demo-case option[selected]').attr('value'), INITIAL_EVIDENCE_DEMO_STATE.caseId);
assert.equal(initialDom('a[href="#evidence-demo-source"]').length, 1);
assert.equal(initialDom('#evidence-demo-source').length, 1);
assert.match(initialDom('#evidence-demo-result').text(), /ยังไม่ได้เปิดผลตรวจตัวอย่าง/);
assert.match(initialDom('section').text(), /จัดทำไว้ล่วงหน้า/);
assert.equal(initialDom('a[download]').length, 0, 'hide downloadable review until it is revealed');
assert.equal(new Set(EVIDENCE_DEMO_CASES.map(c => c.sourceId)).size, 4);

let state = INITIAL_EVIDENCE_DEMO_STATE;
for (const example of EVIDENCE_DEMO_CASES) {
  state = evidenceDemoReducer(state, { type: 'select', caseId: example.id });
  assert.equal(state.revealed, false, 'changing the example resets reveal');
  state = evidenceDemoReducer(state, { type: 'reveal' });
  const record = createEvidenceDemoRecord(example);
  const actual = await governWorkerResponse(
    '[FACT] ' + example.claim + ' {{cite:' + example.sourceId + '}}',
    [{ id: example.sourceId, source: example.sourceTitle, sourceUrl: 'https://example.org/synthetic-demo', content: example.excerpt }],
    async (_system, prompt) => {
      const payload = JSON.parse(prompt);
      assert.equal(payload.claim, example.claim);
      assert.equal(payload.evidence[0].content, example.excerpt);
      return { text: fixtureOracle({ id: example.id, claim: example.claim, excerpt: example.excerpt, verdict: example.verdict }).replaceAll('fixture-source', example.sourceId) };
    },
  );
  assert.equal(actual.claims[0].status, record.claim_status, example.id);
  assert.equal(actual.claims[0].epistemic_tag, record.publication_label, example.id);
  assert.equal(actual.review.completed, 1);
  assert.doesNotMatch(actual.text, /\[FACT\]/);
  assert.equal(record.publication_label, example.status === 'SUPPORTED' ? '[EVIDENCE]' : '[UNVERIFIED]');
  assert.equal(record.evidence.retrieval_status, 'RETRIEVED_SIMULATED');
  assert.equal(record.confidence_score, null);
  assert.equal(record.human_approval, 'NOT_GRANTED');
  assert.equal(record.independent_verification, false);

  for (const isLight of [true, false]) {
    const html = renderToStaticMarkup(<AdversarialEvidenceDemoView isLight={isLight} state={state} dispatch={() => undefined} onTry={() => undefined} />);
    const dom = load(html);
    assert.equal(dom('#evidence-demo-case option[selected]').attr('value'), example.id);
    assert.match(dom('#evidence-demo-source').text(), new RegExp(example.sourceId));
    assert.ok(dom('#evidence-demo-source').text().includes(example.excerpt));
    assert.ok(dom('#evidence-demo-result').text().includes(DEMO_RELATION_LABELS[example.verdict]));
    assert.ok(dom('#evidence-demo-result').text().includes(record.publication_label));
    assert.ok(dom('#evidence-demo-result').text().includes('ยังไม่อนุมัติ · มนุษย์ตัดสินใจ'));
    assert.ok(dom('#evidence-demo-result').text().includes('N/A'));
    const link = dom('a[download]');
    assert.equal(link.length, 1);
    assert.equal(link.attr('download'), 'firekeeper-evidence-demo-' + example.id + '.json');
    const href = link.attr('href') || '';
    assert.ok(href.startsWith('data:application/json;charset=utf-8,'));
    const downloaded = JSON.parse(decodeURIComponent(href.slice('data:application/json;charset=utf-8,'.length)));
    assert.deepEqual(downloaded, record);
    assert.equal(downloaded.schema, EVIDENCE_DEMO_VERSION);
    assert.equal(downloaded.demo_only, true);
  }
}
assert.deepEqual(evidenceDemoReducer(state, { type: 'select', caseId: 'not-a-case' }), state);

const landing = readFileSync(new URL('../src/components/LandingPage.tsx', import.meta.url), 'utf8');
assert.ok(landing.includes('href="#evidence-demo"'));
assert.ok(landing.indexOf('<ProcurementDemo ') < landing.indexOf('<AdversarialEvidenceDemo '));
assert.ok(landing.indexOf('<AdversarialEvidenceDemo ') < landing.indexOf('id="conceptual-foundation"'));
const component = readFileSync(new URL('../src/components/AdversarialEvidenceDemo.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(component, /\bfetch\s*\(|\bXMLHttpRequest\b/);
console.log('PASS: Public adversarial evidence demo — all 4 cases match the Worker gate under synthetic oracle responses, reset/reveal state, both themes, source anchors, export and no network calls.');
