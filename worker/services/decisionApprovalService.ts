import { DecisionObjectSchema } from '../../src/shared/contracts/decision';
import { sha256Hex } from '../lib/crypto';
import type { WorkerAppEnv } from '../types';

type Db = WorkerAppEnv['Bindings']['DB'];

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Bind approval to the validated decision body, not a caller-supplied human decision. */
export async function workerDecisionApprovalHash(decision: unknown): Promise<string> {
  const { human_decision: _ignored, ...content } = DecisionObjectSchema.parse(decision);
  return sha256Hex(canonicalJson(content));
}

export async function hasApprovedDecision(db: Db, userId: string, workspaceId: string, approvalId: string, decision: unknown): Promise<boolean> {
  const row = await db.prepare(`
    SELECT a.status, a.payload_json, a.reviewed_by, w.owner_id,
      member.role AS member_role, reviewer.role AS reviewer_role
    FROM workspace_approvals a
    JOIN workspaces w ON w.id = a.workspace_id
    LEFT JOIN workspace_members member ON member.workspace_id = w.id AND member.user_id = ?
    LEFT JOIN workspace_members reviewer ON reviewer.workspace_id = w.id AND reviewer.user_id = a.reviewed_by
    WHERE a.workspace_id = ? AND a.id = ? LIMIT 1
  `).bind(userId, workspaceId, approvalId).first<{
    status: string; payload_json: string; reviewed_by: string | null;
    owner_id: string; member_role: string | null; reviewer_role: string | null;
  }>();
  if (!row || row.status !== 'APPROVED' || !row.reviewed_by) return false;
  if (row.owner_id !== userId && !row.member_role) return false;
  if (row.owner_id !== row.reviewed_by && !['owner', 'reviewer'].includes(row.reviewer_role || '')) return false;
  try {
    const payload = JSON.parse(row.payload_json);
    const expected = await workerDecisionApprovalHash(decision);
    return payload.decisionHash === expected && await workerDecisionApprovalHash(payload.decision) === expected;
  } catch {
    return false;
  }
}
