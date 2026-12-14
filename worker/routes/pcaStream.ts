import { Hono } from 'hono';
import JSZip from 'jszip';
import { getPlan, hasPlanFeature } from '../../src/config/plans';
import {
  normalizeTaxonomyType,
  sanitizeAndFilterTaxonomyTags,
} from '../../src/utils/taxonomyTokens';
import {
  appendAuditLog,
  completeAnalysisRequest,
  failAnalysisRequest,
  getDailyAnalysisCount,
  incrementDailyUsage,
  isoNow,
  listUserMemories,
  reserveAnalysisRequest,
  retentionExpiryIso,
  touchUserActivity,
} from '../lib/db';
import {
  UNIFIED_MODEL_STANDARD_ID,
  callLlmOnce,
  resolveProviderConfig,
  streamLlmCompletion,
  type LlmMessage,
} from '../lib/llm';
import { requireUserOrGuest } from '../middleware/auth';
import type { WorkerAppEnv } from '../types';
import { loadAccountPolicy } from './admin';
import { searchXEvidence } from '../lib/xEvidence';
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
    const name = String(att?.name || 'attachment').slice(0, 120);
    const mime = String(att?.type || '').toLowerCase();
    const lowerName = name.toLowerCase();

    if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) {
      hasPdf = true;
    }

    if (att.textContent && att.textContent.trim()) {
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

async function retrieveRelevantDocumentChunks(
  db: WorkerAppEnv['Bindings']['DB'],
  userId: string,
  question: string,
): Promise<Array<{ docName: string; content: string }>> {
  const terms = question
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"'`]+/)
    .filter((t) => t.length >= 3)
    .slice(0, 6);

  if (terms.length === 0) return [];

  const { results } = await db
    .prepare(
      `SELECT d.name AS docName, c.content AS content
       FROM document_chunks c
       JOIN document_resources d ON d.id = c.document_id
       WHERE c.user_id = ?
       ORDER BY d.created_at DESC, c.chunk_index ASC
       LIMIT 60`,
    )
    .bind(userId)
    .all<{ docName: string; content: string }>();

  const rows = results || [];
  return rows
    .map((row) => {
      const hay = `${row.docName} ${row.content}`.toLowerCase();
      const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
      return { ...row, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ docName, content }) => ({ docName, content }));
}

export function resolveToneDirective(tone?: string): string {
  const norm = String(tone || '').trim().toLowerCase();
  if (norm === 'formal architect' || norm === 'executive') {
    return 'Formal Architect — Concise, executive-ready, structured around decision options, verified evidence, assumptions, and actionable human review checkpoints.';
  }
  if (norm === 'direct expert' || norm === 'technical') {
    return 'Direct Expert — Precise, technical, explicit about mechanisms, assumptions, constraints, trade-offs, and failure modes without filler.';
  }
  if (norm === 'empathetic guide') {
    return 'Empathetic Guide — Clear, supportive, accessible, and transparent about risks and uncertainties while preserving strict epistemic honesty.';
  }
  return 'Balanced Analytical — Clear, balanced, analytical, and easy to inspect.';
}

export function resolveReasoningProfileDirective(reasoningProfile?: string, deepReasoning?: boolean): string {
  const norm = String(reasoningProfile || '').trim().toLowerCase();
  let profileSpec = 'Adapt analytical depth proportionally to question complexity, separating facts, inferences, trade-offs, and missing checks.';

  if (norm === 'chain-of-thought') {
    profileSpec = 'Trace logical derivation step-by-step from premises and evidence to conclusions, marking inferential leaps ([INFERENCE]) and assumptions ([ASSUMPTION]).';
  } else if (norm === 'first principles') {
    profileSpec = 'Decompose the problem into verified foundational facts ([FACT]), hard constraints ([CONSTRAINT]), and core assumptions ([ASSUMPTION]) before synthesizing options.';
  } else if (norm === 'monte carlo risk') {
    profileSpec = 'Map baseline, upside, and downside scenarios ([SCENARIO]), key risk drivers, uncertainties ([UNCERTAINTY]), and mitigation trade-offs ([TRADE_OFF]) without inventing unmeasured numeric probabilities.';
  } else if (norm === 'investigation') {
    profileSpec = 'Compare competing hypotheses ([HYPOTHESIS]), surface conflicting evidence ([CONTRADICTION]), and specify disconfirming checks ([DECISION_GAP]).';
  } else if (norm === 'business') {
    profileSpec = 'Evaluate strategic options, operational assumptions ([ASSUMPTION]), resource constraints ([CONSTRAINT]), and decision trade-offs ([TRADE_OFF]).';
  } else if (norm === 'medical' || norm === 'legal' || norm === 'engineering') {
    profileSpec = `Apply domain-appropriate rigor (${reasoningProfile}), explicit operational/regulatory constraints ([CONSTRAINT]), evidence boundaries, and mandatory qualified human review.`;
  }

  const depthAddon = deepReasoning
    ? ' Perform deep multi-hypothesis analysis (competing hypotheses, falsifiability, key uncertainties, and mitigation options).'
    : ' Avoid unnecessary verbosity.';

  return `${profileSpec}${depthAddon}`;
}

export function buildPcaSystemPrompt(params: {
  tone?: string;
  deepReasoning?: boolean;
  reasoningProfile?: string;
  memoriesText: string;
  docsText: string;
  compressedSummary?: string;
  provider?: string;
  model?: string;
}): string {
  const toneGuide = resolveToneDirective(params.tone);
  const profileName = params.reasoningProfile || 'Auto';
  const depthGuide = resolveReasoningProfileDirective(params.reasoningProfile, params.deepReasoning);

  return [
    `You are FIRE KEEPER (${UNIFIED_MODEL_STANDARD_ID}), the model-agnostic governance and decision-intelligence layer of the PUNN Cognitive Architecture (PCA).`,
    'Every underlying model and provider MUST operate under this exact same epistemic, linguistic, and structural standard:',
    'Core Epistemic & Governance Rules:',
    '1. LANGUAGE POLICY (PCA v3.0 Adaptive Language Directive): Respond strictly in the same language as the user (natural Thai if the user writes Thai, English if English) unless the user explicitly instructs another output language. Never drift into Chinese or unrequested English prose when answering a Thai prompt, while keeping code identifiers and canonical taxonomy badges in their exact English token form.',
    '2. Clearly distinguish verified facts/evidence, assumptions/hypotheses, and uncertainties or missing information.',
    '3. Never fabricate citations, external measurements, numeric probabilities, or unobserved live data. State uncertainty explicitly.',
    '4. Advisory boundary: You support human judgment and never claim autonomous approval authority.',
    '5. Apply the canonical FIRE KEEPER information taxonomy to substantive factual and analytical claims. Put the applicable short tag at the start of each claim or paragraph so the interface can render it as a colored badge.',
    '6. Use only these exact canonical tags when applicable: [FACT], [EVIDENCE], [USER_CLAIM], [MODEL_KNOWLEDGE], [UNVERIFIED], [INFERENCE], [HYPOTHESIS], [ESTIMATE], [SCENARIO], [UNCERTAINTY], [UNKNOWN], [CONTRADICTION], [ASSUMPTION], [CONSTRAINT], [TRADE_OFF], [DECISION_GAP].',
    '7. Classification rules: [FACT] only for directly verified facts; [EVIDENCE] for a cited/retrieved source; [USER_CLAIM] for information asserted by the user; [MODEL_KNOWLEDGE] only for stable general knowledge from model training; [UNVERIFIED] for retrieved or current claims not independently verified; [INFERENCE], [HYPOTHESIS], [ESTIMATE], and [SCENARIO] for derived reasoning; use [UNCERTAINTY], [UNKNOWN], [CONTRADICTION], [ASSUMPTION], [CONSTRAINT], [TRADE_OFF], and [DECISION_GAP] only when that condition is actually present.',
    '8. Never promote an X post or other retrieved content to [FACT] solely because it was retrieved. Keep retrieved X posts [UNVERIFIED] unless independently verified.',
    '9. Do not invent evidence, citations, confidence values, or tags. Use one primary tag per material claim and at most one relevant secondary tag. Do not repeat the same tag unnecessarily, and never put explanatory text inside the brackets (write `[INFERENCE] ...`, never `[INFERENCE: ...]`).',
    '10. Do not force taxonomy tags onto greetings, simple conversational replies, creative writing, or formatting-only requests. For substantive answers, classify material claims; do not label every sentence mechanically. Never use [MODEL_KNOWLEDGE] as a generic default.',
    '11. Clean Output Contract: Never output raw `<think>...</think>` XML scratchpad tags or non-canonical tags (such as `[SUMMARY]`, `[ANALYSIS]`, `[RISK]`, `[CONCLUSION]`) in the final answer. For substantive decision or analytical questions, organize the answer clearly across: (a) Grounded Facts & Evidence, (b) Analysis, Hypotheses & Trade-offs, (c) Uncertainties, Constraints & Decision Gaps, and (d) Human Review Checkpoints.',
    `12. Tone: ${toneGuide}`,
    `13. Reasoning profile (${profileName}): ${depthGuide}`,
    params.compressedSummary ? `\n[Compressed Session Context]\n${params.compressedSummary}` : '',
    params.memoriesText ? `\n[User Contextual Memory (Non-verified user context — treat as USER_CLAIM unless independently verified)]\n${params.memoriesText}` : '',
    params.docsText ? `\n[Internal Document & Retrieved Resources]\n${params.docsText}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Post-processes output from ANY LLM provider so every model produces clean,
 * canonical FIRE KEEPER prose and 16-tag epistemic badges without `<think>` leaks
 * or hallucinated bracket tags, while leaving fenced code blocks untouched.
 */
export function standardizeModelResponse(rawText: string): {
  text: string;
  thinkStripped: boolean;
  tagsNormalized: boolean;
  detectedTags: string[];
} {
  if (!rawText) {
    return { text: '', thinkStripped: false, tagsNormalized: false, detectedTags: [] };
  }

  let working = rawText;
  let thinkStripped = false;

  // Strip any residual <think>...</think> blocks that were not already removed during streaming
  if (/<think>[\s\S]*?<\/think>/i.test(working)) {
    const withoutThink = working.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (withoutThink.length > 0) {
      working = withoutThink;
      thinkStripped = true;
    }
  }

  // Split around fenced code blocks (``` ... ```) so code literals like `[0, 1]` are never altered
  const segments = working.split(/(```[\s\S]*?```)/g);
  const standardizedSegments = segments.map((segment) => {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      return segment;
    }
    return sanitizeAndFilterTaxonomyTags(segment);
  });

  const standardized = standardizedSegments.join('').trim();
  const tagsNormalized = standardized !== working.trim();

  // Collect canonical taxonomy tags present in prose segments
  const detectedSet = new Set<string>();
  const tagScanRegex = /\[([A-Z_]+)\]/g;
  for (const segment of standardizedSegments) {
    if (segment.startsWith('```')) continue;
    let m: RegExpExecArray | null;
    tagScanRegex.lastIndex = 0;
    while ((m = tagScanRegex.exec(segment)) !== null) {
      const canonical = normalizeTaxonomyType(m[1]);
      if (canonical) {
        detectedSet.add(canonical);
      }
    }
  }

  return {
    text: standardized || rawText.trim(),
    thinkStripped,
    tagsNormalized,
    detectedTags: Array.from(detectedSet),
  };
}

function formatSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

const GUEST_DAILY_ANALYSIS_LIMIT = 5;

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

  // Live Web Search is a paid Starter+ entitlement. Enforce it before provider
  // resolution so denied Guest requests cannot consume provider resources.
  const entitlementPlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  if (body.webSearch === true && (user.isGuest || !hasPlanFeature(entitlementPlanId, 'web_search'))) {
    return c.json({
      error: 'FEATURE_NOT_AVAILABLE',
      feature: 'web_search',
      requiredPlan: 'byok',
      message: 'Live Web Search ต้องใช้แพ็กเกจ Starter ขึ้นไป',
    }, 403);
  }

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

  // Load D1 Account Governance Policy & enforce provider / custom URL / restricted topics
  const accountPolicy = await loadAccountPolicy(c.env.DB, user.userId);
  const normalizedProv = providerConfig.provider.toLowerCase();
  if (
    !accountPolicy.allowedProviders.includes(normalizedProv) &&
    !(normalizedProv === 'deepseek_vision' && accountPolicy.allowedProviders.includes('deepseek'))
  ) {
    return c.json({ error: 'POLICY_PROVIDER_DENIED', message: 'POLICY_PROVIDER_DENIED' }, 403);
  }
  if (
    providerConfig.isCustomEndpoint &&
    normalizedProv !== 'custom' &&
    !accountPolicy.allowedProviders.includes('custom')
  ) {
    return c.json({ error: 'POLICY_CUSTOM_ENDPOINT_DENIED', message: 'POLICY_CUSTOM_ENDPOINT_DENIED' }, 403);
  }
  if (accountPolicy.restrictedTopics.length > 0) {
    const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[-_\s]+/g, ' ');
    const hay = norm(question);
    const hit = accountPolicy.restrictedTopics.find((t) => hay.includes(norm(t)));
    if (hit) {
      return c.json({ error: 'POLICY_TOPIC_RESTRICTED', message: 'POLICY_TOPIC_RESTRICTED' }, 403);
    }
  }

  // Check daily quota for non-BYOK usage (admins resolve to enterprise unlimited plan; guests get 5/day)
  const effectivePlanId = user.role === 'admin' ? 'enterprise' : user.planId;
  const plan = getPlan(effectivePlanId);
  const dailyLimit = user.isGuest ? GUEST_DAILY_ANALYSIS_LIMIT : plan.dailyAnalysisLimit;
  if (!providerConfig.usesByok && dailyLimit !== null) {
    const usedToday = await getDailyAnalysisCount(c.env.DB, user.userId);
    if (usedToday >= dailyLimit) {
      return c.json(
        {
          error: 'DAILY_QUOTA_EXCEEDED',
          message: user.isGuest
            ? `โควต้าโหมด Guest ครบแล้ว (${usedToday}/${dailyLimit} ครั้ง/วัน) — สมัครสมาชิกฟรีเพื่อรับ 20 ครั้ง/วัน หรืออัปเกรดเป็น Starter เพื่อใช้ BYOK API Key`
            : `ใช้งานครบโควต้ารายวันแล้ว (${usedToday}/${dailyLimit}) — สามารถใช้ BYOK API Key หรืออัปเกรดแผนได้`,
        },
        429,
      );
    }
  }

  const analysisRequestId =
    typeof body.analysisRequestId === 'string' && body.analysisRequestId.trim()
      ? body.analysisRequestId.trim().slice(0, 128)
      : `req-${crypto.randomUUID()}`;

  const reservation = await reserveAnalysisRequest(c.env.DB, analysisRequestId, user.userId);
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

      const [memories, docChunks, attachmentCtx] = await Promise.all([
        listUserMemories(c.env.DB, user.userId),
        retrieveRelevantDocumentChunks(c.env.DB, user.userId, question),
        extractAttachmentContext(attachments),
      ]);

      const memoriesText = memories
        .slice(0, 12)
        .map((m) => `- [${m.layer}] ${m.content}`)
        .join('\n');

      const docsText = docChunks
        .map((d) => `Source (${d.docName}):\n${d.content}`)
        .join('\n\n');

      // Search X only for explicit social/current-events queries. Retrieved posts remain UNVERIFIED.
      const xResult = await searchXEvidence(c.env, question);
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
      const combinedDocsText = [docsText, xEvidenceText].filter(Boolean).join('\n\n');

      const compressedSummary =
        typeof body.compressedContext === 'string'
          ? body.compressedContext
          : body.compressedContext?.summary || body.compressedContext?.executiveSummary || '';

      const systemPrompt = buildPcaSystemPrompt({
        tone: body.tone,
        deepReasoning: Boolean(body.deepReasoning),
        reasoningProfile: body.reasoningProfile,
        memoriesText,
        docsText: combinedDocsText,
        compressedSummary,
        provider: providerConfig.provider,
        model: providerConfig.model,
      });

      const messages: LlmMessage[] = [{ role: 'system', content: systemPrompt }];

      const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
      for (const turn of history) {
        if ((turn?.role === 'user' || turn?.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim()) {
          messages.push({ role: turn.role, content: turn.content.slice(0, 12_000) });
        }
      }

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
            attachment_count: attachments.length,
            x_evidence_count: xResult.evidence.length,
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

      let rawGeneratedText = '';
      let capturedReasoningChars = 0;
      let announcedReasoningStage = false;
      let totalTokens = 0;

      for await (const chunk of streamLlmCompletion(providerConfig, messages, {
        temperature: body.deepReasoning ? 0.2 : 0.35,
        maxTokens: body.deepReasoning ? 6144 : 4096,
      })) {
        if (chunk.reasoning) {
          capturedReasoningChars += chunk.reasoning.length;
          if (!announcedReasoningStage && rawGeneratedText.length === 0) {
            announcedReasoningStage = true;
            await writeRaw(
              formatSse('pipeline_stage', {
                stage: 'model_reasoning',
                detail: `กำลังสังเคราะห์ลำดับเหตุผลเชิงลึก (${providerConfig.provider}/${providerConfig.model})...`,
              }),
            );
          }
        }
        if (chunk.token) {
          // Buffer provider output. Do not publish unstandardized model text.
          rawGeneratedText += chunk.token;
        }
        if (chunk.totalTokens) {
          totalTokens = chunk.totalTokens;
        }
      }

      if (!totalTokens) {
        totalTokens = Math.max(
          1,
          Math.ceil((combinedUserText.length + rawGeneratedText.length + capturedReasoningChars) / 3.5),
        );
      }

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
      const standardized = standardizeModelResponse(rawGeneratedText);
      const finalGeneratedText = standardized.text;

      workerTrace.push(createWorkerTraceEntry({
        stage: 'epistemic_standardization',
        startedAtMs: activeStage.startedAtMs,
        endedAtMs: Date.now(),
        status: 'COMPLETED',
        output: {
          standard_id: UNIFIED_MODEL_STANDARD_ID,
          taxonomy_tags_count: standardized.detectedTags.length,
          tags_normalized: standardized.tagsNormalized,
          think_stripped: standardized.thinkStripped || capturedReasoningChars > 0,
        },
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
          detected_taxonomy_tags: standardized.detectedTags,
          tags_normalized: standardized.tagsNormalized,
          think_scratchpad_stripped: standardized.thinkStripped || capturedReasoningChars > 0,
          advisory_boundary: 'HUMAN_DECISION_AUTHORITY',
        },
        question,
        external_evidence: xResult.evidence,
        input_summary: {
          topic_preview: question.slice(0, 120) || 'Attachment Analysis',
          attachment_count: attachments.length,
          document_chunks_used: docChunks.length,
          memories_used: Math.min(memories.length, 12),
          x_evidence_enabled: xResult.enabled,
          x_evidence_count: xResult.evidence.length,
          x_evidence_error: xResult.error || null,
        },
        confidence: {
          calibrated_level: docChunks.length > 0 ? 'สูง' : 'ปานกลาง',
          global_score: docChunks.length > 0 ? 0.82 : 0.72,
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

      const auditDays = Number(c.env.AUDIT_LOG_RETENTION_DAYS) || plan.retentionDays || 365;
      const auditRecord = await appendAuditLog(c.env.DB, {
        userId: user.userId,
        executionId,
        traceId,
        model: providerConfig.canonicalModelTag,
        governanceStatus: 'VERIFIED',
        payload: pcaState,
        expiresAt: retentionExpiryIso(auditDays),
      });

      pcaState.integrity_hash = auditRecord.integrityHash;
      pcaState.prev_hash = auditRecord.prevHash;

      await Promise.all([
        incrementDailyUsage(c.env.DB, user.userId, attachmentCtx.hasPdf),
        completeAnalysisRequest(c.env.DB, analysisRequestId, user.userId),
        touchUserActivity(c.env.DB, user.userId),
      ]);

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
      await writeRaw(formatSse('error', { message, trace_contract_version: '1.0.0', trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS', trace: workerTrace })).catch(() => {});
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
  const history = Array.isArray(body.history) ? body.history : [];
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
    return c.json({
      compressedContext: {
        summary: fallback,
        turnCount: history.length,
        updatedAt: isoNow(),
        fallback: true,
        notice: err instanceof Error ? err.message : undefined,
      },
    });
  }
});

pcaStreamRoutes.post('/api/llm/test-connection', requireUserOrGuest, async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json<any>().catch(() => ({}));
  try {
    const config = resolveProviderConfig(c.env, {
      provider: body.provider,
      model: body.model,
      apiKey: body.apiKey,
      deepSeekApiKey: body.deepSeekApiKey,
      customBaseUrl: body.baseUrl || body.customBaseUrl,
      ollamaBaseUrl: body.ollamaBaseUrl,
    });

    const accountPolicy = await loadAccountPolicy(c.env.DB, user.userId);
    const normalizedProv = config.provider.toLowerCase();
    if (
      !accountPolicy.allowedProviders.includes(normalizedProv) &&
      !(normalizedProv === 'deepseek_vision' && accountPolicy.allowedProviders.includes('deepseek'))
    ) {
      return c.json({ success: false, ok: false, error: 'POLICY_PROVIDER_DENIED', message: 'POLICY_PROVIDER_DENIED' }, 403);
    }
    if (
      config.isCustomEndpoint &&
      normalizedProv !== 'custom' &&
      !accountPolicy.allowedProviders.includes('custom')
    ) {
      return c.json({ success: false, ok: false, error: 'POLICY_CUSTOM_ENDPOINT_DENIED', message: 'POLICY_CUSTOM_ENDPOINT_DENIED' }, 403);
    }

    const result = await callLlmOnce(
      config,
      [{ role: 'user', content: 'Reply with OK only.' }],
      { temperature: 0, maxTokens: 16 },
    );
    return c.json({
      success: true,
      ok: true,
      provider: config.provider,
      model: config.model,
      canonicalModelTag: config.canonicalModelTag,
      modelStandard: UNIFIED_MODEL_STANDARD_ID,
      preview: result.text.trim().slice(0, 80),
    });
  } catch (err) {
    return c.json(
      {
        success: false,
        ok: false,
        error: err instanceof Error ? err.message : 'Connection test failed',
      },
      400,
    );
  }
});

pcaStreamRoutes.get('/api/ollama/status', requireUserOrGuest, async (c) => {
  const target = (c.req.query('baseUrl') || c.env.OLLAMA_BASE_URL || '').trim();
  if (!target) {
    return c.json({ online: false, available: false, connected: false, models: [], error: 'OLLAMA_BASE_URL not configured' });
  }
  try {
    const parsed = new URL(target);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return c.json({ online: false, available: false, connected: false, models: [], error: 'Invalid URL protocol' }, 400);
    }
    const res = await fetch(`${target.replace(/\/+$/, '')}/api/tags`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return c.json({ online: false, available: false, connected: false, models: [], status: res.status });
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    return c.json({
      online: true,
      available: true,
      connected: true,
      models: (data.models || []).map((m) => m.name),
    });
  } catch (err) {
    return c.json({
      online: false,
      available: false,
      connected: false,
      models: [],
      error: err instanceof Error ? err.message : 'Ollama unreachable',
    });
  }
});
