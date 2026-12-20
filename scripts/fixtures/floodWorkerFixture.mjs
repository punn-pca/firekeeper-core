import { N8N_FIXTURE as users } from './n8nWorkerFixture.mjs';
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
  return rows.map(([id,kind,payload,expiry])=>`INSERT INTO flood_snapshots(id,user_id,kind,payload_json,expires_at) VALUES(${q(id)},${q(users.owner)},${q(kind)},${q(JSON.stringify(payload))},${q(expiry)});`).join('\n');
}
export async function testFloodWorkerRuntime(call,assert,guestToken,adminToken){
  const post=(path,body,token)=>call('/api/flood/'+path,{method:'POST',body,token});
  for(const route of ['weather','hydrology','live-data','analyze','follow-up']){
    assert.equal((await post(route,{},undefined)).status,401);
    assert.equal((await post(route,{},guestToken)).status,401);
  }
  assert.equal((await post('weather',{location:'Fixture'},users.ownerToken)).status,503,'Weather provider is intentionally unconfigured');
  const forged=await post('analyze',{weatherSnapshotId:weatherId,requestId,weather:{risk:'low'}},users.ownerToken);
  assert.equal(forged.status,400);
  const forgedContext=await post('follow-up',{analysisId:reportId,message:'Fixture',requestId,context:'fabricated'},users.ownerToken);
  assert.equal(forgedContext.status,400);
  for(const [id,token] of [[weatherId,users.reviewerToken],[expiredId,users.ownerToken],[selectionId,users.ownerToken]]){
    const denied=await post('analyze',{weatherSnapshotId:id,requestId},token);
    assert.equal(denied.status,404);
    assert.equal((await denied.json()).error,'SNAPSHOT_NOT_FOUND');
  }
  assert.equal((await post('follow-up',{analysisId:reportId,message:'Fixture',requestId},users.reviewerToken)).status,404);
  const noProvider=await post('analyze',{weatherSnapshotId:weatherId,requestId},users.ownerToken);
  assert.equal(noProvider.status,503,'No model calls from local smoke');
  assert.equal((await noProvider.json()).error,'FLOOD_MODEL_NOT_CONFIGURED');
  const restricted=await post('live-data',{location:'CONFIDENTIAL marker'},adminToken);
  assert.equal(restricted.status,403);
  assert.equal((await restricted.json()).error,'POLICY_TOPIC_RESTRICTED');
  const usage=await (await call('/api/account/plan',{token:users.ownerToken})).json();
  assert.equal(usage.dailyUsed,0);
}
