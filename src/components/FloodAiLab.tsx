import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fetchWithAuthorization } from '../config/authFetch';
import { ArrowLeft, CloudRain, Map, RefreshCw, ShieldAlert, Sparkles, Wind } from 'lucide-react';

type WeatherState = any;

export const FloodAiLab: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const [location, setLocation] = useState('');
  const [locationChoices, setLocationChoices] = useState<any[]>([]);
  const [selectionId, setSelectionId] = useState<string | null>(null);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [liveData, setLiveData] = useState<any>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherState>(null);
  const [analysis, setAnalysis] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [followUp, setFollowUp] = useState(''); const [followUpLoading, setFollowUpLoading] = useState(false);
  const [hydrology, setHydrology] = useState<any>(null); const [hydrologyLoading, setHydrologyLoading] = useState(false);

  const busy = loading || analyzing || followUpLoading || hydrologyLoading || liveLoading;
  const resetReport = () => { setAnalysis(''); setAnalysisId(null); setFollowUp(''); };
  const loadWeather = async (placeId?: number) => {
    const name = location.trim();
    if (busy) return;
    if (name.length < 2) { setStatus('กรุณาระบุจังหวัดหรืออำเภอ'); return; }
    setLoading(true); setStatus('กำลังค้นหาพิกัดและพยากรณ์อากาศ…'); resetReport();
    setWeather(null); setHydrology(null); setLiveData(null); setLocationChoices([]);
    try {
      const response = await fetchWithAuthorization('/api/flood/weather', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(placeId !== undefined ? { selectionId, placeId } : { location: name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'ไม่สามารถดึงข้อมูลได้');
      if (data.requiresSelection) {
        setLocationChoices(data.locations); setSelectionId(data.selectionId); setStatus('กรุณาเลือกพื้นที่ที่ตรงกับความต้องการ'); return;
      }
      setSelectionId(null); setWeather(data); setLocation(data.location.name);
      setStatus(`ดึงพยากรณ์แล้ว · ${new Date(data.retrievedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`);
    } catch (error: any) {
      setWeather(null); setStatus(error?.message || 'ดึงข้อมูลไม่สำเร็จ');
    } finally { setLoading(false); }
  };

  const loadHydrology = async () => {
    if (busy) return;
    setHydrologyLoading(true); setHydrology(null); resetReport();
    try {
      const response = await fetchWithAuthorization('/api/flood/hydrology', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'ดึงข้อมูลอุทกวิทยาไม่สำเร็จ');
      setHydrology(data);
    } catch (error: any) { setStatus(error?.message || 'ดึงข้อมูลอุทกวิทยาไม่สำเร็จ'); }
    finally { setHydrologyLoading(false); }
  };

  const analyze = async () => {
    if (busy || !weather?.snapshotId) { setStatus('ต้องดึงข้อมูลพื้นที่ก่อนให้ AI วิเคราะห์'); return; }
    setAnalyzing(true); resetReport();
    try {
      const response = await fetchWithAuthorization('/api/flood/analyze', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weatherSnapshotId: weather.snapshotId, hydrologySnapshotId: hydrology?.snapshotId ?? null, requestId: crypto.randomUUID() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'AI วิเคราะห์ไม่สำเร็จ');
      if (typeof data.analysis !== 'string' || !data.analysisId) throw new Error('ไม่พบผลวิเคราะห์ที่บันทึกแล้ว');
      setAnalysis(data.analysis); setAnalysisId(data.analysisId); setStatus(`รายงานประกอบการพิจารณา · ${data.executionId}`);
    } catch (error: any) { setStatus(error?.message || 'AI วิเคราะห์ไม่สำเร็จ'); }
    finally { setAnalyzing(false); }
  };

  const askFollowUp = async () => {
    if (busy || !followUp.trim() || !analysisId) return;
    setFollowUpLoading(true);
    try {
      const response = await fetchWithAuthorization('/api/flood/follow-up', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: followUp, analysisId, requestId: crypto.randomUUID() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'ต่อยอดรายงานไม่สำเร็จ');
      if (typeof data.response !== 'string' || !data.analysisId) throw new Error('ไม่พบรายงานที่บันทึกแล้ว');
      setAnalysis(data.response); setAnalysisId(data.analysisId); setFollowUp('');
    } catch (error: any) { setStatus(error?.message || 'ต่อยอดรายงานไม่สำเร็จ'); }
    finally { setFollowUpLoading(false); }
  };

  const loadLiveData = async () => {
    if (busy || !weather) return;
    setLiveLoading(true); setLiveData(null);
    try {
      const response = await fetchWithAuthorization('/api/flood/live-data', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ location: [weather.location.name, weather.location.admin1].filter(Boolean).join(', ') }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || data.error || 'ค้นข้อมูลไม่สำเร็จ');
      setLiveData(data);
    } catch (error: any) { setStatus(error?.message || 'ค้นข้อมูลไม่สำเร็จ'); }
    finally { setLiveLoading(false); }
  };
  const current = weather?.current;
  const daily = weather?.daily;
  const lat = Number(weather?.location?.latitude);
  const lon = Number(weather?.location?.longitude);
  const mapSrc = Number.isFinite(lat) && Number.isFinite(lon)
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${lon - 0.15}%2C${lat - 0.15}%2C${lon + 0.15}%2C${lat + 0.15}&layer=mapnik&marker=${lat}%2C${lon}`
    : '';
  const rainDaily = daily?.precipitation_sum?.[0] ?? null;
  const hydrologyRows = (hydrology?.sources || []).flatMap((source: any) =>
    (Array.isArray(source.data) ? source.data : []).map((row: any) => ({ ...row, source: source.name })));
  return <div className="min-h-screen bg-slate-950 text-slate-100">
    <header className="border-b border-slate-800 bg-slate-950/95">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-4">
        <button onClick={onBack} className="rounded-lg border border-slate-700 p-2"><ArrowLeft className="h-4 w-4" /></button>
        <CloudRain className="h-6 w-6 text-cyan-400" />
        <div><div className="text-xs font-mono tracking-widest text-cyan-400">FIREKEEPER · FLOOD AI</div><h1 className="text-xl font-black">Flood Situation Dashboard</h1></div>
      </div>
    </header>
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <div className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-4 text-sm text-amber-100">ข้อมูลในหน้านี้ไม่ใช่ประกาศเตือนภัย ไม่สามารถประเมินระดับความเสี่ยงน้ำท่วมจากฝนเพียงอย่างเดียว โปรดตรวจสอบประกาศทางการ</div>
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-700 p-4"><div className="text-xs text-slate-400">สถานะความเสี่ยงน้ำท่วม</div><div className="mt-2 text-xl font-bold text-amber-200">ยังประเมินไม่ได้</div><div className="mt-1 text-xs text-slate-400">ต้องตรวจข้อมูลพื้นที่และระดับน้ำเพิ่มเติม</div></div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"><div className="text-xs text-slate-500">Executive Summary</div><div className="mt-2 text-sm leading-6 text-slate-300">{!weather ? 'ค้นหาพื้นที่เพื่อเริ่มติดตาม' : rainDaily === null ? 'ไม่พบปริมาณฝนรายวันจากแหล่งพยากรณ์' : `พื้นที่ ${weather.location?.name || location} · ฝนรวมที่พยากรณ์สำหรับวันที่ ${daily?.time?.[0]} (เวลาไทย): ${rainDaily} มม.`}</div></div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"><div className="text-xs text-slate-500">ผู้รับผิดชอบการยืนยัน</div><div className="mt-2 text-sm leading-6 text-slate-300">หน่วยงานพื้นที่และผู้มีอำนาจตัดสินใจต้องยืนยันก่อนแจ้งเตือนหรือสั่งการ</div></div>
      </section>
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <input value={location} disabled={busy} onChange={e => { setLocation(e.target.value); setLocationChoices([]); setSelectionId(null); setWeather(null); setHydrology(null); setLiveData(null); resetReport(); }} onKeyDown={e => { if (e.key === 'Enter') void loadWeather(); }} placeholder="ค้นหาจังหวัดหรืออำเภอ เช่น อุบลราชธานี" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" />

          <button onClick={() => void loadWeather()} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />{loading ? 'กำลังดึงข้อมูล' : 'ดึงข้อมูลพื้นที่'}</button>
        </div>
        {locationChoices.length > 1 && <div className="mt-3 rounded-lg border border-slate-700 bg-slate-950/70 p-3"><div className="mb-2 text-xs text-slate-400">พื้นที่ที่พบจากการค้นหา ({locationChoices.length})</div><div className="flex flex-wrap gap-2">{locationChoices.map((place: any, index: number) => <button key={`${place.latitude}-${place.longitude}-${index}`} type="button" disabled={busy} onClick={() => void loadWeather(place.id)} className="rounded-lg border border-slate-700 px-3 py-2 text-left text-xs hover:border-cyan-400"><span className="block text-cyan-300">{place.name}</span><span className="text-slate-500">{[place.admin2, place.admin1, place.country].filter(Boolean).join(' · ')} · {place.latitude}, {place.longitude}</span></button>)}</div></div>}
        {status && <div className="mt-3 text-sm text-slate-400">{status}</div>}
      </section>

      {!weather && <section className="rounded-2xl border border-dashed border-slate-700 p-12 text-center"><Map className="mx-auto h-10 w-10 text-slate-600" /><h2 className="mt-4 text-xl font-bold">เริ่มจากเลือกพื้นที่</h2><p className="mt-2 text-sm text-slate-500">ระบบจะหาพิกัดและดึงพยากรณ์อากาศจริงก่อนแสดง Dashboard</p></section>}

      {weather && <><section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-cyan-400/30 bg-cyan-400/5 p-5"><div className="text-sm text-slate-400">พื้นที่</div><div className="mt-2 text-xl font-black">{weather.location?.name}</div><div className="mt-1 text-xs text-slate-500">{weather.location?.admin1 || weather.location?.country}</div></div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><div className="text-sm text-slate-400">อุณหภูมิ</div><div className="mt-2 text-3xl font-black">{current?.temperature_2m ?? '-'}°C</div><div className="mt-1 text-xs text-slate-500">ความชื้น {current?.relative_humidity_2m ?? '-'}%</div></div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><div className="text-sm text-slate-400">ฝนจากแบบจำลองช่วงปัจจุบัน</div><div className="mt-2 text-3xl font-black">{current?.precipitation ?? '—'}<span className="text-base"> มม.</span></div><div className="mt-1 text-xs text-slate-500">ลม {current?.wind_speed_10m ?? '—'} กม./ชม.</div></div>
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5"><div className="text-sm text-slate-400">สถานะข้อมูล</div><div className="mt-2 text-xl font-black text-amber-300">อัปเดตแล้ว</div><div className="mt-1 text-xs text-slate-500">แบบจำลองพยากรณ์ · ไม่ใช่ค่าจากเซนเซอร์</div></div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60"><div className="flex items-center gap-2 border-b border-slate-800 p-4 font-bold"><Map className="h-4 w-4 text-cyan-400" />แผนที่พื้นที่</div>{mapSrc ? <iframe title="แผนที่พื้นที่" src={mapSrc} className="h-[360px] w-full" loading="lazy" /> : <div className="p-12 text-center text-slate-500">ไม่มีพิกัด</div>}</div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><h2 className="flex items-center gap-2 font-bold"><CloudRain className="h-4 w-4 text-cyan-400" />พยากรณ์ 3 วัน</h2><div className="mt-4 space-y-3">{daily?.time?.slice(0, 3).map((day: string, i: number) => <div key={day} className="flex items-center justify-between rounded-xl border border-slate-800 p-3 text-sm"><span>{day}</span><span>สูง {daily.temperature_2m_max?.[i] ?? '—'}° / ต่ำ {daily.temperature_2m_min?.[i] ?? '—'}°</span><span className="text-cyan-300">{daily.precipitation_sum?.[i] ?? '—'} มม.</span></div>)}</div></div>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><div className="flex items-center justify-between"><h2 className="font-bold">ข้อมูลอุทกวิทยาและการแจ้งเตือน</h2><button onClick={()=>void loadHydrology()} disabled={busy} className="rounded-lg border border-cyan-400/50 px-3 py-2 text-xs text-cyan-300">{hydrologyLoading?'กำลังดึงข้อมูล…':'ดึงข้อมูลอุทกวิทยา'}</button></div>{hydrology?<><div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-slate-700 p-3"><div className="text-slate-500">กรมชลประทาน · เขื่อน</div><div className="mt-2 text-emerald-300">{hydrology.sources?.[0]?.ok?'พบตัวอย่างข้อมูล':'ไม่พบข้อมูลที่อ่านได้'}</div></div><div className="rounded-lg border border-slate-700 p-3"><div className="text-slate-500">กรมชลประทาน · อ่างเก็บน้ำ</div><div className="mt-2 text-emerald-300">{hydrology.sources?.[1]?.ok?'พบตัวอย่างข้อมูล':'ไม่พบข้อมูลที่อ่านได้'}</div></div></div><p className="mt-3 text-xs text-amber-200">ตัวอย่างข้อมูลจาก API ไม่ได้จับคู่กับพื้นที่ที่เลือก และยังไม่ยืนยันหน่วยหรือเวลาตรวจวัด</p>{hydrologyRows.length>0?<div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{hydrologyRows.map((row:any,index:number)=><div key={`${row.id||row.name||'row'}-${index}`} className="rounded-lg border border-slate-700 p-3 text-sm"><div className="font-semibold text-cyan-300">{row.name||row.id||'สถานี/แหล่งน้ำ'}</div><div className="mt-1 text-xs text-slate-500">{row.source} · {row.date ?? row.updated_at ?? 'ไม่ระบุเวลาตรวจวัด'} · {row.unit ?? 'ไม่ระบุหน่วย'}</div><div className="mt-2 text-xs text-slate-400">ปริมาณ: {row.volume ?? row.storage ?? '-'} · {row.percent_storage ?? '-'}%</div><div className="mt-1 text-xs text-slate-500">ไหลเข้า {row.inflow ?? '-'} · ระบาย {row.outflow ?? '-'}</div></div>)}</div>:<p className="mt-4 text-sm text-amber-200">ไม่พบรายการข้อมูลที่อ่านได้ หรือแหล่งข้อมูลไม่พร้อมใช้งาน</p>}</>:<p className="mt-4 text-sm text-slate-400">กดดึงข้อมูลเพื่ออ่านค่าจาก API กรมชลประทานโดยตรง</p>}<div className="mt-4 flex flex-wrap gap-3 text-xs">{hydrology?.officialLinks?.map((link:any)=><a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="text-cyan-300 underline">{link.name}</a>)}</div></section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><h2 className="font-bold">ข้อมูลดาวเทียม</h2><p className="mt-3 text-sm leading-6 text-slate-400">ยังไม่ได้ดึงภาพดาวเทียมอัตโนมัติ ลิงก์ด้านล่างเป็นแหล่งสำหรับตรวจสอบเอง ไม่ใช่หลักฐานว่าระบบได้รับภาพแล้ว</p><div className="mt-4 grid gap-2 sm:grid-cols-3 text-xs"><div className="rounded-lg border border-slate-700 p-3"><a href="https://apps.sentinel-hub.com/eo-browser/" target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 underline">Sentinel-1/2</a><div className="mt-1 text-slate-500">แหล่งภาพสำหรับตรวจพื้นที่น้ำท่วม</div></div><div className="rounded-lg border border-slate-700 p-3"><a href="https://disaster.gistda.or.th/flood" target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 underline">GISTDA</a><div className="mt-1 text-slate-500">ข้อมูลภูมิสารสนเทศของไทย</div></div><div className="rounded-lg border border-slate-700 p-3"><a href="https://worldview.earthdata.nasa.gov/" target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 underline">NASA</a><div className="mt-1 text-slate-500">ข้อมูลสำรวจโลกสาธารณะ</div></div></div></section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-bold">ค้นข้อมูลเว็บเพิ่มเติม</h2><button onClick={() => void loadLiveData()} disabled={busy} className="rounded-lg border border-cyan-400/50 px-3 py-2 text-xs text-cyan-300">{liveLoading ? 'กำลังค้น…' : 'ค้นข้อมูล'}</button></div><p className="mt-2 text-xs text-slate-400">ผลค้นหาเป็นข้อมูลที่ยังไม่ได้ตรวจสอบ ไม่ใช่ประกาศเตือนภัยที่ยืนยันแล้ว</p>{liveData?.categories?.map((group:any)=><div key={group.category} className="mt-4"><div className="text-xs text-slate-400">{group.query} · {group.statusMessage}</div>{group.results.map((item:any)=><div key={item.url} className="mt-2 text-sm"><a href={item.url} target="_blank" rel="noreferrer" className="text-cyan-300 underline">{item.title}</a><div className="text-xs text-slate-400">{item.publishedAt || 'ไม่ระบุวันเผยแพร่'} · ยังไม่ตรวจสอบ</div><p className="text-xs text-slate-400">{item.snippet}</p></div>)}</div>)}<div className="mt-3 flex flex-wrap gap-2 text-xs"><a className="text-cyan-300 underline" href="https://www.tmd.go.th/" target="_blank" rel="noreferrer">กรมอุตุนิยมวิทยา</a><a className="text-cyan-300 underline" href="https://www.disaster.go.th/" target="_blank" rel="noreferrer">กรมป้องกันและบรรเทาสาธารณภัย</a></div></section>
      <section className="rounded-2xl border border-violet-400/30 bg-violet-400/5 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-bold text-violet-200"><ShieldAlert className="h-4 w-4" />AI วิเคราะห์สถานการณ์</h2><div className="flex flex-wrap gap-2"><button onClick={() => void analyze()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-violet-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50"><Sparkles className="h-4 w-4" />{analyzing ? 'กำลังวิเคราะห์…' : 'วิเคราะห์ด้วย AI'}</button></div></div>{analysis ? <><div className="prose prose-invert mt-4 max-w-none rounded-xl border border-violet-400/20 bg-slate-950/50 p-5 text-sm leading-7"><ReactMarkdown remarkPlugins={[remarkGfm]}>{analysis}</ReactMarkdown></div><div className="mt-4 flex gap-2"><input disabled={busy} value={followUp} onChange={e=>setFollowUp(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void askFollowUp();}} placeholder="ถามต่อหรือขอเพิ่มรายละเอียด…" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2"/><button onClick={()=>void askFollowUp()} disabled={busy || !analysisId} className="rounded-xl border border-violet-400/60 px-4 py-2 text-violet-200">{followUpLoading?'กำลังคิด…':'ส่ง'}</button></div></> : <p className="mt-3 text-sm text-slate-400">AI จะวิเคราะห์จากข้อมูลพยากรณ์ที่ดึงได้เท่านั้น ไม่สร้างประกาศเตือนภัยเอง</p>}</section>

      <section className="rounded-xl border border-slate-800 p-4 text-xs leading-6 text-slate-500"><Wind className="mr-1 inline h-3 w-3" />แหล่งข้อมูลปัจจุบัน: Open-Meteo และ OpenStreetMap · ข้อมูลใช้ประกอบการวิเคราะห์ ไม่แทนที่ประกาศจากหน่วยงานรัฐ · งดเผยแพร่บทความจากรายงาน Flood Lab ชั่วคราวจนกว่าจะมีขั้นตอนยืนยันหลักฐานและการอนุมัติโดยมนุษย์</section>
      </>}
    </main>
  </div>;
};
