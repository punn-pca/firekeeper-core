import type { DecisionExecutionTrace } from '../types';

/** Keep the original trace intact; export metadata must not alter its hash chain. */
export function serializeTraceJson(trace: DecisionExecutionTrace, recorded: boolean): string {
  return JSON.stringify({
    export_schema: 'FIRE_KEEPER_TRACE_EXPORT_V1',
    trace_origin: recorded ? 'RECORDED_EXECUTION_TRACE' : 'RECONSTRUCTED_FROM_ANSWER',
    runtime_stages_present: Boolean(trace.runtime_stages?.length),
    trace,
  }, null, 2);
}

export function traceJsonFilename(executionId: string): string {
  return `FIRE_KEEPER_Execution_Trace_${executionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'unknown'}.json`;
}

export function downloadTraceJson(trace: DecisionExecutionTrace, recorded: boolean): void {
  const url = URL.createObjectURL(new Blob([serializeTraceJson(trace, recorded)], {
    type: 'application/json;charset=utf-8',
  }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = traceJsonFilename(trace.execution_id);
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // Safari may consume the Blob asynchronously after the click.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
