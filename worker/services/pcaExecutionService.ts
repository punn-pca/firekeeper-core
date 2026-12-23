import { resolveAuditRetentionDays } from '../lib/auditRetention';
import { findUserById, failAnalysisRequest, isoNow, listUserMemories } from '../lib/db';
import { isConfiguredAdmin } from '../middleware/auth';
import { resolveProviderConfig, UNIFIED_MODEL_STANDARD_ID, type LlmMessage } from '../lib/llm';
import { preparePcaPublication } from './pcaPublicationService';
import { formatClaimCitationGuide } from '../lib/webClaimCitations';
import { searchXEvidence } from '../lib/xEvidence';
import { createWorkerTraceEntry } from '../lib/trace';
import { evaluatePcaAccountPolicy, evaluatePcaFeatureEntitlement, evaluatePcaTopicPolicy, loadPcaAccountPolicy } from './pcaPolicyService';
import { checkPcaDailyQuota, reservePcaAnalysisRequest } from './pcaQuotaReservationService';
import { executePcaModel } from './pcaModelExecutionService';
import { persistPcaAuditAndUsage } from './pcaAuditService';
import { buildPcaSystemPrompt } from './pcaPromptService';
import { retrieveRelevantDocumentChunks } from './pcaContextService';
import { classifySystemKnowledge, retrieveSystemKnowledge } from './pcaSystemKnowledgeService';
import type { WorkerEnv } from '../types';

export class PcaExecutionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 409 | 429 | 503,
    readonly code: string,
  ) {
    super(message);
    this.name = 'PcaExecutionError';
  }
}

export interface PcaExecutionPrincipal {
  userId: string;
  email: string;
  role: 'admin' | 'user';
  planId: string;
  isGuest: false;
}

export interface PcaExecutionResult {
  response: string;
  executionId: string;
  traceId: string;
  provider: string;
  model: string;
  modelStandard: string;
  pcaState: Record<string, unknown>;
  auditPersistenceStatus: 'PERSISTED';
  humanAgency: {
    approvalRequired: boolean;
    approvalStatus: 'PENDING_HUMAN_APPROVAL' | 'ADVISORY_ONLY';
    decisionAuthority: 'HUMAN_APPROVAL_REQUIRED' | 'NO_AUTONOMOUS_APPROVAL_GRANTED';
  };
}

export async function resolveWorkspaceExecutionPrincipal(
  env: WorkerEnv,
  ownerId: string,
): Promise<PcaExecutionPrincipal> {
  const row = await findUserById(env.DB, ownerId);
  if (!row || !row.id || !row.email) {
    throw new PcaExecutionError('Workspace owner is not a valid FIRE KEEPER account.', 503, 'WORKSPACE_OWNER_INVALID');
  }
  return {
    userId: row.id,
    email: row.email,
    role: isConfiguredAdmin(env, row.id, row.email, row.role) ? 'admin' : 'user',
    planId: row.plan_id || 'free',
    isGuest: false,
  };
}

export async function executePcaAnalysis(input: {
  env: WorkerEnv;
  principal: PcaExecutionPrincipal;
  question: string;
  analysisRequestId: string;
  source: 'gemini-enterprise-a2a' | 'web';
}): Promise<PcaExecutionResult> {
  const { env, principal, question, analysisRequestId } = input;
  const normalizedQuestion = question.trim().slice(0, 12_000);
  if (!normalizedQuestion) throw new PcaExecutionError('Question is required.', 400, 'QUESTION_REQUIRED');

  const providerConfig = resolveProviderConfig(env, {});
  let accountPolicy;
  try {
    accountPolicy = await loadPcaAccountPolicy(env.DB, principal.userId);
  } catch {
    throw new PcaExecutionError('Account policy could not be loaded.', 503, 'POLICY_STORAGE_UNAVAILABLE');
  }
  const policyDecision = evaluatePcaAccountPolicy({
    policy: accountPolicy,
    provider: providerConfig,
    question: normalizedQuestion,
  });
  if (policyDecision.allowed === false) {
    throw new PcaExecutionError(policyDecision.message, 403, policyDecision.error);
  }

  const entitlement = evaluatePcaFeatureEntitlement({
    user: principal,
    webSearch: false,
    usesByok: providerConfig.usesByok,
  });
  if (entitlement.allowed === false) {
    throw new PcaExecutionError(entitlement.message, 403, entitlement.error);
  }

  const quota = await checkPcaDailyQuota(env.DB, {
    userId: principal.userId,
    role: principal.role,
    planId: principal.planId,
    isGuest: false,
  }, providerConfig.usesByok);
  if (!quota.allowed) throw new PcaExecutionError(quota.message, 429, quota.error);

  const reservation = await reservePcaAnalysisRequest(env.DB, analysisRequestId, principal.userId, quota.dailyLimit);
  if (reservation === 'QUOTA_EXCEEDED') {
    throw new PcaExecutionError('Daily quota is fully reserved.', 429, 'DAILY_QUOTA_EXCEEDED');
  }
  if (reservation === 'DUPLICATE') {
    throw new PcaExecutionError('This analysis request has already been reserved or completed.', 409, 'DUPLICATE_ANALYSIS_REQUEST');
  }

  const executionId = `exec-${crypto.randomUUID().slice(0, 12)}`;
  const traceId = `trace-${crypto.randomUUID().slice(0, 12)}`;
  const startTimeIso = isoNow();
  const startMs = Date.now();
  const trace = [];
  let activeStage: 'context_hydration' | 'model_reasoning' | 'epistemic_standardization' | null = null;
  let activeStageStartedAt = 0;

  try {
    activeStage = 'context_hydration';
    activeStageStartedAt = Date.now();
    const knowledgeIntent = classifySystemKnowledge(normalizedQuestion);
    const systemKnowledge = retrieveSystemKnowledge(knowledgeIntent);
    const [memories, docs] = await Promise.all([
      listUserMemories(env.DB, principal.userId),
      retrieveRelevantDocumentChunks(env.DB, principal.userId, normalizedQuestion),
    ]);
    const memoriesText = memories.slice(0, 12).map((m) => JSON.stringify({layer: m.layer, content: m.content})).join('\n');
    const localDocsText = docs.map((d) => `Source (${d.docName}):\n${d.content}`).join('\n\n');
    if (evaluatePcaTopicPolicy(accountPolicy, [memoriesText, localDocsText, systemKnowledge.text]).allowed === false) {
      throw new PcaExecutionError('POLICY_TOPIC_RESTRICTED', 403, 'POLICY_TOPIC_RESTRICTED');
    }
    const xResult = knowledgeIntent.route === 'INTERNAL_ONLY'
      ? { enabled: false, evidence: [], error: undefined }
      : await searchXEvidence(env, normalizedQuestion);
    const retrievedSources = [...systemKnowledge.sources, ...xResult.evidence];
    const docsText = [
      systemKnowledge.text,
      localDocsText,
      xResult.evidence.length
        ? ['[External X Posts — UNVERIFIED; retrieval does not establish truth]', ...xResult.evidence.map((item) => `[UNVERIFIED] ${item.source} (${item.publishedAt || 'date unavailable'})\n${item.content}\nSource: ${item.sourceUrl}`)].join('\n\n')
        : xResult.error ? `[X search unavailable: ${xResult.error}; do not imply that X was searched successfully]` : '',
    ].filter(Boolean).join('\n\n');
    if (evaluatePcaTopicPolicy(accountPolicy, [docsText]).allowed === false) {
      throw new PcaExecutionError('POLICY_TOPIC_RESTRICTED', 403, 'POLICY_TOPIC_RESTRICTED');
    }
    trace.push(createWorkerTraceEntry({
      stage: 'context_hydration',
      startedAtMs: activeStageStartedAt,
      endedAtMs: Date.now(),
      status: 'COMPLETED',
      output: { memories_used: Math.min(memories.length, 12), document_chunks_used: docs.length, ...systemKnowledge.trace, x_evidence_count: xResult.evidence.length },
    }));

    const messages: LlmMessage[] = [
      { role: 'system', content: buildPcaSystemPrompt({
        tone: 'Formal Architect',
        reasoningProfile: 'Auto',
        memoriesText,
        docsText,
        provider: providerConfig.provider,
        model: providerConfig.model,
      }) + (retrievedSources.length ? '\n\n' + formatClaimCitationGuide(retrievedSources) : '') },
      { role: 'user', content: normalizedQuestion },
    ];

    activeStage = 'model_reasoning';
    activeStageStartedAt = Date.now();
    const model = await executePcaModel({
      providerConfig,
      messages,
      deepReasoning: false,
      fallbackInputCharacters: normalizedQuestion.length,
    });
    trace.push(createWorkerTraceEntry({
      stage: 'model_reasoning',
      startedAtMs: activeStageStartedAt,
      endedAtMs: Date.now(),
      status: 'COMPLETED',
      output: { provider: providerConfig.provider, model: providerConfig.model, generated_characters: model.rawText.length, reasoning_characters: model.reasoningCharacters, total_tokens: model.totalTokens },
    }));

    activeStage = 'epistemic_standardization';
    activeStageStartedAt = Date.now();
    if (evaluatePcaTopicPolicy(accountPolicy, [model.rawText]).allowed === false) {
      throw new PcaExecutionError('POLICY_TOPIC_RESTRICTED', 403, 'POLICY_TOPIC_RESTRICTED');
    }
    const publication = await preparePcaPublication({
      providerConfig, rawText: model.rawText, question: normalizedQuestion, reasoningCharacters: model.reasoningCharacters,
      modelTokens: model.totalTokens, sources: retrievedSources,
    });
    if (evaluatePcaTopicPolicy(accountPolicy, [publication.text]).allowed === false) {
      throw new PcaExecutionError('POLICY_TOPIC_RESTRICTED', 403, 'POLICY_TOPIC_RESTRICTED');
    }
    trace.push(createWorkerTraceEntry({
      stage: 'epistemic_standardization',
      startedAtMs: activeStageStartedAt,
      endedAtMs: Date.now(),
      status: 'COMPLETED',
      output: publication.traceOutput,
    }));
    activeStage = null;

    const endTimeIso = isoNow();
    const executionTimeMs = Date.now() - startMs;
    const approvalRequired = Boolean(accountPolicy.approvalRequired);
    const pcaState: Record<string, unknown> = {
      execution_id: executionId,
      trace_id: traceId,
      runtime: 'cloudflare-workers',
      source: input.source,
      start_time: startTimeIso,
      end_time: endTimeIso,
      execution_time_ms: executionTimeMs,
      trace_contract_version: '1.0.0',
      trace_scope: 'CLOUDFLARE_WORKER_EXECUTED_STEPS',
      trace_completeness: 'PARTIAL_RUNTIME_TRACE',
      trace,
      llm_model: providerConfig.canonicalModelTag,
      llm_provider: providerConfig.provider,
      provider: providerConfig.provider,
      question: normalizedQuestion,
      model_standard: {
        standard_id: UNIFIED_MODEL_STANDARD_ID,
        requested_provider: providerConfig.requestedProvider,
        executed_provider: providerConfig.provider,
        requested_model: providerConfig.requestedModel,
        executed_model: providerConfig.model,
        canonical_model_tag: providerConfig.canonicalModelTag,
        ...publication.taxonomyMetadata,
        advisory_boundary: 'HUMAN_DECISION_AUTHORITY',
      },
      external_evidence: xResult.evidence,
      ...publication.auditFields,
      input_summary: { topic_preview: normalizedQuestion.slice(0, 120), memories_used: Math.min(memories.length, 12), document_chunks_used: docs.length, x_evidence_count: xResult.evidence.length, x_evidence_enabled: xResult.enabled, x_evidence_error: xResult.error || null },
      executiveMetrics: { tokenUsage: { totalTokens: publication.totalTokens }, executionTimeMs },
      human_agency_audit: {
        approval_required: approvalRequired,
        approval_status: approvalRequired ? 'PENDING_HUMAN_APPROVAL' : 'ADVISORY_ONLY',
        status: 'BOUNDARY_APPLIED',
        decision_authority: approvalRequired ? 'HUMAN_APPROVAL_REQUIRED' : 'NO_AUTONOMOUS_APPROVAL_GRANTED',
        role: 'AI_ANALYTICAL_ADVISORY',
        coercion_free: true,
      },
    };
    const auditDays = resolveAuditRetentionDays(quota.plan, principal.isGuest, env.AUDIT_LOG_RETENTION_DAYS);
    const audit = await persistPcaAuditAndUsage({
      db: env.DB,
      userId: principal.userId,
      executionId,
      traceId,
      model: providerConfig.canonicalModelTag,
      payload: pcaState,
      auditRetentionDays: auditDays,
      analysisRequestId,
      hasPdf: false,
      governanceStatus: publication.governanceStatus,
    });
    pcaState.integrity_hash = audit.integrityHash;
    pcaState.prev_hash = audit.prevHash;

    return {
      response: publication.text,
      executionId,
      traceId,
      provider: providerConfig.provider,
      model: providerConfig.canonicalModelTag,
      modelStandard: UNIFIED_MODEL_STANDARD_ID,
      pcaState,
      auditPersistenceStatus: 'PERSISTED',
      humanAgency: {
        approvalRequired,
        approvalStatus: approvalRequired ? 'PENDING_HUMAN_APPROVAL' : 'ADVISORY_ONLY',
        decisionAuthority: approvalRequired ? 'HUMAN_APPROVAL_REQUIRED' : 'NO_AUTONOMOUS_APPROVAL_GRANTED',
      },
    };
  } catch (error) {
    if (activeStage) {
      trace.push(createWorkerTraceEntry({
        stage: activeStage,
        startedAtMs: activeStageStartedAt,
        endedAtMs: Date.now(),
        status: 'FAILED',
        output: { error: 'stage_execution_failed' },
      }));
    }
    await failAnalysisRequest(env.DB, analysisRequestId, principal.userId, error instanceof Error ? error.message : 'PCA_EXECUTION_FAILED').catch(() => {});
    throw error;
  }
}
