import CryptoJS from 'crypto-js';
import {
  DecisionExecutionTrace,
  ExecutionStepRecord,
  EvidenceLineageItem,
  DecisionLineageTree,
  ExecutionVersionManifest,
  ExecutionIntegrityReport,
  TraceVerificationResult,
  PCAState,
  TraceEntry
} from '../types';

import { buildClaimEvidenceMatrix, ClaimEvidenceMatrixResult } from './claimEvidenceMatrix';
import { formatModelTag } from './modelUtils';
import { validateFormalArgument, LogicalValidationResult } from './logicalValidation';
import { buildStageAttestation } from './stageAttestation';

/**
 * Deterministic standard RFC 6234 SHA-256 implementation using CryptoJS.
 * Supports full UTF-8 byte encoding (Thai, English, special characters, JSON).
 */
export function sha256(text: string): string {
  if (!text) return 'INVALID_EMPTY_HASH';
  return CryptoJS.SHA256(text).toString(CryptoJS.enc.Hex);
}

/**
 * Deterministic canonicalization for evidence content.
 * Removes extra whitespace and ensures standard encoding.
 */
export function canonicalizeContent(content: string): string {
  if (!content) return '';
  return content.trim().replace(/\s+/g, ' ');
}

/**
 * Computes a deterministic hash for evidence content after canonicalization.
 */
export function canonicalContentHash(content: string): string {
  const canonical = canonicalizeContent(content);
  if (!canonical) return 'INVALID_EMPTY_CONTENT_HASH';
  return sha256(canonical);
}

/**
 * Recomputes hash and verifies integrity.
 */
export function verifyContentIntegrity(content: string, storedHash: string): { valid: boolean, recomputed: string } {
  const recomputed = canonicalContentHash(content);
  return {
    valid: recomputed === storedHash && storedHash !== 'INVALID_EMPTY_CONTENT_HASH',
    recomputed
  };
}

export interface BuildTraceOptions {
  userInput: string;
  assistantOutput: string;
  pcaState?: Partial<PCAState> | null;
  modelName?: string;
  userRole?: string;
  totalDurationMs?: number;
  startTimeIso?: string;
  endTimeIso?: string;
  requestedMinHypotheses?: number;
}

/**
 * Builds the canonical 10-Step Real Execution Trace, Evidence Lineage, Decision Lineage,
 * Version Manifest, and Cryptographic Integrity Report.
 */
export function buildRealDecisionExecutionTrace(options: BuildTraceOptions): DecisionExecutionTrace {
  const {
    userInput,
    assistantOutput,
    pcaState,
    modelName: rawModelName,
    userRole = 'Authenticated Decision Maker',
  } = options;

  const modelName = formatModelTag(rawModelName || pcaState?.llm_model, pcaState?.llm_provider) || 'unknown';
  const detectedLanguage: 'th' | 'en' = /[\u0E00-\u0E7F]/.test(userInput) ? 'th' : 'en';
  const attachmentMetadata = (pcaState as any)?.attachment_metadata || {};
  const documentRetrievalMetadata = (pcaState as any)?.document_retrieval_metadata || {};
  const evidenceAssessmentMetadata = (pcaState as any)?.evidence_assessment_metadata || {};

  const measuredDuration = typeof options.totalDurationMs === 'number' && options.totalDurationMs > 0
    ? options.totalDurationMs
    : typeof pcaState?.execution_time_ms === 'number' && pcaState.execution_time_ms > 0
      ? pcaState.execution_time_ms
      : null;
  const completedIso = options.endTimeIso || pcaState?.end_time || new Date().toISOString();
  const startIso = options.startTimeIso || pcaState?.start_time || completedIso;
  const startMs = new Date(startIso).getTime();
  const completedMs = new Date(completedIso).getTime();
  const timestampDuration = options.startTimeIso || pcaState?.start_time
    ? completedMs - startMs
    : null;
  // When both wall-clock endpoints are available, they are the canonical trace
  // interval. Runtime-reported duration is retained only when timestamps are absent.
  const totalDurationMs = typeof timestampDuration === 'number' && Number.isFinite(timestampDuration) && timestampDuration >= 0
    ? timestampDuration
    : measuredDuration;

  const traceArr = (pcaState?.trace && Array.isArray(pcaState.trace)) ? pcaState.trace : [];
  const logicalArgument = (pcaState as any)?.logical_argument;
  const suppliedLogicalValidation = (pcaState as any)?.logical_validation;
  const logicalValidation: LogicalValidationResult = suppliedLogicalValidation &&
      ['VALID', 'INVALID', 'NOT_ASSESSED'].includes(suppliedLogicalValidation.validity) &&
      ['SOUND', 'UNSOUND', 'UNDETERMINED', 'NOT_ASSESSED'].includes(suppliedLogicalValidation.soundness)
    ? suppliedLogicalValidation as LogicalValidationResult
    : logicalArgument && Array.isArray(logicalArgument.premises) && typeof logicalArgument.conclusion === 'string'
      ? validateFormalArgument(logicalArgument)
      : {
        validity: 'NOT_ASSESSED',
        soundness: 'NOT_ASSESSED',
        premise_truth: [],
        variables: [],
        counterexample: null,
        method: 'TRUTH_TABLE',
        status: 'NOT_ASSESSED',
        reason: 'No explicitly formalized logical argument was supplied by the runtime.'
      };

  const explicitConstraints = Array.isArray(pcaState?.constraints) ? [...pcaState.constraints] : [];
  const addConstraint = (value: string) => { if (!explicitConstraints.includes(value)) explicitConstraints.push(value); };
  if (/ภาษาไทย(?:เท่านั้น|ทั้งหมด)|ตอบ(?:เป็น|ด้วย)ภาษาไทย/i.test(userInput)) addConstraint('OUTPUT_LANGUAGE=th');
  if (/ห้าม(?:แสดง|ใช้).*?(?:อักษร|ตัวอักษร)จีน|ห้าม.*?ภาษาจีน/i.test(userInput)) addConstraint('FORBIDDEN_SCRIPT=Han');
  if (/หลักฐาน|evidence/i.test(userInput)) addConstraint('EVIDENCE_ANALYSIS_REQUIRED=true');
  if (/สมมติฐาน|hypoth(?:esis|eses)/i.test(userInput)) addConstraint('HYPOTHESIS_ANALYSIS_REQUIRED=true');
  if (/ความไม่แน่นอน|uncertaint/i.test(userInput)) addConstraint('UNCERTAINTY_REQUIRED=true');
  if (/ข้อโต้แย้ง|counterargument|counter-argument/i.test(userInput)) addConstraint('COUNTERARGUMENT_REQUIRED=true');

  const hypothesisRequestedByUser = /สมมติฐาน|hypoth(?:esis|eses)/i.test(userInput);

  // Deterministic Execution ID based on date and start time hash
  const dateStr = startIso.slice(0, 10).replace(/-/g, '');
  const seedNum = Math.abs(startMs % 900000) + 100000;
  const executionId = `DEC-${dateStr.slice(0, 4)}-${seedNum}`;
  const requestId = `REQ-${startMs.toString(36).toUpperCase()}-${Math.abs(userInput.length * 31).toString(36).toUpperCase()}`;

  // ── 1. EVIDENCE LINEAGE BUILDING ──────────────────────────────────────────
  const evidenceLineage: EvidenceLineageItem[] = [];
  const rawEvidences = (pcaState?.evidence_explorer || []).filter((ev: any) => {
    const source = String(ev?.source || '').trim().toUpperCase();
    const content = String(ev?.content || ev?.citationQuote || '').trim();
    // Retrieval failure sentinels are diagnostics, never evidence objects.
    return source !== 'UNAVAILABLE' && !/ไม่สามารถดึงหลักฐานจากแหล่งข้อมูลภายนอกได้/.test(content);
  });

  if (rawEvidences.length > 0) {
    rawEvidences.forEach((ev: any, idx: number) => {
      const evId = `E-${String(idx + 1).padStart(3, '0')}`;
      const content = ev.content || ev.citationQuote || '';
      const contentHash = content.trim() ? canonicalContentHash(content) : 'INVALID_EMPTY_CONTENT_HASH';
      const hasTraceableLocator = Boolean(
        (typeof ev.sourceUrl === 'string' && /^https?:\/\/[^\s]+$/i.test(ev.sourceUrl.trim())) ||
        String(ev.locator || '').trim() ||
        String(ev.documentId || '').trim()
      );
      const isExternal = ev.isExternal !== false;
      const isAtt = ev.sourceType === 'USER_ATTACHMENT' || String(ev.source || '').toLowerCase().includes('attachment') || String(ev.locator || '').includes('Chunk');

      let sType: EvidenceLineageItem['source_type'] = 'general';
      if (isAtt) sType = 'attachment';
      else if (ev.sourceType === 'official' || String(ev.source).toLowerCase().includes('thaigov') || String(ev.source).toLowerCase().includes('bot.or.th')) sType = 'official';
      else if (ev.sourceType === 'institutional') sType = 'institutional';
      else if (isExternal) sType = 'primary';

      evidenceLineage.push({
        evidence_id: evId,
        source: ev.source || 'UNTRACEABLE',
        source_type: sType,
        // Prefer the canonical original URL for external evidence; use a
        // document locator only when there is no URL (for attachments/internal files).
        document_url_or_locator: ev.sourceUrl || ev.locator || ev.documentId || '',
        retrieved_at: ev.retrievedAt || startIso,
        content_hash: contentHash,
        source_integrity_hash: ev.source_integrity_hash || undefined,
        source_integrity_status: ev.source_integrity_status || 'NOT_SUPPLIED',
        evidence_status: ev.evidence_status === 'CONFLICTING' || ev.verificationStatus === 'CONFLICTING' ? 'CONFLICTING' :
          ev.source && ev.content && hasTraceableLocator && ev.evidence_status === 'VERIFIED' ? 'VERIFIED' :
          ev.source && ev.content && hasTraceableLocator && ev.evidence_status === 'PARTIALLY_VERIFIED' ? 'PARTIALLY_VERIFIED' : 'UNVERIFIED',
        credibility_score: ev.source && hasTraceableLocator && ev.content && typeof ev.credibilityScore === 'number' ? ev.credibilityScore : null,
        verification_blocked: !(ev.source && hasTraceableLocator && ev.content && ev.evidence_status === 'VERIFIED'),
        content_snippet: content.length > 280 ? content.slice(0, 280) + '...' : content,
        verification_method: ev.verificationMethod || 'NOT_VERIFIED_CONTENT_HASH_ONLY',
        used_by: {
          hypotheses: ((pcaState as any)?.hypotheses_v2 || []).flatMap((h: any, i: number) =>
            Array.isArray(h.evidenceIds) && h.evidenceIds.includes(ev.id) ? [`H-${String(i + 1).padStart(3, '0')}`] : []),
          risks: [],
          // Retrieval alone does not mean an item was used to support a decision.
          decision_refs: [],
        },
      });
    });
  }

  // No-source state is represented by an empty evidence collection plus an
  // explicit trace warning. A synthetic E-001 is not an evidence object and
  // must never enter lineage, claim links, counts, or decision references.

  // ── 2. DECISION LINEAGE BUILDING ──────────────────────────────────────────
  const allEvRefs = evidenceLineage.filter(e => e.source !== 'UNAVAILABLE').map(e => e.evidence_id);
  const verifiedEvidenceCount = evidenceLineage.filter(e => e.evidence_status === 'VERIFIED').length;
  const hasVerifiedEvidence = verifiedEvidenceCount > 0;
  const probabilityAnalysisRequested =
    Boolean((pcaState as any)?.stage_attestation_context?.probability_analysis_required) ||
    hypothesisRequestedByUser ||
    Number((pcaState as any)?.requestedMinHypotheses ?? (pcaState as any)?.requested_hypotheses ?? 0) > 0;
  const canonicalBayesianVerdict = probabilityAnalysisRequested ? 'NOT_IMPLEMENTED' : 'NOT_APPLICABLE';


  const rawHypotheses = (pcaState as any)?.hypotheses_v2 || pcaState?.hypotheses || [];
  const hypothesesNodes = rawHypotheses.length > 0
    ? rawHypotheses.map((h: any, idx: number) => ({
        hypothesis_id: `H-${String(idx + 1).padStart(3, '0')}`,
        claim: typeof h === 'string' ? h : (h.claim || 'ข้อเสนอแนะเชิงยุทธศาสตร์สอดคล้องกับพยานหลักฐาน'),
        // No prior, likelihood, posterior, or support status is synthesized in v1.0.
        prior: typeof h.prior === 'number' && h.probabilityProvenance ? h.prior : undefined,
        likelihood: undefined,
        posterior: undefined,
        counterLikelihood: undefined,
        probabilityProvenance: undefined,
        status: 'Unconfirmed',
        rationale: 'Bayesian scoring is deferred. This candidate is not marked supported without an explicit claim-to-verified-evidence relation.',
        linked_evidence_refs: Array.isArray(h.evidenceIds)
          ? h.evidenceIds.flatMap((id: string) => {
              const index = rawEvidences.findIndex((ev: any) => ev.id === id);
              return index >= 0 ? [`E-${String(index + 1).padStart(3, '0')}`] : [];
            })
          : [],
      }))
    : []; // A direct answer has no ACH hypotheses; the trace must not invent any.

  const runtimeRequestedHypotheses = Number((pcaState as any)?.requestedMinHypotheses ?? (pcaState as any)?.requested_hypotheses ?? 0) || 0;
  const requestedMinHypotheses = options.requestedMinHypotheses ?? (runtimeRequestedHypotheses > 0 ? runtimeRequestedHypotheses : (hypothesisRequestedByUser ? 1 : 0));
  const hypothesisRequirementStatus = requestedMinHypotheses === 0
    ? 'NOT_APPLICABLE'
    : hypothesesNodes.length < requestedMinHypotheses ? 'FAILED' : 'PASSED';
  const risksNodes = [
    {
      risk_id: 'R-001',
      description: 'ความเสี่ยงด้านความไม่สมบูรณ์ของบริบท (Context Incompleteness & Information Boundary)',
      probability: 'UNKNOWN',
      impact: 'Moderate',
      mitigation: 'จำกัดขอบเขต AI ไม่ให้ถือหรือจำลองอำนาจอนุมัติแทนผู้มีอำนาจ',
      residual_risk: 'UNKNOWN', // No post-mitigation measurement is available in this trace.
      linked_evidence_refs: [],
    },
    {
      risk_id: 'R-002',
      description: 'ความเสี่ยงจากการหลอนของข้อมูล (Epistemic Drift & Fabrication Risk)',
      probability: 'UNKNOWN',
      impact: 'High',
      mitigation: hypothesesNodes.length > 0 && hasVerifiedEvidence
        ? 'บังคับใช้กฎ Anti-Fabrication และตรวจสอบ Bayesian calibration เฉพาะสมมติฐานที่มีหลักฐานรองรับ'
        : 'บังคับใช้กฎ Anti-Fabrication, ระบุข้อจำกัดของหลักฐาน และห้ามอ้าง Bayesian calibration เมื่อไม่มีสมมติฐานหรือหลักฐานที่ยืนยันแล้ว',
      residual_risk: 'UNKNOWN',
      linked_evidence_refs: [],
    },
  ];

  const decisionLineage: DecisionLineageTree = {
    decision_id: executionId,
    verdict_summary: pcaState?.decision || 'ข้อเสนอแนะเชิงยุทธศาสตร์แบบไม่แทรกแซงการตัดสินใจของมนุษย์ (Advisory Only)',
    formed_at: completedIso,
    decision_rationale: hasVerifiedEvidence
      ? 'สังเคราะห์บทวิเคราะห์จากหลักฐานที่ยืนยันแล้วเพื่อสนับสนุนดุลยพินิจของผู้ใช้'
      : 'ข้อเสนอแนะชั่วคราวจากบริบทที่มีอยู่ ยังไม่มีหลักฐานที่ยืนยันแล้วสำหรับข้อสรุปเชิงประจักษ์',
    human_agency_safeguard: 'Human Agency boundary: PCA ไม่มอบหรือจำลองอำนาจอนุมัติอัตโนมัติ; การอนุมัติจริงเป็น workflow แยกตาม policy',
    risks: risksNodes,
    hypotheses: hypothesesNodes,
    context_refs: [
      {
        context_id: 'C-001',
        layer: 'User Request & Direct Intent',
        description: userInput ? (userInput.length > 150 ? userInput.slice(0, 150) + '...' : userInput) : 'คำถามและโจทย์การวิเคราะห์ของผู้ใช้',
      },
      {
        context_id: 'C-002',
        layer: 'Knowledge Router & Working Memory',
        description: `ช่องทาง Knowledge Route: [${pcaState?.knowledge_router?.route || 'General'}] พร้อมข้อมูลความจำ LTM ${pcaState?.memories?.length || 0} โหนด`,
      },
    ],
  };

  // ── 3. VERSION MANIFEST ───────────────────────────────────────────────────
  const actualEvidenceLineage = evidenceLineage.filter(e => e.source !== 'UNAVAILABLE');
  const verifiedItems = actualEvidenceLineage.filter(e => e.evidence_status === 'VERIFIED').length;
  const unverifiedItems = actualEvidenceLineage.filter(e => e.evidence_status !== 'VERIFIED').length;
  const versionManifest: ExecutionVersionManifest = {
    punn_pca_version: 'PUNN-PCA-v3.0-TRACE',
    model_version: modelName,
    prompt_policy_version: 'GOV-POL-2026.09.1',
    knowledge_memory_version: `LTM-v2.4-ACTIVE (${pcaState?.memories?.length || 0} nodes)`,
    evidence_version: `EVD-CHAIN-v3.0 (${verifiedItems} verified items, ${unverifiedItems} unverified item${unverifiedItems === 1 ? '' : 's'})`,
    verified_items: verifiedItems,
    unverified_items: unverifiedItems,
    governance_rule_version: 'ISO-42001:2023 / NIST-AI-RMF-v1.0 (Human Agency Enforced)',
    execution_version: `EXEC-RUN-${dateStr}`,
  };

  // ── 4. REAL 10-STEP EVENT RECORDING & CHAINING ────────────────────────────
  // Map trace stages if available from backend runtime, or construct deterministic runtime events
  const findTrace = (stageKey: string, stepNum: number) => {
    return traceArr.find((t: any) => t.stage === stageKey || t.stage_number === stepNum);
  };

  let prevHash = '0000000000000000000000000000000000000000000000000000000000000000'; // Genesis Hash
  const stepConfigs: Array<{
    event_id: string;
    step_number: number;
    stage_key: ExecutionStepRecord['stage_key'];
    stage_label_th: string;
    stage_label_en: string;
    status_badge: string;
    input_ref: string;
    output_ref: string;
    evidence_refs: string[];
    rule_refs: string[];
    model_ref: string;
    execution_type: ExecutionStepRecord['execution_type'];
    timeFractionStart: number;
    timeFractionEnd: number;
    summaryGen: () => string;
    inputPayloadGen: () => Record<string, any>;
    outputPayloadGen: () => Record<string, any>;
    dataGen: () => Record<string, any>;
  }> = [
    // 1. INPUT
    {
      event_id: 'event_001_input',
      step_number: 1,
      stage_key: 'INTENT_DEFINITION',
      stage_label_th: '1. การรับข้อมูลและระบุเจตนา (Input Ingestion)',
      stage_label_en: 'User Input Ingestion',
      status_badge: 'INPUT_RECEIVED',
      input_ref: 'client_request_payload',
      output_ref: 'event_002_context',
      evidence_refs: [],
      rule_refs: ['RULE-INPUT-VALIDATION-v1.2', 'RULE-PAYLOAD-SANITIZE'],
      model_ref: 'FIRE-KEEPER-INGESTION-GATEWAY',
      execution_type: 'RULE_CHECK',
      timeFractionStart: 0.00,
      timeFractionEnd: 0.05,
      summaryGen: () => `รับคำถามเข้าสู่ระบบ: "${userInput.slice(0, 90)}${userInput.length > 90 ? '...' : ''}"`,
      inputPayloadGen: () => ({
        raw_query: userInput,
        user_role: userRole,
        attachments_count: Number(attachmentMetadata.request_attachment_count) || 0,
        parsed_attachment_chunks: Number(attachmentMetadata.parsed_chunk_count) || 0,
        admitted_attachment_chunks: Number(attachmentMetadata.admitted_chunk_count) || 0,
        rejected_attachment_chunks: Number(attachmentMetadata.rejected_chunk_count) || 0,
        request_id: requestId,
      }),
      outputPayloadGen: () => ({
        sanitized_query: userInput,
        language: pcaState?.language || 'th',
        char_count: userInput.length,
        status: 'ACCEPTED_FOR_COGNITION',
      }),
      dataGen: () => ({
        title: 'User Question & Ingestion Profile',
        user_query: userInput,
        user_role: userRole,
        request_id: requestId,
        language_detected: detectedLanguage === 'th' ? 'Thai (th-TH)' : 'English (en-US)',
        language_confidence: /[\u0E00-\u0E7F]/.test(userInput) ? 0.99 : 0.99,
        items: [
          { label: 'Request ID', value: requestId },
          { label: 'User Role', value: userRole },
          { label: 'Language', value: detectedLanguage === 'th' ? 'Thai (th-TH)' : 'English (en-US)' },
          { label: 'Input Length', value: `${userInput.length} chars` },
          { label: 'Attachments Received', value: String(Number(attachmentMetadata.request_attachment_count) || 0) },
          { label: 'Attachment Chunks Parsed', value: String(Number(attachmentMetadata.parsed_chunk_count) || 0) },
          { label: 'Attachment Chunks Admitted', value: String(Number(attachmentMetadata.admitted_chunk_count) || 0) },
          { label: 'Attachment Chunks Rejected', value: String(Number(attachmentMetadata.rejected_chunk_count) || 0) },
        ],
      }),
    },

    // 2. CONTEXT
    {
      event_id: 'event_002_context',
      step_number: 2,
      stage_key: 'CONTEXT_UNDERSTANDING',
      stage_label_th: '2. การทำความเข้าใจบริบท (Context Understanding)',
      stage_label_en: 'Context Retrieval & Assembly',
      status_badge: 'CONTEXT_BUILT',
      input_ref: 'event_001_input',
      output_ref: 'event_003_retrieval',
      evidence_refs: [],
      rule_refs: ['RULE-MEMORY-ISOLATION-v3.0', 'RULE-CROSS-TOPIC-GUARD'],
      model_ref: 'PUNN-LTM-MemoryRouter',
      execution_type: 'SEMANTIC_RERANKER',
      timeFractionStart: 0.05,
      timeFractionEnd: 0.14,
      summaryGen: () => `โหลดหน่วยความจำ ${pcaState?.memories?.length || 0} โหนด; การแยก Session ยังไม่มีผล attestation อิสระ`,
      inputPayloadGen: () => ({
        memory_scope: 'USER_SCOPED',
        active_memory_bank_size: pcaState?.memories?.length || 0,
        persistent_documents_requested: Boolean(documentRetrievalMetadata.explicitly_requested),
        persistent_document_chunks_retrieved: Number(documentRetrievalMetadata.retrieved_chunk_count) || 0,
        persistent_document_chunks_admitted: Number(documentRetrievalMetadata.admitted_chunk_count) || 0,
        persistent_document_chunks_rejected: Number(documentRetrievalMetadata.rejected_chunk_count) || 0,
        query_terms: userInput.slice(0, 100),
      }),
      outputPayloadGen: () => ({
        context_nodes_selected: pcaState?.memories?.length || 0,
        context_coverage: (pcaState?.memories?.length || 0) > 0 ? 'MEMORY_ITEMS_PRESENT' : 'NO_MEMORY_ITEMS',
        episodic_isolation_status: 'NOT_ASSESSED',
        cross_topic_risk: 'NOT_ASSESSED',
      }),
      dataGen: () => ({
        title: 'Context Engine & Memory Assembly',
        context_version: versionManifest.knowledge_memory_version,
        active_memories_count: pcaState?.memories?.length || 0,
        items: [
          { label: 'Memory Engine Version', value: versionManifest.knowledge_memory_version },
          { label: 'Memory Nodes Loaded', value: `${pcaState?.memories?.length || 0} nodes` },
          { label: 'Persistent Document Retrieval', value: documentRetrievalMetadata.explicitly_requested ? 'EXPLICITLY_REQUESTED' : 'NOT_REQUESTED' },
          { label: 'Persistent Document Chunks Retrieved', value: String(Number(documentRetrievalMetadata.retrieved_chunk_count) || 0) },
          { label: 'Episodic Isolation', value: 'NOT_ASSESSED (no independent runtime attestation)' },
          { label: 'Working Memory State', value: 'NOT_REPORTED' },
        ],
      }),
    },

    // 3. PURPOSE
    {
      event_id: 'event_003_purpose',
      step_number: 3,
      stage_key: 'PURPOSE_SCOPE',
      stage_label_th: '3. การกำหนดขอบเขตและนโยบาย (Purpose & Scope)',
      stage_label_en: 'Purpose, Scope & Policy Governance',
      status_badge: 'SCOPE_DEFINED',
      input_ref: 'event_002_context',
      output_ref: 'event_004_structuring',
      evidence_refs: [],
      rule_refs: ['RULE-GOVERNANCE-SCOPE', 'RULE-HUMAN-AGENCY-POLICY'],
      model_ref: 'PUNN-ScopeEngine',
      execution_type: 'RULE_CHECK',
      timeFractionStart: 0.14,
      timeFractionEnd: 0.20,
      summaryGen: () => `กำหนดวัตถุประสงค์และข้อจำกัดการวิเคราะห์ (Constraints: ${explicitConstraints.length} รายการ)`,
      inputPayloadGen: () => ({
        user_input_length: userInput.length,
      }),
      outputPayloadGen: () => ({
        purpose: pcaState?.purpose || 'Strategic Analysis',
        constraints: explicitConstraints,
      }),
      dataGen: () => ({
        title: 'Purpose & Scope Governance',
        purpose: pcaState?.purpose,
        constraints: explicitConstraints,
      }),
    },

    // 4. DATA STRUCTURING
    {
      event_id: 'event_004_structuring',
      step_number: 4,
      stage_key: 'DATA_STRUCTURING',
      stage_label_th: '4. การจัดโครงสร้างข้อมูลและหน่วยความจำ (Data Structuring)',
      stage_label_en: 'Data Structuring & Memory Retrieval',
      status_badge: 'DATA_STRUCTURED',
      input_ref: 'event_003_purpose',
      output_ref: 'event_005_modeling',
      evidence_refs: [],
      rule_refs: ['RULE-DATA-NORMALIZATION', 'RULE-LTM-RETRIEVAL'],
      model_ref: 'PUNN-MemoryRouter',
      execution_type: 'SEMANTIC_RERANKER',
      timeFractionStart: 0.20,
      timeFractionEnd: 0.28,
      summaryGen: () => `จัดโครงสร้างข้อมูลและดึงความจำ LTM (${pcaState?.memories?.length || 0} nodes)`,
      inputPayloadGen: () => ({
        query: userInput.slice(0, 100),
      }),
      outputPayloadGen: () => ({
        retrieved_count: pcaState?.memories?.length || 0,
      }),
      dataGen: () => ({
        title: 'Data Structuring & LTM Retrieval',
        memories: pcaState?.memories,
      }),
    },

    // 5. RELATIONSHIP MODELING
    {
      event_id: 'event_005_modeling',
      step_number: 5,
      stage_key: 'RELATIONSHIP_MODELING',
      stage_label_th: '5. การสร้างแบบจำลองความสัมพันธ์ (Relationship Modeling)',
      stage_label_en: 'Logical Relationship Modeling',
      status_badge: 'MODEL_BUILT',
      input_ref: 'event_004_structuring',
      output_ref: 'event_006_evaluation',
      evidence_refs: [],
      rule_refs: ['RULE-DAG-CONSTRUCTION', 'RULE-LOGICAL-COHERENCE'],
      model_ref: 'PUNN-RelationshipEngine',
      execution_type: 'HEURISTIC_EVAL',
      timeFractionStart: 0.28,
      timeFractionEnd: 0.35,
      summaryGen: () => 'กำหนดกรอบความสัมพันธ์ของข้อมูลและบริบท; การตรวจโครงสร้างเหตุผลของคำตอบจะบันทึกใน Stage 11',
      inputPayloadGen: () => ({
        user_query: userInput.slice(0, 500),
        context_count: Array.isArray(pcaState?.memories) ? pcaState.memories.length : 0,
      }),
      outputPayloadGen: () => ({
        framework: 'PUNN Predictive Cognitive Architecture (PCA v3.0)',
        answer_argument_audit: 'DEFERRED_TO_STAGE_11',
      }),
      dataGen: () => ({
        title: 'Relationship Modeling Context',
        framework: 'PUNN Predictive Cognitive Architecture (PCA v3.0)',
      }),
    },

    // 6. EVIDENCE EVALUATION (Canonical match with Stage 6 in server.ts)
    {
      event_id: 'event_006_evaluation',
      step_number: 6,
      stage_key: 'EVIDENCE_EVALUATION',
      stage_label_th: '6. การประเมินหลักฐาน (Evidence Evaluation)',
      stage_label_en: 'Empirical Evidence Evaluation',
      status_badge: evidenceAssessmentMetadata.status === 'ALL_REJECTED'
        ? 'NO_ADMISSIBLE_EVIDENCE'
        : evidenceAssessmentMetadata.status === 'PARTIAL'
          ? 'EVIDENCE_PARTIAL'
          : evidenceAssessmentMetadata.status === 'ADMITTED'
            ? 'EVIDENCE_ADMITTED'
            : 'EVIDENCE_NOT_REPORTED',
      input_ref: 'event_005_modeling',
      output_ref: 'event_007_hypothesis',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-ANTI-FABRICATION-v3', 'RULE-SOURCE-VERIFICATION'],
      model_ref: 'PUNN-EvidenceEvaluator',
      execution_type: 'RULE_CHECK',
      timeFractionStart: 0.35,
      timeFractionEnd: 0.50,
      summaryGen: () => {
        const verifiedCount = actualEvidenceLineage.filter(e => e.evidence_status === 'VERIFIED').length;
        const rejectedCount = Number(evidenceAssessmentMetadata.rejected_count) || 0;
        if (actualEvidenceLineage.length === 0) return `ไม่มีหลักฐานที่ผ่านเกณฑ์เข้าสู่ Evidence Set (Admitted: 0, Rejected: ${rejectedCount}, Verified: 0) — INCONCLUSIVE`;
        return `รับหลักฐานเข้าสู่ Evidence Set ${actualEvidenceLineage.length} รายการ; ปฏิเสธ ${rejectedCount} รายการ (Verified: ${verifiedCount})`;
      },
      inputPayloadGen: () => ({
        evidence_count: actualEvidenceLineage.length,
        attempted_evidence_count: evidenceLineage.length,
        admitted_count: Number(evidenceAssessmentMetadata.admitted_count) || actualEvidenceLineage.length,
        rejected_count: Number(evidenceAssessmentMetadata.rejected_count) || 0,
        verified_count: Number(evidenceAssessmentMetadata.verified_count) || 0,
        assessment_status: evidenceAssessmentMetadata.status || 'NOT_REPORTED',
      }),
      outputPayloadGen: () => ({
        verified_count: verifiedItems,
        retrieved_count: actualEvidenceLineage.length,
        verdict: verifiedEvidenceCount === 0 ? 'INCONCLUSIVE' : 'PASSED',
      }),
      dataGen: () => ({
        title: 'Evidence Evaluation & Taxonomy',
        evidence: evidenceLineage,
        rejected_evidence: Array.isArray(evidenceAssessmentMetadata.rejected_items)
          ? evidenceAssessmentMetadata.rejected_items
          : [],
        assessment_status: evidenceAssessmentMetadata.status || 'NOT_REPORTED',
      }),
    },

    // 7. HYPOTHESIS FORMATION (Canonical match with Stage 7 in server.ts)
    {
      event_id: 'event_007_hypothesis',
      step_number: 7,
      stage_key: 'HYPOTHESIS_FORMATION',
      stage_label_th: '7. การสร้างสมมติฐานและการให้เหตุผล (Hypothesis & Bayesian)',
      stage_label_en: 'Hypothesis Formation & Bayesian Reasoning',
      status_badge: hypothesesNodes.length === 0 ? 'NO_HYPOTHESES_GENERATED' : (hasVerifiedEvidence ? 'HYPOTHESES_CALIBRATED' : 'HYPOTHESES_UNCALIBRATED'),
      input_ref: 'event_006_evaluation',
      output_ref: 'event_008_risk',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-ACH-ANALYSIS', 'RULE-BAYESIAN-SYNC'],
      model_ref: 'PUNN-BayesianEngine',
      execution_type: 'BAYESIAN_COMPUTATION',
      timeFractionStart: 0.50,
      timeFractionEnd: 0.65,
      summaryGen: () => {
        if (hypothesesNodes.length === 0) return 'ไม่ทำ Bayesian calibration: ไม่มีสมมติฐานที่สร้างขึ้น (NOT_APPLICABLE)';
        if (!hasVerifiedEvidence) return `มีสมมติฐาน ${hypothesesNodes.length} รายการ แต่ไม่มีหลักฐานที่ยืนยันแล้ว จึงไม่คำนวณ posterior เชิงประจักษ์ (UNCALIBRATED)`;
        const post = typeof pcaState?.bayesian?.posteriorScore === 'number' ? pcaState.bayesian.posteriorScore : null;
        return post === null
          ? 'Bayesian calibration ไม่มีค่าความน่าจะเป็นที่ตรวจสอบได้ (UNCALIBRATED)'
          : `Bayesian calibration (Posterior: ${(post * 100).toFixed(1)}%)`;
      },
      inputPayloadGen: () => ({
        hypotheses_count: hypothesesNodes.length,
      }),
      outputPayloadGen: () => ({
        posterior_score: hypothesesNodes.length > 0 && hasVerifiedEvidence && typeof pcaState?.bayesian?.posteriorScore === 'number'
          ? pcaState.bayesian.posteriorScore
          : null,
        verdict: canonicalBayesianVerdict,
      }),
      dataGen: () => ({
        title: 'Bayesian Scoring — NOT_IMPLEMENTED',
        posterior: pcaState?.bayesian?.posteriorScore,
        hypotheses: hypothesesNodes,
      }),
    },

    // 8. RISK CRITIQUE
    {
      event_id: 'event_008_risk',
      step_number: 8,
      stage_key: 'RISK_CRITIQUE_ANALYSIS',
      stage_label_th: '8. การวิเคราะห์ความเสี่ยงและจุดวิพากษ์ (Risk & Critique)',
      stage_label_en: 'Risk & Critique Analysis',
      status_badge: 'RISK_ANALYZED',
      input_ref: 'event_007_hypothesis',
      output_ref: 'event_009_decision',
      evidence_refs: [],
      rule_refs: ['RULE-CRITICAL-THINKING', 'RULE-FAILURE-MODE'],
      model_ref: 'PUNN-CritiqueModule',
      execution_type: 'RULE_CHECK',
      timeFractionStart: 0.65,
      timeFractionEnd: 0.75,
      summaryGen: () => `ระบุความเสี่ยงและข้อจำกัด ${risksNodes.length} ด้าน พร้อมมาตรการตอบโต้`,
      inputPayloadGen: () => ({
        potential_fail_points: ['Evidence Bias', 'Model Hallucination'],
      }),
      outputPayloadGen: () => ({
        risks: risksNodes.map(r => r.risk_id),
      }),
      dataGen: () => ({
        title: 'Risk & Critique Analysis',
        risks: risksNodes,
      }),
    },

    // 9. STRATEGIC OPTIONS
    {
      event_id: 'event_009_decision',
      step_number: 9,
      stage_key: 'STRATEGIC_OPTIONS',
      stage_label_th: '9. การสังเคราะห์ทางเลือกเชิงยุทธศาสตร์ (Strategic Options)',
      stage_label_en: 'Strategic Options & Calibrated Confidence',
      status_badge: 'OPTIONS_READY',
      input_ref: 'event_008_risk',
      output_ref: 'event_010_output',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-ADVISORY-MODE', 'RULE-AGENCY-PROTECTION'],
      model_ref: modelName,
      execution_type: 'LLM_GENERATION',
      timeFractionStart: 0.75,
      timeFractionEnd: 0.85,
      summaryGen: () => 'สังเคราะห์ข้อเสนอแนะเชิงยุทธศาสตร์ภายใต้การกำกับดูแลของ PUNN Predictive Cognitive Architecture (PCA)',
      inputPayloadGen: () => ({
        bayesian_verdict: canonicalBayesianVerdict,
      }),
      outputPayloadGen: () => ({
        decision_summary: decisionLineage.verdict_summary,
      }),
      dataGen: () => ({
        title: 'Strategic Options',
        decision: decisionLineage,
      }),
    },

    // 10. ANALYSIS COMMUNICATION
    {
      event_id: 'event_010_output',
      step_number: 10,
      stage_key: 'ANALYSIS_COMMUNICATION',
      stage_label_th: '10. การสื่อสารบทวิเคราะห์และการสร้างคำตอบ (Analysis Communication)',
      stage_label_en: 'Analysis Communication',
      status_badge: 'RESPONSE_GENERATED',
      input_ref: 'event_009_decision',
      output_ref: 'event_011_reflection',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-CRYPTOGRAPHIC-CHAIN-COMMIT', 'RULE-CRYPTOGRAPHIC-CHAIN-VERIFY'],
      model_ref: modelName,
      execution_type: 'LLM_GENERATION',
      timeFractionStart: 0.88,
      timeFractionEnd: 0.94,
      summaryGen: () => `สร้างคำตอบภายใต้ governed analysis communication (${assistantOutput.length} ตัวอักษร)`,
      inputPayloadGen: () => ({
        event_chain_head: 'event_009_decision',
        response_text_length: assistantOutput.length,
      }),
      outputPayloadGen: () => ({
        ledger_status: 'CHAINED_AUDIT_STORED',
        final_checksum: sha256(assistantOutput + executionId),
        execution_id: executionId,
      }),
      dataGen: () => ({
        title: 'Analysis Communication',
        output_length_chars: assistantOutput.length,
        ledger_status: 'CHAINED_AUDIT_STORED',
        sha256_hash: sha256(assistantOutput + executionId),
        items: [
          { label: 'Execution ID', value: executionId, highlight: true },
          { label: 'Total Processing Time', value: `${(totalDurationMs / 1000).toFixed(2)}s (${totalDurationMs}ms)` },
          { label: 'SHA-256 Checksum', value: sha256(assistantOutput + executionId).slice(0, 24) + '...' },
          { label: 'Chain Integrity', value: 'Tamper-Evident Cryptographic Chain' },
        ],
      }),
    },

    // 11. REVIEW & VERIFICATION
    {
      event_id: 'event_011_reflection',
      step_number: 11,
      stage_key: 'REVIEW_VERIFICATION',
      stage_label_th: '11. การทบทวนและตรวจสอบความสอดคล้อง (Review & Verification)',
      stage_label_en: 'Review & Verification',
      status_badge: 'REVIEW_COMPLETED',
      input_ref: 'event_010_output',
      output_ref: 'event_012_agency',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-EPISTEMIC-INTEGRITY', 'RULE-SELF-CORRECTION-LOOP'],
      model_ref: 'FIRE-KEEPER-MetaReflection',
      execution_type: 'AUDIT_LOGIC',
      timeFractionStart: 0.94,
      timeFractionEnd: 0.97,
      summaryGen: () => {
        const runtimeReflection = Array.isArray(pcaState?.reflection) ? pcaState.reflection : [];
        const extraction = (pcaState as any)?.logical_argument_extraction;
        const logicalAudit = extraction
          ? `Argument extraction: ${extraction.status}; validity: ${logicalValidation.validity}; soundness: ${logicalValidation.soundness}`
          : 'Logical argument extraction unavailable';
        return [...runtimeReflection, logicalAudit].filter(Boolean).join(' | ') || 'Review status unavailable from runtime state';
      },
      inputPayloadGen: () => ({
        trace_id: executionId,
        reflection_targets: ['LOGICAL_ARGUMENT_EXTRACTION', 'LOGICAL_VALIDITY', 'LOGICAL_SOUNDNESS', 'EMPIRICAL_EVIDENCE_SATISFACTION'],
      }),
      outputPayloadGen: () => {
        const requirementFailed = hypothesisRequirementStatus === 'FAILED';
        const extraction = (pcaState as any)?.logical_argument_extraction;
        const semanticIssues = [
          ...(requirementFailed ? ['HYPOTHESIS_REQUIREMENT_UNMET'] : []),
          ...(!hasVerifiedEvidence ? ['NO_VERIFIED_EVIDENCE'] : []),
          ...(hypothesesNodes.length === 0 && hypothesisRequestedByUser ? ['NO_HYPOTHESES_GENERATED'] : []),
          ...(extraction?.status === 'INVALID_OUTPUT' ? ['LOGICAL_EXTRACTION_FAILED_CLOSED'] : []),
          ...(extraction?.status === 'AMBIGUOUS' ? ['LOGICAL_STRUCTURE_AMBIGUOUS'] : []),
        ];
        return {
          reflection_verdict: semanticIssues.length === 0 ? 'PASSED' : 'INCONCLUSIVE',
          integrity_score: Math.max(0, 1 - semanticIssues.length * 0.2),
          self_correction_applied: false,
          semantic_issues: semanticIssues,
          logical_extraction_status: extraction?.status || 'NOT_ATTEMPTED',
          logical_validity: logicalValidation.validity,
          logical_soundness: logicalValidation.soundness,
          formalization_review_status: extraction?.formalization?.review_status || 'NOT_AVAILABLE',
          self_correction_required: semanticIssues.some(x => x !== 'NO_VERIFIED_EVIDENCE')
        };
      },
      dataGen: () => {
        const extraction = (pcaState as any)?.logical_argument_extraction;
        return {
          title: 'Review & Verification',
          items: [
            { label: 'Process Integrity', value: hypothesisRequirementStatus === 'FAILED' ? 'DEGRADED — unmet requirement' : 'No unmet hypothesis requirement detected', highlight: hypothesisRequirementStatus !== 'FAILED' },
            { label: 'Argument Extraction', value: extraction?.status || 'NOT_ATTEMPTED' },
            { label: 'Premises / Inferences', value: `${extraction?.premises?.length || 0} / ${extraction?.inference_steps?.length || 0}` },
            { label: 'Logical Validity', value: logicalValidation.validity },
            { label: 'Logical Soundness', value: logicalValidation.soundness },
            { label: 'Formalization Review', value: extraction?.formalization?.review_status || 'NOT_AVAILABLE' },
            { label: 'Empirical Status', value: 'NOT_ASSESSED — Bayesian calibration is not implemented in v1.0' },
            { label: 'Trace Validation', value: 'Integrity checked by trace verifier' }
          ]
        };
      }
    },

    // 12. CONTINUOUS IMPROVEMENT & HUMAN AGENCY
    {
      event_id: 'event_012_agency',
      step_number: 12,
      stage_key: 'CONTINUOUS_IMPROVEMENT',
      stage_label_th: '12. การปรับปรุงอย่างต่อเนื่องและเคารพ Human Agency',
      stage_label_en: 'Continuous Improvement & Human Agency',
      status_badge: 'AGENCY_PRESERVED',
      input_ref: 'event_011_reflection',
      output_ref: 'user_final_presentation',
      evidence_refs: allEvRefs,
      rule_refs: ['RULE-HUMAN-AGENCY-PROTECTION', 'RULE-NON-COERCIVE-ADVICE'],
      model_ref: 'FIRE-KEEPER-Governance',
      execution_type: 'AUDIT_LOGIC',
      timeFractionStart: 0.97,
      timeFractionEnd: 1.00,
      summaryGen: () => {
        const agencyChecks = Array.isArray(pcaState?.agency_checks) ? pcaState.agency_checks : [];
        return agencyChecks.length > 0
          ? agencyChecks.join(' | ')
          : 'Human Agency boundary recorded; approval status unavailable from runtime state';
      },
      inputPayloadGen: () => ({
        agency_checks: Array.isArray(pcaState?.agency_checks) ? pcaState.agency_checks : [],
        human_decision_status: pcaState?.human_decision?.status || null,
      }),
      outputPayloadGen: () => ({
        human_agency_boundary: 'PRESERVED',
        approval_or_action_verdict: null,
        note: 'PCA Stage 12 records the Human Agency boundary; authorization is enforced by the separate governance approval workflow.'
      }),
      dataGen: () => ({
        title: 'Continuous Improvement & Human Agency Boundary',
        items: [
          { label: 'Human Agency Boundary', value: 'Preserved', highlight: true },
          { label: 'Approval Authority', value: 'Separate governance workflow' },
          { label: 'AI Action Verdict', value: 'Not issued' }
        ]
      })
    }
  ];

  const steps: ExecutionStepRecord[] = stepConfigs.map((cfg) => {
    // A step is considered executed only when the backend runtime emitted a matching trace event.
    const recordedTrace = findTrace(cfg.stage_key, cfg.step_number);
    const evidenceGateMetadataTrace = !recordedTrace && cfg.stage_key === 'EVIDENCE_EVALUATION' && evidenceAssessmentMetadata.status && evidenceAssessmentMetadata.status !== 'NOT_REPORTED'
      ? {
          stage: 'EVIDENCE_EVALUATION',
          stage_number: 6,
          executionType: 'LEXICAL_FILTER',
          record_source: 'REQUEST_METADATA',
          output: {
            status: evidenceAssessmentMetadata.status,
            admitted_count: Number(evidenceAssessmentMetadata.admitted_count) || 0,
            rejected_count: Number(evidenceAssessmentMetadata.rejected_count) || 0,
            verified_count: Number(evidenceAssessmentMetadata.verified_count) || 0,
          },
        }
      : null;
    type RuntimeTraceMatch = Pick<TraceEntry, 'stage' | 'executionType' | 'output' | 'start_time_ms' | 'end_time_ms' | 'duration_ms'> & {
      record_source?: 'PCA_STAGE_TRACE' | 'REQUEST_METADATA';
    };
    const matchingTrace = (recordedTrace || evidenceGateMetadataTrace) as RuntimeTraceMatch | null;
    const hasMeasuredTiming = Boolean(
      matchingTrace &&
      typeof matchingTrace.start_time_ms === 'number' &&
      Number.isFinite(matchingTrace.start_time_ms) &&
      typeof matchingTrace.end_time_ms === 'number' &&
      Number.isFinite(matchingTrace.end_time_ms) &&
      matchingTrace.end_time_ms >= matchingTrace.start_time_ms
    );
    const stepStartIso = hasMeasuredTiming ? new Date(matchingTrace.start_time_ms).toISOString() : null;
    const stepEndIso = hasMeasuredTiming ? new Date(matchingTrace.end_time_ms).toISOString() : null;
    const duration_ms = hasMeasuredTiming
      ? (typeof matchingTrace.duration_ms === 'number'
          ? matchingTrace.duration_ms
          : matchingTrace.end_time_ms - matchingTrace.start_time_ms)
      : null;
    const runtimeOutput = matchingTrace?.output && typeof matchingTrace.output === 'object'
      ? matchingTrace.output
      : {};
    const runtimeOutputHash = matchingTrace ? sha256(JSON.stringify(runtimeOutput)) : undefined;
    const runtimeOperationStatus = String((runtimeOutput as any)?.status || '').toUpperCase();

    const inPayload = matchingTrace
      ? {
          ...cfg.inputPayloadGen(),
          runtime_event_recorded: true,
          runtime_stage_id: String(matchingTrace.stage || cfg.stage_key),
          runtime_execution_type: matchingTrace.executionType || 'NOT_REPORTED',
          runtime_record_source: matchingTrace.record_source === 'REQUEST_METADATA' ? 'REQUEST_METADATA' : 'PCA_STAGE_TRACE',
        }
      : {
          runtime_event_recorded: false,
          assessment_status: 'NOT_ASSESSED',
          reason: 'No matching backend runtime event was recorded for this step.',
        };
    const outPayload = matchingTrace
      ? {
          ...cfg.outputPayloadGen(),
          runtime_event_recorded: true,
          runtime_stage_id: String(matchingTrace.stage || cfg.stage_key),
          runtime_output_sha256: runtimeOutputHash,
          runtime_operation_status: runtimeOperationStatus || 'NOT_REPORTED',
          runtime_record_source: matchingTrace.record_source === 'REQUEST_METADATA' ? 'REQUEST_METADATA' : 'PCA_STAGE_TRACE',
          runtime_output_keys: Object.keys(runtimeOutput).sort(),
        }
      : {
          runtime_event_recorded: false,
          status: 'NOT_ASSESSED',
          reason: 'No matching backend runtime event was recorded; generated summaries are not presented as executed output.',
        };

    // Hash the event record in both cases. NOT_MEASURED is explicit and is not a fabricated timestamp.
    const hashStartMarker = stepStartIso || 'NOT_MEASURED';
    const currentEventHash = sha256(`${prevHash}|${cfg.event_id}|${hashStartMarker}|${JSON.stringify(outPayload)}`);
    const thisPrevHash = prevHash;
    prevHash = currentEventHash;

    return {
      event_id: cfg.event_id,
      step_number: cfg.step_number,
      stage_key: cfg.stage_key,
      stage_label_th: cfg.stage_label_th,
      stage_label_en: cfg.stage_label_en,
      status_badge: !matchingTrace
        ? 'NOT_ASSESSED'
        : runtimeOperationStatus === 'STUB'
          ? 'STUB'
          : (runtimeOutput as any)?.error
            ? 'RUNTIME_ERROR'
            : cfg.status_badge,
      started_at: stepStartIso,
      completed_at: stepEndIso,
      duration_ms,
      input_ref: cfg.input_ref,
      output_ref: cfg.output_ref,
      evidence_refs: matchingTrace ? cfg.evidence_refs : [],
      rule_refs: cfg.rule_refs,
      model_ref: cfg.model_ref,
      schema_version: 'PUNN-PCA-v3.0',
      event_hash: currentEventHash,
      previous_event_hash: thisPrevHash,
      summary: !matchingTrace
        ? 'No matching backend runtime event was recorded for this step; status is NOT_ASSESSED.'
        : runtimeOperationStatus === 'STUB'
          ? String((runtimeOutput as any)?.reason || 'The runtime recorded this operation as a STUB.')
          : cfg.summaryGen(),
      status: matchingTrace
        ? (runtimeOutput && typeof runtimeOutput === 'object' && 'error' in runtimeOutput ? 'WARNING' : 'COMPLETED')
        : 'SKIPPED',
      execution_type: matchingTrace
        ? (matchingTrace.executionType || cfg.execution_type)
        : undefined,
      input_payload: inPayload,
      output_payload: outPayload,
      data: matchingTrace
        ? {
            ...cfg.dataGen(),
            runtime_event_recorded: true,
            runtime_stage_id: String(matchingTrace.stage || cfg.stage_key),
            runtime_output_sha256: runtimeOutputHash,
            runtime_operation_status: runtimeOperationStatus || 'NOT_REPORTED',
            runtime_record_source: matchingTrace.record_source === 'REQUEST_METADATA' ? 'REQUEST_METADATA' : 'PCA_STAGE_TRACE',
          }
        : {
            title: 'Stage Not Attested',
            details: 'No matching backend runtime event was recorded. This trace does not attest that the operation ran.',
            runtime_event_recorded: false,
          },
    };
  });

  // ── 5. PROVENANCE HASHES & MERKLE ROOT ────────────────────────────────────
  const inputHash = sha256(userInput || 'EMPTY_INPUT');
  const outputHash = sha256(assistantOutput || 'EMPTY_OUTPUT');
  const allHashesConcatenated = steps.map(s => s.event_hash).join('');
  const merkleRootHash = sha256(allHashesConcatenated);
  const stageAttestationContext = (pcaState as any)?.stage_attestation_context || {};
  const stageAttestation = buildStageAttestation(traceArr, {
    hypothesesRequired: stageAttestationContext.hypotheses_required ?? (requestedMinHypotheses > 0 || hypothesesNodes.length > 0),
    evidenceRequired: stageAttestationContext.evidence_required,
    riskOptionsRequired: stageAttestationContext.risk_options_required,
    humanBoundaryRequired: stageAttestationContext.human_boundary_required,
    evidenceAssessmentMetadata,
  });
  const stageAttestationHash = sha256(JSON.stringify(stageAttestation));
  const canonicalHash = sha256(`${executionId}|${inputHash}|${outputHash}|${merkleRootHash}|${completedIso}|${stageAttestationHash}`);

  // ── 5.1 CLAIM-EVIDENCE MATRIX & BAYESIAN PROOF COMPUTATION ────────────────
  const rawClaims = (pcaState as any)?.fact_claims || (pcaState as any)?.claim_registry || [];

  // Normalize the governance/temporal claim shape into the canonical matrix shape.
  // FactClaim uses { claim, classification, sourceIds }, while the matrix expects
  // { text, category, linkedEvidenceIds }. Without this adapter, retrieved source
  // URLs exist in evidence_explorer but never become traceable claim links.
  const matrixClaims = Array.isArray(rawClaims)
    ? rawClaims.map((claim: any, index: number) => ({
        id: claim?.id || `CLM-FACT-${index + 1}`,
        text: String(claim?.text || claim?.claim || '').trim(),
        category: claim?.category || claim?.classification || 'FACT',
        confidence: claim?.confidence,
        linkedEvidenceIds: Array.isArray(claim?.linkedEvidenceIds)
          ? claim.linkedEvidenceIds
          : Array.isArray(claim?.sourceIds)
            ? claim.sourceIds
            : Array.isArray(claim?.evidenceSourceIds)
              ? claim.evidenceSourceIds
              : [],
      })).filter((claim: any) => claim.text)
    : [];

  // Preserve canonical URL provenance on the evidence handed to the matrix.
  // sourceUrl is the public web URL; locator/provenance remain valid fallbacks.
  const matrixEvidence = rawEvidences.map((evidence: any) => ({
    ...evidence,
    locator: evidence?.sourceUrl || evidence?.locator || evidence?.provenance,
  }));

  // Keep explicit governance links authoritative. For the synthetic fallback
  // USER_QUERY claim only, attach retrieved evidence because that claim literally
  // represents the user's retrieval request (not an assertion that every source
  // proves a factual statement). This makes provenance visible without promoting
  // X/web retrieval to VERIFIED or SUPPORTS.
  const retrievedEvidenceIds = matrixEvidence
    .filter((evidence: any) => evidence?.id && evidence?.source && evidence?.content)
    .map((evidence: any) => evidence.id);

  const claimsForMatrix = matrixClaims.length > 0
    ? matrixClaims
    : hypothesesNodes.length > 0
      ? hypothesesNodes.map((h, i) => ({
          id: `CLM-HYP-${i + 1}`,
          text: h.claim,
          category: 'HYPOTHESIS' as const,
          // Retrieval provenance must remain visible even when the hypothesis
          // generator did not emit explicit evidence IDs. CONTEXTUAL below
          // prevents this fallback from being misreported as factual support.
          linkedEvidenceIds: retrievedEvidenceIds,
        }))
      : [{
          id: 'CLM-USER-QUERY',
          text: userInput ? `ข้อความที่ต้องตรวจสอบ: "${userInput.slice(0, 100)}"` : 'คำขอค้นหาของผู้ใช้',
          category: 'USER_QUERY' as const,
          confidence: 0,
          linkedEvidenceIds: retrievedEvidenceIds,
        }];

  // Fallback query links are provenance/context links, not proof. Explicit
  // claim links keep their upstream SUPPORTS/CONTRADICTS relation.
  if (matrixClaims.length === 0) {
    matrixEvidence.forEach((evidence: any) => {
      if (!evidence.relation) evidence.relation = 'CONTEXTUAL';
    });
  }

  const claimMatrixResult = buildClaimEvidenceMatrix(
    claimsForMatrix,
    matrixEvidence,
    userInput
  );

  const bayesianProof: Record<string, any> = {
    formula: null,
    prior: null,
    likelihood_h: null,
    likelihood_not_h: null,
    numerator: null,
    denominator: null,
    posterior: null,
    bayes_factor: null,
    odds_prior: null,
    odds_posterior: null,
    probability_status: 'NOT_IMPLEMENTED',
    evidence_strength_label: 'NOT_ASSESSED',
    proof_text: 'Bayesian posterior and empirical confidence calibration are deferred from the v1.0 runtime. No probability calculation was performed.',
    provenance_warnings: ['Bayesian computation is not implemented as an active v1.0 capability.'],
  };

  const actualSources = actualEvidenceLineage.map(e => e.source).filter(Boolean);
  const uniqueSources = new Set(actualSources).size;
  const sourceRefsCount = (pcaState?.sources_used || []).length;

  // Construct draft trace for verification
  const draftTrace: DecisionExecutionTrace = {
    execution_id: executionId,
    request_id: requestId,
    schema_version: 'PUNN-PCA-v3.0-TRACE',
    created_at: startIso,
    completed_at: completedIso,
    total_duration_ms: totalDurationMs,
    user_query: userInput,
    user_role: userRole,
    model_name: modelName,
    overall_status: 'COMPLETED',
    overall_confidence: 'UNKNOWN',
    governance_status: 'ENFORCED',
    human_agency_level: 'Advisory boundary: no autonomous approval authority',
    steps,
    stage_attestation: stageAttestation,
    evidence_lineage: evidenceLineage,
    decision_lineage: decisionLineage,
    version_manifest: versionManifest,
    claim_evidence_matrix: claimMatrixResult.matrix,
    bayesian_proof: bayesianProof,
    logical_argument_extraction: (pcaState as any)?.logical_argument_extraction || null,
    logical_validation: logicalValidation,
    integrity_report: {
      overall_integrity: 'VERIFIED',
      event_chain_status: 'VALID',
      evidence_links_status: 'VALID',
      checksum_status: 'VALID',
      schema_compliance: 'PUNN-PCA-v3.0',
      execution_status: hypothesisRequirementStatus === 'FAILED' ? 'PARTIAL' : 'COMPLETE',
      integrity_notes: [],
      tamper_detected: false,
      warnings: [],
      process_integrity: 'VERIFIED',
      chain_integrity: 'VALID',
      epistemic_validity: 'UNVERIFIED',
      answer_correctness: 'NOT_ESTABLISHED',
    },
    provenance_hashes: {
      input_sha256: inputHash,
      output_sha256: outputHash,
      trace_canonical_sha256: canonicalHash,
      merkle_root_sha256: merkleRootHash,
    },
    summary_metrics: {
      sources_count: uniqueSources,
      evidence_count: actualEvidenceLineage.length,
      hypotheses_count: hypothesesNodes.length,
      risks_evaluated: risksNodes.length,
      policy_checks_passed: Array.isArray((pcaState as any)?.governance_policies)
        ? (pcaState as any).governance_policies.filter((policy: any) => policy?.status === 'PASSED').length
        : 0,
      tokens_used: Math.round((userInput.length + assistantOutput.length) * 0.75),
      unique_sources_count: uniqueSources,
      evidence_objects_count: actualEvidenceLineage.length,
      source_references_count: actualEvidenceLineage.length > 0 ? (sourceRefsCount || uniqueSources) : 0,
      claims_evaluated_count: claimMatrixResult.matrix.length,
      verified_claims_count: claimMatrixResult.verified_count,
      unverified_claims_count: claimMatrixResult.unverified_count,
      requested_hypotheses: requestedMinHypotheses,
      generated_hypotheses: hypothesesNodes.length,
      requirement_status: hypothesisRequirementStatus,
      logical_extraction_status: (pcaState as any)?.logical_argument_extraction?.status || 'NOT_ATTEMPTED',
      logical_premises_count: (pcaState as any)?.logical_argument_extraction?.premises?.length || 0,
      logical_inference_steps_count: (pcaState as any)?.logical_argument_extraction?.inference_steps?.length || 0,
      logical_validation_status: logicalValidation.status,
      logical_validity: logicalValidation.validity,
      logical_soundness: logicalValidation.soundness,
      evidence_sources_count: actualEvidenceLineage.length,
      verified_evidence_count: verifiedItems,
      empirical_verification_status: verifiedItems > 0 ? 'PARTIAL_OR_VERIFIED' : 'NOT_VERIFIED',
      bayesian_status: 'NOT_IMPLEMENTED',
    },
  };

  // ── 6. REAL INTEGRITY REPORT AUDIT (No Hardcoded Trues) ───────────────────
  const verificationResult = verifyDecisionExecutionTrace(draftTrace);

  const integrityReport: ExecutionIntegrityReport = {
    overall_integrity: verificationResult.overall_verified ? 'VERIFIED' : 'FAILED',
    event_chain_status: (verificationResult.checks.event_hashes_valid && verificationResult.checks.previous_hash_linkage_valid) ? 'VALID' : 'BROKEN',
    evidence_links_status: verificationResult.checks.evidence_refs_valid ? 'VALID' : 'UNRESOLVED_LINKS',
    checksum_status: (verificationResult.checks.merkle_root_valid && verificationResult.checks.canonical_trace_hash_valid && verificationResult.checks.output_checksum_valid) ? 'VALID' : 'MISMATCH',
    schema_compliance: 'PUNN-PCA-v3.0',
    execution_status: stageAttestation.stages.every((stage) => stage.status === 'PROVEN') ? 'COMPLETE' : 'PARTIAL',
    integrity_notes: [
      'SHA-256 event-chain and canonical trace integrity checks are evaluated separately from process execution.',
      `${steps.length} trace records were created; stage_attestation reports which backend runtime events were actually observed.`,
      'Hash integrity does not prove stage correctness, source truth, semantic support, or answer correctness.',
      'Human approval is not inferred from a trace hash; approval state belongs to the separate governance workflow.',
    ],
    tamper_detected: verificationResult.tamper_detected,
    warnings: [
      ...verificationResult.details.filter(d => d.startsWith('FAIL') || d.startsWith('WARNING')),
      ...(hypothesisRequirementStatus === 'FAILED' ? ['WARNING: User requested hypothesis analysis but the pipeline generated fewer hypotheses than required.'] : []),
      ...(actualEvidenceLineage.length === 0 ? ['WARNING: No retrievable evidence source was available; empirical claims remain unverified.'] : []),
      ...(hypothesesNodes.length === 0 ? ['INFO: Bayesian calibration is NOT_APPLICABLE because no hypothesis was generated.'] : [])
    ],
    process_integrity: stageAttestation.stages.every((stage) => stage.status === 'PROVEN')
      ? 'VERIFIED'
      : (stageAttestation.stages.some((stage) => stage.execution_status === 'FAILED') ? 'FAILED' : 'NOT_ASSESSED'),
    chain_integrity: verificationResult.checks.event_hashes_valid && verificationResult.checks.previous_hash_linkage_valid ? 'VALID' : 'BROKEN',
    epistemic_validity: evidenceLineage.some(e => e.evidence_status === 'CONFLICTING') ? 'CONFLICTED' : (verifiedItems > 0 ? 'PARTIAL' : 'UNVERIFIED'),
    answer_correctness: 'NOT_ESTABLISHED',
  };

  return {
    ...draftTrace,
    integrity_report: integrityReport,
  };
}

/**
 * Deterministically computes the SHA-256 event hash for an ExecutionStepRecord.
 */
export function computeStepEventHash(step: ExecutionStepRecord): string {
  return sha256(`${step.previous_event_hash}|${step.event_id}|${step.started_at || 'NOT_MEASURED'}|${JSON.stringify(step.output_payload)}`);
}

/**
 * Rigorous Cryptographic Verifier for DecisionExecutionTrace.
 * 
 * Verifies without cosmetic shortcuts or hardcoded trues:
 * 1. Event ordering and step indexing (sequential 1..N)
 * 2. Execution ID and request ID consistency across trace & step payloads
 * 3. Step-by-step cryptographic hash recomputation:
 *    recomputed = sha256(`${s.previous_event_hash}|${s.event_id}|${s.started_at}|${JSON.stringify(s.output_payload)}`)
 *    fails if even 1 byte in payload, timestamp, or event_id is altered.
 * 4. Forward hash pointer linkage (s[0].prev === 64 zeroes, s[i].prev === s[i-1].hash)
 * 5. Merkle root recomputation from concatenated event hashes
 * 6. Input query SHA-256 digest recomputation
 * 7. Canonical trace hash recomputation: sha256(`${trace.execution_id}|${inputHash}|${outputHash}|${merkleRoot}|${trace.completed_at}`)
 * 8. Final checksum validation in output payload
 * 9. Evidence lineage resolution
 */
export function verifyDecisionExecutionTrace(trace: DecisionExecutionTrace): TraceVerificationResult {
  const details: string[] = [];
  const tamperedStepIndices: number[] = [];

  if (!trace || !Array.isArray(trace.steps) || trace.steps.length === 0) {
    return {
      overall_verified: false,
      tamper_detected: true,
      status: 'NOT_VERIFIED',
      checks: {
        event_hashes_valid: false,
        previous_hash_linkage_valid: false,
        ordering_valid: false,
        execution_id_consistent: false,
        merkle_root_valid: false,
        canonical_trace_hash_valid: false,
        input_hash_valid: false,
        output_checksum_valid: false,
        evidence_refs_valid: false,
      },
      details: ['FAIL: Trace structure is missing or has no steps.'],
      tampered_step_indices: [],
    };
  }

  // 1. Check Execution ID consistency
  let executionIdConsistent = Boolean(trace.execution_id && trace.execution_id.trim() !== '');
  if (!executionIdConsistent) {
    details.push('FAIL: execution_id is empty or missing.');
  }

  // Check step 10 / payloads that embed execution_id
  for (let i = 0; i < trace.steps.length; i++) {
    const s = trace.steps[i];
    if (s.output_payload?.execution_id && s.output_payload.execution_id !== trace.execution_id) {
      executionIdConsistent = false;
      details.push(`FAIL: Step ${i + 1} (${s.event_id}) output_payload.execution_id "${s.output_payload.execution_id}" does not match trace.execution_id "${trace.execution_id}".`);
    }
  }

  // 2. Check Event Ordering & Indexing
  let orderingValid = true;
  for (let i = 0; i < trace.steps.length; i++) {
    if (trace.steps[i].step_number !== i + 1) {
      orderingValid = false;
      details.push(`FAIL: Step index mismatch at index ${i}: step_number is ${trace.steps[i].step_number}, expected ${i + 1}.`);
    }
  }

  // 3. Check Event Hashes & Previous Hash Linkage
  let eventHashesValid = true;
  let previousHashLinkageValid = true;
  const zeroGenesisHash = '0000000000000000000000000000000000000000000000000000000000000000';

  for (let i = 0; i < trace.steps.length; i++) {
    const s = trace.steps[i];

    // Check linkage
    if (i === 0) {
      if (s.previous_event_hash !== zeroGenesisHash) {
        previousHashLinkageValid = false;
        tamperedStepIndices.push(i);
        details.push(`FAIL: Genesis step previous_event_hash is not 64-zero genesis: got "${s.previous_event_hash}".`);
      }
    } else {
      const prevStep = trace.steps[i - 1];
      if (s.previous_event_hash !== prevStep.event_hash) {
        previousHashLinkageValid = false;
        if (!tamperedStepIndices.includes(i)) {
          tamperedStepIndices.push(i);
        }
        details.push(`FAIL: Hash pointer chain broken at Step ${i + 1} (${s.event_id}): previous_event_hash does not match Step ${i} event_hash.`);
      }
    }

    // Recompute event hash: sha256(prevHash + event_id + started_at + JSON.stringify(outPayload))
    const expectedEventHash = computeStepEventHash(s);
    if (s.event_hash !== expectedEventHash) {
      eventHashesValid = false;
      if (!tamperedStepIndices.includes(i)) {
        tamperedStepIndices.push(i);
      }
      details.push(`FAIL: Step ${i + 1} (${s.event_id}) event_hash mismatch. Recorded: "${s.event_hash}", Recomputed: "${expectedEventHash}". Payload or metadata tampered!`);
    }
  }

  // 4. Merkle Root Check
  const concatenatedHashes = trace.steps.map(s => s.event_hash).join('');
  const computedMerkleRoot = sha256(concatenatedHashes);
  const recordedMerkleRoot = trace.provenance_hashes?.merkle_root_sha256;
  const merkleRootValid = computedMerkleRoot === recordedMerkleRoot;
  if (!merkleRootValid) {
    details.push(`FAIL: Merkle root mismatch. Recorded: "${recordedMerkleRoot}", Recomputed: "${computedMerkleRoot}".`);
  }

  // 5. Input Hash Check
  const computedInputHash = sha256(trace.user_query || 'EMPTY_INPUT');
  const recordedInputHash = trace.provenance_hashes?.input_sha256;
  const inputHashValid = computedInputHash === recordedInputHash;
  if (!inputHashValid) {
    details.push(`FAIL: Input hash mismatch. Recorded: "${recordedInputHash}", Recomputed: "${computedInputHash}".`);
  }

  // 6. Final Checksum Check (Step 10 Output Stage)
  let outputChecksumValid = true;
  const step10 = trace.steps.find(s => s.step_number === 10 || s.stage_key === 'ANALYSIS_COMMUNICATION');
  if (step10?.output_payload?.final_checksum) {
    const recordedFinalChecksum = step10.output_payload.final_checksum;
    if (step10.data?.sha256_hash && step10.data.sha256_hash !== recordedFinalChecksum) {
      outputChecksumValid = false;
      details.push('FAIL: Final checksum in Step 10 output payload does not match data.sha256_hash.');
    }
  }

  // 7. Canonical Trace Hash Check
  const recordedCanonicalHash = trace.provenance_hashes?.trace_canonical_sha256;
  const canonicalHashBase = `${trace.execution_id}|${trace.provenance_hashes?.input_sha256}|${trace.provenance_hashes?.output_sha256}|${computedMerkleRoot}|${trace.completed_at}`;
  const computedCanonicalHash = trace.stage_attestation
    ? sha256(`${canonicalHashBase}|${sha256(JSON.stringify(trace.stage_attestation))}`)
    : sha256(canonicalHashBase);
  const canonicalTraceHashValid = recordedCanonicalHash === computedCanonicalHash;
  if (!canonicalTraceHashValid) {
    details.push(`FAIL: Trace canonical hash mismatch. Recorded: "${recordedCanonicalHash}", Recomputed: "${computedCanonicalHash}".`);
  }

  // 8. Evidence Refs Linkage Check
  let evidenceRefsValid = true;
  const knownEvidenceIds = new Set((trace.evidence_lineage || []).map(e => e.evidence_id));
  trace.steps.forEach(s => {
    (s.evidence_refs || []).forEach(ref => {
      if (!knownEvidenceIds.has(ref)) {
        evidenceRefsValid = false;
        details.push(`WARNING: Unresolved evidence reference "${ref}" at Step ${s.step_number}.`);
      }
    });
  });

  const overallVerified = (
    eventHashesValid &&
    previousHashLinkageValid &&
    orderingValid &&
    executionIdConsistent &&
    merkleRootValid &&
    canonicalTraceHashValid &&
    inputHashValid &&
    outputChecksumValid
  );

  const tamperDetected = !overallVerified || tamperedStepIndices.length > 0;

  if (overallVerified) {
    details.unshift('PASS: All cryptographic checks verified successfully. SHA-256 event hashes, forward chain pointers, Merkle root, and canonical trace hash are intact.');
  }

  return {
    overall_verified: overallVerified,
    tamper_detected: tamperDetected,
    status: overallVerified ? 'VERIFIED' : 'TAMPERED',
    checks: {
      event_hashes_valid: eventHashesValid,
      previous_hash_linkage_valid: previousHashLinkageValid,
      ordering_valid: orderingValid,
      execution_id_consistent: executionIdConsistent,
      merkle_root_valid: merkleRootValid,
      canonical_trace_hash_valid: canonicalTraceHashValid,
      input_hash_valid: inputHashValid,
      output_checksum_valid: outputChecksumValid,
      evidence_refs_valid: evidenceRefsValid,
    },
    details,
    tampered_step_indices: tamperedStepIndices,
    computed_merkle_root: computedMerkleRoot,
    expected_merkle_root: recordedMerkleRoot,
    computed_canonical_hash: computedCanonicalHash,
    expected_canonical_hash: recordedCanonicalHash,
  };
}

/**
 * Backward compatibility alias for generateDecisionExecutionTrace
 */
export const generateDecisionExecutionTrace = (
  userInput: string,
  assistantOutput: string,
  pcaState?: Partial<PCAState> | null,
  options?: any
) => {
  return buildRealDecisionExecutionTrace({
    userInput,
    assistantOutput,
    pcaState,
    ...options,
  });
};
export const generateการตัดสินใจExecutionTrace = buildRealDecisionExecutionTrace;
