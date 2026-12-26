import assert from 'node:assert/strict';
import {
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  SUPPORTED_PROVIDERS,
  UNIFIED_MODEL_STANDARD_ID,
  buildAnthropicMessages,
  buildOpenAiCompatibleRequestBody,
  createThinkTagStreamFilter,
  normalizeLlmMessages,
  resolveProviderConfig,
  streamLlmCompletion,
} from '../worker/lib/llm';
import { createWorkerTraceEntry } from '../worker/lib/trace';
import {
  buildPcaSystemPrompt,
  standardizeModelResponse,
} from '../worker/routes/pcaStream';
import type { WorkerEnv } from '../worker/types';
import { executePcaModel } from '../worker/services/pcaModelExecutionService';

const mockEnv = {
  DEEPSEEK_API_KEY: 'sk-server-deepseek',
  GEMINI_API_KEY: 'sk-server-gemini',
  LLM_CUSTOM_ENDPOINT_ORIGINS: 'https://my-gateway.example.org',
} as unknown as WorkerEnv;

function testEveryRegisteredProviderConfiguration() {
  assert.ok(SUPPORTED_PROVIDERS.size > 0, 'Provider registry must not be empty');

  for (const provider of SUPPORTED_PROVIDERS) {
    const expectedModel = DEFAULT_MODELS[provider];
    const expectedBaseUrl = DEFAULT_BASE_URLS[provider];
    assert.ok(expectedModel, `Missing default model for registered provider: ${provider}`);
    assert.ok(expectedBaseUrl, `Missing default base URL for registered provider: ${provider}`);

    const config = resolveProviderConfig(mockEnv, {
      provider,
      model: expectedModel,
    });

    assert.equal(config.provider, provider, `Provider dispatch changed for ${provider}`);
    assert.equal(config.model, expectedModel, `Default model mismatch for ${provider}`);
    assert.equal(
      config.canonicalModelTag,
      provider === 'ollama' ? `ollama:${expectedModel}` : `${provider}/${expectedModel}`,
      `Canonical model tag mismatch for ${provider}`,
    );
    assert.ok(config.baseUrl.startsWith('https://'), `Expected HTTPS endpoint for ${provider}`);
  }

  assert.equal(SUPPORTED_PROVIDERS.size, Object.keys(DEFAULT_MODELS).length,
    'Every registered provider must have exactly one default model entry');
  assert.equal(SUPPORTED_PROVIDERS.size, Object.keys(DEFAULT_BASE_URLS).length,
    'Every registered provider must have exactly one default base URL entry');
}

async function run() {
  // Registry-driven configuration coverage. This validates routing/config only; it is not a live API conformance test.
  testEveryRegisteredProviderConfiguration();

  // 1. Ollama prefix stripping & official baseUrl normalization
  const ollamaCfg = resolveProviderConfig(mockEnv, {
    provider: 'ollama',
    model: 'ollama:qwen3:4b',
    ollamaBaseUrl: 'https://ollama.firekeeper.site',
  });
  assert.equal(ollamaCfg.provider, 'ollama');
  assert.equal(ollamaCfg.model, 'qwen3:4b', 'Ollama wire model must strip ollama: prefix');
  assert.equal(ollamaCfg.canonicalModelTag, 'ollama:qwen3:4b');
  assert.equal(ollamaCfg.baseUrl, 'https://ollama.firekeeper.site/v1');
  assert.equal(ollamaCfg.isCustomEndpoint, false, 'Official Ollama URL must not be flagged as custom override');

  // 2. Explicit provider WITHOUT key must NEVER silently swap to DeepSeek
  const openaiNoKey = resolveProviderConfig(mockEnv, {
    provider: 'openai',
    model: 'gpt-4o',
    customBaseUrl: 'https://api.openai.com/v1',
  });
  assert.equal(openaiNoKey.provider, 'openai', 'Explicitly selected provider must not silently swap to deepseek');
  assert.equal(openaiNoKey.model, 'gpt-4o');
  assert.equal(openaiNoKey.apiKey, '');
  assert.equal(openaiNoKey.isCustomEndpoint, false, 'Official OpenAI URL must not trigger custom endpoint block');

  await assert.rejects(
    async () => {
      for await (const _chunk of streamLlmCompletion(openaiNoKey, [{ role: 'user', content: 'test' }])) {
        // should throw before network call
      }
    },
    /API_KEY_MISSING:.*openai/,
    'Missing key for explicit provider must report API_KEY_MISSING for that exact provider',
  );

  // 3. Third-party proxy URL on built-in provider IS flagged as custom endpoint override
  const proxiedOpenAi = resolveProviderConfig(mockEnv, {
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'sk-user-byok',
    customBaseUrl: 'https://my-gateway.example.org/v1',
  });
  assert.equal(proxiedOpenAi.isCustomEndpoint, true);
  assert.equal(proxiedOpenAi.usesByok, true);

  // 4. Stale cross-provider model state heals deterministically
  const healedDeepSeek = resolveProviderConfig(mockEnv, {
    provider: 'deepseek',
    model: 'gpt-4o',
  });
  assert.equal(healedDeepSeek.model, 'deepseek-chat');

  const healedClaude = resolveProviderConfig(mockEnv, {
    provider: 'anthropic',
    model: 'deepseek-chat',
    apiKey: 'sk-ant-test',
  });
  assert.equal(healedClaude.model, 'claude-3-7-sonnet-20250219');

  const healedGemini = resolveProviderConfig(mockEnv, {
    provider: 'gemini',
    model: 'gpt-4o',
  });
  assert.equal(healedGemini.model, 'gemini-2.5-flash');
  assert.equal(healedGemini.apiKey, 'sk-server-gemini');

  // 5. OpenAI reasoning models (o1 / o3-mini) & DeepSeek Reasoner wire parameter adaptation
  const o3Cfg = resolveProviderConfig(mockEnv, {
    provider: 'openai',
    model: 'o3-mini',
    apiKey: 'sk-oai',
  });
  const normTurns = normalizeLlmMessages(
    [
      { role: 'system', content: 'Rule A' },
      { role: 'system', content: 'Rule B' },
      { role: 'assistant', content: 'Orphan leading assistant turn' },
      { role: 'user', content: 'First user part' },
      { role: 'user', content: 'Second consecutive user part' },
    ],
    { supportsVision: false },
  );
  assert.equal(normTurns.systemPrompt, 'Rule A\n\nRule B');
  assert.equal(normTurns.turns.length, 3, 'Consecutive same-role turns must merge & leading assistant guarded');
  assert.equal(normTurns.turns[0].role, 'user');
  assert.equal(normTurns.turns[1].role, 'assistant');
  assert.equal(normTurns.turns[2].role, 'user');
  assert.match(String(normTurns.turns[2].content), /First user part[\s\S]*Second consecutive user part/);

  const o3Body = buildOpenAiCompatibleRequestBody(o3Cfg, normTurns, {
    temperature: 0.35,
    maxTokens: 4096,
    stream: true,
  });
  assert.equal(o3Body.max_completion_tokens, 4096);
  assert.equal('max_tokens' in o3Body, false, 'OpenAI reasoning models reject max_tokens');
  assert.equal('temperature' in o3Body, false, 'OpenAI reasoning models reject custom temperature');

  const r1Cfg = resolveProviderConfig(mockEnv, {
    provider: 'deepseek',
    model: 'deepseek-reasoner',
  });
  const r1Body = buildOpenAiCompatibleRequestBody(r1Cfg, normTurns, {
    temperature: 0.35,
    maxTokens: 6144,
    stream: true,
  });
  assert.equal(r1Body.max_tokens, 6144);
  assert.equal('temperature' in r1Body, false, 'deepseek-reasoner omits custom temperature');

  // 6. Multimodal Vision Parity: Anthropic native image blocks vs Text-only graceful fallback
  const imageMsg = [
    {
      role: 'user' as const,
      content: [
        { type: 'text' as const, text: 'วิเคราะห์แผนภูมินี้' },
        { type: 'image_url' as const, image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } },
      ],
    },
  ];

  const claudeNorm = normalizeLlmMessages(imageMsg, { supportsVision: true });
  const claudeWire = buildAnthropicMessages(claudeNorm.turns);
  assert.ok(Array.isArray(claudeWire[0].content));
  const imgBlock = (claudeWire[0].content as Array<any>).find((b) => b.type === 'image');
  assert.ok(imgBlock, 'Anthropic adapter must convert data URL to native base64 image block');
  assert.equal(imgBlock.source.media_type, 'image/png');
  assert.equal(imgBlock.source.data, 'iVBORw0KGgo=');

  const textOnlyNorm = normalizeLlmMessages(imageMsg, { supportsVision: false });
  assert.equal(typeof textOnlyNorm.turns[0].content, 'string', 'Text-only models must receive string content');
  assert.match(String(textOnlyNorm.turns[0].content), /\[CONSTRAINT\] \[DECISION_GAP\]/);

  // 7. Streaming <think>...</think> scratchpad filter across chunk boundaries
  const filter = createThinkTagStreamFilter();
  const c1 = filter.push('<thi');
  const c2 = filter.push('nk>กำลังคิดวิเคราะห์ภายใน...');
  const c3 = filter.push('เสร็จสิ้น</th');
  const c4 = filter.push('ink>\n\n[FACT] ข้อมูลยืนยันจากเอกสาร');
  const c5 = filter.flush();
  const visibleJoined = [c1.visible, c2.visible, c3.visible, c4.visible, c5.visible].join('');
  const reasoningJoined = [c1.reasoning, c2.reasoning, c3.reasoning, c4.reasoning, c5.reasoning].join('');
  assert.equal(visibleJoined, '[FACT] ข้อมูลยืนยันจากเอกสาร');
  assert.equal(reasoningJoined, 'กำลังคิดวิเคราะห์ภายใน...เสร็จสิ้น');

  // Safety net when 100% of response was wrapped inside <think>
  const allThinkFilter = createThinkTagStreamFilter();
  allThinkFilter.push('<think>[FACT] คำตอบที่อยู่ในแท็กคิดทั้งหมด</think>');
  const fallbackFlush = allThinkFilter.flush();
  assert.equal(fallbackFlush.visible, '[FACT] คำตอบที่อยู่ในแท็กคิดทั้งหมด');

  // 8. Unified Prompt & Tone / Reasoning Profile Parity
  for (const tone of ['Formal Architect', 'Direct Expert', 'Empathetic Guide']) {
    for (const profile of ['Auto', 'Chain-of-Thought', 'First Principles', 'Monte Carlo Risk', 'Investigation']) {
      const sys = buildPcaSystemPrompt({
        tone,
        reasoningProfile: profile,
        deepReasoning: true,
        memoriesText: '',
        docsText: '',
      });
      assert.ok(sys.includes(UNIFIED_MODEL_STANDARD_ID));
      assert.ok(sys.includes(tone));
      assert.ok(sys.includes(`Reasoning profile (${profile}):`));
      assert.ok(sys.includes('LANGUAGE POLICY (PCA v3.0 Adaptive Language Directive)'));
    }
  }

  // Settings alter the actual request sent to the provider, not merely the displayed label.
  const savedFetch = globalThis.fetch;
  const sent: Array<Record<string, any>> = [];
  try {
    globalThis.fetch = async (_input, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: 'mock answer' } }] }) + '\n\ndata: [DONE]\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } });
    };
    for (const deepReasoning of [false, true]) {
      const tone = deepReasoning ? 'Direct Expert' : 'Empathetic Guide';
      const reasoningProfile = deepReasoning ? 'Investigation' : 'Monte Carlo Risk';
      const content = buildPcaSystemPrompt({ tone, reasoningProfile, deepReasoning, memoriesText: '', docsText: '' });
      await executePcaModel({ providerConfig: healedDeepSeek, deepReasoning, fallbackInputCharacters: 8,
        messages: [{ role: 'system', content }, { role: 'user', content: 'QA check' }] });
    }
  } finally {
    globalThis.fetch = savedFetch;
  }
  assert.deepEqual(sent.map(req => req.max_tokens), [4096, 6144]);
  assert.deepEqual(sent.map(req => req.temperature), [0.35, 0.2]);
  assert.match(sent[0].messages[0].content, /Empathetic Guide[\s\S]*Map baseline, upside, and downside scenarios/);
  assert.match(sent[1].messages[0].content, /Direct Expert[\s\S]*Compare competing hypotheses[\s\S]*Perform deep multi-hypothesis analysis/);

  // 9. Post-generation Epistemic Standardization preserves code blocks & cleans non-standard model tags
  const messyModelOutput = [
    '<think>internal thought</think>',
    '[FACT] [EVIDENCE] [INFERENCE] [DECISION_GAP] ใบเสนอราคาผู้ขาย A ต่ำกว่าผู้ขาย B 12%',
    '[INFERENCE: ประเมินจากโครงสร้างต้นทุน] ผู้ขาย A อาจมีค่าบำรุงรักษาปีที่ 2 สูงกว่า',
    '[SUMMARY] ต้องตรวจสอบสัญญา SLA ก่อนอนุมัติ',
    '```ts',
    'const tags = [SUMMARY, FACT, 1, 2];',
    '```',
  ].join('\n');

  const standardized = standardizeModelResponse(messyModelOutput);
  assert.equal(standardized.thinkStripped, true);
  assert.equal(standardized.tagsNormalized, true);
  assert.ok(!standardized.text.includes('<think>'));
  assert.ok(standardized.text.includes('[FACT] [DECISION_GAP] ใบเสนอราคาผู้ขาย A ต่ำกว่าผู้ขาย B 12%'));
  assert.ok(standardized.text.includes('[INFERENCE] ประเมินจากโครงสร้างต้นทุน ผู้ขาย A อาจมีค่าบำรุงรักษาปีที่ 2 สูงกว่า'));
  assert.ok(standardized.text.includes('SUMMARY: ต้องตรวจสอบสัญญา SLA ก่อนอนุมัติ'));
  assert.ok(standardized.text.includes('const tags = [SUMMARY, FACT, 1, 2];'), 'Code blocks must remain untouched');
  assert.deepEqual(standardized.detectedTags.sort(), ['DECISION_GAP', 'FACT', 'INFERENCE']);

  // 10. Stage 3 Worker trace entry
  const stdTrace = createWorkerTraceEntry({
    stage: 'epistemic_standardization',
    startedAtMs: 3_000,
    endedAtMs: 3_015,
    status: 'COMPLETED',
    output: { standard_id: UNIFIED_MODEL_STANDARD_ID, taxonomy_tags_count: 3 },
  });
  assert.equal(stdTrace.stage_number, 3);
  assert.equal(stdTrace.executionType, 'RULE_CHECK');
  assert.equal(stdTrace.duration_ms, 15);

  console.log(`PASS: All ${SUPPORTED_PROVIDERS.size} registered provider configurations satisfy unified runtime routing invariants (mock/config test; no live model claim).`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
