import { Hono } from 'hono';
import { getPlan, hasPlanFeature, type PlanId } from '../../src/config/plans';
import { sha256Hex } from '../lib/crypto';
import { DecisionObjectSchema } from '../../src/shared/contracts/decision';
import { workerDecisionApprovalHash } from '../services/decisionApprovalService';
import { isoNow } from '../lib/db';
import { requireAuth } from '../middleware/auth';
import type { AuthUser, WorkerAppEnv } from '../types';

type WorkspaceRole = 'owner' | 'reviewer' | 'analyst' | 'viewer';

function effectiveUserPlanId(user: AuthUser): PlanId {
  return user.role === 'admin' ? 'enterprise' : user.planId;
}

function canUseWorkspaces(planId: PlanId): boolean {
  return ['team', 'business', 'enterprise'].includes(planId);
}

function canRequestApproval(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'reviewer' || role === 'analyst';
}

function canReviewApproval(role: WorkspaceRole | null): boolean {
  return role === 'owner' || role === 'reviewer';
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

async function loadWorkspaceWithMembers(db: WorkerAppEnv['Bindings']['DB'], workspaceId: string) {
  const ws = await db
    .prepare('SELECT id, owner_id, name, created_at, updated_at FROM workspaces WHERE id = ? LIMIT 1')
    .bind(workspaceId)
    .first<{ id: string; owner_id: string; name: string; created_at: string; updated_at: string }>();

  if (!ws) return null;

  const { results } = await db
    .prepare('SELECT user_id AS userId, role, added_at AS addedAt FROM workspace_members WHERE workspace_id = ? ORDER BY added_at ASC')
    .bind(workspaceId)
    .all<{ userId: string; role: WorkspaceRole; addedAt: string }>();

  const members = results || [];
  if (!members.some((m) => m.userId === ws.owner_id)) {
    members.unshift({ userId: ws.owner_id, role: 'owner', addedAt: ws.created_at });
  }

  return {
    id: ws.id,
    name: ws.name,
    ownerId: ws.owner_id,
    members,
    memberIds: members.map((m) => m.userId),
    createdAt: ws.created_at,
    updatedAt: ws.updated_at,
  };
}

function resolveMemberRole(
  workspace: { ownerId: string; members: Array<{ userId: string; role: WorkspaceRole }> },
  userId: string,
): WorkspaceRole | null {
  if (workspace.ownerId === userId) return 'owner';
  const found = workspace.members.find((m) => m.userId === userId);
  return found ? found.role : null;
}

export const workspaceRoutes = new Hono<WorkerAppEnv>();

workspaceRoutes.get('/api/workspaces', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectiveUserPlanId(user));
  if (!canUseWorkspaces(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'workspace', plan: plan.id, upgradeRequired: true }, 403);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT DISTINCT w.id
     FROM workspaces w
     LEFT JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE w.owner_id = ? OR wm.user_id = ?
     ORDER BY w.updated_at DESC
     LIMIT 50`,
  )
    .bind(user.userId, user.userId)
    .all<{ id: string }>();

  const ids = (results || []).map((r) => r.id);
  const workspaces = (await Promise.all(ids.map((id) => loadWorkspaceWithMembers(c.env.DB, id)))).filter(Boolean);
  return c.json({ workspaces });
});

workspaceRoutes.post('/api/workspaces', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectiveUserPlanId(user));
  if (!canUseWorkspaces(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'workspace', plan: plan.id, upgradeRequired: true }, 403);
  }

  const body: { name?: string } = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim().slice(0, 120);
  if (!name) {
    return c.json({ error: 'WORKSPACE_NAME_REQUIRED', message: 'กรุณาระบุชื่อ Workspace' }, 400);
  }

  const id = `ws_${crypto.randomUUID().replace(/-/g, '')}`;
  const now = isoNow();

  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO workspaces (id, owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(id, user.userId, name, now, now),
    c.env.DB.prepare(
      "INSERT INTO workspace_members (workspace_id, user_id, role, added_at) VALUES (?, ?, 'owner', ?)",
    ).bind(id, user.userId, now),
  ]);

  const members = [{ userId: user.userId, role: 'owner' as const, addedAt: now }];
  return c.json(
    {
      workspace: {
        id,
        name,
        ownerId: user.userId,
        members,
        memberIds: [user.userId],
        createdAt: now,
        updatedAt: now,
      },
    },
    201,
  );
});

workspaceRoutes.get('/api/workspaces/:workspaceId', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectiveUserPlanId(user));
  if (!canUseWorkspaces(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'workspace', plan: plan.id, upgradeRequired: true }, 403);
  }

  const workspace = await loadWorkspaceWithMembers(c.env.DB, c.req.param('workspaceId'));
  if (!workspace || !resolveMemberRole(workspace, user.userId)) {
    return c.json({ error: 'WORKSPACE_NOT_FOUND' }, 404);
  }
  return c.json({ workspace });
});

workspaceRoutes.post('/api/workspaces/:workspaceId/members', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const plan = getPlan(effectiveUserPlanId(user));
  if (!canUseWorkspaces(plan.id)) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'workspace', plan: plan.id, upgradeRequired: true }, 403);
  }

  const workspaceId = c.req.param('workspaceId');
  const workspace = await c.env.DB.prepare('SELECT owner_id AS ownerId FROM workspaces WHERE id = ?')
    .bind(workspaceId).first<{ ownerId: string }>();
  if (!workspace) {
    return c.json({ error: 'WORKSPACE_NOT_FOUND' }, 404);
  }
  if (workspace.ownerId !== user.userId) {
    return c.json({ error: 'WORKSPACE_OWNER_REQUIRED' }, 403);
  }

  const body: { userId?: string; role?: string } = await c.req.json().catch(() => ({}));
  const memberId = String(body.userId || '').trim();
  const role = String(body.role || 'analyst').toLowerCase() as WorkspaceRole;

  if (!memberId) {
    return c.json({ error: 'MEMBER_USER_ID_REQUIRED' }, 400);
  }
  if (!['reviewer', 'analyst', 'viewer'].includes(role)) {
    return c.json({ error: 'INVALID_MEMBER_ROLE' }, 400);
  }
  const now = isoNow();
  // Count and insert in the same write statement. The owner occupies a seat,
  // even in legacy workspaces that have no owner entry in workspace_members.
  const [inserted, , latest] = await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO workspace_members (workspace_id, user_id, role, added_at)
       SELECT w.id, ?, ?, ?
       FROM workspaces w
       WHERE w.id = ? AND w.owner_id = ? AND w.owner_id <> ?
         AND 1 + (SELECT COUNT(*) FROM workspace_members wm
                  WHERE wm.workspace_id = w.id AND wm.user_id <> w.owner_id) < ?
       ON CONFLICT (workspace_id, user_id) DO NOTHING`,
    ).bind(memberId, role, now, workspaceId, user.userId, memberId, plan.maxMembers),
    c.env.DB.prepare(
      `UPDATE workspaces SET updated_at = ?
       WHERE id = ? AND updated_at < ? AND changes() > 0`,
    ).bind(now, workspaceId, now),
    c.env.DB.prepare(
      `SELECT w.owner_id AS ownerId, (w.owner_id = ? OR EXISTS (
         SELECT 1 FROM workspace_members wm WHERE wm.workspace_id = w.id AND wm.user_id = ?
       )) AS memberExists FROM workspaces w WHERE w.id = ?`,
    ).bind(memberId, memberId, workspaceId),
  ]);
  if (!inserted.meta.changes) {
    const status = latest.results[0] as { ownerId: string; memberExists: number } | undefined;
    if (!status) return c.json({ error: 'WORKSPACE_NOT_FOUND' }, 404);
    if (status.ownerId !== user.userId) return c.json({ error: 'WORKSPACE_OWNER_REQUIRED' }, 403);
    if (status.memberExists) return c.json({ error: 'WORKSPACE_MEMBER_EXISTS' }, 409);
    return c.json({ error: 'WORKSPACE_MEMBER_LIMIT_REACHED', limit: plan.maxMembers }, 409);
  }

  const updated = await loadWorkspaceWithMembers(c.env.DB, workspaceId);
  return c.json({ member: { userId: memberId, role }, members: updated?.members || [] }, 201);
});

workspaceRoutes.get('/api/workspaces/:workspaceId/approvals', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const planId = effectiveUserPlanId(user);
  if (!hasPlanFeature(planId, 'approval_workflow')) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'approval_workflow', plan: planId, upgradeRequired: true }, 403);
  }

  const workspaceId = c.req.param('workspaceId');
  const workspace = await loadWorkspaceWithMembers(c.env.DB, workspaceId);
  if (!workspace || !resolveMemberRole(workspace, user.userId)) {
    return c.json({ error: 'WORKSPACE_NOT_FOUND' }, 404);
  }

  const { results } = await c.env.DB.prepare(
    `SELECT id, decision_id AS decisionId, requested_by AS requestedBy, reviewed_by AS reviewedBy,
            status, payload_json AS payloadJson, created_at AS createdAt, updated_at AS updatedAt
     FROM workspace_approvals
     WHERE workspace_id = ?
     ORDER BY created_at DESC
     LIMIT 100`,
  )
    .bind(workspaceId)
    .all<{
      id: string;
      decisionId: string;
      requestedBy: string;
      reviewedBy: string | null;
      status: string;
      payloadJson: string;
      createdAt: string;
      updatedAt: string;
    }>();

  const approvals = (results || []).map((row) => {
    let extra: Record<string, unknown> = {};
    try {
      extra = JSON.parse(row.payloadJson || '{}');
    } catch {}
    return {
      id: row.id,
      decisionId: row.decisionId,
      requestedBy: row.requestedBy,
      reviewedBy: row.reviewedBy,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...(extra.decision !== undefined ? { decision: extra.decision } : {}),
      ...(extra.decisionHash !== undefined ? { decisionHash: extra.decisionHash } : {}),
    };
  });

  return c.json({ approvals });
});

workspaceRoutes.post('/api/workspaces/:workspaceId/approvals', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const planId = effectiveUserPlanId(user);
  if (!hasPlanFeature(planId, 'approval_workflow')) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'approval_workflow', plan: planId, upgradeRequired: true }, 403);
  }

  const workspaceId = c.req.param('workspaceId');
  const workspace = await loadWorkspaceWithMembers(c.env.DB, workspaceId);
  if (!workspace || !canRequestApproval(resolveMemberRole(workspace, user.userId))) {
    return c.json({ error: 'WORKSPACE_MEMBER_REQUIRED' }, 403);
  }

  const body: { decisionId?: string; decision?: unknown } = await c.req.json().catch(() => ({}));
  const decisionId = String(body.decisionId || '').trim().slice(0, 128);
  if (!decisionId) {
    return c.json({ error: 'DECISION_ID_REQUIRED' }, 400);
  }

  let decisionHash: string | undefined;
  if (body.decision !== undefined && body.decision !== null) {
    if (typeof body.decision !== 'object') {
      return c.json({ error: 'INVALID_APPROVAL_DECISION' }, 422);
    }
    const { human_decision: _ignored, ...decisionContent } = body.decision as Record<string, unknown>;
    // Legacy summary-only requests remain visible but cannot satisfy a formal Decision gate.
    decisionHash = DecisionObjectSchema.safeParse(body.decision).success
      ? await workerDecisionApprovalHash(body.decision)
      : await sha256Hex(canonicalJson(decisionContent));
  }

  const id = `appr_${crypto.randomUUID().replace(/-/g, '')}`;
  const now = isoNow();
  const payload = body.decision ? { decision: body.decision, decisionHash } : {};

  await c.env.DB.prepare(
    `INSERT INTO workspace_approvals (id, workspace_id, decision_id, requested_by, reviewed_by, status, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, 'PENDING', ?, ?, ?)`,
  )
    .bind(id, workspaceId, decisionId, user.userId, JSON.stringify(payload), now, now)
    .run();

  return c.json(
    {
      approval: {
        id,
        decisionId,
        requestedBy: user.userId,
        status: 'PENDING',
        createdAt: now,
        ...payload,
      },
    },
    201,
  );
});

workspaceRoutes.patch('/api/workspaces/:workspaceId/approvals/:approvalId', requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const planId = effectiveUserPlanId(user);
  if (!hasPlanFeature(planId, 'approval_workflow')) {
    return c.json({ error: 'PLAN_FEATURE_REQUIRED', feature: 'approval_workflow', plan: planId, upgradeRequired: true }, 403);
  }

  const workspaceId = c.req.param('workspaceId');
  const approvalId = c.req.param('approvalId');
  const body: { status?: string } = await c.req.json().catch(() => ({}));
  const status = String(body.status || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(status)) {
    return c.json({ error: 'INVALID_APPROVAL_STATUS' }, 400);
  }

  const workspace = await loadWorkspaceWithMembers(c.env.DB, workspaceId);
  if (!workspace || !canReviewApproval(resolveMemberRole(workspace, user.userId))) {
    return c.json({ error: 'WORKSPACE_REVIEWER_REQUIRED' }, 403);
  }

  const existing = await c.env.DB.prepare(
    'SELECT id, requested_by, status FROM workspace_approvals WHERE id = ? AND workspace_id = ? LIMIT 1',
  )
    .bind(approvalId, workspaceId)
    .first<{ id: string; requested_by: string; status: string }>();

  if (!existing) {
    return c.json({ error: 'APPROVAL_NOT_FOUND' }, 404);
  }
  if (existing.status !== 'PENDING') {
    return c.json({ error: 'APPROVAL_ALREADY_REVIEWED' }, 409);
  }

  // Enforce Separation of Duties when multiple reviewers/members exist in the workspace
  if (
    status === 'APPROVED' &&
    existing.requested_by === user.userId &&
    workspace.members.filter((m) => canReviewApproval(m.role)).length > 1
  ) {
    return c.json(
      {
        error: 'SEPARATION_OF_DUTIES_REQUIRED',
        message: 'ผู้ส่งคำขอไม่สามารถอนุมัติรายการของตนเองได้เมื่อมีผู้ตรวจทานคนอื่นใน Workspace',
      },
      403,
    );
  }

  const now = isoNow();
  const res = await c.env.DB.prepare(
    "UPDATE workspace_approvals SET status = ?, reviewed_by = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'PENDING'",
  )
    .bind(status, user.userId, now, approvalId, workspaceId)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return c.json({ error: 'APPROVAL_ALREADY_REVIEWED' }, 409);
  }

  return c.json({ success: true, status });
});
