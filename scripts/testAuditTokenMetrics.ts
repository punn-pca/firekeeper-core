import assert from 'node:assert/strict';
import { sanitizeAuditEntryForStorage, sanitizeConversationForFirestore } from '../src/utils/auditSanitizer';

const fixture = {
  turns: [{
    id: 'turn-fixture', role: 'assistant', content: 'A synthetic response',
    tokensUsed: 17, isTokenEstimated: false,
    pcaState: { telemetry: { inputTokens: 8, outputTokens: 9, totalTokens: 17 } },
  }],
  telemetry: {
    total_tokens: 17, inputTokens: 0, cachedTokens: 4,
    tokensUsed: 'synthetic-private-string', reasoningTokens: -1, completionTokens: 2.5,
    apiKey: 'dummy', access_token: 'dummy', outputTokensSecret: 'dummy',
    token: { inputTokens: 8 }, isTokenEstimated: 'synthetic-private-string',
    tokenUsage: { promptTokens: 8, totalTokens: 17, accessToken: 'dummy', userLabel: 'dummy' },
  },
};
const audit = sanitizeAuditEntryForStorage(fixture);
assert.equal(audit.telemetry.total_tokens, 17);
assert.equal(audit.telemetry.inputTokens, 0);
assert.equal(audit.telemetry.cachedTokens, 4);
assert.deepEqual(audit.telemetry.tokenUsage, { promptTokens: 8, totalTokens: 17 });
for (const key of ['tokensUsed', 'reasoningTokens', 'completionTokens', 'apiKey', 'access_token', 'outputTokensSecret', 'token', 'isTokenEstimated']) {
  assert.equal(audit.telemetry[key as keyof typeof fixture.telemetry], '[REDACTED]', key);
}
const stored = sanitizeConversationForFirestore(fixture);
assert.equal(stored.turns[0].tokensUsed, 17);
assert.strictEqual(stored.turns[0].isTokenEstimated, false);
assert.deepEqual(stored.turns[0].pcaState.telemetry, { inputTokens: 8, outputTokens: 9, totalTokens: 17 });
console.log('Typed audit counters round-trip without allowing token credentials.');
