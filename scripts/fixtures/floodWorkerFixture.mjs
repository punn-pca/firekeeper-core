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
export async function testFloodWorkerRuntime(call,assert,guestToken,adminToken){
  const post=(path,body,token)=>call('/api/flood/'+path,{method:'POST',body,token});
  for(const route of ['weather','hydrology','live-data','analyze','follow-up']){
    assert.equal((await post(route,{},undefined)).status,401);
    assert.equal((await post(route,{},guestToken)).status,401);
    assert.equal((await post(route,{},users.ownerToken)).status,403,'A paid workspace owner is not a site admin');
    assert.equal((await post(route,{},users.reviewerToken)).status,403,'A workspace reviewer is not a site admin');
  }
  assert.equal((await post('weather',{location:'Fixture'},owner.token)).status,503,'Weather provider is intentionally unconfigured');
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
  const noProvider=await post('analyze',{weatherSnapshotId:weatherId,requestId},owner.token);
  assert.equal(noProvider.status,503,'No model calls from local smoke');
  assert.equal((await noProvider.json()).error,'FLOOD_MODEL_NOT_CONFIGURED');
  const restricted=await post('live-data',{location:'CONFIDENTIAL marker'},adminToken);
  assert.equal(restricted.status,403);
  assert.equal((await restricted.json()).error,'POLICY_TOPIC_RESTRICTED');
  const usage=await (await call('/api/account/plan',{token:owner.token})).json();
  assert.equal(usage.dailyUsed,0);
}
