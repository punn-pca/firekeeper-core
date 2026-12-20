import assert from 'node:assert/strict';
import { evaluatePcaAccountPolicy, evaluatePcaFeatureEntitlement, evaluatePcaTopicPolicy, resolvePcaWebSearchMode } from '../worker/services/pcaPolicyService';
import { checkPcaDailyQuota, reservePcaAnalysisRequest } from '../worker/services/pcaQuotaReservationService';

const guest = { userId: 'guest-1', role: 'user', planId: 'free', isGuest: true };
const allowedPolicy = { allowedProviders: ['groq', 'deepseek'], restrictedTopics: ['weapons trafficking'], approvalRequired: false };

assert.equal(evaluatePcaFeatureEntitlement({ user: guest, webSearch: true }).allowed, false);
assert.equal(resolvePcaWebSearchMode(guest, true), 'off');
for (const planId of ['free', 'byok', 'professional', 'team', 'business', 'enterprise']) {
  const member = { ...guest, isGuest: false, planId };
  assert.equal(evaluatePcaFeatureEntitlement({ user: member, webSearch: true }).allowed, true);
  assert.equal(resolvePcaWebSearchMode(member, true), planId === 'free' ? 'public-only' : 'configured');
}
assert.equal(resolvePcaWebSearchMode({ ...guest, isGuest: false, planId: 'unknown' }, true), 'public-only');
assert.equal(evaluatePcaFeatureEntitlement({ user: guest, webSearch: false }).allowed, true);
assert.equal(evaluatePcaFeatureEntitlement({ user: guest, webSearch: false, usesByok: true }).allowed, false);
assert.equal(evaluatePcaAccountPolicy({
  policy: allowedPolicy,
  provider: { provider: 'groq', isCustomEndpoint: false },
  question: 'Review this proposal',
}).allowed, true);
assert.equal(evaluatePcaAccountPolicy({
  policy: allowedPolicy,
  provider: { provider: 'openai', isCustomEndpoint: false },
  question: 'Review this proposal',
}).allowed, false);
assert.equal(evaluatePcaAccountPolicy({
  policy: allowedPolicy,
  provider: { provider: 'groq', isCustomEndpoint: false },
  question: 'Discuss weapons trafficking controls',
}).allowed, false);

// Unicode/format normalization at all Worker trust boundaries uses the same helper as legacy.
assert.equal(evaluatePcaTopicPolicy(allowedPolicy, ['clean query', 'WEAPONS_trafficking']).allowed, false);
assert.equal(evaluatePcaTopicPolicy(allowedPolicy, ['ＷＥＡＰＯＮＳ trafficking']).allowed, false);
assert.equal(evaluatePcaTopicPolicy(allowedPolicy, ['clean question', 'clean document']).allowed, true);

const quotaDb: any = {
  prepare() {
    return {
      bind() { return this; },
      async first() { return { analysis_count: 5 }; },
    };
  },
};
const guestQuota = await checkPcaDailyQuota(quotaDb, guest, false);
assert.equal(guestQuota.allowed, false);
if (guestQuota.allowed === false) assert.equal(guestQuota.error, 'DAILY_QUOTA_EXCEEDED');
assert.equal((await checkPcaDailyQuota(quotaDb, guest, true)).allowed, false);

let reservationState: { status: string } | null = null;
const reservationDb: any = {
  prepare(sql: string) {
    return {
      bind() { return this; },
      async first() { return reservationState ? { id: 'req-1', user_id: guest.userId, ...reservationState } : null; },
      async run() { if (reservationState) return { meta: { changes: 0 } }; reservationState = { status: 'PENDING' }; return { meta: { changes: 1 } }; },
    };
  },
};
assert.equal(await reservePcaAnalysisRequest(reservationDb, 'req-1', guest.userId), 'RESERVED');
assert.equal(await reservePcaAnalysisRequest(reservationDb, 'req-1', guest.userId), 'DUPLICATE');

console.log('PCA shared policy, quota, and reservation service tests passed');
