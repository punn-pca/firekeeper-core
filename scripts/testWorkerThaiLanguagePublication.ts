import assert from 'node:assert/strict';
import { repairThaiPublication, assertThaiPublication } from '../worker/services/pcaThaiLanguageGate';
import { detectUserRequestedLanguage } from '../src/shared/governance/languagePolicy';

const question = 'ช่วยวิเคราะห์ระบบนี้';
const raw = '[FACT] ระบบ需要ตรวจสอบ 30% {{cite:r1}} https://example.org/report\n```js\nconst label = "中文";\n```';
let calls = 0;
const result = await repairThaiPublication(raw, question, async (_system, prompt) => {
  calls++;
  assert.deepEqual(JSON.parse(prompt).map((segment: any) => segment.fragment), ['需要']);
  return { text: '["จำเป็นต้อง"]', totalTokens: 31 };
});
assert.equal(result.text, raw.replace('需要', 'จำเป็นต้อง'));
assert.equal(result.tokens, 31);
assert.equal(result.repaired, true);
assert.equal(calls, 1);
assertThaiPublication(result.text, question);
assert.throws(() => assertThaiPublication('แต่ 中', question), /ปรับภาษาไม่สำเร็จ/);
assert.throws(() => assertThaiPublication('แต่ 𠀀', question), /ปรับภาษาไม่สำเร็จ/);

for (const reply of ['["中文"]', '["เพิ่ม 50%"]', '["[FACT] ใหม่"]', '[""]', '["ไทย","ไทย"]', 'invalid']) {
  await assert.rejects(() => repairThaiPublication(raw, question, async () => ({ text: reply })), /ปรับภาษาไม่สำเร็จ/);
}
const noCall = async () => { throw new Error('unexpected call'); };
for (const [text, prompt] of [
  ['ระบบตรวจสอบ API และ SHA-256', question],
  ['แปลคำว่า 中文', 'แปลคำว่า 中文 เป็นไทย'],
  ['中文', 'ตอบเป็นภาษาจีน'],
  ['中文', 'Answer in Chinese'],
  ['中文', 'แปลเป็นภาษาจีน'],
  ['```text\n中文\n```', question],
  ['ใช้คำสั่ง `中文`', question],
]) {
  assert.equal((await repairThaiPublication(text, prompt, noCall)).text, text);
}
assert.equal(detectUserRequestedLanguage('ช่วยอธิบายเรื่อง AI เป็นภาษาไทย'), 'th');
assert.equal(detectUserRequestedLanguage('ตอบเป็นภาษาอังกฤษด้วย'), 'en');
assert.equal(detectUserRequestedLanguage('ตอบเป็นไทย ห้ามตอบเป็นภาษาจีน'), 'th');
console.log('PASS: Thai publication repair is scoped to unrequested CJK; explicit targets and verbatim tokens remain intact; invalid repair fails closed.');

const { preparePcaPublication } = await import('../worker/services/pcaPublicationService');
const { resolveProviderConfig } = await import('../worker/lib/llm');
const { sha256Hex } = await import('../worker/lib/crypto');
const config = resolveProviderConfig({} as any, { provider: 'deepseek', apiKey: 'fixture-only' });
const originalFetch = globalThis.fetch;
let modelCalls = 0;
try {
  globalThis.fetch = (async (_url, init) => {
    modelCalls++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, config.model);
    assert.match(body.messages[0].content, /Translate ONLY/);
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '["จำเป็นต้อง"]' } }], usage: { total_tokens: 31 } }) + '\n\ndata: [DONE]\n\n');
  }) as typeof fetch;
  const published = await preparePcaPublication({
    providerConfig: config, question, rawText: '[FACT] ระบบ需要ตรวจสอบ 30%',
    modelTokens: 10, reasoningCharacters: 0, sources: [],
  });
  assert.equal(modelCalls, 1);
  assert.match(published.text, /\[UNVERIFIED\].*ระบบจำเป็นต้องตรวจสอบ 30%/);
  assert.equal(published.auditFields.published_response_sha256, await sha256Hex(published.text));
  assert.equal(published.auditFields.claim_evidence_matrix[0].epistemic_tag, '[UNVERIFIED]');
  assert.equal(published.totalTokens, 41);
  assert.equal(published.traceOutput.thai_language_repaired, true);
  await preparePcaPublication({ providerConfig: config, question, rawText: 'คำตอบภาษาไทย', modelTokens: 10, reasoningCharacters: 0, sources: [] });
  assert.equal(modelCalls, 1);
  globalThis.fetch = (async () => new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '["仍然"]' } }] }) + '\n\ndata: [DONE]\n\n')) as typeof fetch;
  await assert.rejects(() => preparePcaPublication({ providerConfig: config, question, rawText: 'ระบบ需要ตรวจสอบ', modelTokens: 10, reasoningCharacters: 0, sources: [] }), /ปรับภาษาไม่สำเร็จ/);
} finally {
  globalThis.fetch = originalFetch;
}
console.log('PASS: Worker publication applies language repair before claim verification and hashing; no additional provider call on clean output.');
