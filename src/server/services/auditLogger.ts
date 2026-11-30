import { sha256 } from '../../utils/executionTraceEngine';
import { DecisionExecutionTrace } from '../../types';

/**
 * AUDIT TRAIL ARCHITECTURE & IMMUTABILITY NOTICE:
 * ------------------------------------------------
 * The audit log entries generated here are cryptographically chained using SHA-256
 * forward pointers (stage_hash_chain, trace_hash, root_hash).
 *
 * Storage & Immutability Distinction:
 * 1. Firestore Security Rules prevent client-side writes to /pca_audit_logs and /audit_logs.
 * 2. However, the backend server operates with Firebase Admin SDK, which has administrative
 *    write access that bypasses Firestore security rules by design.
 * 3. This repository does NOT connect to a dedicated hardware WORM (Write-Once-Read-Many)
 *    storage appliance, AWS S3 Object Lock, or distributed ledger.
 * 4. Therefore, this audit trail is reported accurately as:
 *    "CRYPTOGRAPHICALLY TAMPER-EVIDENT" (via SHA-256 pre-image and second-pre-image resistance),
 *    NOT "WORM IMMUTABLE".
 */

export type LogLevel = 'PRODUCTION' | 'AUDIT' | 'DEBUG';

export interface PunnAuditLogEntry {
  // ── Core Identification & Metadata ──
  execution_id: string;
  trace_id: string;
  session_id?: string;
  timestamp: string;
  schema_version: 'PUNN-PCA-v3.0';
  logging_level: LogLevel;
  model: string;
  user_role: string;
  duration_ms: number;

  // ── Operational Summaries (Zero Redundant Payload Bloat) ──
  input_summary: {
    char_count: number;
    word_count: number;
    input_hash: string; // SHA-256
    language: 'th' | 'en';
    topic_preview?: string; // Max 60 chars
  };
  output_summary: {
    char_count: number;
    word_count: number;
    output_hash: string; // SHA-256
    epistemic_tags_present: string[]; // e.g. ['[FACT]', '[INFERENCE]', '[HYPOTHESIS]']
    decision_summary_preview: string; // Max 120 chars
  };

  // ── Quantitative Counts & Vital Metrics ──
  counts: {
    evidence_count: number;
    hypotheses_count: number;
    conflicts_count: number;
    missing_info_count: number;
    risk_count: number;
    stages_executed: number;
  };
  requirements?: {
    requested_hypotheses: number;
    generated_hypotheses: number;
    requirement_status: 'PASSED' | 'FAILED' | 'UNMEASURED' | 'NOT_APPLICABLE';
  };
  epistemic?: {
    evidence_status: 'VERIFIED' | 'UNVERIFIED' | 'CONFLICTED' | 'PROCESS_COMPLETE_EVIDENCE_INSUFFICIENT';
    verification_blocked: boolean;
    answer_correctness: 'ESTABLISHED' | 'NOT_ESTABLISHED';
  };
  confidence: {
    calibrated_level: 'สูง' | 'ปานกลาง' | 'ต่ำ' | 'ไม่สามารถประเมินได้';
    posterior_score: number | null;
    prior_score: number | null;
    evidence_strength: string;
    brier_bound?: number;
  };

  // ── Human Agency & Governance Checkpoints (Mandatory Preserved) ──
  governance: {
    status: 'ENFORCED' | 'PASSED' | 'WARNING';
    decision_validation: 'PASS' | 'FAILED' | 'NOT_APPLICABLE';
    human_agency: {
      decision_authority: string;
      role: string;
      coercion_free: boolean;
      summary: string;
    };
    policies_evaluated: string[];
    hard_stop_triggered: boolean | null;
  };

  // ── Cryptographic Integrity & Tamper-Evident Chain Hashes (Mandatory Preserved) ──
  integrity: {
    trace_hash: string; // SHA-256
    stage_attestation_hash?: string; // SHA-256; binds the runtime capability report when present
    root_hash: string; // SHA-256
    input_hash: string; // SHA-256
    output_hash: string; // SHA-256
    manifest_hash: string; // SHA-256
    chain_status: 'CHAINED_AUDIT_STORED';
    worm_status?: string; // Kept for backward compatibility
    timestamp_token: string;
    stage_hash_chain: Array<{
      step: number;
      stage_name: string;
      status: string;
      duration_ms: number;
      event_hash: string;
      prev_hash: string;
    }>;
  };

  // ── Evidence Catalog (Lean Reference) ──
  evidence_sources?: Array<{
    id: string;
    source: string;
    reliability_grade?: string;
    epistemic_tag?: string;
    source_url?: string;
    locator?: string;
    traceable: boolean;
  }>;

  // ── Tier 2 (AUDIT Level): Lineage & Matrix ──
  hypotheses_matrix?: Array<{
    id: string;
    hypothesis: string;
    prior: number | null;
    likelihood: number | null;
    posterior: number | null;
    status: string;
  }>;
  decision_lineage?: {
    primary_recommendation: string;
    alternatives_count: number;
    critical_gaps: string[];
    trade_offs_summary?: string;
  };

  // ── Tier 3 (DEBUG Level): Detailed Payloads ──
  detailed_trace_payload?: any;
}

/** Verify the stored summary's pointers, root, and canonical hash. Event payloads are not retained at production log level. */
export function verifyStoredAuditLog(entry: Pick<PunnAuditLogEntry, 'execution_id' | 'timestamp' | 'integrity'>): {
  status: 'SUMMARY_LINKS_VALID' | 'MISMATCH'; errors: string[]; scope: 'STORED_SUMMARY_ONLY';
} {
  const errors: string[] = [];
  const proof = entry?.integrity;
  const chain = proof?.stage_hash_chain;
  const hex = /^[a-f0-9]{64}$/i;
  if (!Array.isArray(chain) || chain.length === 0) errors.push('Missing stage hash chain');
  else {
    let previous = '0'.repeat(64);
    chain.forEach((stage, index) => {
      if (stage.step !== index + 1) errors.push(`Stage ${index + 1} ordering mismatch`);
      if (!hex.test(stage.event_hash || '')) errors.push(`Stage ${index + 1} has invalid event hash`);
      if (stage.prev_hash !== previous) errors.push(`Stage ${index + 1} chain pointer mismatch`);
      previous = stage.event_hash;
    });
    if (sha256(chain.map((stage) => stage.event_hash).join('')) !== proof.root_hash) errors.push('Root hash mismatch');
  }
  if (!entry?.execution_id || !entry?.timestamp || !hex.test(proof?.input_hash || '') || !hex.test(proof?.output_hash || '')) {
    errors.push('Missing canonical trace inputs');
  } else if (hex.test(proof.root_hash || '')) {
    const hasStageAttestationHash = typeof proof.stage_attestation_hash === 'string' && hex.test(proof.stage_attestation_hash);
    const canonical = hasStageAttestationHash
      ? `${entry.execution_id}|${proof.input_hash}|${proof.output_hash}|${proof.root_hash}|${entry.timestamp}|${proof.stage_attestation_hash}`
      : `${entry.execution_id}|${proof.input_hash}|${proof.output_hash}|${proof.root_hash}|${entry.timestamp}`;
    if (sha256(canonical) !== proof.trace_hash) errors.push('Canonical trace hash mismatch');
  }
  return { status: errors.length ? 'MISMATCH' : 'SUMMARY_LINKS_VALID', errors, scope: 'STORED_SUMMARY_ONLY' };
}

/**
 * Extracts epistemic tags present in text
 */
function extractEpistemicTags(text: string): string[] {
  if (!text) return [];
  const tags: string[] = [];
  const candidates = [
    '[FACT]',
    '[USER CLAIM]',
    '[EVIDENCE]',
    '[INFERENCE]',
    '[ASSUMPTION]',
    '[UNCERTAINTY]',
    '[HYPOTHESIS]',
    '[UNKNOWN]',
    '[SCENARIO]',
    '[ESTIMATE]',
    '[TRADE-OFF]',
    '[DECISION GAP]',
    '[CRITICAL-GAP]',
  ];
  for (const tag of candidates) {
    if (text.includes(tag)) {
      tags.push(tag);
    }
  }
  return tags;
}

/**
 * Builds the canonical 3-tier Audit Log entry from the PCA execution state.
 * Reduces storage volume by 90-95% while keeping 100% cryptographic hashes,
 * human agency checkpoints, and audit verification integrity.
 */
export function buildTieredAuditLog(
  pcaState: any,
  executionTrace: DecisionExecutionTrace,
  userInput: string,
  assistantOutput: string,
  modelName: string,
  explicitLogLevel?: LogLevel
): PunnAuditLogEntry {
  const isAnomaly = pcaState.conflicts && pcaState.conflicts.length > 2;
  const isDebugRequested = process.env.PCA_LOG_LEVEL === 'DEBUG' || explicitLogLevel === 'DEBUG';

  const resolvedLogLevel: LogLevel = explicitLogLevel || (isDebugRequested ? 'DEBUG' : isAnomaly ? 'AUDIT' : 'PRODUCTION');

  const inputHash = executionTrace.provenance_hashes?.input_sha256 || sha256(userInput || '');
  const outputHash = executionTrace.provenance_hashes?.output_sha256 || sha256(assistantOutput || '');
  const traceHash = executionTrace.provenance_hashes?.trace_canonical_sha256 || sha256(executionTrace.execution_id || '');
  const rootHash = executionTrace.provenance_hashes?.merkle_root_sha256 || traceHash;

  // Construct Stage Hash Chain from the 10 canonical pipeline steps
  const stepsList = executionTrace.steps || [];
  const stageHashChain = stepsList.map((step) => ({
    step: step.step_number,
    stage_name: step.stage_label_en || step.stage_key,
    status: step.status,
    duration_ms: step.duration_ms,
    event_hash: step.event_hash,
    prev_hash: step.previous_event_hash,
  }));

  // Lean Evidence Sources
  const rawEvidences = pcaState.evidence_explorer || [];
  const evidenceSources = rawEvidences.map((e: any, idx: number) => {
    const sourceUrl = typeof e.sourceUrl === 'string' && /^https?:\/\/[^\s]+$/i.test(e.sourceUrl.trim())
      ? e.sourceUrl.trim()
      : undefined;
    // Generic provenance metadata is not a locator. Only an explicit URL,
    // document locator, or document ID can make an evidence record traceable.
    const locator = String(e.locator || '').trim() || undefined;
    const documentId = String(e.documentId || '').trim() || undefined;
    const traceable = Boolean(sourceUrl || locator || documentId);
    return {
      id: e.id || `ev-${idx + 1}`,
      source: e.source || 'UNTRACEABLE',
      reliability_grade: e.evidence_status === 'VERIFIED' && e.source && traceable && e.content
        ? (e.reliabilityGrade || e.grade || 'UNVERIFIED') : 'UNVERIFIED',
      epistemic_tag: e.epistemicTag || (e.evidence_status === 'VERIFIED' ? '[FACT]' : '[UNVERIFIED]'),
      source_url: sourceUrl,
      locator,
      traceable,
    };
  });

  const inputWords = (userInput || '').trim().split(/\s+/).filter(Boolean).length;
  const outputWords = (assistantOutput || '').trim().split(/\s+/).filter(Boolean).length;

  const entry: PunnAuditLogEntry = {
    execution_id: executionTrace.execution_id,
    trace_id: executionTrace.execution_id,
    timestamp: pcaState.end_time || executionTrace.completed_at || new Date().toISOString(),
    schema_version: 'PUNN-PCA-v3.0',
    logging_level: resolvedLogLevel,
    model: modelName,
    user_role: 'Authenticated Decision Maker',
    duration_ms: executionTrace.total_duration_ms || pcaState.execution_time_ms || 0,

    input_summary: {
      char_count: (userInput || '').length,
      word_count: inputWords,
      input_hash: inputHash,
      language: pcaState.language || 'th',
      topic_preview: (userInput || '').trim().slice(0, 60),
    },

    output_summary: {
      char_count: (assistantOutput || '').length,
      word_count: outputWords,
      output_hash: outputHash,
      epistemic_tags_present: extractEpistemicTags(assistantOutput),
      decision_summary_preview: (pcaState.decision || assistantOutput || '').trim().slice(0, 120),
    },

    counts: {
      evidence_count: evidenceSources.length,
      hypotheses_count: executionTrace.summary_metrics?.hypotheses_count || (pcaState.hypotheses || []).length,
      conflicts_count: (pcaState.conflicts || []).length,
      missing_info_count: (pcaState.missing_info || []).length,
      risk_count: executionTrace.summary_metrics?.risks_evaluated || (pcaState.risk_architecture || []).length,
      stages_executed: stepsList.length,
    },

    requirements: {
      requested_hypotheses: executionTrace.summary_metrics?.requested_hypotheses || 0,
      generated_hypotheses: executionTrace.summary_metrics?.generated_hypotheses || executionTrace.summary_metrics?.hypotheses_count || 0,
      requirement_status: executionTrace.summary_metrics?.requirement_status || 'UNMEASURED',
    },

    epistemic: {
      evidence_status: executionTrace.integrity_report.epistemic_validity === 'CONFLICTED' ? 'CONFLICTED' :
        (executionTrace.summary_metrics?.verified_claims_count || 0) > 0 ? 'VERIFIED' : 'UNVERIFIED',
      verification_blocked: evidenceSources.length === 0 || evidenceSources.every((e: any) => e.reliability_grade === 'UNVERIFIED'),
      answer_correctness: 'NOT_ESTABLISHED',
    },

    confidence: {
      calibrated_level: pcaState.confidence || 'ไม่สามารถประเมินได้',
      posterior_score: (executionTrace.summary_metrics?.hypotheses_count || 0) > 0
        ? (executionTrace.bayesian_proof
          ? (typeof executionTrace.bayesian_proof.posterior === 'number' ? executionTrace.bayesian_proof.posterior : null)
          : (pcaState.bayesian?.posteriorScore ?? null))
        : null,
      prior_score: (executionTrace.summary_metrics?.hypotheses_count || 0) > 0
        ? (pcaState.bayesian?.priorScore ?? executionTrace.decision_lineage?.hypotheses?.[0]?.prior ?? null) : null,
      evidence_strength: executionTrace.bayesian_proof?.evidence_strength_label || 'UNMEASURED',
    },

    governance: {
      status: pcaState.decision_validation_status === 'FAILED_CONSISTENCY' ? 'WARNING' : 'ENFORCED',
      decision_validation: pcaState.decision_validation_status === 'FAILED_CONSISTENCY' ? 'FAILED' :
        pcaState.decision_validation_status === 'VALIDATED_BY_GOVERNANCE' ? 'PASS' : 'NOT_APPLICABLE',
      human_agency: {
        decision_authority: pcaState.human_agency_audit?.decision_authority || 'NO_AUTONOMOUS_APPROVAL_GRANTED',
        role: pcaState.human_agency_audit?.role || 'AI_ANALYTICAL_ADVISORY',
        coercion_free: typeof pcaState.human_agency_audit?.coercion_free === 'boolean'
          ? pcaState.human_agency_audit.coercion_free
          : null,
        summary: pcaState.human_agency_audit?.summary || 'Audit record does not assert autonomous approval authority.',
      },
      policies_evaluated: [
        'RULE-HUMAN-EXCLUSIVE',
        'RULE-FACT-INFERENCE-SEPARATION',
        'RULE-BAYESIAN-CALIBRATION-v3',
        'RULE-EPISTEMIC-ENTROPY-BOUND',
      ],
      hard_stop_triggered: null,
    },

    integrity: {
      trace_hash: traceHash,
      stage_attestation_hash: sha256(JSON.stringify(executionTrace.stage_attestation)),
      root_hash: rootHash,
      input_hash: inputHash,
      output_hash: outputHash,
      manifest_hash: sha256(executionTrace.version_manifest?.punn_pca_version || modelName),
      chain_status: 'CHAINED_AUDIT_STORED',
      worm_status: 'CHAINED_AUDIT_STORED',
      timestamp_token: `CHAIN-TOKEN-${executionTrace.execution_id}`,
      stage_hash_chain: stageHashChain,
    },

    evidence_sources: evidenceSources,
  };

  // Tier 2: AUDIT Level
  if (resolvedLogLevel === 'AUDIT' || resolvedLogLevel === 'DEBUG') {
    entry.hypotheses_matrix = (pcaState.hypotheses_v2 || []).map((h: any, i: number) => ({
      id: h.id || `H-${i + 1}`,
      hypothesis: h.claim || h.hypothesis || '',
      prior: h.priorProbability ?? h.prior ?? null,
      likelihood: h.likelihoodScore ?? h.likelihood ?? null,
      posterior: h.posteriorProbability ?? h.posterior ?? null,
      status: h.status || 'Unconfirmed',
    }));

    entry.decision_lineage = {
      primary_recommendation: executionTrace.decision_lineage?.verdict_summary || pcaState.decision || '',
      alternatives_count: (pcaState.decision_alternatives_v3 || []).length,
      critical_gaps: pcaState.missing_info || [],
      trade_offs_summary: pcaState.alternative_tradeoffs?.[0]?.selectionRationale || undefined,
    };
  }

  // Tier 3: DEBUG Level
  if (resolvedLogLevel === 'DEBUG') {
    entry.detailed_trace_payload = {
      router: pcaState.knowledge_router,
      conflicts: pcaState.conflicts,
      steps: stepsList,
    };
  }

  return entry;
}
