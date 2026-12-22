const SENSITIVE_PATTERNS = [
  'apikey',
  'apisecret',
  'accesstoken',
  'accesssecret',
  'token',
  'secret',
  'password',
  'credential',
  'authorization',
  'x_api_key',
  'x_api_secret',
  'x_access_token',
  'x_access_secret'
];

function isSensitiveKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  const normalized = key.replace(/[-_\s]/g, '').toLowerCase();
  return SENSITIVE_PATTERNS.some(pattern => {
    const normPattern = pattern.replace(/[-_\s]/g, '').toLowerCase();
    return normalized === normPattern || normalized.includes(normPattern);
  });
}

// Keep narrowly named usage counters only when they are valid scalars.
// Never exempt the whole token-related subtree or allow credential-like strings.
const SAFE_COUNT_KEYS = new Set([
  'tokensused', 'inputtokens', 'outputtokens', 'totaltokens', 'prompttokens',
  'completiontokens', 'cachedtokens', 'reasoningtokens', 'prompttokencount',
  'candidatestokencount', 'totaltokencount', 'promptcachehittokens', 'promptcachemisstokens',
]);

function isSafeTokenMetric(key: string, value: unknown): boolean {
  const name = key.replace(/[-_]/g, '').toLowerCase();
  if (name === 'istokenestimated') return typeof value === 'boolean';
  return SAFE_COUNT_KEYS.has(name) && typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function sanitizeAuditPayload<T>(payload: T): T {
  if (!payload || typeof payload !== 'object') return payload;

  const seen = new WeakMap();

  function deepSanitize(val: any): any {
    if (val === undefined) {
      return null;
    }

    if (val === null || typeof val !== 'object') {
      return val;
    }

    if (seen.has(val)) {
      return seen.get(val);
    }

    if (Array.isArray(val)) {
      const copy: any[] = [];
      seen.set(val, copy);
      for (let i = 0; i < val.length; i++) {
        const item = val[i];
        if (item === undefined) continue;
        copy.push(deepSanitize(item));
      }
      return copy;
    }

    if (val instanceof Date) {
      return new Date(val.getTime());
    }

    if (val instanceof RegExp) {
      return new RegExp(val);
    }

    const copy: Record<string, any> = {};
    seen.set(val, copy);

    for (const key of Object.keys(val)) {
      if (Object.prototype.hasOwnProperty.call(val, key)) {
        const value = val[key];
        if (value === undefined) continue;
        if (key === 'tokenUsage' && value && typeof value === 'object' && !Array.isArray(value)) {
          // This exact schema field is a bag of typed counters, not arbitrary text
          // or provider metadata. Retain only the allowed numeric/boolean fields.
          copy[key] = Object.fromEntries(Object.entries(value).filter(([metric, amount]) => isSafeTokenMetric(metric, amount)));
        } else if (isSensitiveKey(key) && !isSafeTokenMetric(key, value)) {
          copy[key] = '[REDACTED]';
        } else {
          copy[key] = deepSanitize(value);
        }
      }
    }

    return copy;
  }

  try {
    return deepSanitize(payload);
  } catch (e) {
    console.warn('Failed to sanitize audit payload', e);
    return payload;
  }
}

/** Redact credential-shaped text in audit fields while keeping cryptographic digest fields intact. */
export function sanitizeAuditEntryForStorage<T>(entry: T): T {
  const sanitized = sanitizeAuditPayload(entry);
  const redact = (value: string) => value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:sk|sk-proj|sk-ant)-[A-Za-z0-9_-]{12,}\b/gi, '[REDACTED_API_KEY]')
    .replace(/\b(?:api[_ -]?key|access[_ -]?token|password|client[_ -]?secret)\s*[:=]\s*[^\s,;]+/gi, '[REDACTED_CREDENTIAL]');
  const walk = (value: any, key = ''): any => {
    if (typeof value === 'string') return /(?:hash|checksum|event_hash|prev_hash)$/i.test(key) ? value : redact(value);
    if (Array.isArray(value)) return value.map((item) => walk(item));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    return value;
  };
  return walk(sanitized);
}

export function stripUndefinedFields(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map(stripUndefinedFields);
  }
  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val !== undefined) {
        cleaned[key] = stripUndefinedFields(val);
      }
    }
    return cleaned;
  }
  return obj;
}

/**
 * Optimizes ConversationSession payload for Firestore storage.
 * Eliminates redundant deep nested raw trace dumps while preserving all essential
 * conversational display properties, governance verdicts, and cryptographic hashes.
 */
export function sanitizeConversationForFirestore(session: any): any {
  if (!session || typeof session !== 'object') return session;

  const baseSanitized = sanitizeAuditPayload(session);
  if (!Array.isArray(baseSanitized.turns)) return baseSanitized;

  const optimizedTurns = baseSanitized.turns.map((turn: any) => {
    if (!turn || typeof turn !== 'object') return turn;

    // User turn optimization
    if (turn.role === 'user') {
      const leanAttachments = Array.isArray(turn.attachments)
        ? turn.attachments.map((att: any) => ({
            name: att.name,
            size: att.size,
            type: att.type,
            // Avoid storing massive base64 payloads inside Firestore documents
            url: att.url?.startsWith('data:') ? undefined : att.url,
          }))
        : turn.attachments;

      return {
        id: turn.id,
        role: turn.role,
        content: turn.content,
        timestamp: turn.timestamp,
        ...(leanAttachments && leanAttachments.length > 0 ? { attachments: leanAttachments } : {}),
      };
    }

    // Assistant turn optimization
    if (turn.role === 'assistant') {
      let leanPcaState = undefined;
      if (turn.pcaState && typeof turn.pcaState === 'object') {
        const p = turn.pcaState;
        leanPcaState = {
          // Persist the server-issued references that let the gate reload the same review.
          // The review endpoint still checks the owner, retained record and published text.
          ...(typeof p.execution_id === 'string' && p.execution_id
            && typeof p.integrity_hash === 'string' && /^[a-f0-9]{64}$/i.test(p.integrity_hash)
            && typeof p.published_response_sha256 === 'string' && /^[a-f0-9]{64}$/i.test(p.published_response_sha256)
            ? {
                execution_id: p.execution_id,
                integrity_hash: p.integrity_hash,
                published_response_sha256: p.published_response_sha256,
              }
            : {}),
          execution_time_ms: p.execution_time_ms,
          start_time: p.start_time,
          end_time: p.end_time,
          llm_model: p.llm_model,
          llm_provider: p.llm_provider,
          confidence: p.confidence,
          decision: p.decision,
          decision_governance: p.decision_governance,
          decision_validation_status: p.decision_validation_status,
          sources_used: p.sources_used,
          has_external_evidence: p.has_external_evidence,
          conflicts: p.conflicts || [],
          missing_info: p.missing_info || [],
          knowledge_router: p.knowledge_router,
          human_agency_audit: p.human_agency_audit,
          confidence_calibration: p.confidence_calibration,
          temporal_detection: p.temporal_detection,
          temporal_claim_verification: p.temporal_claim_verification,
          fact_claims: p.fact_claims,
          evidence_explorer: Array.isArray(p.evidence_explorer)
            ? p.evidence_explorer.map((e: any) => ({
                id: e.id,
                title: e.title,
                source: e.source,
                reliabilityGrade: e.reliabilityGrade || e.grade,
                epistemicTag: e.epistemicTag,
                keyFact: e.keyFact?.slice(0, 300),
                // Preserve canonical provenance across persisted conversation turns.
                // Dropping sourceUrl/locator here made source chips non-clickable after
                // reload even though live retrieval had a valid original URL.
                sourceUrl: e.sourceUrl,
                locator: e.locator,
                documentId: e.documentId,
                provenance: e.provenance,
                citationQuote: e.citationQuote?.slice(0, 500),
                content: e.content?.slice(0, 1000),
                url: e.url || e.sourceUrl,
              }))
            : undefined,
          telemetry: p.telemetry
            ? {
                inputTokens: p.telemetry.inputTokens,
                outputTokens: p.telemetry.outputTokens,
                totalTokens: p.telemetry.totalTokens,
                totalLatencyMs: p.telemetry.totalLatencyMs,
              }
            : undefined,
          // Cryptographic trace reference & audit index summary
          audit_summary: {
            trace_id: p.execution_trace?.trace_id || p.telemetry?.runId || `trace-${p.start_time || Date.now()}`,
            trace_hash: p.execution_trace?.trace_hash,
            root_hash: p.execution_trace?.integrity_report?.root_hash,
            input_hash: p.execution_trace?.integrity_report?.input_hash,
            output_hash: p.execution_trace?.integrity_report?.output_hash,
            chain_status: 'CHAINED_AUDIT_STORED',
            worm_status: 'CHAINED_AUDIT_STORED',
            stage_count: p.execution_trace?.pipeline_steps?.length || 10,
          },
        };
      }

      return {
        id: turn.id,
        role: turn.role,
        content: turn.content,
        tokensUsed: turn.tokensUsed,
        isTokenEstimated: turn.isTokenEstimated,
        timestamp: turn.timestamp,
        durationMs: turn.durationMs,
        userSentTimestamp: turn.userSentTimestamp,
        ...(leanPcaState ? { pcaState: leanPcaState } : {}),
      };
    }

    return turn;
  });

  return stripUndefinedFields({
    ...baseSanitized,
    turns: optimizedTurns,
  });
}
