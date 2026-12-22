import type { WorkerEnv } from '../types';

export const PROVIDER_DIAGNOSTIC_WINDOW_SECONDS = 60;
export const PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW = 12;

/** Atomically consume a per-account allowance shared by both diagnostic routes. */
export async function takeProviderDiagnosticAllowance(
  db: WorkerEnv['DB'],
  userId: string,
  nowMs = Date.now(),
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = Math.floor(nowMs / 1000);
  const windowStart = Math.floor(now / PROVIDER_DIAGNOSTIC_WINDOW_SECONDS)
    * PROVIDER_DIAGNOSTIC_WINDOW_SECONDS;
  const result = await db.prepare(`
    INSERT INTO provider_diagnostic_limits (user_id, window_start, request_count)
    VALUES (?, ?, 1)
    ON CONFLICT (user_id) DO UPDATE SET
      window_start = excluded.window_start,
      request_count = CASE
        WHEN provider_diagnostic_limits.window_start < excluded.window_start THEN 1
        ELSE provider_diagnostic_limits.request_count + 1
      END
    WHERE provider_diagnostic_limits.window_start < excluded.window_start
       OR (provider_diagnostic_limits.window_start = excluded.window_start
           AND provider_diagnostic_limits.request_count < ?)
  `).bind(userId, windowStart, PROVIDER_DIAGNOSTIC_REQUESTS_PER_WINDOW).run();
  if (!result.success) throw new Error('PROVIDER_DIAGNOSTICS_UNAVAILABLE');
  return {
    allowed: result.meta.changes === 1,
    retryAfter: windowStart + PROVIDER_DIAGNOSTIC_WINDOW_SECONDS - now,
  };
}
