import CryptoJS from 'crypto-js';

export type CapabilityAttestationStatus =
  | 'PROVEN'
  | 'PARTIAL'
  | 'STUB'
  | 'NOT_IMPLEMENTED'
  | 'NOT_ASSESSED';

export type StageExecutionStatus =
  | 'EXECUTED'
  | 'NOT_ATTEMPTED'
  | 'NOT_APPLICABLE'
  | 'FAILED';

export interface StageRuntimeEventEvidence {
  stage_id: string;
  stage_number: number | null;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  execution_type: string | null;
  output_sha256: string;
  output_keys: string[];
  record_source: 'PCA_STAGE_TRACE' | 'REQUEST_METADATA';
}

export interface StageAttestationItem {
  stage_id: string;
  label: string;
  status: CapabilityAttestationStatus;
  execution_status: StageExecutionStatus;
  reason: string;
  supporting_runtime_events: StageRuntimeEventEvidence[];
}

export interface DeferredCapabilityAttestation {
  capability_id: string;
  status: 'NOT_IMPLEMENTED';
  reason: string;
}

export interface StageAttestationReport {
  version: '1.0';
  source: 'PCA_RUNTIME_TRACE' | 'PCA_RUNTIME_TRACE_AND_REQUEST_METADATA';
  stages: StageAttestationItem[];
  deferred_capabilities: DeferredCapabilityAttestation[];
  user_facing_disclosures: string[];
  limitations: string[];
}

interface RuntimeStageEvent {
  stage?: unknown;
  stage_number?: unknown;
  timestamp?: unknown;
  start_time_ms?: unknown;
  end_time_ms?: unknown;
  duration_ms?: unknown;
  executionType?: unknown;
  output?: unknown;
  record_source?: unknown;
}

const STAGE_GROUPS = [
  {
    stage_id: 'INTENT_SCOPE',
    label: 'Intent & Scope',
    runtime_ids: ['INTENT_DEFINITION', 'CONTEXT_UNDERSTANDING', 'PURPOSE_SCOPE'],
    applicable: true,
    missing_disclosure: 'The runtime did not record the intent-and-scope operations for this request; this responsibility is NOT_ASSESSED in the trace.',
  },
  {
    stage_id: 'EVIDENCE_CONTEXT',
    label: 'Evidence & Context',
    runtime_ids: ['DATA_STRUCTURING', 'RELATIONSHIP_MODELING', 'EVIDENCE_EVALUATION', 'EVIDENCE_RELEVANCE_GATE'],
    applicable: true,
    missing_disclosure: 'The runtime did not record the evidence-and-context operations for this request; evidence handling is NOT_ASSESSED in the trace.',
  },
  {
    stage_id: 'COMPETING_HYPOTHESES',
    label: 'Competing Hypotheses',
    runtime_ids: ['HYPOTHESIS_FORMATION'],
    applicable: true,
    missing_disclosure: 'Dedicated competing-hypothesis analysis was not performed for this request; any alternatives in the response are direct model-generated analysis, not an independently compared result.',
  },
  {
    stage_id: 'RISK_OPTIONS',
    label: 'Risk & Options',
    runtime_ids: ['RISK_CRITIQUE_ANALYSIS', 'STRATEGIC_OPTIONS', 'REVIEW_VERIFICATION'],
    applicable: true,
    missing_disclosure: 'The runtime did not record the risk-and-options operations for this request; this responsibility is NOT_ASSESSED in the trace.',
  },
  {
    stage_id: 'HUMAN_BOUNDARY',
    label: 'Human Boundary',
    runtime_ids: ['CONTINUOUS_IMPROVEMENT'],
    applicable: true,
    missing_disclosure: 'The runtime did not record the human-boundary stage for this request. A model recommendation is not a human approval.',
  },
] as const;

function asIso(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function outputEvidence(event: RuntimeStageEvent): StageRuntimeEventEvidence {
  const output = event.output && typeof event.output === 'object'
    ? event.output as Record<string, unknown>
    : {};
  const serialized = JSON.stringify(output);
  const outputHash = CryptoJS.SHA256(serialized).toString(CryptoJS.enc.Hex);
  const start = typeof event.start_time_ms === 'number' ? event.start_time_ms : null;
  const end = typeof event.end_time_ms === 'number' ? event.end_time_ms : null;
  const duration = typeof event.duration_ms === 'number'
    ? event.duration_ms
    : start !== null && end !== null && end >= start
      ? end - start
      : null;

  return {
    stage_id: String(event.stage || 'UNKNOWN_STAGE'),
    stage_number: typeof event.stage_number === 'number' ? event.stage_number : null,
    started_at: asIso(start),
    completed_at: asIso(end) || (typeof event.timestamp === 'string' ? event.timestamp : null),
    duration_ms: duration,
    execution_type: typeof event.executionType === 'string' ? event.executionType : null,
    output_sha256: outputHash,
    output_keys: Object.keys(output).sort(),
    record_source: event.record_source === 'REQUEST_METADATA' ? 'REQUEST_METADATA' : 'PCA_STAGE_TRACE',
  };
}

/**
 * Attests only what the runtime trace actually records. A recorded run is PARTIAL,
 * never PROVEN: the event proves wrapper execution, not operation quality or truth.
 */
export function buildStageAttestation(
  runtimeTrace: unknown,
  options: {
    hypothesesRequired?: boolean;
    evidenceRequired?: boolean;
    riskOptionsRequired?: boolean;
    humanBoundaryRequired?: boolean;
    evidenceAssessmentMetadata?: { status?: string; admitted_count?: number; rejected_count?: number; verified_count?: number };
  } = {},
): StageAttestationReport {
  const events: RuntimeStageEvent[] = Array.isArray(runtimeTrace)
    ? runtimeTrace.filter((item): item is RuntimeStageEvent => Boolean(item && typeof item === 'object'))
    : [];
  const evidenceMetadata = options.evidenceAssessmentMetadata;
  if (evidenceMetadata?.status && evidenceMetadata.status !== 'NOT_REPORTED') {
    events.push({
      stage: 'EVIDENCE_RELEVANCE_GATE',
      stage_number: 6,
      executionType: 'LEXICAL_FILTER',
      output: {
        status: evidenceMetadata.status,
        admitted_count: Number(evidenceMetadata.admitted_count) || 0,
        rejected_count: Number(evidenceMetadata.rejected_count) || 0,
        verified_count: Number(evidenceMetadata.verified_count) || 0,
      },
      record_source: 'REQUEST_METADATA',
    });
  }

  const stages: StageAttestationItem[] = STAGE_GROUPS.map((group) => {
    const matched = events.filter((event) => group.runtime_ids.includes(String(event.stage || '') as never));
    const outputStatuses = matched.map((event) => {
      const output = event.output && typeof event.output === 'object'
        ? event.output as Record<string, unknown>
        : {};
      return String(output.status || '').toUpperCase();
    });
    const failed = matched.some((event) => {
      const output = event.output && typeof event.output === 'object'
        ? event.output as Record<string, unknown>
        : {};
      return Boolean(output.error);
    });
    const explicitStub = outputStatuses.includes('STUB');
    const explicitNotImplemented = outputStatuses.includes('NOT_IMPLEMENTED');
    const explicitNotApplicable = outputStatuses.includes('NOT_APPLICABLE');
    const applicable = group.stage_id === 'COMPETING_HYPOTHESES'
      ? options.hypothesesRequired !== false
      : group.stage_id === 'EVIDENCE_CONTEXT'
        ? options.evidenceRequired !== false
        : group.stage_id === 'RISK_OPTIONS'
          ? options.riskOptionsRequired !== false
          : group.stage_id === 'HUMAN_BOUNDARY'
            ? options.humanBoundaryRequired !== false
            : group.applicable;
    const execution_status: StageExecutionStatus = explicitNotApplicable
      ? 'NOT_APPLICABLE'
      : matched.length > 0
        ? (failed ? 'FAILED' : 'EXECUTED')
        : (applicable ? 'NOT_ATTEMPTED' : 'NOT_APPLICABLE');
    const status: CapabilityAttestationStatus = explicitNotImplemented
      ? 'NOT_IMPLEMENTED'
      : explicitStub
        ? 'STUB'
        : matched.length > 0
          ? 'PARTIAL'
          : 'NOT_ASSESSED';

    const reason = explicitStub
      ? 'The runtime explicitly recorded this operation as a STUB; no substantive alternative-hypothesis analysis was performed.'
      : explicitNotImplemented
        ? 'The runtime explicitly recorded this capability as NOT_IMPLEMENTED.'
        : matched.length > 0
          ? failed
            ? 'A runtime event was recorded, but at least one mapped operation reported an error. This is not proof of successful stage completion.'
            : matched.some((event) => event.record_source === 'REQUEST_METADATA')
              ? 'The request-scoped evidence relevance gate produced admission metadata. This confirms filtering output was recorded, not semantic relevance or factual verification.'
              : `${matched.length} runtime event(s) were recorded. This confirms recorded execution only; independent stage correctness is not established.`
          : applicable
            ? 'No mapped runtime event was recorded for this request. Capability status is NOT_ASSESSED, not NOT_IMPLEMENTED.'
            : 'This request did not require competing-hypothesis analysis.';

    return {
      stage_id: group.stage_id,
      label: group.label,
      status,
      execution_status,
      reason,
      supporting_runtime_events: matched.map(outputEvidence),
    };
  });

  const user_facing_disclosures = stages.flatMap((stage) => {
    if (stage.status === 'STUB' || stage.status === 'NOT_IMPLEMENTED') {
      const group = STAGE_GROUPS.find((item) => item.stage_id === stage.stage_id);
      return group ? [group.missing_disclosure] : [`${stage.label} is ${stage.status}; do not treat it as an executed capability.`];
    }
    if (stage.execution_status === 'NOT_ATTEMPTED') {
      const group = STAGE_GROUPS.find((item) => item.stage_id === stage.stage_id);
      return group ? [group.missing_disclosure] : [];
    }
    if (stage.execution_status === 'FAILED') {
      return [`${stage.label} recorded a runtime error; do not treat this stage as successfully completed.`];
    }
    return [];
  });

  const hasEvidenceMetadata = evidenceMetadata?.status && evidenceMetadata.status !== 'NOT_REPORTED';
  const source = hasEvidenceMetadata
    ? 'PCA_RUNTIME_TRACE_AND_REQUEST_METADATA'
    : 'PCA_RUNTIME_TRACE';

  return {
    version: '1.0',
    source,
    stages,
    deferred_capabilities: [
      { capability_id: 'FULL_ACH_MECE', status: 'NOT_IMPLEMENTED', reason: 'Deferred from active v1.0 runtime capability claims; legacy code may remain for compatibility.' },
      { capability_id: 'BAYESIAN_POSTERIOR_CALIBRATION', status: 'NOT_IMPLEMENTED', reason: 'No active v1.0 posterior or empirical confidence calibration is performed.' },
      { capability_id: 'SEMANTIC_EVIDENCE_VERIFICATION', status: 'NOT_IMPLEMENTED', reason: 'The current admission gate is lexical and does not perform semantic entailment or factual verification.' },
      { capability_id: 'ADMIRALTY_A_F_SCORING', status: 'NOT_IMPLEMENTED', reason: 'Deferred from the v1.0 public operating model.' },
      { capability_id: 'FULL_RELATIONSHIP_DAG', status: 'NOT_IMPLEMENTED', reason: 'Deferred from the v1.0 public operating model.' },
    ],
    user_facing_disclosures,
    limitations: [
      'A runtime event proves that a wrapper recorded an operation; it does not prove the operation was correct, complete, or epistemically valid.',
      'No stage is marked PROVEN without independent, scope-specific validation evidence.',
      'NOT_ASSESSED means no mapped runtime event was observed; it does not prove the capability is NOT_IMPLEMENTED.',
      'Cryptographic integrity of the trace is separate from stage execution and answer correctness.',
    ],
  };
}
