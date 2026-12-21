import { createHash } from 'node:crypto';
import { N8N_FIXTURE as users } from './n8nWorkerFixture.mjs';
const owner = { id:'flood-smoke-owner', token:'local-flood-owner-admin-session' };
const other = { id:'flood-smoke-other', token:'local-flood-other-admin-session' };
const weatherId='00000000-0000-4000-8000-000000000001';
const expiredId='00000000-0000-4000-8000-000000000002';
const reportId='00000000-0000-4000-8000-000000000003';
const requestId='00000000-0000-4000-8000-000000000004';
const selectionId='00000000-0000-4000-8000-000000000005';
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
export function floodFixtureSql(){
  const future=new Date(Date.now()+3600000).toISOString();
  const weather={success:true,source:'Open-Meteo',sourceUrl:'https://open-meteo.com/en/docs',location:{id:1,name:'Fixture',latitude:15,longitude:104},current:null,daily:{time:['2026-12-20'],precipitation_sum:[null]},hourly:null,timezone:'Asia/Bangkok',retrievedAt:new Date().toISOString(),dataStatus:'MODEL_FORECAST_UNVERIFIED'};
  const rows=[[weatherId,'weather',weather,future],[expiredId,'weather',weather,'2000-01-01T00:00:00.000Z'],[reportId,'report',{weatherSnapshotId:weatherId,hydrologySnapshotId:null,text:'Synthetic fixture',executionId:'synthetic'},future],[selectionId,'places',[weather.location],future]];
  const now=new Date().toISOString();
  const auth=[owner,other].flatMap(({id,token})=>{
    const email=id+'@example.test', hash=createHash('sha256').update(token).digest('hex');
    return [
      `INSERT INTO users(id,email,password_hash,password_salt,role,plan_id,created_at,updated_at) VALUES(${q(id)},${q(email)},'fixture','fixture','admin','enterprise',${q(now)},${q(now)});`,
      `INSERT INTO sessions(token_hash,user_id,email,is_guest,expires_at,created_at) VALUES(${q(hash)},${q(id)},${q(email)},0,${Date.now()+3600000},${q(now)});`,
    ];
  });
  return [...auth,...rows.map(([id,kind,payload,expiry])=>`INSERT INTO flood_snapshots(id,user_id,kind,payload_json,expires_at) VALUES(${q(id)},${q(owner.id)},${q(kind)},${q(JSON.stringify(payload))},${q(expiry)});`)].join('\n');
}
export async function testFloodWorkerRuntime(call,assert,guestToken,adminToken,ordinaryToken){
  const post=(path,body,token)=>call('/api/flood/'+path,{method:'POST',body,token});
  for(const route of ['weather','hydrology','live-data','analyze','follow-up']){
    assert.equal((await post(route,{},undefined)).status,401);
    assert.equal((await post(route,{},guestToken)).status,401);
    assert.equal((await post(route,{},ordinaryToken)).status,403);
    assert.equal((await post(route,{},users.ownerToken)).status,403,'A paid workspace owner is not a site admin');
    assert.equal((await post(route,{},users.reviewerToken)).status,403,'A workspace reviewer is not a site admin');
  }
  const forged=await post('analyze',{weatherSnapshotId:weatherId,requestId,weather:{risk:'low'}},owner.token);
  assert.equal(forged.status,400);
  const forgedContext=await post('follow-up',{analysisId:reportId,message:'Fixture',requestId,context:'fabricated'},owner.token);
  assert.equal(forgedContext.status,400);
  for(const [id,token] of [[weatherId,other.token],[expiredId,owner.token],[selectionId,owner.token]]){
    const denied=await post('analyze',{weatherSnapshotId:id,requestId},token);
    assert.equal(denied.status,404);
    assert.equal((await denied.json()).error,'SNAPSHOT_NOT_FOUND');
  }
  assert.equal((await post('follow-up',{analysisId:reportId,message:'Fixture',requestId},other.token)).status,404);
  const restricted=await post('live-data',{location:'CONFIDENTIAL marker'},adminToken);
  assert.equal(restricted.status,403);
  assert.equal((await restricted.json()).error,'POLICY_TOPIC_RESTRICTED');
  const usage=await (await call('/api/account/plan',{token:owner.token})).json();
  assert.equal(usage.dailyUsed,0);
  const done=async(route,body,token)=>{
    const res=await post(route,body,token);
    const data=await res.json();
    assert.equal(res.status,200,route+': '+JSON.stringify(data));
    return data;
  };
  const weather=await done('weather',{location:'พื้นที่สังเคราะห์ทดสอบ'},owner.token);
  assert.equal(weather.dataStatus,'MODEL_FORECAST_UNVERIFIED');
  assert.equal(weather.sourceUrl,'https://open-meteo.com/en/docs');
  assert.deepEqual(weather.daily.precipitation_sum,[12,null]);
  assert.equal(weather.timezone,'Asia/Bangkok');
  const hydro=await done('hydrology',{},owner.token);
  assert.equal(hydro.coverage,'SAMPLE_ONLY_NOT_MATCHED_TO_LOCATION');
  assert.ok(hydro.sources.length>=2 && hydro.sources.every(s=>!s.ok),'Fixture never returns official measurements');
  const initialBody={weatherSnapshotId:weather.snapshotId,hydrologySnapshotId:hydro.snapshotId,requestId:crypto.randomUUID()};
  const report=await done('analyze',initialBody,owner.token);
  assert.equal((await post('analyze',initialBody,owner.token)).status,409);
  assert.match(report.analysis,/^\[EVIDENCE\]/);
  assert.match(report.analysis,/ไม่มีข้อมูลตรวจวัดจริงของสถานี M\.7 และยังไม่ได้ตรวจสอบประกาศเตือนภัยทางการ/);
  assert.equal(report.approvalRequired,true);
  assert.equal(report.decisionAuthority,'HUMAN_ONLY');
  assert.match(report.integrityHash,/^[0-9a-f]{64}$/);
  const nextBody={analysisId:report.analysisId,message:'ถามต่อจากรายงานเดิม',requestId:crypto.randomUUID()};
  assert.equal((await post('follow-up',nextBody,other.token)).status,404);
  const next=await done('follow-up',nextBody,owner.token);
  assert.match(next.response,/คำตอบต่อยอดอ้างเฉพาะรายงานจำลองเดิม/);
  assert.match(next.response,/ไม่มีข้อมูลตรวจวัดจริงของสถานี M\.7 และยังไม่ได้ตรวจสอบประกาศเตือนภัยทางการ/);
  assert.notEqual(next.analysisId,report.analysisId);
  assert.notEqual(next.executionId,report.executionId);
  assert.equal(next.decisionAuthority,'HUMAN_ONLY');
  assert.equal(next.approvalRequired,true);
  const auditRes=await call('/api/audit/recent',{token:owner.token});
  assert.equal(auditRes.status,200);
  const {logs}=await auditRes.json();
  const audits=logs.filter(row=>row.payload.source==='flood-lab');
  assert.equal(audits.length,2);
  const first=audits.find(row=>row.payload.execution_id===report.executionId);
  const follow=audits.find(row=>row.payload.execution_id===next.executionId);
  assert.ok(first && follow,'Both execution IDs were written to owner-scoped D1 audit');
  for(const [record,result] of [[first,report],[follow,next]]){
    assert.equal(record.integrity_hash,result.integrityHash);
    assert.equal(record.payload.trace_id,result.traceId);
    assert.equal(record.payload.weather_snapshot_id,weather.snapshotId);
    assert.equal(record.payload.hydrology_snapshot_id,hydro.snapshotId);
    assert.deepEqual(record.payload.publication_sources.map(s=>s.id),['flood-weather']);
    assert.equal(record.payload.confidence.global_score,null);
    assert.equal(record.payload.human_agency_audit.status,'ADVISORY_ONLY');
  }
  assert.equal(first.payload.prior_execution_id,null);
  assert.equal(follow.payload.prior_execution_id,report.executionId);
  assert.ok(first.payload.claim_evidence_matrix.some(c=>c.evidence_links.some(e=>e.source_url_or_locator===weather.sourceUrl)));
  assert.equal(first.payload.claim_publication_review.independent_verification,false);
  assert.equal((await (await call('/api/account/plan',{token:owner.token})).json()).dailyUsed,2);
  console.log('Flood admin weather/report/follow-up HTTP and D1 evidence passed with fixture-only outbound fetch.');
}
