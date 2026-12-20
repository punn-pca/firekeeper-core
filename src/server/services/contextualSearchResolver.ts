import { sanitizeErrorForLog } from '../security/sanitizeError';
import { resolveContextualSearch, type ContextualSearchResolution, type HistoryTurn } from '../../shared/governance/contextualSearchResolver';
export * from '../../shared/governance/contextualSearchResolver';

/**
 * Async resolver combining deterministic NLP resolution with optional LLM reasoning
 */
export async function resolveContextualSearchAsync(
  userQuery: string,
  history: HistoryTurn[] = [],
  options?: { apiKey?: string; model?: string; searchEnabled?: boolean; llmEnabled?: boolean }
): Promise<ContextualSearchResolution> {
  const searchEnabled = options?.searchEnabled ?? true;

  if (!searchEnabled) {
    return {
      user_query: userQuery,
      resolved_query: userQuery,
      search_required: false,
      context_used: ['Search Mode ปิดอยู่: ข้ามการประเมินบริบทเพื่อสืบค้นเว็บตามคำสั่งผู้ใช้'],
      search_query: '',
      ambiguity: false
    };
  }

  // 1. First run fast deterministic resolver
  const deterministicRes = resolveContextualSearch(userQuery, history);

  // If search is not required, or no API key, or resolution has high confidence without ambiguity
  const apiKey = options?.apiKey || process.env.DEEPSEEK_API_KEY;
  if (options?.llmEnabled === false || !apiKey || !deterministicRes.search_required || !deterministicRes.ambiguity) {
    return deterministicRes;
  }

  // 2. If ambiguous and LLM API is available, query LLM with exact Contextual Search Resolver Prompt
  try {
    const systemPrompt = `You are the Contextual Search Resolver for FIRE KEEPER.

Your primary responsibility is to ensure that web searches reflect the user’s intended meaning, not merely the literal wording of the latest user message.

RULES:
1. Always consider the active conversation context before generating a search query.
2. Resolve pronouns and implicit references such as:
    * เขา / เธอ / มัน
    * คนนี้ / บุคคลนั้น
    * บริษัทนี้ / องค์กรนั้น
    * ที่นี่ / ที่นั่น
    * เรื่องนี้ / เรื่องนั้น
    * แล้วล่ะ / แล้วเรื่อง…
    * ล่าสุด / ตอนนี้ / เมื่อไหร่ / เท่าไหร่
3. If the latest user message depends on previous context, rewrite it into a self-contained search query.
4. Never send an ambiguous contextual phrase directly to the search engine when the intended entity can be resolved from conversation context.
5. Preserve the user’s original intent. Do not introduce facts that are not supported by the conversation.
6. If multiple entities could reasonably match a contextual reference, keep it ambiguous; never silently choose among competing entities.
6a. Do NOT treat a broad standalone request as an unresolved contextual reference merely because optional dimensions (region, date range, subtopic, source type) are absent.
6b. For actionable, low-risk requests, choose conservative defaults, state them in context_used, and continue. Preserve the original user query and make every assumption easy to override.
6c. For broad latest-news requests, default to world + Thailand and a 30-day window when unspecified; for AI news, cover models/products and policy/law. Do not claim these defaults came from the user.
6d. Ask the user only when competing interpretations materially change the answer or the cost of a wrong assumption is high.
7. For time-sensitive questions, explicitly preserve the temporal intent:
    * ปัจจุบัน
    * ล่าสุด
    * วันนี้
    * ปีนี้
    * ณ เวลานี้
8. The search query must contain the necessary entity/topic needed for accurate retrieval.
9. Do not blindly append the entire conversation history to the search query. Extract only the context necessary to resolve the current request.
10. Distinguish between:
    USER_QUERY = exactly what the user asked
    RESOLVED_QUERY = the user’s question with contextual references resolved
    SEARCH_QUERY = optimized query intended for web retrieval

OUTPUT FORMAT:
Return ONLY valid JSON matching this exact structure:
{
  "user_query": "...",
  "resolved_query": "...",
  "search_required": true,
  "context_used": ["..."],
  "search_query": "...",
  "ambiguity": false
}

If no web search is necessary, set:
"search_required": false
and explain why in the context_used field.`;

    const recentHistoryFormatted = history.slice(-6).map((h, i) => `[Turn ${i + 1}] ${h.role}: ${h.content || h.text || ''}`).join('\n');
    const userPrompt = `CONVERSATION CONTEXT:\n${recentHistoryFormatted}\n\nCURRENT USER MESSAGE:\n${userQuery}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: options?.model || 'deepseek-chat',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' }
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (content) {
        const parsed = JSON.parse(content);
        if (parsed.user_query && parsed.resolved_query && typeof parsed.search_required === 'boolean') {
          return {
            user_query: parsed.user_query,
            resolved_query: parsed.resolved_query,
            search_required: parsed.search_required,
            context_used: Array.isArray(parsed.context_used) ? parsed.context_used : [parsed.context_used || ''],
            search_query: parsed.search_query || '',
            ambiguity: Boolean(parsed.ambiguity)
          };
        }
      }
    }
  } catch (err) {
    console.warn('[ContextualSearchResolver] LLM resolution fallback triggered:', sanitizeErrorForLog(err));
  }

  return deterministicRes;
}
