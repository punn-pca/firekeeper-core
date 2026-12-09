import type { WorkerEnv } from '../types';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

export interface StreamChunk {
  token?: string;
  reasoning?: string;
  totalTokens?: number;
}

export interface ResolvedProviderConfig {
  provider: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  usesByok: boolean;
}

const DEFAULT_BASE_URLS: Record<string, string> = {
  deepseek: 'https://api.deepseek.com/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  mistral: 'https://api.mistral.ai/v1',
  perplexity: 'https://api.perplexity.ai',
  ollama: 'https://ollama.firekeeper.site/v1',
};

const DEFAULT_MODELS: Record<string, string> = {
  deepseek: 'deepseek-chat',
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

function sanitizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('INVALID_PROVIDER_BASE_URL');
  }
  if (parsed.username || parsed.password) {
    throw new Error('UNSAFE_PROVIDER_BASE_URL');
  }
  return trimmed;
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
  const requestedProvider = String(input.provider || '').trim().toLowerCase();
  const requestedModel = String(input.model || '').trim();
  const byokKey = String(input.apiKey || '').trim() || (requestedProvider === 'deepseek' ? String(input.deepSeekApiKey || '').trim() : '');

  // Pick requested provider or fall back to whichever server secret is provisioned
  let provider = requestedProvider || (
    env.DEEPSEEK_API_KEY ? 'deepseek'
      : env.GEMINI_API_KEY ? 'gemini'
      : env.OPENAI_API_KEY ? 'openai'
      : env.ANTHROPIC_API_KEY ? 'anthropic'
      : 'deepseek'
  );

  const serverKeys: Record<string, string | undefined> = {
    deepseek: env.DEEPSEEK_API_KEY,
    gemini: env.GEMINI_API_KEY,
    openai: env.OPENAI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
  };

  let apiKey = byokKey || (serverKeys[provider] || '').trim();
  let usesByok = Boolean(byokKey);

  // If user didn't supply a key for the chosen default provider, fall back to any provisioned server key
  if (!apiKey && provider !== 'ollama' && provider !== 'custom') {
    for (const [fallbackProvider, key] of Object.entries(serverKeys)) {
      if (key?.trim()) {
        provider = fallbackProvider;
        apiKey = key.trim();
        usesByok = false;
        break;
      }
    }
  }

  let baseUrl = DEFAULT_BASE_URLS[provider] || DEFAULT_BASE_URLS.deepseek;
  if (provider === 'deepseek' && env.DEEPSEEK_BASE_URL?.trim()) {
    const dsBase = env.DEEPSEEK_BASE_URL.trim().replace(/\/+$/, '');
    baseUrl = dsBase.endsWith('/v1') ? dsBase : `${dsBase}/v1`;
  }
  if (provider === 'ollama') {
    const rawOllama = (input.ollamaBaseUrl || env.OLLAMA_BASE_URL || 'https://ollama.firekeeper.site').trim().replace(/\/+$/, '');
    baseUrl = rawOllama.endsWith('/v1') ? rawOllama : `${rawOllama}/v1`;
  }
  if (input.customBaseUrl?.trim() && (provider === 'custom' || provider === 'openrouter' || provider === 'ollama')) {
    baseUrl = sanitizeBaseUrl(input.customBaseUrl);
  }

  const model = requestedModel || DEFAULT_MODELS[provider] || 'deepseek-chat';

  return {
    provider,
    model,
    baseUrl: sanitizeBaseUrl(baseUrl),
    apiKey,
    usesByok,
  };
}

async function* streamAnthropic(
  config: ResolvedProviderConfig,
  messages: LlmMessage[],
  options: { temperature: number; maxTokens: number; signal?: AbortSignal },
): AsyncGenerator<StreamChunk> {
  const systemParts: string[] = [];
  const anthropicMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (const msg of messages) {
    const textContent = typeof msg.content === 'string'
      ? msg.content
      : msg.content.map((p) => (p.type === 'text' ? p.text : '[Image Attachment]')).join('\n');
    if (msg.role === 'system') {
      systemParts.push(textContent);
    } else {
      anthropicMessages.push({ role: msg.role, content: textContent });
    }
  }

  const response = await fetch(`${config.baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: options.maxTokens,
      temperature: options.temperature,
      system: systemParts.join('\n\n'),
      messages: anthropicMessages,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Anthropic API error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let inputTokens = 0;
  let outputTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens) {
          inputTokens = parsed.message.usage.input_tokens;
        }
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          yield { token: parsed.delta.text };
        }
        if (parsed.type === 'message_delta' && parsed.usage?.output_tokens) {
          outputTokens = parsed.usage.output_tokens;
          yield { totalTokens: inputTokens + outputTokens };
        }
      } catch {}
    }
  }
}

export async function* streamLlmCompletion(
  config: ResolvedProviderConfig,
  messages: LlmMessage[],
  options: { temperature?: number; maxTokens?: number; signal?: AbortSignal } = {},
): AsyncGenerator<StreamChunk> {
  const temperature = options.temperature ?? 0.3;
  const maxTokens = options.maxTokens ?? 4096;

  if (!config.apiKey && config.provider !== 'ollama') {
    throw new Error(
      `API_KEY_MISSING: ยังไม่ได้ตั้งค่า API Key สำหรับ ${config.provider} — กรุณาตั้งค่าผ่าน wrangler secret put หรือกรอก BYOK API Key ในเมนูตั้งค่าโมเดล`,
    );
  }

  if (config.provider === 'anthropic') {
    yield* streamAnthropic(config, messages, { temperature, maxTokens, signal: options.signal });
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

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Provider ${config.provider} error (${response.status}): ${errText.slice(0, 300)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;

      try {
        const parsed = JSON.parse(dataStr);
        const choice = parsed.choices?.[0];
        const delta = choice?.delta;
        const token = delta?.content;
        const reasoning = delta?.reasoning_content;
        const totalTokens = parsed.usage?.total_tokens;

        if (token || reasoning || totalTokens) {
          yield {
            token: typeof token === 'string' ? token : undefined,
            reasoning: typeof reasoning === 'string' ? reasoning : undefined,
            totalTokens: typeof totalTokens === 'number' ? totalTokens : undefined,
          };
        }
      } catch {}
    }
  }
}

export async function callLlmOnce(
  config: ResolvedProviderConfig,
  messages: LlmMessage[],
  options: { temperature?: number; maxTokens?: number } = {},
): Promise<{ text: string; totalTokens?: number }> {
  let text = '';
  let totalTokens: number | undefined;
  for await (const chunk of streamLlmCompletion(config, messages, options)) {
    if (chunk.token) text += chunk.token;
    if (chunk.totalTokens) totalTokens = chunk.totalTokens;
  }
  return { text, totalTokens };
}
