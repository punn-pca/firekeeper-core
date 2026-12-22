import type { WorkerEnv } from '../types';
import { approvedProviderOrigins, parseProviderBaseUrl } from './providerOutboundPolicy';

export const UNIFIED_MODEL_STANDARD_ID = 'FIREKEEPER_UNIFIED_STANDARD_V1';

export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | LlmContentPart[];
}

export interface StreamChunk {
  token?: string;
  reasoning?: string;
  totalTokens?: number;
}

export interface ResolvedProviderConfig {
  provider: string;
  requestedProvider: string;
  model: string;
  requestedModel: string;
  canonicalModelTag: string;
  baseUrl: string;
  apiKey: string;
  usesByok: boolean;
  supportsVision: boolean;
  isReasoningModel: boolean;
  isCustomEndpoint: boolean;
}

export const SUPPORTED_PROVIDERS = new Set([
  'deepseek',
  'deepseek_vision',
  'openai',
  'anthropic',
  'gemini',
  'groq',
  'openrouter',
  'mistral',
  'perplexity',
  'ollama',
  'custom',
]);

export const DEFAULT_BASE_URLS: Record<string, string> = {
  deepseek: 'https://api.deepseek.com/v1',
  deepseek_vision: 'https://api.deepseek.com/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  mistral: 'https://api.mistral.ai/v1',
  perplexity: 'https://api.perplexity.ai',
  ollama: 'https://ollama.firekeeper.site/v1',
  custom: 'https://api.openai.com/v1',
};

export const DEFAULT_MODELS: Record<string, string> = {
  deepseek: 'deepseek-chat',
  deepseek_vision: 'deepseek-v4-flash-vision-exp',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-7-sonnet-20250219',
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'anthropic/claude-3.7-sonnet',
  mistral: 'mistral-large-latest',
  perplexity: 'sonar-pro',
  ollama: 'qwen3:4b',
  custom: 'gpt-4o-mini',
};

const OFFICIAL_PROVIDER_HOSTS: Record<string, string[]> = {
  deepseek: ['api.deepseek.com'],
  deepseek_vision: ['api.deepseek.com'],
  openai: ['api.openai.com'],
  anthropic: ['api.anthropic.com'],
  gemini: ['generativelanguage.googleapis.com'],
  groq: ['api.groq.com'],
  openrouter: ['openrouter.ai'],
  mistral: ['api.mistral.ai'],
  perplexity: ['api.perplexity.ai'],
  ollama: ['ollama.firekeeper.site'],
};

function normalizeProviderBaseUrl(provider: string, rawUrl: string): string {
  const parsed = parseProviderBaseUrl(rawUrl);
  const clean = parsed.href.replace(/\/+$/, '');
  if (parsed.pathname === '/' && provider !== 'perplexity' && provider !== 'custom') {
    return `${clean}/v1`;
  }
  return clean;
}

export function isCustomEndpointOverride(
  provider: string,
  rawCustomBaseUrl?: string | null,
  env?: Partial<WorkerEnv>,
): boolean {
  const trimmed = String(rawCustomBaseUrl || '').trim();
  if (!trimmed) return false;
  const normProvider = provider.toLowerCase().trim();
  if (normProvider === 'custom') return true;

  let candidateHost = '';
  try {
    candidateHost = parseProviderBaseUrl(trimmed).hostname;
  } catch {
    return true;
  }

  const allowedHosts = new Set(OFFICIAL_PROVIDER_HOSTS[normProvider] || []);
  if ((normProvider === 'deepseek' || normProvider === 'deepseek_vision') && env?.DEEPSEEK_BASE_URL) {
    try {
      allowedHosts.add(parseProviderBaseUrl(env.DEEPSEEK_BASE_URL).hostname);
    } catch {}
  }
  if (normProvider === 'ollama' && env?.OLLAMA_BASE_URL) {
    try {
      allowedHosts.add(parseProviderBaseUrl(env.OLLAMA_BASE_URL).hostname);
    } catch {}
  }

  return !allowedHosts.has(candidateHost);
}

export function inferProviderFromModel(rawModel: string): string | null {
  const m = rawModel.trim().toLowerCase();
  if (!m) return null;
  if (m.startsWith('ollama:')) return 'ollama';
  if (m.includes('deepseek-v4-flash-vision')) return 'deepseek_vision';
  if (m.startsWith('deepseek')) return 'deepseek';
  if (m.startsWith('gemini')) return 'gemini';
  if (m.startsWith('claude')) return 'anthropic';
  if (m.startsWith('gpt-') || m === 'o1' || m.startsWith('o1-') || m === 'o3' || m.startsWith('o3-') || m.startsWith('o4-')) {
    return 'openai';
  }
  if (m.startsWith('mistral') || m.startsWith('codestral') || m.startsWith('pixtral')) return 'mistral';
  if (m.startsWith('sonar')) return 'perplexity';
  return null;
}

export function normalizeModelForProvider(provider: string, rawModel: string): string {
  const trimmed = rawModel.trim();
  if (!trimmed) {
    return DEFAULT_MODELS[provider] || 'deepseek-chat';
  }

  if (provider === 'ollama') {
    const stripped = trimmed.replace(/^ollama:/i, '').trim();
    if (!stripped || stripped.toLowerCase() === 'custom') {
      return DEFAULT_MODELS.ollama;
    }
    return stripped;
  }

  if (provider === 'openrouter' || provider === 'custom') {
    return trimmed.replace(/^ollama:/i, '').trim() || DEFAULT_MODELS[provider];
  }

  const inferred = inferProviderFromModel(trimmed);

  // Heal stale cross-provider model state (e.g. user switched provider to deepseek while model stayed gpt-4o)
  if (provider === 'deepseek') {
    if (inferred && inferred !== 'deepseek' && inferred !== 'deepseek_vision') {
      return DEFAULT_MODELS.deepseek;
    }
    return trimmed;
  }
  if (provider === 'deepseek_vision') {
    if (inferred && inferred !== 'deepseek_vision' && inferred !== 'deepseek') {
      return DEFAULT_MODELS.deepseek_vision;
    }
    return trimmed;
  }
  if (provider === 'openai') {
    if (inferred && inferred !== 'openai') return DEFAULT_MODELS.openai;
    return trimmed;
  }
  if (provider === 'anthropic') {
    if (!trimmed.toLowerCase().includes('claude')) return DEFAULT_MODELS.anthropic;
    return trimmed;
  }
  if (provider === 'gemini') {
    if (!trimmed.toLowerCase().includes('gemini')) return DEFAULT_MODELS.gemini;
    return trimmed;
  }
  if (provider === 'mistral') {
    if (inferred && inferred !== 'mistral') return DEFAULT_MODELS.mistral;
    return trimmed;
  }
  if (provider === 'perplexity') {
    if (inferred && inferred !== 'perplexity') return DEFAULT_MODELS.perplexity;
    return trimmed;
  }
  if (provider === 'groq') {
    if (inferred && (inferred === 'openai' || inferred === 'anthropic' || inferred === 'gemini' || inferred === 'perplexity' || inferred === 'ollama')) {
      return DEFAULT_MODELS.groq;
    }
    return trimmed;
  }

  return trimmed;
}

export function isVisionCapableModel(provider: string, model: string): boolean {
  const p = provider.toLowerCase();
  const m = model.toLowerCase();
  if (p === 'deepseek_vision') return true;
  if (p === 'gemini') return true;
  if (p === 'anthropic' && (m.includes('claude-3') || m.includes('claude-4') || m.includes('sonnet') || m.includes('opus'))) {
    return true;
  }
  if (
    m.includes('vision') ||
    m.includes('-vl') ||
    m.includes('pixtral') ||
    m.includes('llava') ||
    m.includes('gpt-4o') ||
    m.includes('gpt-4-turbo') ||
    m.includes('gpt-4.1') ||
    m === 'o1' ||
    m.includes('gemini') ||
    m.includes('claude-3') ||
    m.includes('claude-4') ||
    m.includes('gemma3')
  ) {
    return true;
  }
  return false;
}

export function isOpenAiReasoningModel(provider: string, model: string): boolean {
  if (provider !== 'openai' && provider !== 'custom') return false;
  const m = model.toLowerCase().trim();
  return m === 'o1' || m.startsWith('o1-') || m === 'o3' || m.startsWith('o3-') || m.startsWith('o4-');
}

export function isReasoningCapableModel(provider: string, model: string): boolean {
  const m = model.toLowerCase();
  return (
    isOpenAiReasoningModel(provider, model) ||
    m.includes('reasoner') ||
    m.includes('deepseek-r1') ||
    m.includes('sonar-reasoning') ||
    m.includes('qwen3') ||
    m.includes('qwq') ||
    m.includes('claude-3-7') ||
    m.includes('claude-3.7') ||
    m.includes('pro')
  );
}

export function resolveGeminiFallbackModel(model: string): string {
  const m = model.toLowerCase();
  if (m.includes('pro')) return 'gemini-2.5-pro';
  if (m.includes('lite')) return 'gemini-2.5-flash-lite';
  return 'gemini-2.5-flash';
}

export function resolveProviderConfig(
  env: WorkerEnv,
  input: {
    provider?: string;
    model?: string;
    apiKey?: string;
    deepSeekApiKey?: string;
    customBaseUrl?: string;
    ollamaBaseUrl?: string;
  },
): ResolvedProviderConfig {
  const rawProviderInput = String(input.provider || '').trim().toLowerCase().replace(/-/g, '_');
  const requestedModel = String(input.model || '').trim();

  if (rawProviderInput && !SUPPORTED_PROVIDERS.has(rawProviderInput)) {
    throw new Error(`UNSUPPORTED_PROVIDER: ไม่รองรับผู้ให้บริการ "${rawProviderInput}"`);
  }

  const serverKeys: Record<string, string | undefined> = {
    deepseek: env.DEEPSEEK_API_KEY,
    deepseek_vision: env.DEEPSEEK_API_KEY,
    gemini: env.GEMINI_API_KEY,
    openai: env.OPENAI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    mistral: env.MISTRAL_API_KEY,
    perplexity: env.PERPLEXITY_API_KEY,
  };

  const inferredFromModel = !rawProviderInput ? inferProviderFromModel(requestedModel) : null;
  let provider = rawProviderInput || inferredFromModel || '';

  if (!provider) {
    provider =
      env.DEEPSEEK_API_KEY?.trim() ? 'deepseek'
      : env.GEMINI_API_KEY?.trim() ? 'gemini'
      : env.OPENAI_API_KEY?.trim() ? 'openai'
      : env.ANTHROPIC_API_KEY?.trim() ? 'anthropic'
      : env.GROQ_API_KEY?.trim() ? 'groq'
      : env.OPENROUTER_API_KEY?.trim() ? 'openrouter'
      : env.MISTRAL_API_KEY?.trim() ? 'mistral'
      : env.PERPLEXITY_API_KEY?.trim() ? 'perplexity'
      : 'deepseek';
  }

  // Upgrade deepseek -> deepseek_vision if user explicitly selected the vision model
  if (provider === 'deepseek' && requestedModel.toLowerCase().includes('vision')) {
    provider = 'deepseek_vision';
  }

  const byokKey =
    String(input.apiKey || '').trim() ||
    ((provider === 'deepseek' || provider === 'deepseek_vision') ? String(input.deepSeekApiKey || '').trim() : '');

  let apiKey = byokKey || (serverKeys[provider] || '').trim();
  let usesByok = Boolean(byokKey);

  // ONLY fall back across server keys when the caller did NOT explicitly pick a provider
  if (!rawProviderInput && !inferredFromModel && !apiKey && provider !== 'ollama' && provider !== 'custom') {
    for (const [fallbackProvider, key] of Object.entries(serverKeys)) {
      if (fallbackProvider === 'deepseek_vision') continue;
      if (key?.trim()) {
        provider = fallbackProvider;
        apiKey = key.trim();
        usesByok = false;
        break;
      }
    }
  }

  let baseUrl = DEFAULT_BASE_URLS[provider] || DEFAULT_BASE_URLS.deepseek;
  if ((provider === 'deepseek' || provider === 'deepseek_vision') && env.DEEPSEEK_BASE_URL?.trim()) {
    baseUrl = normalizeProviderBaseUrl(provider, env.DEEPSEEK_BASE_URL);
  }
  const platformBaseUrl = baseUrl;
  if (provider === 'ollama') {
    const rawOllama = (input.ollamaBaseUrl || input.customBaseUrl || env.OLLAMA_BASE_URL || 'https://ollama.firekeeper.site').trim();
    baseUrl = normalizeProviderBaseUrl('ollama', rawOllama);
  } else if (input.customBaseUrl?.trim()) {
    baseUrl = normalizeProviderBaseUrl(provider, input.customBaseUrl);
  }

  const model = normalizeModelForProvider(provider, requestedModel);
  const canonicalModelTag = provider === 'ollama' ? `ollama:${model}` : `${provider}/${model}`;
  const supportsVision = isVisionCapableModel(provider, model);
  const isReasoningModel = isReasoningCapableModel(provider, model);
  const isCustomEndpoint = isCustomEndpointOverride(
    provider,
    provider === 'ollama' ? (input.ollamaBaseUrl || input.customBaseUrl) : input.customBaseUrl,
    env,
  );

  if (provider === 'custom' && !input.customBaseUrl?.trim()) {
    throw new Error('CUSTOM_PROVIDER_BASE_URL_REQUIRED');
  }
  if (isCustomEndpoint) {
    if (!approvedProviderOrigins(env.LLM_CUSTOM_ENDPOINT_ORIGINS).has(parseProviderBaseUrl(baseUrl).origin)) {
      throw new Error('CUSTOM_PROVIDER_ORIGIN_NOT_APPROVED');
    }
    // The platform credential must not follow a user-selected destination.
    if (provider !== 'ollama' && !byokKey) throw new Error('CUSTOM_PROVIDER_BYOK_REQUIRED');
    apiKey = byokKey;
    usesByok = true;
  } else if (!byokKey && provider !== 'ollama') {
    // Do not let a requested path change the route used with a platform key.
    baseUrl = platformBaseUrl;
  }

  return {
    provider,
    requestedProvider: rawProviderInput || provider,
    model,
    requestedModel: requestedModel || model,
    canonicalModelTag,
    baseUrl,
    apiKey,
    usesByok,
    supportsVision,
    isReasoningModel,
    isCustomEndpoint,
  };
}

function contentToText(content: LlmMessage['content'], includeVisionFallbackNote: boolean): string {
  if (typeof content === 'string') return content;
  const textParts: string[] = [];
  let hadImage = false;
  for (const part of content) {
    if (part.type === 'text' && part.text.trim()) {
      textParts.push(part.text);
    } else if (part.type === 'image_url') {
      hadImage = true;
    }
  }
  if (hadImage && includeVisionFallbackNote) {
    textParts.push(
      '[CONSTRAINT] [DECISION_GAP] หมายเหตุระบบ: โมเดลที่เลือกเป็นโมเดลข้อความ (Text-only) จึงไม่สามารถประมวลผลพิกเซลรูปภาพได้โดยตรง ระบบจะวิเคราะห์จากข้อความและบริบทที่มีเท่านั้น',
    );
  }
  return textParts.join('\n\n').trim();
}

function mergeMessageContent(
  existing: LlmMessage['content'],
  incoming: LlmMessage['content'],
  supportsVision: boolean,
): LlmMessage['content'] {
  if (!supportsVision || (typeof existing === 'string' && typeof incoming === 'string')) {
    const a = contentToText(existing, !supportsVision);
    const b = contentToText(incoming, !supportsVision);
    return [a, b].filter(Boolean).join('\n\n');
  }
  const toParts = (c: LlmMessage['content']): LlmContentPart[] =>
    typeof c === 'string' ? (c.trim() ? [{ type: 'text', text: c }] : []) : c;
  return [...toParts(existing), ...toParts(incoming)];
}

/**
 * Normalizes conversation history into a canonical, strictly alternating message list
 * so every provider (Anthropic, DeepSeek-R1, Perplexity, Gemini, OpenAI, Groq, Mistral, Ollama)
 * executes multi-turn conversations identically without HTTP 400 role-alternation errors.
 */
export function normalizeLlmMessages(
  messages: LlmMessage[],
  options: { supportsVision: boolean },
): { systemPrompt: string; turns: Array<{ role: 'user' | 'assistant'; content: LlmMessage['content'] }> } {
  const systemParts: string[] = [];
  const turns: Array<{ role: 'user' | 'assistant'; content: LlmMessage['content'] }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      const sysText = contentToText(msg.content, false);
      if (sysText) systemParts.push(sysText);
      continue;
    }

    const normalizedContent: LlmMessage['content'] = options.supportsVision
      ? (typeof msg.content === 'string' ? msg.content.trim() : msg.content)
      : contentToText(msg.content, true);

    const isEmpty =
      typeof normalizedContent === 'string'
        ? !normalizedContent.trim()
        : normalizedContent.length === 0;
    if (isEmpty) continue;

    // Ensure first non-system turn is always `user`
    if (turns.length === 0 && msg.role === 'assistant') {
      turns.push({ role: 'user', content: '(บริบทต่อเนื่องจากการสนทนาก่อนหน้า)' });
    }

    const prev = turns[turns.length - 1];
    if (prev && prev.role === msg.role) {
      prev.content = mergeMessageContent(prev.content, normalizedContent, options.supportsVision);
    } else {
      turns.push({ role: msg.role, content: normalizedContent });
    }
  }

  if (turns.length === 0) {
    turns.push({ role: 'user', content: 'กรุณาวิเคราะห์ตามบริบทที่ให้มา' });
  }

  return {
    systemPrompt: systemParts.join('\n\n').trim(),
    turns,
  };
}

/**
 * Streaming filter that strips internal `<think>...</think>` scratchpad blocks
 * emitted inside `delta.content` by reasoning models (Qwen3, DeepSeek-R1 Distill,
 * Perplexity Sonar Reasoning, local Ollama/vLLM models) while routing their inner
 * thoughts to `reasoning` so final governed answers follow the exact same clean
 * FIRE KEEPER badge format across all models.
 */
export function createThinkTagStreamFilter() {
  const OPEN_TAG = '<think>';
  const CLOSE_TAG = '</think>';
  let inThink = false;
  let pending = '';
  let emittedVisibleChars = 0;
  let trimLeadingAfterThink = false;
  let allCapturedThink = '';

  function longestPartialSuffix(text: string, tag: string): number {
    const lower = text.toLowerCase();
    const maxLen = Math.min(lower.length, tag.length - 1);
    for (let len = maxLen; len > 0; len--) {
      if (lower.endsWith(tag.slice(0, len))) {
        return len;
      }
    }
    return 0;
  }

  return {
    push(rawChunk: string): { visible: string; reasoning: string } {
      if (!rawChunk) return { visible: '', reasoning: '' };
      pending += rawChunk;
      let visible = '';
      let reasoning = '';

      while (pending.length > 0) {
        if (!inThink) {
          if (trimLeadingAfterThink) {
            pending = pending.replace(/^\s+/, '');
            if (pending.length === 0) break;
            trimLeadingAfterThink = false;
          }

          const lower = pending.toLowerCase();
          const openIdx = lower.indexOf(OPEN_TAG);
          if (openIdx !== -1) {
            const before = pending.slice(0, openIdx);
            if (before) {
              visible += before;
              emittedVisibleChars += before.length;
            }
            pending = pending.slice(openIdx + OPEN_TAG.length);
            inThink = true;
            continue;
          }

          const partial = longestPartialSuffix(pending, OPEN_TAG);
          const safeOut = pending.slice(0, pending.length - partial);
          if (safeOut) {
            visible += safeOut;
            emittedVisibleChars += safeOut.length;
          }
          pending = pending.slice(pending.length - partial);
          break;
        } else {
          const lower = pending.toLowerCase();
          const closeIdx = lower.indexOf(CLOSE_TAG);
          if (closeIdx !== -1) {
            const thought = pending.slice(0, closeIdx);
            if (thought) {
              reasoning += thought;
              allCapturedThink += thought;
            }
            pending = pending.slice(closeIdx + CLOSE_TAG.length);
            inThink = false;
            trimLeadingAfterThink = true;
            continue;
          }

          const partial = longestPartialSuffix(pending, CLOSE_TAG);
          const safeThought = pending.slice(0, pending.length - partial);
          if (safeThought) {
            reasoning += safeThought;
            allCapturedThink += safeThought;
          }
          pending = pending.slice(pending.length - partial);
          break;
        }
      }

      return { visible, reasoning };
    },

    flush(): { visible: string; reasoning: string } {
      let visible = '';
      let reasoning = '';
      if (pending) {
        if (inThink) {
          reasoning += pending;
          allCapturedThink += pending;
        } else {
          const out = trimLeadingAfterThink ? pending.replace(/^\s+/, '') : pending;
          visible += out;
          emittedVisibleChars += out.length;
        }
        pending = '';
      }
      // Safety net: if a model wrapped its entire answer inside <think> with zero visible tokens, emit the content
      if (emittedVisibleChars === 0 && allCapturedThink.trim()) {
        visible = allCapturedThink.trim();
        emittedVisibleChars += visible.length;
      }
      return { visible, reasoning };
    },
  };
}

export function buildAnthropicMessages(
  turns: Array<{ role: 'user' | 'assistant'; content: LlmMessage['content'] }>,
): Array<{ role: 'user' | 'assistant'; content: string | Array<Record<string, unknown>> }> {
  return turns.map((msg) => {
    if (typeof msg.content === 'string') {
      return { role: msg.role, content: msg.content };
    }
    const blocks: Array<Record<string, unknown>> = [];
    for (const part of msg.content) {
      if (part.type === 'text' && part.text.trim()) {
        blocks.push({ type: 'text', text: part.text });
      } else if (part.type === 'image_url' && part.image_url?.url) {
        const match = part.image_url.url.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          blocks.push({
            type: 'image',
            source: {
              type: 'base64',
              media_type: match[1],
              data: match[2],
            },
          });
        } else if (/^https?:\/\//i.test(part.image_url.url)) {
          blocks.push({
            type: 'image',
            source: {
              type: 'url',
              url: part.image_url.url,
            },
          });
        }
      }
    }
    return {
      role: msg.role,
      content: blocks.length > 0 ? blocks : 'วิเคราะห์ข้อมูลที่แนบมา',
    };
  });
}

/** Decode fragmented UTF-8 and dispatch a final data line even without a newline. */
async function* readProviderSseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = done ? '' : (lines.pop() || '');
      for (const line of lines) {
        const trimmed = line.trimStart();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') return;
        if (data) yield data;
      }
      if (done) return;
      if (buffer.length > 1_048_576) throw new Error('PROVIDER_STREAM_FRAME_TOO_LARGE');
    }
  } finally {
    try { await reader.cancel(); } catch { /* Already closed or aborted. */ }
    reader.releaseLock();
  }
}

async function* streamAnthropic(
  config: ResolvedProviderConfig,
  normalized: { systemPrompt: string; turns: Array<{ role: 'user' | 'assistant'; content: LlmMessage['content'] }> },
  options: { temperature: number; maxTokens: number; signal?: AbortSignal },
): AsyncGenerator<StreamChunk> {
  const anthropicMessages = buildAnthropicMessages(normalized.turns);
  const endpoint = config.baseUrl.endsWith('/messages')
    ? config.baseUrl
    : `${config.baseUrl}/messages`;

  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      ...(normalized.systemPrompt ? { system: normalized.systemPrompt } : {}),
      messages: anthropicMessages,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Anthropic API error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const thinkFilter = createThinkTagStreamFilter();
  let inputTokens = 0;
  let outputTokens = 0;

  for await (const dataStr of readProviderSseData(response.body)) {
    try {
      const parsed = JSON.parse(dataStr);
      if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens) {
        inputTokens = parsed.message.usage.input_tokens;
      }
      if (parsed.type === 'content_block_delta') {
        if (parsed.delta?.thinking) {
          yield { reasoning: String(parsed.delta.thinking) };
        }
        if (parsed.delta?.text) {
          const filtered = thinkFilter.push(String(parsed.delta.text));
          if (filtered.visible || filtered.reasoning) {
            yield {
              token: filtered.visible || undefined,
              reasoning: filtered.reasoning || undefined,
            };
          }
        }
      }
      if (parsed.type === 'message_delta' && parsed.usage?.output_tokens) {
        outputTokens = parsed.usage.output_tokens;
        yield { totalTokens: inputTokens + outputTokens };
      }
    } catch {}
  }

  const tail = thinkFilter.flush();
  if (tail.visible || tail.reasoning) {
    yield {
      token: tail.visible || undefined,
      reasoning: tail.reasoning || undefined,
    };
  }
}

export function buildOpenAiCompatibleRequestBody(
  config: ResolvedProviderConfig,
  normalized: { systemPrompt: string; turns: Array<{ role: 'user' | 'assistant'; content: LlmMessage['content'] }> },
  options: { temperature: number; maxTokens: number; stream: boolean; overrideModel?: string },
): Record<string, unknown> {
  const effectiveModel = options.overrideModel || config.model;
  const isOaiReasoning = isOpenAiReasoningModel(config.provider, effectiveModel);
  const isDeepSeekReasoner = effectiveModel.toLowerCase().includes('deepseek-reasoner');

  const wireMessages: LlmMessage[] = [];
  if (normalized.systemPrompt) {
    wireMessages.push({ role: 'system', content: normalized.systemPrompt });
  }
  for (const turn of normalized.turns) {
    wireMessages.push({ role: turn.role, content: turn.content });
  }

  const payload: Record<string, unknown> = {
    model: effectiveModel,
    messages: wireMessages,
    stream: options.stream,
  };

  if (isOaiReasoning) {
    payload.max_completion_tokens = options.maxTokens;
  } else {
    payload.max_tokens = options.maxTokens;
    if (!isDeepSeekReasoner) {
      payload.temperature = options.temperature;
    }
  }

  return payload;
}

export async function* streamLlmCompletion(
  config: ResolvedProviderConfig,
  messages: LlmMessage[],
  options: { temperature?: number; maxTokens?: number; signal?: AbortSignal; disableModelFallback?: boolean } = {},
): AsyncGenerator<StreamChunk> {
  const temperature = options.temperature ?? 0.3;
  const maxTokens = options.maxTokens ?? 4096;

  if (!config.apiKey && config.provider !== 'ollama' && config.provider !== 'custom') {
    throw new Error(
      `API_KEY_MISSING: ยังไม่ได้ตั้งค่า API Key สำหรับ ${config.provider} — กรุณาตั้งค่าผ่าน wrangler secret put หรือกรอก BYOK API Key ในเมนูตั้งค่าโมเดล`,
    );
  }

  const normalized = normalizeLlmMessages(messages, { supportsVision: config.supportsVision });

  if (config.provider === 'anthropic') {
    yield* streamAnthropic(config, normalized, { temperature, maxTokens, signal: options.signal });
    return;
  }

  const endpoint = config.baseUrl.endsWith('/chat/completions')
    ? config.baseUrl
    : `${config.baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://firekeeper.site';
    headers['X-Title'] = 'FIRE KEEPER';
  }

  let response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers,
    body: JSON.stringify(
      buildOpenAiCompatibleRequestBody(config, normalized, {
        temperature,
        maxTokens,
        stream: true,
      }),
    ),
    signal: options.signal,
  });

  // Transparent Gemini alias compatibility when calling Google's official endpoint
  if (
    !response.ok &&
    !options.disableModelFallback &&
    response.status === 404 &&
    config.provider === 'gemini' &&
    config.baseUrl.includes('generativelanguage.googleapis.com')
  ) {
    const fallbackGeminiModel = resolveGeminiFallbackModel(config.model);
    if (fallbackGeminiModel !== config.model) {
      await response.body?.cancel().catch(() => {});
      response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'manual',
        headers,
        body: JSON.stringify(
          buildOpenAiCompatibleRequestBody(config, normalized, {
            temperature,
            maxTokens,
            stream: true,
            overrideModel: fallbackGeminiModel,
          }),
        ),
        signal: options.signal,
      });
    }
  }

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Provider ${config.provider} error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const thinkFilter = createThinkTagStreamFilter();

  for await (const dataStr of readProviderSseData(response.body)) {
    try {
      const parsed = JSON.parse(dataStr);
      const choice = parsed.choices?.[0];
      const delta = choice?.delta;
      const rawToken = typeof delta?.content === 'string' ? delta.content : '';
      const rawReasoning =
        typeof delta?.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta?.reasoning === 'string'
            ? delta.reasoning
            : '';
      const totalTokens =
        typeof parsed.usage?.total_tokens === 'number'
          ? parsed.usage.total_tokens
          : typeof parsed.x_groq?.usage?.total_tokens === 'number'
            ? parsed.x_groq.usage.total_tokens
            : undefined;

      const filtered = thinkFilter.push(rawToken);
      const combinedReasoning = [rawReasoning, filtered.reasoning].filter(Boolean).join('');

      if (filtered.visible || combinedReasoning || totalTokens) {
        yield {
          token: filtered.visible || undefined,
          reasoning: combinedReasoning || undefined,
          totalTokens,
        };
      }
    } catch {}
  }

  const tail = thinkFilter.flush();
  if (tail.visible || tail.reasoning) {
    yield {
      token: tail.visible || undefined,
      reasoning: tail.reasoning || undefined,
    };
  }
}

export async function callLlmOnce(
  config: ResolvedProviderConfig,
  messages: LlmMessage[],
  options: { temperature?: number; maxTokens?: number; signal?: AbortSignal; disableModelFallback?: boolean } = {},
): Promise<{ text: string; reasoning?: string; totalTokens?: number }> {
  let text = '';
  let reasoning = '';
  let totalTokens: number | undefined;
  for await (const chunk of streamLlmCompletion(config, messages, options)) {
    if (chunk.token) text += chunk.token;
    if (chunk.reasoning) reasoning += chunk.reasoning;
    if (chunk.totalTokens) totalTokens = chunk.totalTokens;
  }
  return { text, reasoning: reasoning || undefined, totalTokens };
}
