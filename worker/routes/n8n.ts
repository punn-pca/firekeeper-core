import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { constantTimeEquals, sha256Hex } from '../lib/crypto';
import { isoNow } from '../lib/db';
import { requireAuth } from '../middleware/auth';
import { evaluatePcaTopicPolicy, parseStoredPcaAccountPolicy } from '../services/pcaPolicyService';
import type { WorkerAppEnv, WorkerEnv } from '../types';

export const n8nRoutes = new Hono<WorkerAppEnv>();
const prefix = '/api/integrations/n8n';
type Db = WorkerEnv['DB'];
type Proposal = {
  workflowId: string; eventId: string; decisionRecordId: string; summary: string;
  action: string; actionHash: string; confidenceClaim: number | null; riskClaim: string;
  workspaceId: string; ownerId: string; auditHash: string;
};
type DecisionRow = {
  id: string; workspace_id: string; owner_id: string; workflow_id: string; event_id: string;
  decision_record_id: string; audit_hash: string; proposal_json: string; proposal_hash: string;
  action_hash: string; allowed_approvers_json: string; status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by: string | null; reviewed_at: string | null; grant_id: string | null; granted_at: string | null;
};
type SourceRow = {
  id: string; user_id: string; integrity_hash: string; prev_hash: string; payload_json: string;
  created_at: string; policy_json: string | null; policy_updated_at: string | null;
};
const hexHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const bounded = (v: unknown, max: number) => typeof v === 'string' && v.trim() && v.length <= max;
const workspaceId = (env: WorkerEnv) => (env.N8N_WORKSPACE_ID || '').trim();
const configuredApprovers = (env: WorkerEnv) =>
  [...new Set((env.N8N_ALLOWED_APPROVER_UIDS || '').split(',').map(v => v.trim()).filter(v => v && v.length <= 256))].slice(0, 20);

// Disabled by default, even if an old service token was previously configured.
n8nRoutes.use(prefix + '/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (c.env.N8N_GATEWAY_ENABLED !== 'true' || !c.env.N8N_SERVICE_TOKEN?.trim())
    return c.json({ error: 'N8N_INTEGRATION_NOT_CONFIGURED' }, 503);
  if (!workspaceId(c.env)) return c.json({ error: 'N8N_WORKSPACE_NOT_CONFIGURED' }, 503);
  if (!configuredApprovers(c.env).length) return c.json({ error: 'N8N_APPROVERS_NOT_CONFIGURED' }, 503);
  await next();
});
n8nRoutes.onError((_error, c) => c.json({ error: 'N8N_STORAGE_UNAVAILABLE', executionAuthorized: false }, 503));

const serviceAuth = async (c: import('hono').Context<WorkerAppEnv>, next: import('hono').Next) => {
  const header = c.req.header('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || !(await constantTimeEquals(token, c.env.N8N_SERVICE_TOKEN!.trim())))
    return c.json({ error: 'N8N_SERVICE_UNAUTHORIZED' }, 401);
  await next();
};
const limit = bodyLimit({ maxSize: 64_000, onError: c => c.json({ error: 'N8N_PAYLOAD_TOO_LARGE' }, 413) });

// Actual D1 users in the configured workspace only. A saved approver snapshot
// never replaces membership or current configuration.
async function activeApprovers(db: Db, env: WorkerEnv): Promise<string[]> {
  const rows = await db.prepare(`SELECT u.id FROM users u
    JOIN workspaces w ON w.id = ?
    WHERE u.id IN (SELECT value FROM json_each(?))
      AND (u.id = w.owner_id OR EXISTS (
        SELECT 1 FROM workspace_members m WHERE m.workspace_id=w.id AND m.user_id=u.id AND m.role IN ('owner','reviewer')
      )) ORDER BY u.id`).bind(workspaceId(env), JSON.stringify(configuredApprovers(env))).all<{ id: string }>();
  return (rows.results || []).map(row => row.id);
}

async function loadSource(db: Db, ws: string, auditId: string, now: string): Promise<SourceRow | null> {
  return db.prepare(`SELECT a.id,a.user_id,a.integrity_hash,a.prev_hash,a.payload_json,a.created_at,
      p.policy_json,p.updated_at AS policy_updated_at
    FROM pca_audit_logs a JOIN workspaces w ON w.id=? AND w.owner_id=a.user_id
    JOIN users u ON u.id=w.owner_id LEFT JOIN account_policies p ON p.user_id=u.id
    WHERE a.id=? AND a.governance_status='ADVISORY_COMPLETED'
      AND (a.expires_at IS NULL OR a.expires_at>?) LIMIT 1`).bind(ws,auditId,now).first<SourceRow>();
}

async function sourceError(source: SourceRow | null, proposal: Pick<Proposal,'summary'|'action'|'riskClaim'>): Promise<string | null> {
  if (!source) return 'N8N_DECISION_RECORD_NOT_FOUND';
  if (await sha256Hex(`${source.prev_hash}|${source.id}|${source.user_id}|${source.created_at}|${source.payload_json}`) !== source.integrity_hash)
    return 'N8N_DECISION_RECORD_INTEGRITY_MISMATCH';
  let payload: Record<string, unknown>;
  let policy;
  try {
    payload = JSON.parse(source.payload_json);
    if (!payload || !hexHash(payload.published_response_sha256)) return 'N8N_DECISION_RECORD_INVALID';
    policy = parseStoredPcaAccountPolicy(source.policy_json === null ? null : {
      policy_json: source.policy_json, updated_at: source.policy_updated_at || '',
    });
  } catch { return 'N8N_POLICY_OR_RECORD_INVALID'; }
  // This gateway is not a substitute for a separately required formal
  // workspace/account approval. Do not grant automation for those records.
  const agency = payload.human_agency_audit as { approval_required?: unknown } | undefined;
  if (typeof agency?.approval_required !== 'boolean') return 'N8N_DECISION_RECORD_INVALID';
  if (policy.approvalRequired || agency.approval_required) return 'N8N_FORMAL_APPROVAL_REQUIRED';
  if (evaluatePcaTopicPolicy(policy, [source.payload_json, proposal.summary, proposal.action, proposal.riskClaim]).allowed === false)
    return 'POLICY_TOPIC_RESTRICTED';
  return null;
}
async function readDecision(db: Db, ws: string, id: string) {
  return db.prepare('SELECT * FROM n8n_decisions WHERE workspace_id=? AND id=? LIMIT 1').bind(ws,id).first<DecisionRow>();
}
async function verifiedProposal(row: DecisionRow): Promise<Proposal | null> {
  try {
    const value = JSON.parse(row.proposal_json) as Proposal;
    if (await sha256Hex(row.proposal_json) !== row.proposal_hash || value.workspaceId !== row.workspace_id ||
        value.ownerId !== row.owner_id || value.decisionRecordId !== row.decision_record_id ||
        value.workflowId !== row.workflow_id || value.eventId !== row.event_id || value.auditHash !== row.audit_hash ||
        value.actionHash !== row.action_hash || await sha256Hex(value.action) !== row.action_hash) return null;
    return value;
  } catch { return null; }
}
function snapshotIncludes(row: DecisionRow, userId: string) {
  try {
    const ids = JSON.parse(row.allowed_approvers_json);
    return Array.isArray(ids) && ids.every(id => typeof id === 'string') && ids.includes(userId);
  } catch { return false; }
}
function statusOf(row: DecisionRow) {
  return {
    decisionId: row.id, status: row.status, proposalHash: row.proposal_hash, actionHash: row.action_hash,
    reviewedAt: row.reviewed_at, reviewedBy: row.reviewed_by, grantIssued: row.grant_id !== null,
    // Approval/status reads are not an execution permission.
    approvalGranted: row.status === 'APPROVED', executionAuthorized: false,
  };
}

// A final conditional D1 UPDATE rechecks the immutable proposal, current
// audit bytes, owner policy, workspace owner and reviewer role at the write.
// Only the affected-row result grants permission. No read-then-unconditional-write.
const sourceGuard = `AND proposal_json=? AND proposal_hash=? AND allowed_approvers_json=?
  AND (SELECT policy_json FROM account_policies WHERE user_id=n8n_decisions.owner_id) IS ?
  AND EXISTS (SELECT 1 FROM pca_audit_logs a
    WHERE a.id=n8n_decisions.decision_record_id AND a.user_id=n8n_decisions.owner_id
      AND a.integrity_hash=n8n_decisions.audit_hash AND a.payload_json=?
      AND a.prev_hash=? AND a.created_at=? AND a.governance_status='ADVISORY_COMPLETED'
      AND (a.expires_at IS NULL OR a.expires_at>?))
  AND EXISTS (SELECT 1 FROM workspaces w JOIN users owner ON owner.id=w.owner_id
    WHERE w.id=n8n_decisions.workspace_id AND w.owner_id=n8n_decisions.owner_id)
  AND EXISTS (SELECT 1 FROM users u JOIN workspaces w ON w.id=n8n_decisions.workspace_id
    WHERE u.id=? AND (w.owner_id=u.id OR EXISTS (
      SELECT 1 FROM workspace_members m WHERE m.workspace_id=w.id AND m.user_id=u.id AND m.role IN ('owner','reviewer')
    )))`;
function guardBindings(row: DecisionRow, source: SourceRow, now: string, actor: string) {
  return [row.proposal_json,row.proposal_hash,row.allowed_approvers_json,source.policy_json,
    source.payload_json,source.prev_hash,source.created_at,now,actor] as const;
}

n8nRoutes.get(prefix + '/health', serviceAuth, async c => {
  const ids = await activeApprovers(c.env.DB,c.env);
  if (!ids.length) return c.json({ error: 'N8N_APPROVERS_NOT_CONFIGURED' },503);
  await c.env.DB.prepare('SELECT id FROM n8n_decisions LIMIT 1').first();
  return c.json({ ok:true,integration:'n8n',governance:'human-approval-required',storage:'available',runtime:'cloudflare-d1' });
});

n8nRoutes.post(prefix + '/decisions', serviceAuth, limit, async c => {
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !bounded(body.workflowId,256) || !bounded(body.eventId,256) ||
      !bounded(body.decisionRecordId,256) || !bounded(body.summary,12000) || !bounded(body.action,12000) ||
      (body.confidence != null && (typeof body.confidence !== 'number' || !Number.isFinite(body.confidence) || body.confidence < 0 || body.confidence > 1)) ||
      (body.risk != null && !bounded(body.risk,64)))
    return c.json({ error:'INVALID_N8N_DECISION',required:['workflowId','eventId','decisionRecordId','summary','action'] },400);
  const db=c.env.DB, ws=workspaceId(c.env), now=isoNow();
  const ids = await activeApprovers(db,c.env);
  if (!ids.length) return c.json({ error:'N8N_APPROVERS_NOT_CONFIGURED' },503);
  const input = {
    workflowId: String(body.workflowId).trim(), eventId: String(body.eventId).trim(),
    decisionRecordId: String(body.decisionRecordId).trim(), summary: String(body.summary).trim(),
    action: String(body.action), actionHash: await sha256Hex(String(body.action)),
    confidenceClaim: typeof body.confidence === 'number' ? body.confidence : null,
    riskClaim: body.risk == null ? 'unknown' : String(body.risk).trim(),
  };
  const source=await loadSource(db,ws,input.decisionRecordId,now);
  const denied = await sourceError(source,input);
  if (denied || !source) return c.json({ error:denied || 'N8N_DECISION_RECORD_NOT_FOUND',executionAuthorized:false },403);
  const proposal: Proposal={...input,workspaceId:ws,ownerId:source.user_id,auditHash:source.integrity_hash};
  const serialized=JSON.stringify(proposal), hash=await sha256Hex(serialized);
  const inserted=await db.prepare(`INSERT INTO n8n_decisions
    (id,workspace_id,owner_id,workflow_id,event_id,decision_record_id,audit_hash,proposal_json,proposal_hash,action_hash,allowed_approvers_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,workflow_id,event_id) DO NOTHING`)
    .bind(crypto.randomUUID(),ws,source.user_id,input.workflowId,input.eventId,input.decisionRecordId,source.integrity_hash,serialized,hash,input.actionHash,JSON.stringify(ids),now,now).run();
  const row=await db.prepare('SELECT * FROM n8n_decisions WHERE workspace_id=? AND workflow_id=? AND event_id=?')
    .bind(ws,input.workflowId,input.eventId).first<DecisionRow>();
  if (!row) return c.json({error:'N8N_STORAGE_UNAVAILABLE'},503);
  if (row.proposal_hash!==hash || !(await verifiedProposal(row))) return c.json({error:'N8N_EVENT_CONFLICT',executionAuthorized:false},409);
  const duplicate=(inserted.meta?.changes ?? 0)===0;
  return c.json({...statusOf(row),approvalRequired:true,duplicate},duplicate?200:201);
});

n8nRoutes.get(prefix + '/decisions/:decisionId',serviceAuth,async c=>{
  const row=await readDecision(c.env.DB,workspaceId(c.env),c.req.param('decisionId'));
  if (!row) return c.json({error:'N8N_DECISION_NOT_FOUND'},404);
  return c.json(statusOf(row));
});

// Reviewer-only read exposes the exact action bytes and the immutable proposal
// digest. The service token cannot authenticate as a D1 member.
n8nRoutes.get(prefix + '/decisions/:decisionId/review',requireAuth,async c=>{
  const user=c.get('authUser')!, db=c.env.DB;
  if (await constantTimeEquals(user.token,c.env.N8N_SERVICE_TOKEN!.trim())) return c.json({error:'N8N_HUMAN_SESSION_REQUIRED'},403);
  if (!(await activeApprovers(db,c.env)).includes(user.userId)) return c.json({error:'N8N_APPROVER_REQUIRED'},403);
  const row=await readDecision(db,workspaceId(c.env),c.req.param('decisionId'));
  if (!row) return c.json({error:'N8N_DECISION_NOT_FOUND'},404);
  if (!snapshotIncludes(row,user.userId)) return c.json({error:'N8N_APPROVER_REQUIRED'},403);
  const proposal=await verifiedProposal(row);
  if (!proposal) return c.json({error:'N8N_PROPOSAL_INTEGRITY_MISMATCH'},409);
  return c.json({...statusOf(row),proposal,confidenceStatus:'CALLER_CLAIM_UNCALIBRATED',riskStatus:'CALLER_CLAIM_UNVERIFIED'});
});

function review(status: 'APPROVED' | 'REJECTED') {
  return async (c: import('hono').Context<WorkerAppEnv>) => {
    const user=c.get('authUser')!, db=c.env.DB, ws=workspaceId(c.env);
    if (await constantTimeEquals(user.token,c.env.N8N_SERVICE_TOKEN!.trim())) return c.json({error:'N8N_HUMAN_SESSION_REQUIRED'},403);
    if (!(await activeApprovers(db,c.env)).includes(user.userId)) return c.json({error:'N8N_APPROVER_REQUIRED'},403);
    const row=await readDecision(db,ws,c.req.param('decisionId'));
    if (!row) return c.json({error:'N8N_DECISION_NOT_FOUND'},404);
    if (!snapshotIncludes(row,user.userId)) return c.json({error:'N8N_APPROVER_REQUIRED'},403);
    if (row.status!=='PENDING') return c.json({error:'N8N_DECISION_ALREADY_REVIEWED'},409);
    const body=await c.req.json().catch(()=>null) as {proposalHash?:unknown}|null;
    if (!hexHash(body?.proposalHash) || body.proposalHash!==row.proposal_hash) return c.json({error:'N8N_PROPOSAL_HASH_REQUIRED_OR_MISMATCH'},409);
    const proposal=await verifiedProposal(row);
    if (!proposal) return c.json({error:'N8N_PROPOSAL_INTEGRITY_MISMATCH'},409);
    const now=isoNow(), source=await loadSource(db,ws,row.decision_record_id,now);
    const denied=await sourceError(source,proposal);
    if (denied || !source || source.integrity_hash!==row.audit_hash)
      return c.json({error:denied || 'N8N_DECISION_RECORD_CHANGED',executionAuthorized:false},403);
    const result=await db.prepare(`UPDATE n8n_decisions SET status=?,reviewed_by=?,reviewed_at=?,updated_at=?
      WHERE id=? AND workspace_id=? AND status='PENDING' AND grant_id IS NULL ${sourceGuard}
      AND EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash=? AND s.user_id=? AND s.is_guest=0 AND s.expires_at>?)`)
      .bind(status,user.userId,now,now,row.id,ws,...guardBindings(row,source,now,user.userId),await sha256Hex(user.token),user.userId,Date.now()).run();
    if ((result.meta?.changes ?? 0)!==1) return c.json({error:'N8N_REVIEW_CONFLICT_OR_REVOKED'},409);
    return c.json({...statusOf({...row,status,reviewed_by:user.userId,reviewed_at:now}),approvalRequired:true});
  };
}
n8nRoutes.post(prefix + '/decisions/:decisionId/approve',requireAuth,limit,review('APPROVED'));
n8nRoutes.post(prefix + '/decisions/:decisionId/reject',requireAuth,limit,review('REJECTED'));

n8nRoutes.post(prefix + '/decisions/:decisionId/authorize-execution',serviceAuth,limit,async c=>{
  const db=c.env.DB, ws=workspaceId(c.env), row=await readDecision(db,ws,c.req.param('decisionId'));
  if (!row) return c.json({error:'N8N_DECISION_NOT_FOUND',executionAuthorized:false},404);
  if (row.status!=='APPROVED' || !row.reviewed_by) return c.json({error:'HUMAN_APPROVAL_REQUIRED',status:row.status,executionAuthorized:false},409);
  if (row.grant_id) return c.json({error:'N8N_EXECUTION_GRANT_ALREADY_ISSUED',executionAuthorized:false},409);
  const body=await c.req.json().catch(()=>null) as {proposalHash?:unknown;actionHash?:unknown}|null;
  if (!hexHash(body?.proposalHash) || !hexHash(body?.actionHash) || body.proposalHash!==row.proposal_hash || body.actionHash!==row.action_hash)
    return c.json({error:'N8N_PROPOSAL_OR_ACTION_HASH_MISMATCH',executionAuthorized:false},409);
  if (!snapshotIncludes(row,row.reviewed_by) || !(await activeApprovers(db,c.env)).includes(row.reviewed_by))
    return c.json({error:'N8N_APPROVER_REVOKED',executionAuthorized:false},403);
  const proposal=await verifiedProposal(row);
  if (!proposal) return c.json({error:'N8N_PROPOSAL_INTEGRITY_MISMATCH',executionAuthorized:false},409);
  const now=isoNow(),source=await loadSource(db,ws,row.decision_record_id,now);
  const denied=await sourceError(source,proposal);
  if (denied || !source || source.integrity_hash!==row.audit_hash)
    return c.json({error:denied || 'N8N_DECISION_RECORD_CHANGED',executionAuthorized:false},403);
  const grantId=crypto.randomUUID();
  const result=await db.prepare(`UPDATE n8n_decisions SET grant_id=?,granted_at=?,updated_at=?
    WHERE id=? AND workspace_id=? AND status='APPROVED' AND reviewed_by=? AND grant_id IS NULL
      AND action_hash=? ${sourceGuard}`).bind(grantId,now,now,row.id,ws,row.reviewed_by,row.action_hash,
      ...guardBindings(row,source,now,row.reviewed_by)).run();
  if ((result.meta?.changes ?? 0)!==1) return c.json({error:'N8N_EXECUTION_GRANT_CONFLICT_OR_REVOKED',executionAuthorized:false},409);
  return c.json({decisionId:row.id,status:'APPROVED',proposalHash:row.proposal_hash,actionHash:row.action_hash,grantId,
    executionAuthorized:true,grantIssued:true,executionConfirmed:false});
});
