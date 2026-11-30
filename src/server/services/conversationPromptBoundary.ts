export type ConversationContextSource = 'server' | 'client' | 'empty';

export interface ConversationContextResolution {
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  compressedContext: unknown;
  source: ConversationContextSource;
}

export function normalizeConversationTurns(turns: unknown): ConversationContextResolution['history'] {
  if (!Array.isArray(turns)) return [];
  return turns
    .filter((turn: any) => turn && typeof turn.content === 'string')
    .map((turn: any) => ({
      role: turn.role === 'assistant' || turn.role === 'model' ? 'assistant' as const : 'user' as const,
      content: turn.content,
    }));
}

export function resolveConversationContext(input: {
  contextIdentityMatches: boolean;
  requestHistory?: unknown;
  requestCompressedContext?: unknown;
  persistedConversation?: any | null;
  persistedConversationExists?: boolean;
  persistedConversationAuthorized?: boolean;
}): ConversationContextResolution {
  const requestHistory = Array.isArray(input.requestHistory) ? input.requestHistory : [];
  const clientHistory = input.contextIdentityMatches ? normalizeConversationTurns(requestHistory) : [];
  const clientCompressed = input.contextIdentityMatches ? input.requestCompressedContext ?? null : null;

  if (input.persistedConversationExists && input.persistedConversationAuthorized && input.persistedConversation) {
    return {
      history: normalizeConversationTurns(input.persistedConversation.turns),
      compressedContext: input.persistedConversation.compressedContext ?? null,
      source: 'server',
    };
  }

  if (input.persistedConversationExists === false) {
    return { history: [], compressedContext: null, source: 'empty' };
  }

  return {
    history: clientHistory,
    compressedContext: clientCompressed,
    source: clientHistory.length > 0 || clientCompressed ? 'client' : 'empty',
  };
}

export function estimatePromptTelemetry(input: {
  systemPrompt: string;
  history: unknown[];
  contextParts: unknown[];
  question: string;
  conversationContextSource: ConversationContextSource;
}) {
  const estimateTokens = (value: unknown): number => {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value ?? '');
    return Math.max(0, Math.ceil(serialized.length / 4));
  };
  const telemetry = {
    version: 2,
    conversationContextSource: input.conversationContextSource,
    historyTurns: input.history.length,
    historyTurnsIncludedInEstimate: Math.min(input.history.length, 6),
    historyTurnsExcludedFromEstimate: Math.max(0, input.history.length - 6),
    systemEstimatedTokens: estimateTokens(input.systemPrompt),
    historyEstimatedTokens: estimateTokens(input.history.slice(-6)),
    contextEstimatedTokens: estimateTokens(input.contextParts),
    userEstimatedTokens: estimateTokens(input.question),
  };
  return {
    ...telemetry,
    totalEstimatedTokens:
      telemetry.systemEstimatedTokens +
      telemetry.historyEstimatedTokens +
      telemetry.contextEstimatedTokens +
      telemetry.userEstimatedTokens,
    estimated: true,
  };
}


export interface PromptBudgetResult {
  systemPrompt: string;
  contentsPayload: any;
  estimatedInputTokensBefore: number;
  estimatedInputTokensAfter: number;
  inputTokenBudget: number;
  historyTurnsRemoved: number;
  contextPartsRemoved: number;
  truncatedFields: number;
}

/** Conservative multilingual estimate: Thai/CJK characters are budgeted more heavily than ASCII. */
export function estimatePromptTokens(value: unknown): number {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  let ascii = 0;
  let nonAscii = 0;
  for (const char of serialized) {
    if (char.codePointAt(0)! > 0x7f) nonAscii++;
    else ascii++;
  }
  return Math.ceil(ascii / 4 + nonAscii * 1.2);
}

/**
 * Fit provider input before dispatch. The current user question and system-policy
 * boundaries are retained preferentially; oldest conversation turns and optional
 * retrieval/context material are reduced first.
 */
export function fitPromptToInputBudget(
  systemPrompt: string,
  contentsPayload: any,
  inputTokenBudget: number
): PromptBudgetResult {
  const budget = Math.max(512, Math.floor(inputTokenBudget));
  const payload = Array.isArray(contentsPayload)
    ? contentsPayload.map((item: any) => item && typeof item === 'object'
      ? { ...item, ...(Array.isArray(item.parts) ? { parts: item.parts.map((part: any) => ({ ...part })) } : {}) }
      : item)
    : contentsPayload;
  let system = String(systemPrompt || '');
  const before = estimatePromptTokens({ system, payload });
  let historyTurnsRemoved = 0;
  let contextPartsRemoved = 0;
  let truncatedFields = 0;

  const historyIndices = Array.isArray(payload)
    ? payload.map((item: any, index: number) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' ? index : -1).filter((index: number) => index >= 0)
    : [];
  const finalUser = Array.isArray(payload)
    ? [...payload].reverse().find((item: any) => item && item.role === 'user' && Array.isArray(item.parts))
    : null;
  const questionPart = finalUser?.parts?.length ? finalUser.parts[finalUser.parts.length - 1] : null;

  // Keep at most the four most recent history turns; older turns rarely justify
  // consuming the same TPM budget as the current request.
  while (historyIndices.length > 4) {
    const index = historyIndices.shift()!;
    payload.splice(index, 1);
    historyIndices.forEach((value: number, i: number) => { historyIndices[i] = value - 1; });
    historyTurnsRemoved++;
  }

  // Bound each historical turn before trimming optional retrieval material.
  for (const index of historyIndices) {
    const item = payload[index];
    if (item.content.length > 1600) {
      item.content = item.content.slice(-1600);
      truncatedFields++;
    }
  }

  if (finalUser && Array.isArray(finalUser.parts)) {
    // Context parts are optional additions; retain the first canonical source context and latest user question.
    for (let i = 0; i < finalUser.parts.length - 1; i++) {
      const part = finalUser.parts[i];
      if (typeof part?.text === 'string' && part.text.length > 2400) {
        part.text = part.text.slice(0, 2400);
        truncatedFields++;
      }
    }
    while (estimatePromptTokens({ system, payload }) > budget && finalUser.parts.length > 1) {
      finalUser.parts.splice(finalUser.parts.length - 2, 1);
      contextPartsRemoved++;
    }
    if (questionPart && typeof questionPart.text === 'string' && questionPart.text.length > 12000) {
      questionPart.text = questionPart.text.slice(-12000);
      truncatedFields++;
    }
  }

  // If fixed policy + current question still exceed budget, compact only the
  // middle of the system prompt while preserving its opening and closing rules.
  if (estimatePromptTokens({ system, payload }) > budget) {
    const nonSystemTokens = estimatePromptTokens(payload);
    const systemAllowanceChars = Math.max(1200, (budget - nonSystemTokens) * 3);
    if (system.length > systemAllowanceChars) {
      const headChars = Math.floor(systemAllowanceChars * 0.7);
      const tailChars = Math.max(0, systemAllowanceChars - headChars);
      system = system.slice(0, headChars) + '\n[ระบบย่อบริบทเพื่อควบคุม Token Budget]\n' + (tailChars ? system.slice(-tailChars) : '');
      truncatedFields++;
    }
  }

  // Last-resort guard for exceptionally large user questions or non-text payloads.
  if (estimatePromptTokens({ system, payload }) > budget && finalUser?.parts?.length) {
    const last = finalUser.parts[finalUser.parts.length - 1];
    if (typeof last?.text === 'string') {
      const allowedChars = Math.max(512, (budget - estimatePromptTokens(system) - estimatePromptTokens(payload) + estimatePromptTokens(last.text)) * 3);
      if (last.text.length > allowedChars) {
        last.text = last.text.slice(-allowedChars);
        truncatedFields++;
      }
    }
  }

  return {
    systemPrompt: system,
    contentsPayload: payload,
    estimatedInputTokensBefore: before,
    estimatedInputTokensAfter: estimatePromptTokens({ system, payload }),
    inputTokenBudget: budget,
    historyTurnsRemoved,
    contextPartsRemoved,
    truncatedFields,
  };
}
