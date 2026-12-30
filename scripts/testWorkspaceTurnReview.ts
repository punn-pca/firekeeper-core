import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { workspaceRoutes } from '../worker/routes/workspaces';
import { sha256Hex } from '../worker/lib/crypto';
import { DecisionObjectSchema } from '../src/shared/contracts/decision';
import { hasApprovedDecision } from '../worker/services/decisionApprovalService';
import { WORKSPACE_TURN_REVIEW_SCHEMA } from '../src/shared/contracts/workspaceTurnReview';

const sql=new DatabaseSync(':memory:');
for(const name of ['0001_init','0013_conversation_trash']) sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
const DB={prepare(q:string){const st=sql.prepare(q);return{bind(...args:SQLInputValue[]){return{
  async first(){return st.get(...args)??null},async all(){return{results:st.all(...args)}},async run(){return{meta:{changes:Number(st.run(...args).changes)}}}
}}}}} as unknown as D1Database;
const env={DB,CONVERSATION_TRASH_ENABLED:'true'};
const now=new Date().toISOString(), future=new Date(Date.now()+86400000).toISOString(), past=new Date(Date.now()-86400000).toISOString();
for(const [uid,plan,role,guest] of [
  ['owner','team','user',0],['reviewer','team','user',0],['analyst','team','user',0],['viewer','team','user',0],
  ['outsider','team','user',0],['free','free','user',0],['guest','team','user',1],['admin','free','admin',0]
] as const) {
  sql.prepare(`INSERT INTO users(id,email,display_name,password_hash,password_salt,role,plan_id,created_at,updated_at) VALUES(?,?,?,'test','test',?,?,?,?)`)
    .run(uid, uid+'@example.test', uid,role,plan,now,now);
  sql.prepare('INSERT INTO sessions(token_hash,user_id,email,is_guest,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(await sha256Hex('token-'+uid),uid,uid+'@example.test',guest,Date.now()+86400000,now);
}
sql.prepare('INSERT INTO workspaces(id,owner_id,name,created_at,updated_at) VALUES(?,?,?,?,?)').run('ws-fixture','owner','ทีมสมมติ',now,now);
for(const [u,r] of [['owner','owner'],['reviewer','reviewer'],['analyst','analyst'],['viewer','viewer']]) sql.prepare('INSERT INTO workspace_members VALUES(?,?,?,?)').run('ws-fixture',u,r,now);
sql.prepare('INSERT INTO workspaces VALUES(?,?,?,?,?)').run('ws-other','outsider','other',now,now);
const q='บริษัทกำลังพิจารณาใช้ AI', a='[UNVERIFIED] คำตอบสมมติ';
const responseHash=await sha256Hex(a), questionHash=await sha256Hex(q);
const payload=JSON.stringify({execution_id:'exec-one',question:q,trace_scope:'CLOUDFLARE_WORKER_EXECUTED_STEPS',published_response_sha256:responseHash,hidden:'PRIVATE_TRACE'});
const auditHash=await sha256Hex('GENESIS|audit-one|analyst|'+now+'|'+payload);
sql.prepare(`INSERT INTO pca_audit_logs(id,user_id,execution_id,trace_id,model,governance_status,integrity_hash,prev_hash,payload_json,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
  .run('audit-one','analyst','exec-one','trace-one','fixture/model','ADVISORY_COMPLETED',auditHash,'GENESIS',payload,now,future);
const turns=[{role:'user',content:q,attachments:[{name:'private.txt',textContent:'PRIVATE_ATTACHMENT'}]},
  {role:'assistant',content:a,pcaState:{execution_id:'exec-one',integrity_hash:auditHash,published_response_sha256:responseHash}},
  {role:'user',content:'PRIVATE_SIBLING_QUESTION'},{role:'assistant',content:'PRIVATE_SIBLING_ANSWER'}];
sql.prepare(`INSERT INTO conversations(id,user_id,title,turns_json,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?)`)
  .run('session-one','analyst','private title',JSON.stringify(turns),now,now,future);
const ref={schema:WORKSPACE_TURN_REVIEW_SCHEMA,conversationId:'session-one',executionId:'exec-one',auditHash,responseHash,questionHash};
const confirmed={...ref,confirmShare:true};
const root='/api/workspaces/ws-fixture';
async function call(path:string,u:string,method='GET',body?:unknown){
  return workspaceRoutes.request(path,{method,headers:{authorization:'Bearer token-'+u,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})}, env);
}
assert.equal((await call(root+'/turn-reviews','guest','POST',confirmed)).status,401);
assert.equal((await call(root+'/turn-reviews','free','POST',confirmed)).status,403);
assert.equal((await call(root+'/turn-reviews','viewer','POST',confirmed)).status,403);
assert.equal((await call(root+'/turn-reviews','outsider','POST',confirmed)).status,403);
assert.equal((await call(root+'/turn-reviews','admin','POST',confirmed)).status,403,'admin is not automatically a workspace member');
assert.equal((await call(root+'/turn-reviews','owner','POST',confirmed)).status,409,'cannot submit another actor’s source');
assert.equal((await call(root+'/turn-reviews','analyst','POST',{...confirmed,responseHash:'0'.repeat(64)})).status,409);
assert.equal((await call(root+'/turn-reviews','analyst','POST',{...confirmed,questionHash:'0'.repeat(64)})).status,409);
assert.equal((await call(root+'/turn-reviews','analyst','POST',{...confirmed,conversationId:'../bad'})).status,400);
assert.equal((await call(root+'/turn-reviews','analyst','POST',ref)).status,400,'no share without explicit confirmation');
const submitted=await call(root+'/turn-reviews','analyst','POST',confirmed); assert.equal(submitted.status,201);
const approval=(await submitted.json() as any).approval;assert.equal(approval.status,'PENDING');assert.equal(approval.kind,'TURN_REVIEW');
const duplicate=await call(root+'/turn-reviews','analyst','POST',confirmed);assert.equal(duplicate.status,200);assert.equal((await duplicate.json() as any).approval.id,approval.id);
const stored=sql.prepare('SELECT payload_json FROM workspace_approvals WHERE id=?').get(approval.id) as any;
assert.deepEqual(JSON.parse(stored.payload_json),{turnReview:ref});
assert.doesNotMatch(stored.payload_json,/PRIVATE_|บริษัท|คำตอบสมมติ/);
const queue=await call(root+'/approvals','reviewer');assert.equal((await queue.json() as any).approvals[0].kind,'TURN_REVIEW');
const detail=root+'/approvals/'+approval.id+'/turn-review';
assert.equal((await call(detail,'outsider')).status,404);
assert.equal((await call('/api/workspaces/ws-other/approvals/'+approval.id+'/turn-review','outsider')).status,404);
const opened=await call(detail,'reviewer');assert.equal(opened.status,200);assert.equal(opened.headers.get('Cache-Control'),'private, no-store');
const content=(await opened.json() as any).content;assert.equal(content.question,q);assert.equal(content.answer,a);assert.equal(content.responseHash,responseHash);
assert.doesNotMatch(JSON.stringify(content),/PRIVATE_|private title|attachments/);
assert.equal((await call(root+'/approvals/'+approval.id,'analyst','PATCH',{status:'APPROVED'})).status,403);
assert.equal((await call(root+'/approvals/'+approval.id,'viewer','PATCH',{status:'APPROVED'})).status,403);
// No raw copy: trash/deletion or audit/turn mismatch makes detail and review unavailable.
sql.prepare('UPDATE conversations SET trash_expires_at=? WHERE id=?').run(future,'session-one');
assert.equal((await call(detail,'reviewer')).status,404);
assert.equal((await call(root+'/approvals/'+approval.id,'reviewer','PATCH',{status:'APPROVED'})).status,409);
sql.prepare('UPDATE conversations SET trash_expires_at=NULL WHERE id=?').run('session-one');
sql.prepare('UPDATE pca_audit_logs SET expires_at=? WHERE id=?').run(past,'audit-one');
assert.equal((await call(detail,'reviewer')).status,404);
sql.prepare('UPDATE pca_audit_logs SET expires_at=? WHERE id=?').run(future,'audit-one');
const modified=structuredClone(turns);modified[1].content='changed';
sql.prepare('UPDATE conversations SET turns_json=? WHERE id=?').run(JSON.stringify(modified),'session-one');
assert.equal((await call(detail,'reviewer')).status,404);
sql.prepare('UPDATE conversations SET turns_json=? WHERE id=?').run(JSON.stringify(turns),'session-one');
assert.equal((await call(root+'/approvals/'+approval.id,'reviewer','PATCH',{status:'APPROVED'})).status,200);
assert.equal((await call(root+'/approvals/'+approval.id,'owner','PATCH',{status:'REJECTED'})).status,409);
const formalDecision=DecisionObjectSchema.parse({question:q,context:[],options:[],risks:[],uncertainties:[],consequences:[],evidence:[],assumptions:[],confidence:{score:null,label:'UNKNOWN',breakdown:{}},applicable_policies:[],policy_conflicts:[],escalation_required:false,controlLevel:'LOW'});
assert.equal(await hasApprovedDecision(DB,'analyst','ws-fixture',approval.id,formalDecision),false,'advisory approval is not formal Decision Object approval');
sql.prepare('DELETE FROM conversations WHERE id=?').run('session-one');
assert.equal((await call(detail,'reviewer')).status,404);
const receipt=(await (await call(root+'/approvals','reviewer')).json() as any).approvals[0];
assert.equal(receipt.status,'APPROVED');assert.ok(receipt.reviewedBy==='reviewer');assert.doesNotMatch(JSON.stringify(receipt),/PRIVATE_|บริษัท|คำตอบสมมติ/);
sql.close();
console.log('Workspace turn review: actual SQLite routes, roles, exact audit + pair, idempotency, privacy/deletion, separate formal approval.');
