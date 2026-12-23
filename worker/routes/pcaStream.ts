import { resolveHumanDecisionFollowup } from './humanDecisions';
import { resolveAuditRetentionDays } from '../lib/auditRetention';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import JSZip from 'jszip';
import {
  failAnalysisRequest,
  isoNow,
  listUserMemories,
} from '../lib/db';
import { evaluatePcaAccountPolicy, evaluatePcaFeatureEntitlement, evaluatePcaTopicPolicy, loadPcaAccountPolicy, resolvePcaWebSearchMode } from '../services/pcaPolicyService';
import { checkPcaDailyQuota, reservePcaAnalysisRequest, type PcaQuotaUser } from '../services/pcaQuotaReservationService';
import { executePcaModel } from '../services/pcaModelExecutionService';
import { buildPcaSystemPrompt, standardizeModelResponse } from '../services/pcaPromptService';
export { buildPcaSystemPrompt, standardizeModelResponse };
import { retrieveRelevantDocumentChunks } from '../services/pcaContextService';
import { classifySystemKnowledge, retrieveSystemKnowledge } from '../services/pcaSystemKnowledgeService';
import { persistPcaAuditAndUsage } from '../services/pcaAuditService';
import {
  UNIFIED_MODEL_STANDARD_ID,
  callLlmOnce,
  resolveProviderConfig,
  type LlmMessage,
} from '../lib/llm';
import { requireAuth, requireUserOrGuest } from '../middleware/auth';
import { takeProviderDiagnosticAllowance } from '../lib/providerDiagnostics';
import { parseProviderBaseUrl } from '../lib/providerOutboundPolicy';
import { getPlan, hasPlanFeature } from '../../src/config/plans';
import { resolveContextualSearch, type HistoryTurn, type ContextualSearchResolution } from '../../src/shared/governance/contextualSearchResolver';
import type { WorkerAppEnv } from '../types';
import { formatPublicWebEvidence, retrieveWorkerExternalEvidence } from '../lib/webEvidence';
import { formatClaimCitationGuide } from '../lib/webClaimCitations';
import { preparePcaPublication } from '../services/pcaPublicationService';
import { createWorkerTraceEntry, type WorkerTraceEntry } from '../lib/trace';

export const pcaStreamRoutes = new Hono<WorkerAppEnv>();

interface IncomingAttachment {
  name?: string;
  type?: string;
  textContent?: string;
  content?: string;
  data?: string;
  dataUrl?: string;
}

async function extractAttachmentContext(attachments: IncomingAttachment[]): Promise<{
  textBlocks: string[];
  images: Array<{ type: 'image_url'; image_url: { url: string } }>;
  hasPdf: boolean;
}> {
  const textBlocks: string[] = [];
  const images: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
  let hasPdf = false;

  for (const att of attachments.slice(0, 6)) {
    if (!att || typeof att !== 'object') continue;
    const name = String(att?.name || 'attachment').slice(0, 120);
    const mime = String(att?.type || '').toLowerCase();
    const lowerName = name.toLowerCase();

    if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      hasPdf = true;
    }

    if (typeof att?.textContent === 'string' && att.textContent.trim()) {
      textBlocks.push(`### Attachment: ${name}\n${att.textContent.trim().slice(0, 16_000)}`);
      continue;
    }

    if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(lowerName)) {
      const dataUrl =
        att.dataUrl && att.dataUrl.startsWith('data:')
          ? att.dataUrl
          : att.data
            ? `data:${mime || 'image/jpeg'};base64,${att.data}`
            : null;
      if (dataUrl) {
        images.push({ type: 'image_url', image_url: { url: dataUrl } });
        textBlocks.push(`### Image Attachment: ${name} (${mime || 'image'})`);
      }
      continue;
    }

    if ((mime.includes('wordprocessingml') || lowerName.endsWith('.docx')) && (att.data || att.dataUrl)) {
      try {
        const rawB64 = (att.data || att.dataUrl || '').replace(/^data:[^;]+;base64,/, '');
        const binary = atob(rawB64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const zip = await JSZip.loadAsync(bytes);
        const xml = await zip.file('word/document.xml')?.async('string');
        if (xml) {
          const plain = xml
            .replace(/<w:p[^>]*>/g, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (plain) {
            textBlocks.push(`### DOCX Attachment: ${name}\n${plain.slice(0, 16_000)}`);
          }
        }
      } catch {
        textBlocks.push(`### Attachment: ${name} (unable to parse DOCX cleanly)`);
      }
      continue;
    }

    if (att.content && typeof att.content === 'string') {
      textBlocks.push(`### Attachment: ${name}\n${att.content.slice(0, 16_000)}`);
    } else if (hasPdf) {
      textBlocks.push(
        `### PDF Attachment: ${name}\n[หมายเหตุ: แนบไฟล์ PDF โดยไม่มีข้อความที่ดึงมาล่วงหน้า — แนะนำอัปโหลดผ่านคลังเอกสารหรือวางข้อความสำคัญเพิ่มเติมหากเป็นไฟล์สแกน]`,
      );
    }
  }

  return { textBlocks, images, hasPdf };
}

function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

// Contextual search intentionally uses only recent user-authored text. It never
// sends full history, model output, private memory or attachments to a search provider.
function normalizeSearchHistory(value: unknown): HistoryTurn[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-12)
    .filter(turn => turn?.role === 'user' && typeof (turn.content ?? turn.text) === 'string')
    .map(turn => ({ role: 'user', content: String(turn.content ?? turn.text).slice(0, 12_000) }));
}

function resolveWorkerSearch(question: string, history: unknown): ContextualSearchResolution {
  // Common editing/analysis requests refer to supplied work, not a public
  // entity. Do not bind "this document/proposal" to an unrelated company.
  const workReference = /(?:\b(?:this|that)\s+(?:document|proposal|plan|file|code|answer|response|paragraph|analysis|report)\b|เอกสารนี้|ไฟล์นี้|ข้อเสนอนี้|แผนนี้|คำตอบนี้|โค้ดนี้|รายงานนี้)/i.test(question);
  if (workReference && !/(?:ค้นเว็บ|ค้นหา|ข่าว|ล่าสุด|ปัจจุบัน|\b(?:search|latest|current|news|today)\b)/i.test(question)) {
    return { user_query: question, resolved_query: question, search_required: false, context_used: ['อ้างถึงงานหรือเอกสารที่กำลังสนทนา ไม่ใช่เอนทิตีสำหรับค้นหาเว็บ'], search_query: '', ambiguity: false };
  }
  return resolveContextualSearch(question, normalizeSearchHistory(history));
}

// Compatibility endpoint. Preserve the legacy member + BYOK entitlement.
// Resolution is deterministic on Worker: no provider API key or network call.
pcaStreamRoutes.post('/api/contextual-search/resolve', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(user.role === 'admin' ? 'enterprise' : user.planId);
  if (!hasPlanFeature(plan.id, 'byok')) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'byok', plan: plan.id, upgradeRequired: true }, 403);
  }
  const body = await c.req.json<any>().catch(() => null);
  if (!body || typeof body.question !== 'string' || !body.question.trim() || body.question.length > 12_000
      || (body.history !== undefined && !Array.isArray(body.history))) {
    return c.json({ error: 'INVALID_REQUEST_BODY' }, 400);
  }
  const history = normalizeSearchHistory(body.history);
  let policy;
  try { policy = await loadPcaAccountPolicy(c.env.DB, user.userId); }
  catch { return c.json({ error: 'POLICY_STORAGE_UNAVAILABLE' }, 503); }
  if (evaluatePcaTopicPolicy(policy, [body.question, ...history.map(turn => turn.content || '')]).allowed === false) {
    return c.json({ error: 'POLICY_TOPIC_RESTRICTED' }, 403);
  }
  const resolution = resolveWorkerSearch(body.question, history);
  if (evaluatePcaTopicPolicy(policy, [resolution.resolved_query, resolution.search_query, ...resolution.context_used]).allowed === false) {
    return c.json({ error: 'POLICY_TOPIC_RESTRICTED' }, 403);
  }
  return c.json(resolution);
});

pcaStreamRoutes.post('/api/pca/stream', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json<any>().catch(() => null);

  if (!body || typeof body !== 'object') {
    return c.json({ error: 'INVALID_REQUEST_BODY', message: 'Request body must be valid JSON' }, 400);
  }

  const question = String(body.question || '').trim();
  const attachments: IncomingAttachment[] = Array.isArray(body.attachments) ? body.attachments : [];
  if (!question && attachments.length === 0) {
    return c.json({ error: 'QUESTION_REQUIRED', message: 'กรุณาระบุคำถามหรือแนบเอกสาร' }, 400);
  }

  // Enforce conversation context isolation boundary
  if (
    body.contextConversationId &&
    body.conversationId &&
    body.contextConversationId !== body.conversationId
  ) {
    return c.json({ error: 'CONTEXT_CONVERSATION_MISMATCH' }, 400);
  }

  const humanDecisionFollowup = body.humanDecisionFollowup === undefined
    ? null : await resolveHumanDecisionFollowup(c.env.DB, user.userId, body.humanDecisionFollowup);
  if (body.humanDecisionFollowup !== undefined && !humanDecisionFollowup) {
    return c.json({ error: 'INVALID_HUMAN_DECISION_FOLLOWUP', message: 'ไม่พบคำขอข้อมูลเพิ่มเติมฉบับปัจจุบันที่ตรวจสอบได้' }, 409);
  }

  // Evaluate search eligibility from the authenticated account, not request-provided plan or routing flags.
  const webSearchMode = resolvePcaWebSearchMode(user, body.webSearch === true);
  const featureDecision = evaluatePcaFeatureEntitlement({
    user: { role: user.role, planId: user.planId, isGuest: user.isGuest },
    webSearch: body.webSearch === true,
  });
  if (featureDecision.allowed === false) {
    return c.json({
      error: featureDecision.error,
      ...(featureDecision.feature ? { feature: featureDecision.feature } : {}),
      ...(featureDecision.requiredPlan ? { requiredPlan: featureDecision.requiredPlan } : {}),
      message: featureDecision.message,
    }, featureDecision.status);
  }

  // Shared policy service is used by HTTP and non-HTTP adapters.
  let providerConfig;
  try {
    providerConfig = resolveProviderConfig(c.env, {
      provider: body.provider,
      model: body.model,
      apiKey: body.apiKey,
      deepSeekApiKey: body.deepSeekApiKey,
      customBaseUrl: body.customBaseUrl,
      ollamaBaseUrl: body.ollamaBaseUrl,
    });
  } catch (err) {
    return c.json({ error: 'INVALID_PROVIDER_CONFIG', message: err instanceof Error ? err.message : 'Invalid provider config' }, 400);
  }

  let accountPolicy;
  try {
    accountPolicy = await loadPcaAccountPolicy(c.env.DB, user.userId);
  } catch {
    return c.json({ error: 'POLICY_STORAGE_UNAVAILABLE' }, 503);
  }
  const policyDecision = evaluatePcaAccountPolicy({
    policy: accountPolicy,
    provider: providerConfig,
    question,
  });
  if (policyDecision.allowed === false) {
    return c.json({
      error: policyDecision.error,
      ...(policyDecision.feature ? { feature: policyDecision.feature } : {}),
      ...(policyDecision.requiredPlan ? { requiredPlan: policyDecision.requiredPlan } : {}),
      message: policyDecision.message,
    }, policyDecision.status);
  }

  const byokDecision = evaluatePcaFeatureEntitlement({
    user: { role: user.role, planId: user.planId, isGuest: user.isGuest },
    webSearch: false,
    usesByok: providerConfig.usesByok,
  });
  if (byokDecision.allowed === false) {
    return c.json({
      error: byokDecision.error,
      ...(byokDecision.feature ? { feature: byokDecision.feature } : {}),
      ...(byokDecision.requiredPlan ? { requiredPlan: byokDecision.requiredPlan } : {}),
      message: byokDecision.message,
    }, byokDecision.status);
  }

  // Validate the actual context that will be placed into provider messages before reserving quota.
  const history = (Array.isArray(body.history) ? body.history.slice(-12) : [])
    .filter((turn: any) => (turn?.role === 'user' || turn?.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim())
    .map((turn: any) => ({ role: turn.role as 'user' | 'assistant', content: turn.content.slice(0, 12_000) as string }));
  const rawSummary = typeof body.compressedContext === 'string'
    ? body.compressedContext : body.compressedContext?.summary || body.compressedContext?.executiveSummary || '';
  const compressedSummary = typeof rawSummary === 'string' ? rawSummary : '';
  const attachmentCtx = await extractAttachmentContext(attachments).catch(() => null);
  if (!attachmentCtx) return c.json({ error: 'ATTACHMENT_PARSING_FAILURE' }, 400);
  const inputPolicy = evaluatePcaTopicPolicy(accountPolicy, [
    ...history.map((turn: { content: string }) => turn.content), compressedSummary,
    JSON.stringify(body.compressedContext ?? null), String(body.reasoningProfile || ''), ...attachmentCtx.textBlocks,
  ]);
  if (inputPolicy.allowed === false) return c.json({ error: inputPolicy.error }, inputPolicy.status);

  const lastUserTurn = history.filter((turn: {role: string; content: string}) => turn.role === 'user').at(-1);
  const implicitSelf = attachments.length === 0 && (!lastUserTurn || classifySystemKnowledge(lastUserTurn.content, false).route !== 'NOT_REQUESTED');
  const knowledgeIntent = classifySystemKnowledge(question, implicitSelf);
  const searchResolution = webSearchMode !== 'off' && question
    ? knowledgeIntent.route === 'INTERNAL_ONLY'
      ? { user_query: question, resolved_query: question, search_required: false, context_used: [], search_query: '', ambiguity: false }
      : resolveWorkerSearch(question, history)
    : null;
  if (searchResolution && evaluatePcaTopicPolicy(accountPolicy, [
    searchResolution.resolved_query, searchResolution.search_query, ...searchResolution.context_used,
  ]).allowed === false) return c.json({ error: 'POLICY_TOPIC_RESTRICTED' }, 403);

  // An ambiguous web follow-up is not an analysis. Ask for clarification before
  // reserving quota, retrieving external sources or calling the model. For
  // attachment turns, continue without external search: the file may supply context.
  if (searchResolution?.ambiguity && attachments.length === 0) {
    const clarification = 'คำถามนี้อาจอ้างถึงหลายเรื่อง หรือยังไม่ระบุหัวข้อชัดเจน กรุณาระบุชื่อบุคคล บริษัท หรือหัวข้อที่ต้องการค้นหาก่อนครับ';
    return new Response([
      formatSse('contextual_search_resolution', searchResolution),
      formatSse('contextual_search_ambiguity', { status: 'CLARIFICATION_REQUIRED', user_query: question, context_used: searchResolution.context_used }),
      formatSse('token', { token: clarification }),
      formatSse('complete', { response: clarification, fullResponse: clarification, status: 'CLARIFICATION_REQUIRED', ambiguity: true }),
      formatSse('done', { done: true }),
      'data: [DONE]\n\n',
    ].join(''), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate', 'X-Content-Type-Options': 'nosniff' } });
  }
  const searchQuery = searchResolution?.search_required && !searchResolution.ambiguity ? searchResolution.search_query : '';
  const effectiveSearchMode = searchQuery ? webSearchMode : 'off';

  const quotaDecision = await checkPcaDailyQuota(c.env.DB, user as PcaQuotaUser, providerConfig.usesByok);
  if (!quotaDecision.allowed) {
    return c.json({ error: quotaDecision.error, message: quotaDecision.message }, quotaDecision.status);
  }

  const plan = quotaDecision.plan;

  const analysisRequestId =
    typeof body.analysisRequestId === 'string' && body.analysisRequestId.trim()
      ? body.analysisRequestId.trim().slice(0, 128)
      : `req-${crypto.randomUUID()}`;

  const reservation = await reservePcaAnalysisRequest(c.env.DB, analysisRequestId, user.userId, quotaDecision.dailyLimit);
  if (reservation === 'QUOTA_EXCEEDED') {
    return c.json({ error: 'DAILY_QUOTA_EXCEEDED', message: 'โควต้ารายวันถูกจองครบแล้ว กรุณารอผลคำขอที่กำลังประมวลผล' }, 429);
  }
  if (reservation === 'DUPLICATE') {
    return c.json({ error: 'DUPLICATE_ANALYSIS_REQUEST', message: 'คำขอนี้กำลังประมวลผลหรือเสร็จสิ้นแล้ว' }, 409);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();

  const writeRaw = async (chunk: string) => {
    await writer.write(encoder.encode(chunk));
  };

  const executionId = `exec-${crypto.randomUUID().slice(0, 12)}`;
  const traceId = `trace-${crypto.randomUUID().slice(0, 12)}`;
  const startTimeIso = isoNow();
  const startMs = Date.now();

  const workerTrace: WorkerTraceEntry[] = [];
  let activeStage: { stage: WorkerTraceEntry['stage']; startedAtMs: number } | null = null;

  const pipelinePromise = (async () => {
    try {
      activeStage = { stage: 'context_hydration', startedAtMs: Date.now() };
      await writeRaw(
        formatSse('pipeline_stage', {
          stage: 'context_hydration',
          detail: 'กำลังโหลดบริบท เอกสาร และหน่วยความจำภายใต้มาตรฐาน PCA v3.0...',
        }),
      );

      if (searchResolution) await writeRaw(formatSse('contextual_search_resolution', searchResolution));

      const systemKnowledge = retrieveSystemKnowledge(knowledgeIntent);
      const [memories, docChunks] = await Promise.all([
        listUserMemories(c.env.DB, user.userId),
        retrieveRelevantDocumentChunks(c.env.DB, user.userId, question),
      ]);

      const memoriesText = memories
        .slice(0, 12)
        .map((m) => JSON.stringify({layer: m.layer, content: m.content}))
        .join('\n');

      const docsText = docChunks
        .map((d) => `Source (${d.docName}):\n${d.content}`)
        .join('\n\n');

      if (evaluatePcaTopicPolicy(accountPolicy, [memoriesText, docsText, systemKnowledge.text]).allowed === false) {
        throw new Error('POLICY_TOPIC_RESTRICTED');
      }

      // Both external sources honor the toggle and the entitlement check above.
      const { x: xResult, web: webResult } = await retrieveWorkerExternalEvidence(c.env, searchQuery, effectiveSearchMode);
      const xEvidenceText = xResult.evidence.length
        ? [
            '[External X Posts — UNVERIFIED; retrieval does not establish truth]',
            ...xResult.evidence.map((item) =>
              `[UNVERIFIED] ${item.source} (${item.publishedAt || 'date unavailable'})\n${item.content}\nSource: ${item.sourceUrl}`
            ),
          ].join('\n\n')
        : xResult.error
          ? `[X search unavailable: ${xResult.error}; do not imply that X was searched successfully]`
          : '';
      const searchNote = searchResolution
        ? searchResolution.ambiguity
          ? '[Web retrieval not performed: ambiguous contextual reference. Do not claim a search occurred.]'
          : searchQuery ? '[Search query resolution — inferred context, not external evidence]\n' + JSON.stringify(searchResolution)
            : '[Web retrieval not performed: the resolver determined the current request does not require a web search.]'
        : '';
      const combinedDocsText = [systemKnowledge.text, docsText, searchNote, formatPublicWebEvidence(webResult), xEvidenceText].filter(Boolean).join('\n\n');

      if (evaluatePcaTopicPolicy(accountPolicy, [combinedDocsText]).allowed === false) {
        throw new Error('POLICY_TOPIC_RESTRICTED');
      }

      const retrievedSources = [...systemKnowledge.sources, ...webResult.evidence, ...xResult.evidence];
      const systemPrompt = buildPcaSystemPrompt({
        tone: body.tone,
        deepReasoning: Boolean(body.deepReasoning),
        reasoningProfile: body.reasoningProfile,
        memoriesText,
        docsText: combinedDocsText,
        compressedSummary,
        provider: providerConfig.provider,
        model: providerConfig.model,
      }) + (retrievedSources.length ? '\n\n' + formatClaimCitationGuide(retrievedSources) : '');

      const messages: LlmMessage[] = [{ role: 'system', content: systemPrompt }];

      messages.push(...history);

      const combinedUserText = [question, ...attachmentCtx.textBlocks].filter(Boolean).join('\n\n');
      if (attachmentCtx.images.length > 0) {
        messages.push({
          role: 'user',
          content: [{ type: 'text', text: combinedUserText || 'วิเคราะห์รูปภาพแนบนี้' }, ...attachmentCtx.images],
        });
      } else {
        messages.push({ role: 'user', content: combinedUserText });
      }

      if (activeStage?.stage === 'context_hydration') {
        workerTrace.push(createWorkerTraceEntry({
          stage: 'context_hydration',
          startedAtMs: activeStage.startedAtMs,
          endedAtMs: Date.now(),
          status: 'COMPLETED',
          output: {
            memories_used: Math.min(memories.length, 12),
            document_chunks_used: docChunks.length,
            ...systemKnowledge.trace,
            attachment_count: attachments.length,
            x_evidence_count: xResult.evidence.length,
            web_evidence_count: webResult.evidence.length,
            web_search_status: webResult.status,
          },
        }));
      }
      activeStage = { stage: 'model_reasoning', startedAtMs: Date.now() };

      await writeRaw(
        formatSse('pipeline_stage', {
          stage: 'model_reasoning',
          detail: `กำลังวิเคราะห์ด้วย ${providerConfig.provider} (${providerConfig.model}) ตามมาตรฐาน ${UNIFIED_MODEL_STANDARD_ID}...`,
        }),
      );

      const modelExecution = await executePcaModel({
        providerConfig,
        messages,
        deepReasoning: Boolean(body.deepReasoning),
        fallbackInputCharacters: combinedUserText.length,
        onReasoning: async () => {
          await writeRaw(formatSse('pipeline_stage', {
            stage: 'model_reasoning',
            detail: `กำลังสังเคราะห์ลำดับเหตุผลเชิงลึก (${providerConfig.provider}/${providerConfig.model})...`,
          }));
        },
      });
      const rawGeneratedText = modelExecution.rawText;
      const capturedReasoningChars = modelExecution.reasoningCharacters;
      let totalTokens = modelExecution.totalTokens;

      if (activeStage?.stage === 'model_reasoning') {
        workerTrace.push(createWorkerTraceEntry({
          stage: 'model_reasoning',
          startedAtMs: activeStage.startedAtMs,
          endedAtMs: Date.now(),
          status: 'COMPLETED',
          output: {
            provider: providerConfig.provider,
            model: providerConfig.model,
            generated_characters: rawGeneratedText.length,
            reasoning_characters: capturedReasoningChars,
            total_tokens: totalTokens,
          },
        }));
      }

      // Stage 3: Post-generation Epistemic & Taxonomy Standardization across all models
      activeStage = { stage: 'epistemic_standardization', startedAtMs: Date.now() };
      if (evaluatePcaTopicPolicy(accountPolicy, [rawGeneratedText]).allowed === false) {
        throw new Error('POLICY_TOPIC_RESTRICTED');
      }
      const publication = await preparePcaPublication({
        providerConfig, rawText: rawGeneratedText, question: question, reasoningCharacters: capturedReasoningChars,
        modelTokens: totalTokens, sources: retrievedSources,
      });
      if (evaluatePcaTopicPolicy(accountPolicy, [publication.text]).allowed === false) {
        throw new Error('POLICY_TOPIC_RESTRICTED');
      }
      const finalGeneratedText = publication.text;
      totalTokens = publication.totalTokens;

      workerTrace.push(createWorkerTraceEntry({
        stage: 'epistemic_standardization',
        startedAtMs: activeStage.startedAtMs,
        endedAtMs: Date.now(),
        status: 'COMPLETED',
        output: publication.traceOutput,
      }));
      activeStage = null;

      const endTimeIso = isoNow();
      const executionTimeMs = Date.now() - startMs;

      await writeRaw(
        formatSse('pipeline_stage', {
          stage: 'governance_audit',
          detail: 'กำลังตรวจสอบป้าย Epistemic และบันทึก Hash-Chained Audit Log ลง Cloudflare D1...',
        }),
      );

      const turnApprovalRequired = Boolean(accountPolicy.approvalRequired);
      const pcaState: Record<string, unknown> = {
        execution_id: executionId,
        ...(humanDecisionFollowup ? { human_decision_followup: humanDecisionFollowup } : {}),
        trace_id: traceId,
        runtime: 'cloudflare-workers',
        start_time: startTimeIso,
        end_time: endTimeIso,
        execution_time_ms: executionTimeMs,
        trace_contract_version: '1.0.0',
        trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
        trace_completeness: 'PARTIAL_RUNTIME_TRACE',
        trace: workerTrace,
        llm_model: providerConfig.canonicalModelTag,
        llm_provider: providerConfig.provider,
        provider: providerConfig.provider,
        model_standard: {
          standard_id: UNIFIED_MODEL_STANDARD_ID,
          requested_provider: providerConfig.requestedProvider,
          executed_provider: providerConfig.provider,
          requested_model: providerConfig.requestedModel,
          executed_model: providerConfig.model,
          canonical_model_tag: providerConfig.canonicalModelTag,
          supports_vision: providerConfig.supportsVision,
          is_reasoning_model: providerConfig.isReasoningModel,
          tone: String(body.tone || 'Formal Architect'),
          reasoning_profile: String(body.reasoningProfile || 'Auto'),
          deep_reasoning: Boolean(body.deepReasoning),
          ...publication.taxonomyMetadata,
          advisory_boundary: 'HUMAN_DECISION_AUTHORITY',
        },
        question,
        external_evidence: xResult.evidence,
        web_evidence: webResult.evidence,
        web_search_status: webResult.status,
        web_search_scope: effectiveSearchMode,
        ...(searchResolution ? { contextual_search_resolution: searchResolution, requested_web_search_scope: webSearchMode } : {}),
        web_search_sources: webResult.sources,
        ...publication.auditFields,
        input_summary: {
          topic_preview: question.slice(0, 120) || 'Attachment Analysis',
          attachment_count: attachments.length,
          document_chunks_used: docChunks.length,
          memories_used: Math.min(memories.length, 12),
          x_evidence_enabled: xResult.enabled,
          x_evidence_count: xResult.evidence.length,
          x_evidence_error: xResult.error || null,
        },
        executiveMetrics: {
          tokenUsage: { totalTokens },
          executionTimeMs,
        },
        human_agency_audit: {
          approval_required: turnApprovalRequired,
          approval_status: turnApprovalRequired ? 'PENDING_HUMAN_APPROVAL' : 'ADVISORY_ONLY',
          status: 'BOUNDARY_APPLIED',
          decision_authority: turnApprovalRequired ? 'HUMAN_APPROVAL_REQUIRED' : 'NO_AUTONOMOUS_APPROVAL_GRANTED',
          role: 'AI_ANALYTICAL_ADVISORY',
          coercion_free: true,
          summary: turnApprovalRequired
            ? 'บัญชีกำหนดให้ decision turn นี้ต้องผ่าน Human Approval ก่อนใช้เป็นผลที่อนุมัติ'
            : 'เทิร์นนี้ไม่ได้รับอำนาจอนุมัติหรือดำเนินการแทนมนุษย์โดยอัตโนมัติ',
        },
      };

      const auditDays = resolveAuditRetentionDays(plan, user.isGuest, c.env.AUDIT_LOG_RETENTION_DAYS);
      const auditRecord = await persistPcaAuditAndUsage({
        db: c.env.DB,
        userId: user.userId,
        executionId,
        traceId,
        model: providerConfig.canonicalModelTag,
        payload: pcaState,
        auditRetentionDays: auditDays,
        analysisRequestId,
        hasPdf: attachmentCtx.hasPdf,
        governanceStatus: publication.governanceStatus,
      });

      pcaState.integrity_hash = auditRecord.integrityHash;
      pcaState.prev_hash = auditRecord.prevHash;

      await writeRaw(formatSse('state', pcaState));

      // Publish only the standardized response, after governance checks and
      // durable audit persistence. This preserves the token event contract
      // without exposing raw provider output before the publication gate.
      const publicationChunks = Array.from(finalGeneratedText.matchAll(/[\s\S]{1,256}/gu), (match) => match[0]);
      for (const token of publicationChunks) {
        await writeRaw(formatSse('token', { token, totalTokens }));
      }

      await writeRaw(
        formatSse('complete', {
          accountPolicy: {
            scope: 'ACCOUNT',
            approvalRequired: turnApprovalRequired,
            turnApprovalRequired,
            decisionUseStatus: turnApprovalRequired ? 'PENDING_HUMAN_APPROVAL' : 'ADVISORY_ONLY',
          },
          pcaState,
          response: finalGeneratedText,
          fullResponse: finalGeneratedText,
          totalTokens,
          provider: providerConfig.provider,
          model: providerConfig.canonicalModelTag,
          modelStandard: UNIFIED_MODEL_STANDARD_ID,
          compressedContext: body.compressedContext || null,
          auditPersistenceStatus: 'PERSISTED',
        }),
      );
      await writeRaw(formatSse('done', { done: true }));
      await writeRaw('data: [DONE]\n\n');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cognitive pipeline processing failed';
      if (activeStage) {
        workerTrace.push(createWorkerTraceEntry({
          stage: activeStage.stage,
          startedAtMs: activeStage.startedAtMs,
          endedAtMs: Date.now(),
          status: 'FAILED',
          output: { error: 'stage_execution_failed' },
        }));
      }
      console.error(JSON.stringify({ message: 'pca stream failed', executionId, error: message }));
      await failAnalysisRequest(c.env.DB, analysisRequestId, user.userId, message).catch(() => {});
      await writeRaw(formatSse('error', { message, ...(message === 'POLICY_TOPIC_RESTRICTED' ? { code: message } : {}), trace_contract_version: '1.0.0', trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS', trace: workerTrace })).catch(() => {});
    } finally {
      await writer.close().catch(() => {});
    }
  })();

  try {
    c.executionCtx.waitUntil(pipelinePromise);
  } catch {
    void pipelinePromise;
  }

  return new Response(readable, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

pcaStreamRoutes.post('/api/compress-context', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const body: {
    history?: Array<{ role: string; content: string }>;
    existingCompressed?: any;
    provider?: string;
    model?: string;
    apiKey?: string;
    deepSeekApiKey?: string;
    customBaseUrl?: string;
    ollamaBaseUrl?: string;
  } = await c.req.json().catch(() => ({}));
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter(t => (t?.role === 'user' || t?.role === 'assistant') && typeof t.content === 'string');
  let policy;
  try { policy = await loadPcaAccountPolicy(c.env.DB, user.userId); }
  catch { return c.json({ error: 'POLICY_STORAGE_UNAVAILABLE' }, 503); }
  const inputDecision = evaluatePcaTopicPolicy(policy, [
    ...history.slice(-20).map(t => t.content.slice(0, 1200)), JSON.stringify(body.existingCompressed ?? null),
  ]);
  if (inputDecision.allowed === false) return c.json({ error: inputDecision.error }, inputDecision.status);
  if (history.length === 0) {
    return c.json({ compressedContext: body.existingCompressed || null });
  }

  try {
    const config = resolveProviderConfig(c.env, {
      provider: body.provider,
      model: body.model,
      apiKey: body.apiKey,
      deepSeekApiKey: body.deepSeekApiKey,
      customBaseUrl: body.customBaseUrl,
      ollamaBaseUrl: body.ollamaBaseUrl,
    });
    const policyDecision = evaluatePcaAccountPolicy({ policy, provider: config, question: '' });
    if (policyDecision.allowed === false) return c.json({ error: policyDecision.error }, policyDecision.status);
    const entitlement = evaluatePcaFeatureEntitlement({ user, webSearch: false, usesByok: config.usesByok });
    if (entitlement.allowed === false) return c.json({ error: entitlement.error }, entitlement.status);
    const transcript = history
      .slice(-20)
      .map((t) => `${t.role.toUpperCase()}: ${String(t.content || '').slice(0, 1200)}`)
      .join('\n\n');

    const { text } = await callLlmOnce(
      config,
      [
        {
          role: 'system',
          content:
            'Summarize the following conversation into a concise, factual context memory (bullet points of goals, verified facts vs user claims, decisions, and open questions). Preserve the original language.',
        },
        { role: 'user', content: transcript },
      ],
      { temperature: 0.2, maxTokens: 800 },
    );

    const outputDecision = evaluatePcaTopicPolicy(policy, [text]);
    if (outputDecision.allowed === false) return c.json({ error: outputDecision.error }, outputDecision.status);
    return c.json({
      compressedContext: {
        summary: text.trim(),
        turnCount: history.length,
        updatedAt: isoNow(),
        modelStandard: UNIFIED_MODEL_STANDARD_ID,
      },
    });
  } catch (err) {
    // Fallback deterministic summary when no server LLM key is configured yet
    const fallback = history
      .slice(-6)
      .map((t) => `${t.role}: ${String(t.content || '').slice(0, 180)}`)
      .join('\n');
    const fallbackDecision = evaluatePcaTopicPolicy(policy, [fallback]);
    if (fallbackDecision.allowed === false) return c.json({ error: fallbackDecision.error }, fallbackDecision.status);
    return c.json({
      compressedContext: {
        summary: fallback,
        turnCount: history.length,
        updatedAt: isoNow(),
        fallback: true,
        notice: 'MODEL_COMPRESSION_UNAVAILABLE',
      },
    });
  }
});

function diagnosticFailure(error: string) {
  return { success: false, ok: false, online: false, available: false, connected: false, models: [], error };
}

const diagnosticBodyLimit = bodyLimit({
  maxSize: 8192,
  onError: c => c.json(diagnosticFailure('PROVIDER_DIAGNOSTIC_REQUEST_TOO_LARGE'), 413),
});

const expectedProviderConfigErrors = new Set([
  'INVALID_PROVIDER_BASE_URL',
  'UNSAFE_PROVIDER_BASE_URL',
  'CUSTOM_PROVIDER_BASE_URL_REQUIRED',
  'CUSTOM_PROVIDER_ORIGIN_NOT_APPROVED',
  'CUSTOM_PROVIDER_BYOK_REQUIRED',
]);

function diagnosticConfigError(error: unknown): string {
  return error instanceof Error && expectedProviderConfigErrors.has(error.message)
    ? error.message : 'INVALID_PROVIDER_CONFIG';
}

async function authorizeProviderDiagnostic(c: Context<WorkerAppEnv>, provider: { provider: string; isCustomEndpoint: boolean }) {
  const user = c.get('authUser')!;
  let policy;
  try {
    policy = await loadPcaAccountPolicy(c.env.DB, user.userId);
  } catch {
    return c.json(diagnosticFailure('POLICY_STORAGE_UNAVAILABLE'), 503);
  }
  const decision = evaluatePcaAccountPolicy({ policy, provider, question: '' });
  if (decision.allowed === false) return c.json(diagnosticFailure(decision.error), decision.status);
  try {
    const result = await takeProviderDiagnosticAllowance(c.env.DB, user.userId);
    if (!result.allowed) {
      c.header('Retry-After', String(result.retryAfter));
      return c.json(diagnosticFailure('PROVIDER_DIAGNOSTIC_RATE_LIMITED'), 429);
    }
  } catch {
    return c.json(diagnosticFailure('PROVIDER_DIAGNOSTICS_UNAVAILABLE'), 503);
  }
  return null;
}

pcaStreamRoutes.post('/api/llm/test-connection', requireAuth, diagnosticBodyLimit, async (c) => {
  const user = c.get('authUser')!;
  const entitlement = evaluatePcaFeatureEntitlement({ user, webSearch: false, usesByok: true });
  if (entitlement.allowed === false) return c.json({ ...diagnosticFailure(entitlement.error), message: entitlement.message }, entitlement.status);

  const body = await c.req.json<any>().catch(() => null);
  if (!body || Array.isArray(body) || typeof body !== 'object') return c.json(diagnosticFailure('INVALID_REQUEST_BODY'), 400);
  let config;
  try {
    config = resolveProviderConfig(c.env, {
      provider: body.provider,
      model: body.model,
      apiKey: body.apiKey,
      deepSeekApiKey: body.deepSeekApiKey,
      customBaseUrl: body.baseUrl || body.customBaseUrl,
      ollamaBaseUrl: body.ollamaBaseUrl,
    });
  } catch (err) {
    return c.json(diagnosticFailure(diagnosticConfigError(err)), 400);
  }
  if (config.provider === 'ollama') return c.json(diagnosticFailure('USE_OLLAMA_STATUS_ENDPOINT'), 400);
  if (!config.usesByok || !config.apiKey) return c.json(diagnosticFailure('BYOK_KEY_REQUIRED_FOR_CONNECTION_TEST'), 400);

  const denied = await authorizeProviderDiagnostic(c, config);
  if (denied) return denied;
  try {
    const result = await callLlmOnce(
      config,
      [{ role: 'user', content: 'Reply with OK only.' }],
      { temperature: 0, maxTokens: 16, signal: AbortSignal.timeout(8000), disableModelFallback: true },
    );
    if (!result.text.trim()) return c.json(diagnosticFailure('PROVIDER_RETURNED_NO_TEXT'), 502);
    return c.json({
      success: true,
      ok: true,
      provider: config.provider,
      model: config.model,
      canonicalModelTag: config.canonicalModelTag,
      modelStandard: UNIFIED_MODEL_STANDARD_ID,
    });
  } catch {
    // The upstream error body or model output can reflect sensitive inputs.
    return c.json(diagnosticFailure('PROVIDER_CONNECTION_FAILED'), 502);
  }
});

pcaStreamRoutes.get('/api/ollama/status', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const entitlement = evaluatePcaFeatureEntitlement({ user, webSearch: false, usesByok: true });
  if (entitlement.allowed === false) return c.json({ ...diagnosticFailure(entitlement.error), message: entitlement.message }, entitlement.status);

  const target = (c.req.query('baseUrl') || c.env.OLLAMA_BASE_URL || '').trim();
  if (!target) return c.json(diagnosticFailure('OLLAMA_BASE_URL_NOT_CONFIGURED'), 400);
  let config;
  let endpoint;
  try {
    config = resolveProviderConfig(c.env, { provider: 'ollama', ollamaBaseUrl: target });
    endpoint = parseProviderBaseUrl(config.baseUrl);
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + '/api/tags';
  } catch (err) {
    return c.json(diagnosticFailure(diagnosticConfigError(err)), 400);
  }
  const denied = await authorizeProviderDiagnostic(c, config);
  if (denied) return denied;

  try {
    const res = await fetch(endpoint, { redirect: 'manual', signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return c.json(diagnosticFailure('OLLAMA_UNREACHABLE'), 502);
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = Array.isArray(data?.models)
      ? data.models.slice(0, 64).map(m => m?.name).filter(name => typeof name === 'string').map(name => name.slice(0, 200))
      : [];
    return c.json({ online: true, available: true, connected: true, models });
  } catch {
    return c.json(diagnosticFailure('OLLAMA_UNREACHABLE'), 502);
  }
});
