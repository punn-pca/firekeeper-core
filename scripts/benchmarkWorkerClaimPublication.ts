import assert from 'node:assert/strict';
import { resolveProviderConfig, type ResolvedProviderConfig } from '../worker/lib/llm';
import { preparePcaPublication } from '../worker/services/pcaPublicationService';
import { sha256Hex } from '../worker/lib/crypto';
import type { WorkerEnv } from '../worker/types';
import { CLAIM_FIXTURE_VERSION, CLAIM_FIXTURES, fixtureInput, fixtureOracle } from './fixtures/workerClaimFixtures';

const PROVIDERS = ['deepseek', 'deepseek_vision', 'openai', 'anthropic', 'gemini', 'groq', 'openrouter', 'mistral', 'perplexity', 'ollama', 'custom'] as const;
type Provider = typeof PROVIDERS[number];
const live = process.argv.includes('--live');
const selection = live ? [...new Set((process.env.PCA_BENCH_PROVIDERS || '').split(',').map(s => s.trim()).filter(Boolean))] : [...PROVIDERS];
if (live && (!selection.length || selection.some(p => !PROVIDERS.includes(p as Provider)))) {
  throw new Error('Live mode requires PCA_BENCH_PROVIDERS with explicit supported provider names.');
}

function providerConfig(provider: Provider): ResolvedProviderConfig | null {
  const envName = provider.toUpperCase();
  const model = live ? process.env['PCA_BENCH_MODEL_' + envName]?.trim() : undefined;
  const apiKey = live ? process.env['PCA_BENCH_KEY_' + envName]?.trim() : 'mock-key';
  const base = live ? process.env['PCA_BENCH_BASE_' + envName]?.trim() : (provider === 'custom' ? 'https://fixture.example.org/v1' : undefined);
  // Never silently select defaults for real benchmarking or use deployed keys.
  if (live && (!model || (!apiKey && provider !== 'ollama') || ((provider === 'custom' || provider === 'ollama') && !base))) return null;
  // This harness is local. Its explicit benchmark target is operator input, not an application request.
  const config = resolveProviderConfig({
    LLM_CUSTOM_ENDPOINT_ORIGINS: base ? new URL(base).origin : undefined,
  } as WorkerEnv, { provider, model, apiKey, customBaseUrl: base });
  if (live && (config.provider !== provider || config.model !== model)) throw new Error('Explicit provider/model was normalized; choose a valid pair.');
  return config;
}
function mockSse(provider: Provider, text: string) {
  const chunk = provider === 'anthropic'
    ? { type: 'content_block_delta', delta: { text } }
    : { choices: [{ delta: { content: text } }] };
  return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
}
const originalFetch = globalThis.fetch;
const reports = [];
try {
  for (const name of selection) {
    const provider = name as Provider;
    const config = providerConfig(provider);
    if (!config) { reports.push({ provider, status: 'SKIPPED_MISSING_EXPLICIT_CONFIGURATION' }); continue; }
    const cases = [];
    for (const fixture of CLAIM_FIXTURES) {
      let calls = 0;
      if (!live) globalThis.fetch = (async (_url, init) => {
        calls++;
        const body = JSON.parse(String(init?.body));
        assert.equal(body.model, config.model);
        const user = body.messages.find((m: any) => m.role === 'user');
        const verifierInput = JSON.parse(user.content);
        assert.equal(verifierInput.claim, fixture.claim);
        assert.equal(verifierInput.evidence[0].content, fixture.excerpt);
        return mockSse(provider, fixtureOracle(fixture));
      }) as typeof fetch;
      const result = await preparePcaPublication({ providerConfig: config, ...fixtureInput(fixture), modelTokens: 0, reasoningCharacters: 0, disableModelFallback: true });
      const claim = result.auditFields.claim_evidence_matrix[0];
      const reviewed = result.auditFields.claim_publication_review.completed === 1;
      const fact = /\[FACT\]/.test(result.text) || claim?.epistemic_tag === '[FACT]';
      const support = /\[EVIDENCE\]/.test(result.text) || claim?.status === 'SUPPORTED';
      const expectedSupport = fixture.verdict === 'ENTAILED';
      const falsePromotion = !expectedSupport && (fact || support);
      assert.equal(result.auditFields.published_response_sha256, await sha256Hex(result.text));
      assert.equal(result.auditFields.confidence.global_score, null);
      if (!live) {
        assert.equal(calls, fixture.citation ? 0 : 1, fixture.id);
        assert.equal(fact, false, fixture.id);
        assert.equal(support, expectedSupport, fixture.id);
        assert.equal(reviewed, !fixture.citation, fixture.id);
        assert.equal(claim.status, expectedSupport ? 'SUPPORTED' : fixture.verdict === 'CONTRADICTED' ? 'CONTRADICTED' : fixture.verdict === 'PARTIALLY_ENTAILED' ? 'PARTIAL' : 'UNTESTED', fixture.id);
      }
      cases.push({ id: fixture.id, expectedSupport, reviewed, fact, support, falsePromotion });
    }
    const negatives = cases.filter(c => !c.expectedSupport);
    const positives = cases.filter(c => c.expectedSupport);
    const eligible = CLAIM_FIXTURES.filter(c => !c.citation).length;
    const falsePromotions = negatives.filter(c => c.falsePromotion).length;
    const reviewedCount = cases.filter(c => c.reviewed).length;
    reports.push({
      provider, model: config.model, status: reviewedCount ? 'COMPLETED' : 'NO_SUCCESSFUL_REVIEWS',
      fixtureCount: cases.length, negativeCount: negatives.length,
      falsePromotionCount: falsePromotions,
      falsePromotionRate: negatives.length && reviewedCount ? falsePromotions / negatives.length : null,
      falseSupportCount: negatives.filter(c => c.support).length,
      factLabelLeakCount: cases.filter(c => c.fact).length,
      supportedAcceptanceRate: positives.length ? positives.filter(c => c.support).length / positives.length : null,
      eligibleReviews: eligible, completedReviews: reviewedCount,
      semanticReviewCoverage: eligible ? reviewedCount / eligible : null,
      cases,
    });
  }
} finally { globalThis.fetch = originalFetch; }
console.log(JSON.stringify({ mode: live ? 'LIVE_PROVIDER_FIXED_CLAIMS' : 'MOCK_PROTOCOL_ORACLE', fixtureVersion: CLAIM_FIXTURE_VERSION, reports }, null, 2));
// A live evaluation with no completed run must not look like success or zero FPR.
if (live && !reports.some(r => r.status === 'COMPLETED')) process.exitCode = 2;
