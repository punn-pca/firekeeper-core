import { streamLlmCompletion, type LlmMessage } from '../lib/llm';

type ProviderConfig = Parameters<typeof streamLlmCompletion>[0];

export interface PcaModelExecutionResult {
  rawText: string;
  reasoningCharacters: number;
  totalTokens: number;
}

export async function executePcaModel(input: {
  providerConfig: ProviderConfig;
  messages: LlmMessage[];
  deepReasoning: boolean;
  fallbackInputCharacters: number;
  onReasoning?: () => Promise<void> | void;
}): Promise<PcaModelExecutionResult> {
  let rawText = '';
  let reasoningCharacters = 0;
  let totalTokens = 0;
  let reasoningAnnounced = false;

  for await (const chunk of streamLlmCompletion(input.providerConfig, input.messages, {
    temperature: input.deepReasoning ? 0.2 : 0.35,
    maxTokens: input.deepReasoning ? 6144 : 4096,
  })) {
    if (chunk.reasoning) {\n      reasoningCharacters += chunk.reasoning.length;\n      if (!reasoningAnnounced) {\n        reasoningAnnounced = true;\n        await input.onReasoning?.();\n      }\n    }
    if (chunk.token) rawText += chunk.token;
    if (chunk.totalTokens) totalTokens = chunk.totalTokens;
  }

  if (!totalTokens) {
    totalTokens = Math.max(1, Math.ceil((input.fallbackInputCharacters + rawText.length + reasoningCharacters) / 3.5));
  }

  return { rawText, reasoningCharacters, totalTokens };
}
