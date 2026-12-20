import type { WorkerAppEnv } from '../types';
type PcaDb = WorkerAppEnv['Bindings']['DB'];

import {
  appendAuditLog,
  completeAnalysisRequest,
  incrementDailyUsage,
  retentionExpiryIso,
  touchUserActivity,
} from '../lib/db';

export async function persistPcaAuditAndUsage(input: {
  db: PcaDb;
  userId: string;
  executionId: string;
  traceId: string;
  model: string;
  payload: Record<string, unknown>;
  auditRetentionDays: number;
  analysisRequestId: string;
  hasPdf: boolean;
  governanceStatus?: string;
}) {
  const auditRecord = await appendAuditLog(input.db, {
    userId: input.userId,
    executionId: input.executionId,
    traceId: input.traceId,
    model: input.model,
    governanceStatus: input.governanceStatus || 'ADVISORY_COMPLETED',
    payload: input.payload,
    expiresAt: retentionExpiryIso(input.auditRetentionDays),
  });

  // Count completion before releasing the in-flight reservation. The temporary
  // overlap is conservative; completing first could admit requests over quota.
  await incrementDailyUsage(input.db, input.userId, input.hasPdf);
  await completeAnalysisRequest(input.db, input.analysisRequestId, input.userId);
  await touchUserActivity(input.db, input.userId);

  return { integrityHash: auditRecord.integrityHash, prevHash: auditRecord.prevHash };
}
