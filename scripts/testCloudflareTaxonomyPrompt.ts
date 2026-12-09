import assert from 'node:assert/strict';
import { buildPcaSystemPrompt } from '../worker/routes/pcaStream';
import { readFileSync } from 'node:fs';
import { getTaxonomyMeta, sanitizeAndFilterTaxonomyTags } from '../src/utils/taxonomyTokens';

const prompt = buildPcaSystemPrompt({
  tone: 'balanced',
  deepReasoning: false,
  reasoningProfile: 'executive',
  memoriesText: '',
  docsText: '',
});
const requiredTags = [
  'FACT', 'EVIDENCE', 'USER_CLAIM', 'MODEL_KNOWLEDGE', 'UNVERIFIED',
  'INFERENCE', 'HYPOTHESIS', 'ESTIMATE', 'SCENARIO', 'UNCERTAINTY',
  'UNKNOWN', 'CONTRADICTION', 'ASSUMPTION', 'CONSTRAINT', 'TRADE_OFF', 'DECISION_GAP',
];

for (const tag of requiredTags) {
  assert.ok(prompt.includes(`[${tag}]`), `Prompt must define [${tag}]`);
  const meta = getTaxonomyMeta(tag);
  assert.ok(meta, `[${tag}] must have a taxonomy display definition`);
  assert.ok(meta.hex.darkText && meta.hex.darkBg && meta.hex.darkBorder, `[${tag}] needs dark theme colors`);
  assert.ok(meta.hex.lightText && meta.hex.lightBg && meta.hex.lightBorder, `[${tag}] needs light theme colors`);
}

assert.ok(prompt.includes('Do not force taxonomy tags onto greetings'));
assert.ok(prompt.includes('Never use [MODEL_KNOWLEDGE] as a generic default.'));
assert.ok(prompt.includes('Never promote an X post or other retrieved content to [FACT] solely because it was retrieved.'));
assert.equal(
  sanitizeAndFilterTaxonomyTags('[FACT] Verified claim.\n[INFERENCE] Derived conclusion.'),
  '[FACT] Verified claim.\n[INFERENCE] Derived conclusion.',
);
console.log('PASS: Cloudflare prompt instructs canonical taxonomy and every tag has light/dark badge colors.');

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
assert.match(css, /\.fk-answer-surface \.markdown-body :is\(p, ul, ol, li, strong, em, span\):not\(\.taxonomy-badge\)/);
console.log('PASS: Dark-mode text override excludes taxonomy badges so their inline colors remain visible.');
