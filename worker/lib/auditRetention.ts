import type { PlanDefinition } from '../../src/config/plans';

export const GUEST_AUDIT_RETENTION_DAYS = 3;
const DEFAULT_ENTERPRISE_AUDIT_RETENTION_DAYS = 365;

/** Paid and Free plan windows take precedence over the deployment fallback. */
export function resolveAuditRetentionDays(
  plan: Pick<PlanDefinition, 'retentionDays'>,
  isGuest: boolean,
  enterpriseFallback?: string,
): number {
  if (isGuest) return GUEST_AUDIT_RETENTION_DAYS;
  if (plan.retentionDays > 0) return plan.retentionDays;
  const days = Number(enterpriseFallback);
  return Number.isSafeInteger(days) && days > 0 && days <= 36_500
    ? days
    : DEFAULT_ENTERPRISE_AUDIT_RETENTION_DAYS;
}

// D1 audit writers persist ISO UTC timestamps; evaluate the stored expiry as-is.
export const ACTIVE_AUDIT_EXPIRY_SQL = '(expires_at IS NULL OR expires_at > ?)';
