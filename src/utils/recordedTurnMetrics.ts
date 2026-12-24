/** Presentation only: do not resolve historical model IDs through today's defaults/aliases. */
export function recordedModelLabel(model: unknown): string {
  if (typeof model !== 'string' || !model.trim() || /^(?:unknown|n\/a)$/i.test(model.trim())) return 'N/A';
  const id = model.trim();
  // Worker canonical direct DeepSeek tag repeats the provider; legacy traces store the bare ID.
  return /^deepseek\/deepseek-/i.test(id) ? id.slice('deepseek/'.length) : id;
}

export function measuredDuration(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function durationMilliseconds(value: unknown): string {
  const duration = measuredDuration(value);
  return duration === null ? 'N/A' : `${duration} ms`;
}

/** Recorded model-stage duration, not remote provider-exclusive compute time. */
export function recordedLlmStageDuration(stages?: ReadonlyArray<{ name: string; status: string; duration_ms: number }>): number | null {
  const modelStages = stages?.filter(stage => stage.name === 'model_reasoning') ?? [];
  if (modelStages.length !== 1 || modelStages[0].status !== 'COMPLETED') return null;
  return measuredDuration(modelStages[0].duration_ms);
}
