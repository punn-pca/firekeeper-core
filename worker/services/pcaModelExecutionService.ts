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
}): Promise<PcaModelExecutionResult> {
  let rawText = '';
  let reasoningCharacters = 0;
  let totalTokens = 0;

  for await (const chunk of streamLlmCompletion(input.providerConfig, input.messages, {
    temperature: input.deepReasoning ? 0.2 : 0.35,
    maxTokens: input.deepReasoning ? 6144 : 4096,
  })) {
    if (chunk.reasoning) reasoningCharacters += chunk.reasoning.length;
    if (chunk.token) rawText += chunk.token;
    if (chunk.totalTokens) totalTokens = chunk.totalTokens;
  }

  if (!totalTokens) {
    totalTokens = Math.max(1, Math.ceil((input.messages.map((message) =>
      typeof message.content === 'string' ? message.content.length : JSON.stringify(message.content).length
    ).join('').length + rawText.length + reasoningCharacters) / 3.5));
  }

  return { rawText, reasoningCharacters, totalTokens };
}
