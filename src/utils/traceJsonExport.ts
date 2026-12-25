import type { DecisionExecutionTrace } from '../types';

type AndroidTraceBridge = {
  __FIREKEEPER_ANDROID_EXPORT_V1__?: boolean;
  __FIREKEEPER_ANDROID_TRACE_JSON_V1__?: boolean;
  ReactNativeWebView?: { postMessage?: (message: string) => void };
};

export class AndroidTraceJsonExportUnavailable extends Error {}

/** Older Android wrappers only know HTML; never send them a Blob they cannot save. */
export function requestAndroidTraceJsonExport(
  filename: string, json: string,
  bridge: AndroidTraceBridge | undefined = typeof window === 'undefined' ? undefined : window as Window & AndroidTraceBridge,
): boolean {
  if (bridge?.__FIREKEEPER_ANDROID_TRACE_JSON_V1__ !== true) {
    if (bridge?.__FIREKEEPER_ANDROID_EXPORT_V1__ === true || bridge?.ReactNativeWebView) {
      throw new AndroidTraceJsonExportUnavailable();
    }
    return false;
  }
  if (typeof bridge.ReactNativeWebView?.postMessage !== 'function') throw new AndroidTraceJsonExportUnavailable();
  try {
    bridge.ReactNativeWebView.postMessage(JSON.stringify({ type: 'FIREKEEPER_EXPORT_TRACE_JSON_V1', filename, json }));
  } catch {
    throw new AndroidTraceJsonExportUnavailable();
  }
  return true;
}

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
  const json = serializeTraceJson(trace, recorded);
  const filename = traceJsonFilename(trace.execution_id);
  if (requestAndroidTraceJsonExport(filename, json)) return;
  const url = URL.createObjectURL(new Blob([json], {
    type: 'application/json;charset=utf-8',
  }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // Safari may consume the Blob asynchronously after the click.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
