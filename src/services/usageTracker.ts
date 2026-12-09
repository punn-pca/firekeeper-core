import { fetchWithAuthorization } from '../config/authFetch';

export interface UserUsageProfile {
  uid: string;
  email?: string | null;
  createdAt: any;
  lastLoginAt: any;
  lastAnalysisAt?: any;
  lastActiveAt?: any;
  analysisCount: number;
  pdfAnalysisCount: number;
  activeEventsCount: number;
  role: 'member' | 'admin';
}

export interface AdminAnalyticsSummary {
  totalMembers: number;
  activeUsers: number;
  newMembersToday: number;
  newMembersThisWeek: number;
  analysesToday: number;
  analysesThisWeek: number;
  totalAnalyses: number;
  returningUsers: number;
  dailyTrends: Array<{
    date: string;
    analyses: number;
    newUsers: number;
    activeUsers: number;
  }>;
  recentUsers: Array<{
    uid: string;
    email: string;
    createdAtText: string;
    lastLoginText: string;
    lastAnalysisText: string;
    analysisCount: number;
    pdfAnalysisCount: number;
    isActive: boolean;
    role: string;
  }>;
  lastRefreshedAt: string;
}

/**
 * Signup, login, usage counts, and PCA audit logs are persisted authoritatively
 * by Cloudflare Workers into D1 during /api/auth/* and /api/pca/stream.
 * These client hooks remain as clean no-ops for UI caller compatibility.
 */
export async function recordUserSignUp(_user: { uid: string; email?: string | null }): Promise<void> {}
export async function recordUserLogin(_user: { uid: string; email?: string | null }): Promise<void> {}
export async function recordAnalysisStarted(_uid: string): Promise<void> {}
export async function recordAnalysisCompleted(_uid: string, _options: { hasPdf?: boolean } = {}): Promise<void> {}
export async function recordPdfUploaded(_uid: string): Promise<void> {}
export async function recordQuestionSubmitted(_uid: string): Promise<void> {}
export async function recordPcaAuditLog(_uid: string, _log: any): Promise<void> {}

export async function fetchAdminAnalyticsSummary(): Promise<AdminAnalyticsSummary> {
  const response = await fetchWithAuthorization('/api/admin/usage', {
    headers: { Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.summary) {
    throw new Error(payload?.message || 'ไม่สามารถโหลดสถิติผู้ดูแลระบบได้');
  }
  return payload.summary as AdminAnalyticsSummary;
}

export interface AdminXStatus {
  status: 'CONNECTED' | 'DISABLED' | 'NOT_CONFIGURED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'RATE_LIMITED' | 'ERROR';
  ok: boolean;
  enabled: boolean;
  httpStatus?: number;
  message: string;
}

export async function testAdminXConnection(): Promise<AdminXStatus> {
  const response = await fetchWithAuthorization('/api/admin/x/status', {
    headers: { Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => ({}));
  if (!payload?.status) {
    throw new Error(payload?.message || 'ไม่สามารถตรวจสอบ X API ได้');
  }
  return payload as AdminXStatus;
}

export interface AdminAuditLookupResult {
  referenceType: 'user_hash' | 'execution_id';
  user: { uid: string; email: string | null; role: string };
  auditRecords: Array<{
    executionId: string;
    traceId: string;
    timestamp: string | null;
    model: string;
    logLevel: string;
    durationMs: number;
    evidenceCount: number;
    conflictCount: number;
    riskCount: number;
    governanceStatus: string;
    integrityStatus: string;
  }>;
}

export async function lookupAdminAuditReference(reference: string): Promise<AdminAuditLookupResult | null> {
  const response = await fetchWithAuthorization(`/api/admin/audit-lookup?reference=${encodeURIComponent(reference)}`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.message || 'ไม่สามารถค้นหา audit reference ได้');
  return payload?.result || null;
}
