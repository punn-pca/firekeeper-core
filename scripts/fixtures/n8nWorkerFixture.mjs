import { createHash } from 'node:crypto';
export const N8N_FIXTURE = {
  workspace: 'n8n-smoke-workspace', owner: 'n8n-smoke-owner', reviewer: 'n8n-smoke-reviewer',
  late: 'n8n-smoke-late-reviewer', outsider: 'n8n-smoke-outsider', other: 'n8n-smoke-other',
  service: 'local-only-n8n-service-token', ownerToken: 'local-only-n8n-owner-session',
  reviewerToken: 'local-only-n8n-reviewer-session', lateToken: 'local-only-n8n-late-session',
  outsiderToken: 'local-only-n8n-outsider-session', audit: 'n8n-smoke-audit',
  otherAudit: 'n8n-smoke-other-audit', corruptAudit: 'n8n-smoke-corrupt-audit', expiredAudit: 'n8n-smoke-expired-audit',
  requiredAudit: 'n8n-smoke-formal-audit',
};
const hash = v => createHash('sha256').update(v).digest('hex');
const q = v => "'" + String(v).replaceAll("'", "''") + "'";
export function n8nFixtureSql() {
  const f = N8N_FIXTURE, now = new Date().toISOString(), expires = new Date(Date.now()+86_400_000).toISOString();
  const statements = [];
  for (const [id,token,plan] of [[f.owner,f.ownerToken,'enterprise'],[f.reviewer,f.reviewerToken,'free'],
      [f.late,f.lateToken,'free'],[f.outsider,f.outsiderToken,'free'],[f.other,null,'enterprise']]) {
    const email = id+'@example.test';
    statements.push(`INSERT INTO users (id,email,display_name,password_hash,password_salt,role,plan_id,created_at,updated_at)
      VALUES (${q(id)},${q(email)},${q(id)},'unused-fixture-hash','unused-fixture-salt','user',${q(plan)},${q(now)},${q(now)});`);
    if(token) statements.push(`INSERT INTO sessions (token_hash,user_id,email,display_name,is_guest,expires_at,created_at)
      VALUES (${q(hash(token))},${q(id)},${q(email)},${q(id)},0,${Date.now()+86_400_000},${q(now)});`);
  }
  statements.push(`INSERT INTO workspaces (id,owner_id,name,created_at,updated_at)
    VALUES (${q(f.workspace)},${q(f.owner)},'Local n8n fixture',${q(now)},${q(now)});`);
  for(const id of [f.reviewer,f.outsider]) statements.push(`INSERT INTO workspace_members (workspace_id,user_id,role,added_at)
    VALUES (${q(f.workspace)},${q(id)},'reviewer',${q(now)});`);
  for(const [id,owner,formal,corrupt,active] of [[f.audit,f.owner,false,false,true],[f.otherAudit,f.other,false,false,true],
      [f.corruptAudit,f.owner,false,true,true],[f.expiredAudit,f.owner,false,false,false],[f.requiredAudit,f.owner,true,false,true]]) {
    const payload=JSON.stringify({published_response_sha256:hash('Synthetic advisory answer'),human_agency_audit:{approval_required:formal}});
    const digest=corrupt ? '0'.repeat(64):hash(['GENESIS',id,owner,now,payload].join('|'));
    statements.push(`INSERT INTO pca_audit_logs (id,user_id,execution_id,trace_id,model,governance_status,integrity_hash,prev_hash,payload_json,created_at,expires_at)
      VALUES (${q(id)},${q(owner)},${q(id+'-execution')},${q(id+'-trace')},'fixture','ADVISORY_COMPLETED',${q(digest)},'GENESIS',${q(payload)},${q(now)},${q(active ? expires : '2000-01-01T00:00:00.000Z')});`);
  }
  return statements.join('\n');
}

export async function testN8nWorkerRuntime(call, assert) {
  const f=N8N_FIXTURE, root='/api/integrations/n8n';
  const service=(path,method='GET',body)=>call(root+path,{method,token:f.service,body});
  const reviewer=(path,method='GET',body,token=f.reviewerToken)=>call(root+path,{method,token,body});
  const payload={workflowId:'synthetic-workflow',eventId:'event-1',decisionRecordId:f.audit,
    summary:'Review synthetic document label',action:'{"operation":"label","target":"fixture-only"}',confidence:0.6,risk:'low',
    // Every client-controlled identity/status field is ignored.
    allowedApproverUids:[f.outsider],status:'APPROVED',executionAuthorized:true,reviewedBy:f.outsider};
  assert.equal((await call(root+'/health',{token:'wrong'})).status,401);
  assert.equal((await service('/health')).status,200);
  for (const decisionRecordId of [f.otherAudit,f.corruptAudit,f.expiredAudit,f.requiredAudit,'nonexistent']) {
    const rejected=await service('/decisions','POST',{...payload,decisionRecordId});
    assert.equal(rejected.status,403);
  }
  assert.equal((await service('/decisions','POST',{...payload,action:undefined})).status,400);
  const simultaneous=await Promise.all([service('/decisions','POST',payload),service('/decisions','POST',payload)]);
  assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,201]);
  const created=await simultaneous[0].json(), duplicate=await simultaneous[1].json();
  assert.equal(created.decisionId,duplicate.decisionId);
  assert.equal(created.status,'PENDING');
  assert.equal(created.executionAuthorized,false);
  const id=created.decisionId,path='/decisions/'+id;
  const hashes={proposalHash:created.proposalHash,actionHash:created.actionHash};
  assert.equal(created.actionHash,hash(payload.action));
  assert.equal((await service('/decisions','POST',{...payload,action:'different'})).status,409);
  assert.equal((await service(path+'/authorize-execution','POST',hashes)).status,409);
  assert.equal((await reviewer(path+'/review','GET',undefined,f.outsiderToken)).status,403);
  assert.equal((await reviewer(path+'/approve','POST',hashes,f.outsiderToken)).status,403);
  assert.equal((await service(path+'/approve','POST',hashes)).status,401);
  assert.equal((await reviewer(path+'/approve','POST',{proposalHash:'0'.repeat(64)})).status,409);
  const forReview=await reviewer(path+'/review');
  assert.equal(forReview.status,200);
  const presented=await forReview.json();
  assert.equal(presented.proposal.action,payload.action);
  assert.equal(presented.confidenceStatus,'CALLER_CLAIM_UNCALIBRATED');
  const added=await call('/api/workspaces/'+f.workspace+'/members',{method:'POST',token:f.ownerToken,body:{userId:f.late,role:'reviewer'}});
  assert.equal(added.status,201);
  assert.equal((await reviewer(path+'/approve','POST',hashes,f.lateToken)).status,403,'New approver not in creation-time snapshot');
  const approvals=await Promise.all([reviewer(path+'/approve','POST',hashes),reviewer(path+'/approve','POST',hashes)]);
  assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
  const approved=await approvals.find(r=>r.status===200).json();
  assert.equal(approved.reviewedBy,f.reviewer);
  assert.equal(approved.approvalGranted,true);
  assert.equal(approved.executionAuthorized,false);
  assert.equal((await reviewer(path+'/reject','POST',hashes)).status,409);
  assert.equal((await service(path+'/authorize-execution','POST',{...hashes,actionHash:'0'.repeat(64)})).status,409);
  assert.equal((await (await service(path)).json()).executionAuthorized,false);
  // Two concurrent final authorizations: at most one issued grant.
  const grants=await Promise.all([service(path+'/authorize-execution','POST',hashes),service(path+'/authorize-execution','POST',hashes)]);
  assert.deepEqual(grants.map(r=>r.status).sort(),[200,409]);
  const grant=await grants.find(r=>r.status===200).json();
  assert.equal(grant.executionAuthorized,true);
  assert.equal(grant.executionConfirmed,false);
  assert.ok(grant.grantId);
  assert.equal((await service(path+'/authorize-execution','POST',hashes)).status,409);
  const after=await (await service(path)).json();
  assert.equal(after.grantIssued,true);
  assert.equal(after.executionAuthorized,false);
  const next=await (await service('/decisions','POST',{...payload,eventId:'event-rejected'})).json();
  const nextPath='/decisions/'+next.decisionId;
  assert.equal((await reviewer(nextPath+'/reject','POST',{proposalHash:next.proposalHash})).status,200);
  assert.equal((await service(nextPath+'/authorize-execution','POST',{proposalHash:next.proposalHash,actionHash:next.actionHash})).status,409);
  const stale=await (await service('/decisions','POST',{...payload,eventId:'event-policy-revoked'})).json();
  const stalePath='/decisions/'+stale.decisionId;
  const staleHashes={proposalHash:stale.proposalHash,actionHash:stale.actionHash};
  assert.equal((await reviewer(stalePath+'/approve','POST',staleHashes)).status,200);
  const policy=await call('/api/admin/policy',{method:'PUT',token:f.ownerToken,body:{allowedProviders:['deepseek'],restrictedTopics:[],approvalRequired:true}});
  assert.equal(policy.status,200);
  const denied=await service(stalePath+'/authorize-execution','POST',staleHashes);
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).error,'N8N_FORMAL_APPROVAL_REQUIRED');
  assert.equal((await service('/decisions','POST',{...payload,eventId:'event-policy-denied'})).status,403);
  console.log('Local D1 n8n integration: scope, identity, integrity, immutable proposals, concurrent review and one-time grant passed.');
}
