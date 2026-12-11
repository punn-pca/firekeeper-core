/**
 * Minimal, truthful execution trace for the Cloudflare Worker runtime.
 *
 * This records only operations that actually execute in this route. It must not
 * be interpreted as evidence that the Express 12-stage PCA pipeline ran.
 */
export type WorkerTraceStatus = 'COMPLETED' | 'FAILED';

export interface WorkerTraceEntry {
  stage: 'context_hydration' | 'model_reasoning' | 'epistemic_standardization';
  stage_number: number;
  status: WorkerTraceStatus;
  attempted: true;
  timestamp: string;
  start_time_ms: number;
  end_time_ms: number;
  duration_ms: number;
  executionType: 'CONTEXT_RETRIEVAL' | 'LLM_GENERATION' | 'RULE_CHECK';
  output: Record<string, number | string | boolean | null>;
}

export function createWorkerTraceEntry(params: {
  stage: WorkerTraceEntry['stage'];
  startedAtMs: number;
  endedAtMs: number;
  status: WorkerTraceStatus;
  output?: WorkerTraceEntry['output'];
}): WorkerTraceEntry {
  const stageNumber =
    params.stage === 'context_hydration'
      ? 1
      : params.stage === 'model_reasoning'
        ? 2
        : 3;
  const executionType: WorkerTraceEntry['executionType'] =
    params.stage === 'context_hydration'
      ? 'CONTEXT_RETRIEVAL'
      : params.stage === 'model_reasoning'
        ? 'LLM_GENERATION'
        : 'RULE_CHECK';
  const endTime = Math.max(params.startedAtMs, params.endedAtMs);
  return {
    stage: params.stage,
    stage_number: stageNumber,
    status: params.status,
    attempted: true,
    timestamp: new Date(endTime).toISOString(),
    start_time_ms: params.startedAtMs,
    end_time_ms: endTime,
    duration_ms: endTime - params.startedAtMs,
    executionType,
    output: params.output || {},
  };
}
