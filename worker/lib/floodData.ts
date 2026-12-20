import type { WorkerEnv } from '../types';

export const OFFICIAL_FLOOD_LINKS = [
  { name: 'กรมอุตุนิยมวิทยา', url: 'https://www.tmd.go.th/' },
  { name: 'กรมชลประทาน · สถานการณ์น้ำ', url: 'https://wmsd.rid.go.th/' },
  { name: 'คลังข้อมูลน้ำแห่งชาติ', url: 'https://www.thaiwater.net/' },
  { name: 'กรมป้องกันและบรรเทาสาธารณภัย', url: 'https://www.disaster.go.th/' },
  { name: 'GISTDA Disaster Platform', url: 'https://disaster.gistda.or.th/flood' },
  { name: 'Sentinel EO Browser', url: 'https://apps.sentinel-hub.com/eo-browser/' },
];
const RID = [
  { name: 'RID Dam API', url: 'https://app.rid.go.th/reservoir/api/dam/public' },
  { name: 'RID Reservoir API', url: 'https://app.rid.go.th/reservoir/api/reservoir/public' },
];
export const FLOOD_NOTICE = 'ข้อมูลพยากรณ์และผลวิเคราะห์เพื่อประกอบการพิจารณาเท่านั้น ไม่ใช่ข้อมูลตรวจวัดระดับน้ำหรือประกาศเตือนภัย ไม่สามารถระบุระดับความเสี่ยงน้ำท่วมจากปริมาณฝนเพียงอย่างเดียว โปรดตรวจสอบประกาศของหน่วยงานทางการ';
type Fetcher = typeof fetch;
export type FloodPlace = { id: number; name: string; admin1: string | null; admin2: string | null; country: string | null; latitude: number; longitude: number };
const numeric = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
const str = (v: unknown, max = 160): string | null => typeof v === 'string' && v.trim() ? v.trim().slice(0,max) : null;
const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const scalar = (v: unknown) => numeric(v) ?? str(v);
export function weatherConfigured(env: Pick<WorkerEnv,'FLOOD_WEATHER_MODE'|'OPEN_METEO_API_KEY'>) {
  return env.FLOOD_WEATHER_MODE === 'noncommercial' || (env.FLOOD_WEATHER_MODE === 'commercial' && Boolean(env.OPEN_METEO_API_KEY?.trim()));
}
function endpoint(env: WorkerEnv, service: 'geocoding-api'|'api', path: string, params: Record<string,string>) {
  if (!weatherConfigured(env)) throw new Error('WEATHER_PROVIDER_NOT_CONFIGURED');
  const commercial = env.FLOOD_WEATHER_MODE === 'commercial';
  const url = new URL('https://' + (commercial ? 'customer-' : '') + service + '.open-meteo.com' + path);
  url.search = new URLSearchParams(params).toString();
  if (commercial) url.searchParams.set('apikey',env.OPEN_METEO_API_KEY!.trim());
  return url;
}
async function fetchJson(url: string, fetcher: Fetcher): Promise<{ status:number; data:unknown }> {
  // Fixed host URLs only; no redirects (including on provider failure).
  const res = await fetcher(url,{ redirect:'manual', signal:AbortSignal.timeout(7000), headers:{ Accept:'application/json' } });
  if (!res.ok || !res.body) { await res.body?.cancel(); return {status:res.status,data:null}; }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 512 * 1024) { await reader.cancel(); throw new Error('UPSTREAM_TOO_LARGE'); }
      text += decoder.decode(value,{stream:true});
    }
    return {status:res.status,data:JSON.parse(text + decoder.decode())};
  } finally { reader.releaseLock(); }
}
export async function searchFloodPlaces(env:WorkerEnv, location:string, fetcher:Fetcher=fetch):Promise<FloodPlace[]> {
  const url = endpoint(env,'geocoding-api','/v1/search',{name:location,count:'10',language:'th',format:'json',countryCode:'TH'});
  const {status,data} = await fetchJson(url.toString(),fetcher);
  if (status !== 200 || !data || typeof data !== 'object') throw new Error('GEOCODING_UNAVAILABLE');
  const rows = record(data).results;
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) throw new Error('GEOCODING_INVALID');
  const places: FloodPlace[] = [];
  for (const value of rows.slice(0,10)) {
    const r = record(value), id = numeric(r.id), latitude = numeric(r.latitude), longitude = numeric(r.longitude), name = str(r.name);
    if (id === null || !Number.isSafeInteger(id) || latitude === null || longitude === null || Math.abs(latitude)>90 || Math.abs(longitude)>180 || !name || r.country_code !== 'TH') continue;
    places.push({id,name,latitude,longitude,admin1:str(r.admin1),admin2:str(r.admin2),country:str(r.country)});
  }
  return places;
}
type ForecastSeries = {time:string[]} & Record<string,(number|null)[]|string[]>;
function series(value: unknown, fields: readonly string[], count: number): ForecastSeries|null {
  const r = record(value);
  if (!Array.isArray(r.time)) return null;
  const time = r.time.slice(0,count);
  if (!time.length || time.some(t=>typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(t))) return null;
  return {time,...Object.fromEntries(fields.map(k=>[k,time.map((_,i)=>numeric(Array.isArray(r[k]) ? (r[k] as unknown[])[i] : null))]))};
}
const dailyFields = ['temperature_2m_max','temperature_2m_min','precipitation_sum','precipitation_probability_max','weather_code'];
const hourlyFields = ['precipitation_probability','precipitation','rain'];
const currentFields = ['temperature_2m','relative_humidity_2m','precipitation','weather_code','wind_speed_10m','interval'];
export async function fetchFloodWeather(env:WorkerEnv,place:FloodPlace,fetcher:Fetcher=fetch) {
  const url=endpoint(env,'api','/v1/forecast',{
    latitude:String(place.latitude),longitude:String(place.longitude),
    current:currentFields.filter(k=>k!=='interval').join(','),daily:dailyFields.join(','),hourly:hourlyFields.join(','),
    timezone:'Asia/Bangkok',forecast_days:'3',temperature_unit:'celsius',wind_speed_unit:'kmh',precipitation_unit:'mm',
  });
  const {status,data} = await fetchJson(url.toString(),fetcher);
  const r=record(data);
  if (status!==200 || r.timezone !== 'Asia/Bangkok') throw new Error('WEATHER_UNAVAILABLE');
  const daily=series(r.daily,dailyFields,3),hourly=series(r.hourly,hourlyFields,72);
  const cur=record(r.current);
  const current:Record<string,string|number|null>|null=typeof cur.time==='string' ? {time:cur.time,...Object.fromEntries(currentFields.map(k=>[k,numeric(cur[k])]))} : null;
  if (!daily && !hourly && !current) throw new Error('WEATHER_INVALID');
  return {success:true,source:'Open-Meteo',sourceUrl:'https://open-meteo.com/en/docs',location:place,current,daily,hourly,
    timezone:'Asia/Bangkok',retrievedAt:new Date().toISOString(),dataStatus:'MODEL_FORECAST_UNVERIFIED',notice:FLOOD_NOTICE};
}
export function normalizeHydrologyRows(payload:unknown) {
  const raw=Array.isArray(payload)?payload:record(payload).data;
  if (!Array.isArray(raw)) return [];
  const rows:Record<string,unknown>[]=[];
  for (const g of raw) {
    const group=record(g);
    const nested=['dam','reservoir','stations'].flatMap(k=>Array.isArray(group[k])?(group[k] as unknown[]).slice(0,12):[]);
    for (const entry of nested.length?nested:[group]) {
      const r=record(entry);
      if (!str(r.name) && scalar(r.id)===null) continue;
      rows.push(Object.fromEntries(['id','name','volume','storage','percent_storage','inflow','outflow','unit','date','updated_at','province','region'].map(k=>[k,scalar(r[k]??(k==='region'?group.region:null))])));
      if (rows.length>=12) return rows;
    }
  }
  return rows;
}
export async function fetchFloodHydrology(fetcher:Fetcher=fetch) {
  const sources=await Promise.all(RID.map(async source=>{
    try {
      const {status,data}=await fetchJson(source.url,fetcher);
      const rows=normalizeHydrologyRows(data);
      return {...source,status,ok:status===200&&rows.length>0,data:rows,
        dataStatus:rows.length?'UNVERIFIED_REGIONAL_RELATION':status===200?'UNRECOGNIZED_OR_EMPTY':'UNAVAILABLE'};
    } catch { return {...source,status:0,ok:false,data:[],dataStatus:'UNAVAILABLE'}; }
  }));
  return {sources,retrievedAt:new Date().toISOString(),officialLinks:OFFICIAL_FLOOD_LINKS,coverage:'SAMPLE_ONLY_NOT_MATCHED_TO_LOCATION'};
}
