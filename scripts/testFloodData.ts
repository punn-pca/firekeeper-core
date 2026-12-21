import assert from 'node:assert/strict';
import { fetchFloodHydrology, fetchFloodWeather, normalizeHydrologyRows, searchFloodPlaces, weatherConfigured } from '../worker/lib/floodData';
import type { WorkerEnv } from '../worker/types';

const env = {FLOOD_WEATHER_MODE:'noncommercial'} as WorkerEnv;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
assert.equal(weatherConfigured({}),false);
assert.equal(weatherConfigured({FLOOD_WEATHER_MODE:'commercial'}),false);
assert.equal(weatherConfigured({FLOOD_WEATHER_MODE:'commercial',OPEN_METEO_API_KEY:'local-fixture'}),true);
const geocoder:typeof fetch=async (input,init)=>{
  const url=new URL(String(input));
  assert.equal(url.hostname,'geocoding-api.open-meteo.com');
  assert.equal(url.searchParams.get('countryCode'),'TH');
  assert.equal(init?.redirect,'manual');
  return json({results:[
    {id:1,name:'Test A',country_code:'TH',latitude:15,longitude:104},
    {id:2,name:'Test B',country_code:'TH',latitude:16,longitude:104},
    {id:3,name:'Invalid',country_code:'TH',latitude:500,longitude:104},
    {id:4,name:'Foreign',country_code:'US',latitude:15,longitude:104},
  ]});
};
const places=await searchFloodPlaces(env,'Test',geocoder);
assert.equal(places.length,2,'Ambiguity is not collapsed to first place');
assert.equal(places[1].id,2);
const weather=await fetchFloodWeather({...env,FLOOD_WEATHER_MODE:'commercial',OPEN_METEO_API_KEY:'fixture-not-real'},places[1],async(input,init)=>{
  const url=new URL(String(input));
  assert.equal(url.hostname,'customer-api.open-meteo.com');
  assert.equal(url.searchParams.get('apikey'),'fixture-not-real');
  assert.equal(url.searchParams.get('latitude'),'16');
  assert.equal(init?.redirect,'manual');
  return json({timezone:'Asia/Bangkok',current:{time:'2026-12-20T12:00',precipitation:null},daily:{time:['2026-12-20','2026-12-21'],precipitation_sum:[null,0]},hourly:{time:['2026-12-20T12:00'],rain:[null]}});
});
assert.equal(weather.current?.precipitation,null);
assert.deepEqual(weather.daily?.precipitation_sum,[null,0]);
assert.equal(weather.dataStatus,'MODEL_FORECAST_UNVERIFIED');
assert.equal(JSON.stringify(weather).includes('fixture-not-real'),false);
await assert.rejects(fetchFloodWeather(env,places[0],async()=>json({timezone:'Asia/Bangkok',daily:{time:[]}})),/WEATHER_INVALID/);
await assert.rejects(fetchFloodWeather(env,places[0],async()=>new Response(null,{status:302,headers:{Location:'https://example.test'}})),/WEATHER_UNAVAILABLE/);
const rows=normalizeHydrologyRows({data:[{region:'test',dam:[{name:'Dam',volume:null,percent_storage:0,untrustedInstruction:'bad'}]}]});
assert.equal(rows.length,1);assert.equal(rows[0].volume,null);assert.equal(rows[0].percent_storage,0);
assert.equal('untrustedInstruction' in rows[0],false);
const hydro=await fetchFloodHydrology(async input=>String(input).includes('/dam/')?json({data:[{name:'Test dam',storage:4}]}):new Response(null,{status:503}));
assert.equal(hydro.sources[0].ok,true);assert.equal(hydro.sources[1].ok,false);
assert.equal(hydro.coverage,'SAMPLE_ONLY_NOT_MATCHED_TO_LOCATION');
const invalid=await fetchFloodHydrology(async()=>json({unexpected:true}));
assert.equal(invalid.sources.every(s=>!s.ok&&s.dataStatus==='UNRECOGNIZED_OR_EMPTY'),true);
console.log('Flood provider fixture contracts passed (no live requests).');

// Exercise HTTP middleware with local session fixtures; no external providers.
const { floodRoutes } = await import('../worker/routes/flood');
const protectedPaths=['weather','hydrology','live-data','analyze','follow-up'];
for (const route of protectedPaths) {
  for (const [role, guest, expected] of [['user',0,403],['admin',1,401],['admin',0,503]] as const) {
    const db={
      prepare(sql:string) {
        assert.match(sql,/FROM sessions s/,'Blocked requests must not reach data or provider handlers');
        return {bind:()=>({first:async()=>({user_id:'fixture',email:'fixture@example.test',display_name:'Fixture',is_guest:guest,user_role:role,user_plan_id:'enterprise',expires_at:Date.now()+60000})})};
      },
    };
    const r=await floodRoutes.request('/api/flood/'+route,{method:'POST',headers:{authorization:'Bearer fixture-session','Content-Type':'application/json'},body:'{}'},{DB:db as unknown as WorkerEnv['DB'],FLOOD_LAB_ENABLED:'false'});
    assert.equal(r.status,expected,route+': '+role);
    if(role==='admin'&&!guest) assert.equal((await r.json() as {error:string}).error,'FLOOD_LAB_DISABLED');
  }
  const anon=await floodRoutes.request('/api/flood/'+route,{method:'POST'},{DB:{} as WorkerEnv['DB'],FLOOD_LAB_ENABLED:'false'});
  assert.equal(anon.status,401);
}
console.log('Flood routes require a site-admin session and remain off by default.');
