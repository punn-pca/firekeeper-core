import { ACTIVE_AUDIT_EXPIRY_SQL, resolveAuditRetentionDays } from '../lib/auditRetention';
import { Hono, type Context } from 'hono';
import { getPlan, type PlanId } from '../../src/config/plans';
import { sha256Hex } from '../lib/crypto';
import { testXConnection } from '../lib/xEvidence';
import { appendAuditLog, isoNow, retentionExpiryIso, utcDateKey } from '../lib/db';
import { callLlmOnce, resolveProviderConfig } from '../lib/llm';
import { isConfiguredAdmin, requireAdmin, requireAuth } from '../middleware/auth';
import type { AuthUser, WorkerAppEnv } from '../types';
import { evaluatePcaTopicPolicy, loadPcaAccountPolicy } from '../services/pcaPolicyService';
import { inspectGovernanceText } from '../../src/shared/contracts/governanceInspection';
import { DecisionObjectSchema, validateDecisionObject } from '../../src/shared/contracts/decision';
import { sanitizeAuditEntryForStorage } from '../../src/utils/auditSanitizer';
import { hasApprovedDecision, workerDecisionApprovalHash } from '../services/decisionApprovalService';

export const POLICY_PROVIDERS = [
  'deepseek',
  'deepseek_vision',
  'openai',
  'anthropic',
  'gemini',
  'groq',
  'mistral',
  'perplexity',
  'openrouter',
  'ollama',
  'custom',
];

export interface AccountPolicy {
  allowedProviders: string[];
  approvalRequired: boolean;
  restrictedTopics: string[];
  updatedAt?: string | null;
  updatedBy?: string;
}

export const DEFAULT_ACCOUNT_POLICY: AccountPolicy = {
  allowedProviders: [
    'deepseek',
    'deepseek_vision',
    'openai',
    'anthropic',
    'gemini',
    'groq',
    'mistral',
    'perplexity',
    'openrouter',
    'ollama',
  ],
  approvalRequired: false,
  restrictedTopics: [],
  updatedAt: null,
};

export function parseAccountPolicy(value: any): AccountPolicy {
  if (
    !value ||
    !Array.isArray(value.allowedProviders) ||
    typeof value.approvalRequired !== 'boolean' ||
    !Array.isArray(value.restrictedTopics) ||
    value.allowedProviders.length > POLICY_PROVIDERS.length ||
    value.restrictedTopics.length > 100 ||
    value.allowedProviders.some((p: unknown) => typeof p !== 'string' || !POLICY_PROVIDERS.includes(p)) ||
    value.restrictedTopics.some((t: unknown) => typeof t !== 'string' || !t.trim() || t.length > 200)
  ) {
    throw new Error('INVALID_ACCOUNT_POLICY');
  }
  return {
    allowedProviders: [...new Set(value.allowedProviders)] as string[],
    approvalRequired: value.approvalRequired,
    restrictedTopics: [...new Set((value.restrictedTopics as string[]).map((t) => t.trim()))],
  };
}

export async function loadAccountPolicy(
  db: WorkerAppEnv['Bindings']['DB'],
  userId: string,
): Promise<AccountPolicy> {
  return loadPcaAccountPolicy(db, userId);
}

function effectivePlanId(user: AuthUser): PlanId {
  return user.role === 'admin' ? 'enterprise' : user.planId;
}

function canUseBusinessGovernance(planId: PlanId): boolean {
  return ['business', 'enterprise'].includes(planId);
}

function normalizeArticleSlug(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0E00-\u0E7F\s-]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 96);
}

function escapeHtml(value: unknown): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function checkThaiArticlePurity(markdown: string): { valid: boolean; reason?: string } {
  // Reject accidental CJK Han character leakage in Thai articles
  if (/[\u4E00-\u9FFF]/.test(markdown)) {
    return { valid: false, reason: 'พบตัวอักษรภาษาจีนปะปนในบทความภาษาไทย' };
  }
  return { valid: true };
}

export const adminRoutes = new Hono<WorkerAppEnv>();

// ── Admin Usage Analytics Dashboard (/api/admin/usage) ──────────────────────

adminRoutes.get('/api/admin/usage', requireAuth, requireAdmin, async (c) => {
  const now = new Date();
  const todayUtc = utcDateKey(now);
  const startOfTodayMs = new Date(`${todayUtc}T00:00:00.000Z`).getTime();
  const startOfWeekUtc = new Date(startOfTodayMs - 6 * 86_400_000).toISOString().slice(0, 10);

  const dailyMap = new Map<string, { analyses: number; newUsers: number; activeUsers: number }>();
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(startOfTodayMs - offset * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(d, { analyses: 0, newUsers: 0, activeUsers: 0 });
  }

  const [{ results: userRows }, { results: usageRows }, memberTotals, { results: newMemberRows }] = await Promise.all([
    c.env.DB.prepare(
      `WITH latest_users AS (
         SELECT id, email, role, created_at, last_login_at, last_active_at
         FROM users
         ORDER BY COALESCE(last_active_at, created_at) DESC, id ASC
         LIMIT 50
       )
       SELECT u.id, u.email, u.role, u.created_at, u.last_login_at,
              COALESCE(SUM(du.analysis_count), 0) AS totalAnalyses,
              COALESCE(SUM(du.pdf_count), 0) AS totalPdfs,
              MAX(du.updated_at) AS lastAnalysisAt
       FROM latest_users u
       LEFT JOIN daily_usage du ON du.user_id = u.id
       GROUP BY u.id
       ORDER BY COALESCE(u.last_active_at, u.created_at) DESC, u.id ASC`,
    ).all<{
      id: string;
      email: string;
      role: string;
      created_at: string;
      last_login_at: string | null;
      totalAnalyses: number;
      totalPdfs: number;
      lastAnalysisAt: string | null;
    }>(),
    c.env.DB.prepare(
      `SELECT usage_date, SUM(analysis_count) AS analyses, COUNT(DISTINCT user_id) AS activeUsers
       FROM daily_usage
       WHERE usage_date BETWEEN ? AND ?
       GROUP BY usage_date`,
    )
      .bind(startOfWeekUtc, todayUtc)
      .all<{ usage_date: string; analyses: number; activeUsers: number }>(),
    c.env.DB.prepare(
      `WITH usage_by_member AS (
         SELECT du.user_id, SUM(du.analysis_count) AS analyses, SUM(du.pdf_count) AS pdfs,
                MAX(du.updated_at) AS lastAnalysisAt
         FROM daily_usage du INNER JOIN users u ON u.id = du.user_id
         GROUP BY du.user_id
       )
       SELECT (SELECT COUNT(*) FROM users) AS totalMembers,
              COALESCE(SUM(analyses), 0) AS totalAnalyses,
              COUNT(CASE WHEN analyses > 0 OR pdfs > 0 OR lastAnalysisAt <> '' THEN 1 END) AS activeUsers,
              COUNT(CASE WHEN analyses >= 2 THEN 1 END) AS returningUsers
       FROM usage_by_member`,
    ).first<{ totalMembers: number; totalAnalyses: number; activeUsers: number; returningUsers: number }>(),
    c.env.DB.prepare(
      `SELECT date(created_at) AS createdDate, COUNT(*) AS newUsers
       FROM users
       WHERE date(created_at) BETWEEN ? AND ?
       GROUP BY date(created_at)`,
    ).bind(startOfWeekUtc, todayUtc).all<{ createdDate: string; newUsers: number }>(),
  ]);

  const formatThaiDate = (iso: string | null, fallback: string) => {
    if (!iso) return fallback;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? new Date(ms).toLocaleString('th-TH') : fallback;
  };

  const recentUsers = (userRows || []).map((u) => {
    const analysisCount = Number(u.totalAnalyses) || 0;
    const pdfAnalysisCount = Number(u.totalPdfs) || 0;
    const isActive = analysisCount > 0 || pdfAnalysisCount > 0 || Boolean(u.lastAnalysisAt);

    const isAdminUser = isConfiguredAdmin(c.env, u.id, u.email, u.role);
    return {
      uid: u.id,
      email: u.email,
      analysisCount,
      pdfAnalysisCount,
      isActive,
      role: isAdminUser ? 'admin' : 'member',
      createdAtText: formatThaiDate(u.created_at, '-'),
      lastLoginText: formatThaiDate(u.last_login_at, '-'),
      lastAnalysisText: formatThaiDate(u.lastAnalysisAt, 'ยังไม่เคยวิเคราะห์'),
    };
  });

  for (const row of usageRows || []) {
    const entry = dailyMap.get(row.usage_date);
    if (entry) {
      entry.analyses = Number(row.analyses) || 0;
      entry.activeUsers = Number(row.activeUsers) || 0;
    }
  }
  for (const row of newMemberRows || []) {
    const entry = dailyMap.get(row.createdDate);
    if (entry) entry.newUsers = Number(row.newUsers) || 0;
  }

  const dailyTrends = Array.from(dailyMap.entries()).map(([date, val]) => ({
    date: date.slice(5),
    ...val,
  }));
  const analysesToday = dailyMap.get(todayUtc)?.analyses || 0;
  const analysesThisWeek = Array.from(dailyMap.values()).reduce((sum, v) => sum + v.analyses, 0);
  const newMembersToday = dailyMap.get(todayUtc)?.newUsers || 0;
  const newMembersThisWeek = dailyTrends.reduce((sum, day) => sum + day.newUsers, 0);

  return c.json({
    success: true,
    summary: {
      totalMembers: Number(memberTotals?.totalMembers) || 0,
      activeUsers: Number(memberTotals?.activeUsers) || 0,
      newMembersToday,
      newMembersThisWeek,
      analysesToday,
      analysesThisWeek,
      totalAnalyses: Number(memberTotals?.totalAnalyses) || 0,
      returningUsers: Number(memberTotals?.returningUsers) || 0,
      dailyTrends,
      recentUsers,
      lastRefreshedAt: now.toLocaleTimeString('th-TH'),
    },
  });
});

// ── Admin Audit Reference Lookup (/api/admin/audit-lookup) ──────────────────

adminRoutes.get('/api/admin/audit-lookup', requireAuth, requireAdmin, async (c) => {
  const reference = String(c.req.query('reference') || '').trim();
  const isUserHash = /^[a-f0-9]{64}$/i.test(reference);
  const isExecutionId = /^(DEC|EXEC|exec|run)-[A-Za-z0-9-]{4,96}$/.test(reference);

  if (!isUserHash && !isExecutionId) {
    return c.json(
      { error: 'INVALID_AUDIT_REFERENCE', message: 'ระบุ UserIdHash แบบ SHA-256 หรือ ExecutionId ที่ถูกต้อง' },
      400,
    );
  }

  const asOf = isoNow();
  let targetUserId = '';
  if (isExecutionId) {
    const match = await c.env.DB.prepare(
      `SELECT user_id FROM pca_audit_logs WHERE (execution_id = ? OR id = ?) AND ${ACTIVE_AUDIT_EXPIRY_SQL} LIMIT 1`,
    )
      .bind(reference, reference, asOf)
      .first<{ user_id: string }>();
    if (!match) return c.json({ success: true, result: null });
    targetUserId = match.user_id;
  } else {
    const { results: allUsers } = await c.env.DB.prepare('SELECT id FROM users LIMIT 2000').all<{ id: string }>();
    for (const u of allUsers || []) {
      if ((await sha256Hex(u.id)) === reference.toLowerCase()) {
        targetUserId = u.id;
        break;
      }
    }
    if (!targetUserId) return c.json({ success: true, result: null });
  }

  const [userRow, { results: logRows }] = await Promise.all([
    c.env.DB.prepare('SELECT id, email, role FROM users WHERE id = ? LIMIT 1')
      .bind(targetUserId)
      .first<{ id: string; email: string; role: string }>(),
    c.env.DB.prepare(
      `SELECT id, execution_id, trace_id, model, log_level, governance_status, integrity_hash, payload_json, created_at
       FROM pca_audit_logs
       WHERE user_id = ? AND ${ACTIVE_AUDIT_EXPIRY_SQL} ${isExecutionId ? 'AND (execution_id = ? OR id = ?)' : ''}
       ORDER BY created_at DESC
       LIMIT 10`,
    )
      .bind(targetUserId, asOf, ...(isExecutionId ? [reference, reference] : []))
      .all<{
        id: string;
        execution_id: string;
        trace_id: string;
        model: string;
        log_level: string;
        governance_status: string;
        integrity_hash: string;
        payload_json: string;
        created_at: string;
      }>(),
  ]);

  const auditRecords = (logRows || []).map((r) => {
    let payload: any = {};
    try {
      payload = JSON.parse(r.payload_json);
    } catch {}
    return {
      executionId: r.execution_id,
      traceId: r.trace_id,
      timestamp: r.created_at,
      model: r.model,
      logLevel: r.log_level,
      durationMs: Number(payload.execution_time_ms) || 0,
      evidenceCount: Number(payload.input_summary?.document_chunks_used) || 0,
      conflictCount: 0,
      riskCount: 0,
      governanceStatus: r.governance_status,
      integrityStatus: r.integrity_hash ? 'SUMMARY_LINKS_VALID' : 'UNKNOWN',
    };
  });

  return c.json({
    success: true,
    result: {
      referenceType: isUserHash ? 'user_hash' : 'execution_id',
      user: {
        uid: targetUserId,
        email: userRow?.email || null,
        role:
          userRow && isConfiguredAdmin(c.env, userRow.id, userRow.email, userRow.role)
            ? 'admin'
            : 'member',
      },
      auditRecords,
    },
  });
});

// ── Business & Enterprise Governance Policy & Audit Endpoints ───────────────

adminRoutes.get('/api/admin/policy', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const planId = effectivePlanId(user);
  if (!canUseBusinessGovernance(planId)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'admin_policy', plan: planId, upgradeRequired: true }, 403);
  }
  const policy = await loadAccountPolicy(c.env.DB, user.userId);
  return c.json({ policy });
});

adminRoutes.put('/api/admin/policy', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const planId = effectivePlanId(user);
  if (!canUseBusinessGovernance(planId)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'admin_policy', plan: planId, upgradeRequired: true }, 403);
  }

  const rawBody = await c.req.json().catch(() => null);
  let validated: AccountPolicy;
  try {
    validated = parseAccountPolicy(rawBody);
  } catch {
    return c.json({ error: 'INVALID_ACCOUNT_POLICY' }, 400);
  }

  const now = isoNow();
  const policy: AccountPolicy = { ...validated, updatedAt: now, updatedBy: user.userId };
  await c.env.DB.prepare(
    `INSERT INTO account_policies (user_id, policy_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET policy_json = excluded.policy_json, updated_at = excluded.updated_at`,
  )
    .bind(user.userId, JSON.stringify(policy), now)
    .run();

  return c.json({ policy });
});

adminRoutes.get('/api/admin/governance-dashboard', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectivePlanId(user));
  if (!canUseBusinessGovernance(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'admin_policy', plan: plan.id, upgradeRequired: true }, 403);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT wa.status, COUNT(*) AS cnt
     FROM workspace_approvals wa
     JOIN workspaces w ON w.id = wa.workspace_id
     LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = ?
     WHERE w.owner_id = ? OR wm.user_id = ? OR wa.requested_by = ?
     GROUP BY wa.status`,
  )
    .bind(user.userId, user.userId, user.userId, user.userId)
    .all<{ status: string; cnt: number }>();

  const counts = { total: 0, pending: 0, approved: 0, rejected: 0 };
  for (const r of results || []) {
    const n = Number(r.cnt) || 0;
    counts.total += n;
    const st = String(r.status || '').toUpperCase();
    if (st === 'PENDING') counts.pending += n;
    else if (st === 'APPROVED') counts.approved += n;
    else if (st === 'REJECTED') counts.rejected += n;
  }

  return c.json({
    plan: plan.id,
    approvalCounts: counts,
    retentionDays: plan.retentionDays,
    maxMembers: plan.maxMembers,
  });
});

adminRoutes.get('/api/admin/audit', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectivePlanId(user));
  if (!canUseBusinessGovernance(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'audit_log', plan: plan.id, upgradeRequired: true }, 403);
  }

  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
  const { results } = await c.env.DB.prepare(
    `SELECT id, execution_id, trace_id, model, log_level, governance_status, integrity_hash, prev_hash, payload_json, created_at
     FROM pca_audit_logs
     WHERE user_id = ? AND ${ACTIVE_AUDIT_EXPIRY_SQL}
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(user.userId, isoNow(), limit)
    .all<{
      id: string;
      execution_id: string;
      trace_id: string;
      model: string;
      log_level: string;
      governance_status: string;
      integrity_hash: string;
      prev_hash: string;
      payload_json: string;
      created_at: string;
    }>();

  const logs = await Promise.all(
    (results || []).map(async (row) => {
      let payload: any = {};
      try {
        payload = JSON.parse(row.payload_json);
      } catch {}
      const expectedHash = await sha256Hex(
        `${row.prev_hash}|${row.id}|${user.userId}|${row.created_at}|${row.payload_json}`,
      );
      return {
        id: row.id,
        created_at: row.created_at,
        logging_level: row.log_level,
        model: row.model,
        user_input: payload.question || payload.input_summary?.topic_preview || row.execution_id,
        integrity_hash: row.integrity_hash,
        prev_hash: row.prev_hash,
        integrity_verification: {
          status: expectedHash === row.integrity_hash ? 'SUMMARY_LINKS_VALID' : 'HASH_MISMATCH',
        },
      };
    }),
  );

  return c.json({
    retentionDays: Number(c.env.AUDIT_LOG_RETENTION_DAYS) || plan.retentionDays || 365,
    logs,
  });
});

adminRoutes.get('/api/admin/security-events', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectivePlanId(user));
  if (!canUseBusinessGovernance(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'audit_log', plan: plan.id, upgradeRequired: true }, 403);
  }

  const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
  const { results } = await c.env.DB.prepare(
    `SELECT id, event_type AS eventType, resource_id AS resourceId, detail_json AS detailJson, created_at AS createdAt
     FROM security_events
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(user.userId, limit)
    .all();

  return c.json({ events: results || [] });
});

// ── Admin X Status & System Diagnostics & Integrity Endpoints ───────────────

adminRoutes.get('/api/admin/x/status', requireAuth, requireAdmin, async (c) => {
  // Verify the actual X v2 recent-search endpoint; presence of a secret alone is not connectivity.
  const result = await testXConnection(c.env);
  return c.json(result, result.ok ? 200 : result.status === 'NOT_CONFIGURED' || result.status === 'DISABLED' ? 200 : 502);
});

adminRoutes.get('/api/system/diagnostics', requireAuth, requireAdmin, async (c) => {
  let d1Ok = false;
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    d1Ok = true;
  } catch {}

  return c.json({
    system: 'FIREKEEPER Core Engine (Cloudflare Workers)',
    version: '2.0.0-cloudflare-d1',
    timestamp: isoNow(),
    status: d1Ok ? 'OPERATIONAL' : 'DEGRADED',
    modes: {
      offlineOnly: false,
      d1Available: d1Ok,
      r2Available: Boolean(c.env.BUCKET),
    },
    models: {
      deepseekStandard: { available: Boolean(c.env.DEEPSEEK_API_KEY), model: 'deepseek-chat' },
      gemini: { available: Boolean(c.env.GEMINI_API_KEY), model: 'gemini-2.5-flash' },
      openai: { available: Boolean(c.env.OPENAI_API_KEY), model: 'gpt-4o-mini' },
      anthropic: { available: Boolean(c.env.ANTHROPIC_API_KEY), model: 'claude-3-7-sonnet-20250219' },
    },
    governance: {
      pcaPipelineStages: 12,
      coreInvariant: 'IMPLEMENTED ≠ VERIFIED ≠ CERTIFIED',
      standards: ['ISO/IEC 42001:2023', 'NIST AI RMF 1.0', 'PDPA Compliance'],
      epistemicTaxonomyLayers: 16,
      safetyHardStopGate: 'Level-3 Hard Stop Active',
    },
  });
});

adminRoutes.post('/api/governance/verify-integrity', requireAuth, async (c) => {
  const body: { query?: string; content?: string; executionTrace?: unknown } =
    await c.req.json().catch(() => ({}));
  const textToAudit = String(body.content || body.query || '');
  if (!textToAudit.trim()) {
    return c.json({ error: 'content or query is required for governance verification' }, 400);
  }

  return c.json({
    verifiedAt: isoNow(),
    auditId: `audit-ver-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
    ...inspectGovernanceText(textToAudit, body.executionTrace),
  });
});

adminRoutes.post('/api/audit/decision', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body || !body.decision) return c.json({ error: 'DECISION_REQUIRED' }, 400);
  const validation = validateDecisionObject(body.decision);
  if (validation.status !== 'PASS') {
    return c.json({ error: 'DECISION_VALIDATION_FAILED', validation }, validation.status === 'ESCALATE' ? 409 : 422);
  }
  const { human_decision: _ignored, ...decision } = DecisionObjectSchema.parse(body.decision);
  let policy;
  try {
    policy = await loadPcaAccountPolicy(c.env.DB, user.userId);
  } catch {
    return c.json({ error: 'POLICY_STORAGE_UNAVAILABLE' }, 503);
  }
  if (evaluatePcaTopicPolicy(policy, [JSON.stringify(decision)]).allowed === false) {
    return c.json({ error: 'POLICY_TOPIC_RESTRICTED' }, 403);
  }
  const { workspaceId, approvalId } = body;
  if (policy.approvalRequired) {
    if (typeof workspaceId !== 'string' || typeof approvalId !== 'string' || !workspaceId || !approvalId) {
      return c.json({ error: 'APPROVAL_REQUIRED' }, 409);
    }
    try {
      if (!await hasApprovedDecision(c.env.DB, user.userId, workspaceId, approvalId, decision)) {
        return c.json({ error: 'APPROVAL_REQUIRED' }, 409);
      }
    } catch {
      return c.json({ error: 'APPROVAL_STORAGE_UNAVAILABLE' }, 503);
    }
  }
  const plan = getPlan(effectivePlanId(user));
  const auditDays = resolveAuditRetentionDays(plan, user.isGuest, c.env.AUDIT_LOG_RETENTION_DAYS);
  const executionId = String(body.execution_id || body.decisionId || `DEC-${crypto.randomUUID().slice(0, 12)}`).slice(0, 128);
  const status = policy.approvalRequired ? 'HUMAN_APPROVED' : 'STRUCTURE_VALIDATED_ADVISORY';
  const record = await appendAuditLog(c.env.DB, {
    userId: user.userId,
    executionId,
    traceId: executionId,
    model: 'human-governed',
    governanceStatus: status,
    payload: sanitizeAuditEntryForStorage({
      decision, validation, decisionUseStatus: status,
      ...(policy.approvalRequired ? { workspaceId, approvalId, decisionHash: await workerDecisionApprovalHash(decision) } : {}),
    }),
    expiresAt: retentionExpiryIso(auditDays),
  });
  return c.json({ success: true, id: record.id, auditId: record.id, integrityHash: record.integrityHash, validation, decisionUseStatus: status });
});

// ── Admin Article Studio & Public Article SSR (/api/admin/articles/*) ───────

adminRoutes.get('/api/admin/articles', requireAuth, requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT slug AS id, slug, title, markdown, content_hash AS contentHash,
            created_by AS createdBy, model, lens_summary AS lensSummary,
            published_at AS publishedAt, created_at AS createdAt, updated_at AS updatedAt
     FROM public_articles
     WHERE deleted_at IS NULL
     ORDER BY updated_at DESC
     LIMIT 200`,
  ).all();

  return c.json({ articles: results || [] });
});

adminRoutes.post('/api/admin/articles/generate', requireAuth, requireAdmin, async (c) => {
  const body: { topic?: string; sourceText?: string; language?: string } =
    await c.req.json().catch(() => ({}));
  const topic = String(body.topic || '').trim().slice(0, 500);
  const sourceText = String(body.sourceText || '').trim().slice(0, 50_000);
  const language = body.language === 'en' ? 'English' : 'Thai';

  if (!topic && !sourceText) {
    return c.json({ error: 'ARTICLE_INPUT_REQUIRED', message: 'ระบุหัวข้อหรือข้อความต้นทางก่อนสร้างบทความ' }, 400);
  }

  try {
    const config = resolveProviderConfig(c.env, {});
    const { text } = await callLlmOnce(
      config,
      [
        {
          role: 'system',
          content: `You are FIREKEEPER's public article drafting assistant. Write a ${language} Markdown article for public publication. Begin with exactly one # title. Use a clear, non-promotional voice. Distinguish observed/source-backed material from interpretation; mark uncertainty; never invent citations, statistics, or compliance claims. For Thai output, use Thai prose without Chinese/Japanese Han characters.`,
        },
        {
          role: 'user',
          content: `Topic: ${topic || 'Derive a precise title from the supplied source'}\n\nSource material:\n${sourceText || '(No source material supplied.)'}`,
        },
      ],
      { temperature: 0.35, maxTokens: 4096 },
    );

    const markdown = text.trim().slice(0, 50_000);
    if (!markdown) throw new Error('Empty article draft');

    if (language === 'Thai') {
      const purity = checkThaiArticlePurity(markdown);
      if (!purity.valid) {
        return c.json({ error: 'ARTICLE_LANGUAGE_QA_FAILED', message: purity.reason, issues: [purity.reason] }, 422);
      }
    }

    const titleMatch = markdown.match(/^#\s+(.+)$/m);
    const title = (titleMatch?.[1] || topic || 'FIREKEEPER Article').replace(/[*_`]/g, '').trim().slice(0, 180);
    const slug =
      normalizeArticleSlug(title) || `article-${(await sha256Hex(`${title}:${Date.now()}`)).slice(0, 12)}`;

    return c.json({
      success: true,
      title,
      slug,
      markdown,
      model: `${config.provider}/${config.model}`,
      lensSummary:
        'Draft generated with a claim/evidence, uncertainty, and conditional-recommendation boundary. Human review is required before publication.',
    });
  } catch (err) {
    return c.json(
      {
        error: 'ARTICLE_GENERATION_FAILED',
        message: err instanceof Error ? err.message : 'ไม่สามารถสร้างร่างบทความได้ โปรดตรวจการตั้งค่า AI API Key',
      },
      502,
    );
  }
});

adminRoutes.post('/api/admin/articles/publish', requireAuth, requireAdmin, async (c) => {
  const user = c.get('authUser')!;
  const body: { title?: string; slug?: string; markdown?: string; model?: string; lensSummary?: string } =
    await c.req.json().catch(() => ({}));

  const title = String(body.title || '').trim().slice(0, 180);
  const markdown = String(body.markdown || '').trim().slice(0, 50_000);
  if (!title || !markdown) {
    return c.json({ error: 'INVALID_ARTICLE', message: 'ชื่อและเนื้อหาบทความต้องครบถ้วน' }, 400);
  }

  if (/[\u0E00-\u0E7F]/.test(markdown)) {
    const purity = checkThaiArticlePurity(markdown);
    if (!purity.valid) {
      return c.json({ error: 'ARTICLE_LANGUAGE_QA_FAILED', message: purity.reason, issues: [purity.reason] }, 422);
    }
  }

  const slug =
    normalizeArticleSlug(body.slug || title) ||
    `article-${(await sha256Hex(`${title}:${Date.now()}`)).slice(0, 12)}`;
  const contentHash = await sha256Hex(markdown);
  const now = isoNow();

  await c.env.DB.prepare(
    `INSERT INTO public_articles (slug, title, markdown, content_hash, created_by, model, lens_summary, published_at, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(slug) DO UPDATE SET
       title = excluded.title,
       markdown = excluded.markdown,
       content_hash = excluded.content_hash,
       model = excluded.model,
       lens_summary = excluded.lens_summary,
       published_at = excluded.published_at,
       updated_at = excluded.updated_at,
       deleted_at = NULL`,
  )
    .bind(
      slug,
      title,
      markdown,
      contentHash,
      user.userId,
      body.model ? String(body.model).slice(0, 120) : null,
      body.lensSummary ? String(body.lensSummary).slice(0, 500) : null,
      now,
      now,
      now,
    )
    .run();

  return c.json({
    success: true,
    slug,
    publicUrl: `/publication?article=${encodeURIComponent(slug)}`,
    htmlUrl: `/publication?article=${encodeURIComponent(slug)}`,
  });
});

adminRoutes.put('/api/admin/articles/:slug', requireAuth, requireAdmin, async (c) => {
  const currentSlug = normalizeArticleSlug(c.req.param('slug'));
  const body: { title?: string; slug?: string; markdown?: string; model?: string; lensSummary?: string } =
    await c.req.json().catch(() => ({}));

  const title = String(body.title || '').trim().slice(0, 180);
  const nextSlug = normalizeArticleSlug(body.slug || title);
  const markdown = String(body.markdown || '').trim().slice(0, 50_000);

  if (!currentSlug || !title || !nextSlug || !markdown) {
    return c.json({ error: 'INVALID_ARTICLE', message: 'ชื่อ slug และเนื้อหาบทความต้องครบถ้วน' }, 400);
  }

  const existing = await c.env.DB.prepare(
    'SELECT slug, created_by, created_at, published_at, model, lens_summary FROM public_articles WHERE slug = ? AND deleted_at IS NULL LIMIT 1',
  )
    .bind(currentSlug)
    .first<{
      slug: string;
      created_by: string;
      created_at: string;
      published_at: string;
      model: string | null;
      lens_summary: string | null;
    }>();

  if (!existing) {
    return c.json({ error: 'ARTICLE_NOT_FOUND' }, 404);
  }

  const contentHash = await sha256Hex(markdown);
  const now = isoNow();

  if (nextSlug !== currentSlug) {
    const collision = await c.env.DB.prepare(
      'SELECT slug FROM public_articles WHERE slug = ? AND deleted_at IS NULL LIMIT 1',
    )
      .bind(nextSlug)
      .first();
    if (collision) {
      return c.json({ error: 'ARTICLE_SLUG_EXISTS', message: 'slug นี้ถูกใช้งานแล้ว' }, 409);
    }

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO public_articles (slug, title, markdown, content_hash, created_by, model, lens_summary, published_at, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(slug) DO UPDATE SET
           title = excluded.title, markdown = excluded.markdown, content_hash = excluded.content_hash,
           model = excluded.model, lens_summary = excluded.lens_summary, updated_at = excluded.updated_at, deleted_at = NULL`,
      ).bind(
        nextSlug,
        title,
        markdown,
        contentHash,
        existing.created_by,
        body.model ?? existing.model,
        body.lensSummary ?? existing.lens_summary,
        existing.published_at,
        existing.created_at,
        now,
      ),
      c.env.DB.prepare('UPDATE public_articles SET deleted_at = ?, updated_at = ? WHERE slug = ?').bind(
        now,
        now,
        currentSlug,
      ),
    ]);
  } else {
    await c.env.DB.prepare(
      `UPDATE public_articles
       SET title = ?, markdown = ?, content_hash = ?, model = ?, lens_summary = ?, updated_at = ?
       WHERE slug = ?`,
    )
      .bind(title, markdown, contentHash, body.model ?? existing.model, body.lensSummary ?? existing.lens_summary, now, currentSlug)
      .run();
  }

  return c.json({ success: true, slug: nextSlug, publicUrl: `/publication?article=${encodeURIComponent(nextSlug)}` });
});

adminRoutes.delete('/api/admin/articles/:slug', requireAuth, requireAdmin, async (c) => {
  const slug = normalizeArticleSlug(c.req.param('slug'));
  if (!slug) return c.json({ error: 'INVALID_ARTICLE_SLUG' }, 400);

  const now = isoNow();
  const res = await c.env.DB.prepare(
    'UPDATE public_articles SET deleted_at = ?, updated_at = ? WHERE slug = ? AND deleted_at IS NULL',
  )
    .bind(now, now, slug)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return c.json({ error: 'ARTICLE_NOT_FOUND' }, 404);
  }
  return c.json({ success: true, deleted: true, slug });
});

adminRoutes.get('/articles/:slug', (c) => {
  const slug = normalizeArticleSlug(c.req.param('slug'));
  return c.redirect(`/publication?article=${encodeURIComponent(slug)}`, 302);
});

export async function renderPublicArticleSsrIfPresent(c: Context<WorkerAppEnv>): Promise<Response | null> {
  const slug = normalizeArticleSlug(c.req.query('article'));
  if (!slug) return null;

  const article = await c.env.DB.prepare(
    'SELECT slug, title, markdown, published_at FROM public_articles WHERE slug = ? AND deleted_at IS NULL LIMIT 1',
  )
    .bind(slug)
    .first<{ slug: string; title: string; markdown: string; published_at: string }>();

  if (!article) return null;

  const plain = article.markdown.replace(/[#*_`>[\]]/g, '').replace(/\s+/g, ' ').trim();
  const description = escapeHtml(plain.slice(0, 180));
  const title = escapeHtml(article.title);
  const contentHtml = article.markdown
    .split(/\n\s*\n/)
    .map((block) => {
      const val = block.trim();
      if (!val) return '';
      if (val.startsWith('# ')) return `<h1>${escapeHtml(val.slice(2))}</h1>`;
      if (val.startsWith('## ')) return `<h2>${escapeHtml(val.slice(3))}</h2>`;
      if (val.startsWith('### ')) return `<h3>${escapeHtml(val.slice(4))}</h3>`;
      return `<p>${escapeHtml(val).replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
  const canonical = `https://firekeeper.site/publication?article=${encodeURIComponent(slug)}`;

  return c.html(
    `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${title} · FIRE KEEPER</title><meta name="description" content="${description}"><link rel="canonical" href="${canonical}"><meta property="og:type" content="article"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${canonical}"><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px;line-height:1.8;color:#e5e7eb;background:#0b0d10}h1{line-height:1.2}p{white-space:normal}</style></head><body><main><div>FIRE KEEPER · PUBLICATION</div>${contentHtml}<hr><small>เผยแพร่โดย FIREKEEPER · เนื้อหาต้องผ่านการตรวจทานโดยมนุษย์</small></main></body></html>`,
  );
}
