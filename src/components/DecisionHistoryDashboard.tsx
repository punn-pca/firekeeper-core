import React, { useEffect, useState } from 'react';
import { ShieldCheck, FileDown, Printer, RefreshCw } from 'lucide-react';
import { fetchWithAuthorization } from '../config/authFetch';

type Status = 'ACCEPTED' | 'CONDITIONAL' | 'REJECTED' | 'REQUEST_MORE_EVIDENCE' | 'REVOKED';
type OutcomeStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'ACHIEVED' | 'NOT_ACHIEVED' | 'MIXED' | 'UNKNOWN';
type Review = { version: number; status: Status; actorId: string; actorDisplayName: string | null; actorKind: string | null; authorityScope: string | null; notes: string; selectedOption: string | null; conditions: string | null; timestamp: string; previousDecisionHash: string | null; decisionHash: string | null; responseHash: string; hashVersion: number };
type Outcome = { id: string; decisionVersion: number; decisionHash: string; actorId: string; status: OutcomeStatus; notes: string; observedOn: string | null; reportedAt: string; reportHash: string; source: 'USER_REPORTED' };
type RecordItem = { executionId: string; auditHash: string; responseHash?: string; createdAt?: string; integrity: 'MATCH' | 'NOT_RECORDED' | 'MISMATCH'; history: Review[]; outcomes: Outcome[]; outcomeIntegrity?: 'MATCH' | 'MISMATCH' };
const labels: Record<Status,string> = { ACCEPTED:'อนุมัติ', CONDITIONAL:'อนุมัติแบบมีเงื่อนไข', REJECTED:'ปฏิเสธ', REQUEST_MORE_EVIDENCE:'ขอข้อมูลเพิ่มเติม', REVOKED:'ถอนการอนุมัติ' };
const outcomeLabels: Record<OutcomeStatus,string> = { NOT_STARTED:'ยังไม่เริ่ม', IN_PROGRESS:'กำลังดำเนินการ', ACHIEVED:'บรรลุผลตามที่รายงาน', NOT_ACHIEVED:'ไม่บรรลุผล', MIXED:'ผลลัพธ์ผสม', UNKNOWN:'ยังไม่ทราบ' };
const time = (value?: string) => value ? new Date(value).toLocaleString('th-TH') : 'ไม่ระบุ';

function exportPayload(record: RecordItem) {
  return { schema: 'FIREKEEPER_HUMAN_DECISION_RECORD_V2', exportedAt: new Date().toISOString(),
    scope: 'PERSONAL_DECISION_ONLY', verification: 'HASH_CHECK_NOT_SIGNATURE', outcomeSource: 'USER_REPORTED_NOT_INDEPENDENTLY_VERIFIED', executionId: record.executionId,
    auditHash: record.auditHash, responseHash: record.responseHash, createdAt: record.createdAt, integrity: record.integrity,
    history: record.history, outcomes: record.outcomes, outcomeIntegrity: record.outcomeIntegrity };
}
function downloadJson(record: RecordItem) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(exportPayload(record),null,2)], { type:'application/json' }));
  link.href = url; link.download = 'firekeeper-decision-' + record.executionId.replace(/[^a-zA-Z0-9_-]/g,'_') + '.json';
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
function printRecord(record: RecordItem) {
  // Render text nodes only: model/user-supplied strings never become executable markup.
  const w = window.open('', '_blank', 'width=850,height=900');
  if (!w) return false;
  w.opener = null;
  const doc = w.document;
  doc.title = 'FIRE KEEPER Decision Record ' + record.executionId;
  const style = doc.createElement('style');
  style.textContent = 'body{font:14px/1.65 system-ui,sans-serif;color:#111827;padding:24px;max-width:800px;margin:auto}h1,h2{break-after:avoid}section{border-top:1px solid #cbd5e1;padding-top:12px;margin-top:15px}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0}@media print{button{display:none}body{padding:0}}';
  doc.head.appendChild(style);
  const add = (parent: HTMLElement, tag: string, text: string) => { const el=doc.createElement(tag); el.textContent=text; parent.appendChild(el); return el; };
  const body = doc.body;
  add(body,'h1','FIRE KEEPER · Human Decision Record');
  add(body,'p','Personal decision only • ผลลัพธ์เป็นข้อมูลที่ผู้ใช้รายงาน ไม่ใช่การตรวจสอบหลักฐานหรืออนุมัติแทนองค์กร');
  add(body,'p','Execution ID: '+record.executionId+'\nAudit Hash: '+record.auditHash+'\nResponse Hash: '+(record.responseHash || 'ไม่ระบุ')+'\nDecision Integrity: '+record.integrity+'\nOutcome Integrity: '+(record.outcomeIntegrity || 'ไม่ระบุ')+'\nExported: '+new Date().toISOString());
  add(body,'p','เอกสารนี้ไม่รวมสำเนาแชท หลักฐาน หรือ Trace');
  for (const review of [...record.history].reverse()) {
    const section=doc.createElement('section'); body.appendChild(section);
    add(section,'h2','v'+review.version+' · '+labels[review.status]+(review.version!==record.history[record.history.length-1]?.version?' (ถูกแทนที่)':''));
    add(section,'p','ผู้ตัดสินใจ: '+(review.actorDisplayName || 'ไม่บันทึกชื่อ')+' ('+review.actorId+')\nเวลา: '+review.timestamp+'\nขอบเขต: '+(review.authorityScope || 'ไม่ระบุ')+'\nตัวเลือก: '+(review.selectedOption || 'ไม่ระบุ')+'\nเงื่อนไข (ยังไม่ยืนยัน): '+(review.conditions || 'ไม่มี')+'\nเหตุผล: '+(review.notes || 'ไม่ระบุ')+'\nDecision Hash: '+(review.decisionHash || 'ไม่บันทึก')+'\nPrevious Hash: '+(review.previousDecisionHash || 'ไม่มี'));
  }
  add(body,'h2','Reported Outcomes — ไม่ได้ตรวจสอบอิสระ');
  for (const o of record.outcomes) add(body,'p','v'+o.decisionVersion+' · '+outcomeLabels[o.status]+'\n'+o.notes+'\nวันที่สังเกต: '+(o.observedOn || 'ไม่ระบุ')+' · บันทึก: '+o.reportedAt+'\nผู้รายงาน: '+o.actorId+'\nReport Hash: '+o.reportHash);
  const btn=doc.createElement('button'); btn.textContent='พิมพ์ / บันทึก PDF'; btn.onclick=()=>w.print(); body.prepend(btn);
  w.focus(); return true;
}

export function DecisionHistoryDashboard({ isLight }: { isLight: boolean }) {
  const [records,setRecords] = useState<RecordItem[]>([]);
  const [offset,setOffset] = useState(0);
  const [next,setNext] = useState<number|null>(null);
  const [canReport,setCanReport] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [expanded,setExpanded] = useState<string|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true); setError(''); setRecords([]); setExpanded(null);
    fetchWithAuthorization('/api/human-decisions?offset='+offset,{signal:controller.signal})
      .then(async res=>{if(!res.ok) throw new Error('โหลดประวัติไม่สำเร็จ'); return res.json();})
      .then(data=>{if(!controller.signal.aborted){setRecords(data.records || []);setNext(data.nextOffset ?? null);setCanReport(data.canReport===true);}})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[offset,refresh]);
  const muted=isLight?'text-slate-600':'text-slate-400';
  const surface=isLight?'bg-white border-slate-200 text-slate-900':'bg-slate-900 border-slate-700 text-slate-100';
  return <section aria-label="Decision History" className={'rounded-2xl border p-4 sm:p-6 space-y-4 '+surface}>
    <div className="flex flex-wrap items-center gap-3">
      <ShieldCheck className="w-6 h-6 text-amber-500"/><h2 className="text-lg font-bold">ประวัติการตัดสินใจ</h2>
      <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs border border-slate-500/50 rounded-lg p-2" onClick={()=>setRefresh(n=>n+1)}><RefreshCw className="w-4 h-4"/> รีเฟรช</button>
    </div>
    <p className={'text-xs '+muted}>บันทึกส่วนบุคคลที่ยังอยู่ในระยะเก็บข้อมูล ไม่ใช่การอนุมัติแทนองค์กร การบันทึกการตัดสินใจไม่ทำสำเนาแชทเพิ่ม</p>
    {loading && <p role="status" className={'text-sm '+muted}>กำลังโหลดประวัติ…</p>}
    {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
    {!loading && !error && !records.length && <p className={'text-sm '+muted}>ยังไม่มีการตัดสินใจที่บันทึกไว้ในช่วงเก็บข้อมูล</p>}
    {records.map(record=>{
      const latest=record.history[record.history.length-1];
      const recordKey=JSON.stringify([record.executionId,record.auditHash]);
      const open=expanded===recordKey;
      const exportable=record.integrity==='MATCH' && record.outcomeIntegrity==='MATCH';
      return <article key={recordKey} className="rounded-xl border border-slate-500/30 p-3 space-y-3 min-w-0">
        <button type="button" className="w-full text-left space-y-1" aria-expanded={open} onClick={()=>setExpanded(open?null:recordKey)}>
          <div className="flex flex-wrap gap-2 items-center"><span className="text-sm font-bold">{record.integrity==='MISMATCH'?'บันทึกไม่ผ่านการตรวจ Hash':latest?labels[latest.status]+' · v'+latest.version:'ไม่ทราบสถานะ'}</span>
            <span className={'text-xs '+muted}>{time(latest?.timestamp || record.createdAt)}</span></div>
          <p className={'text-xs break-all '+muted}>{record.executionId} · {record.history.length} เวอร์ชัน · {record.outcomes.length} รายงานผล</p>
        </button>
        {open && <>
          {record.integrity==='MATCH' && record.responseHash && <DecisionSource record={record} />}
          {record.integrity==='NOT_RECORDED' && <p className={'text-xs '+muted}>บันทึกเก่านี้ไม่มีข้อมูลเพียงพอให้ยืนยันต้นทาง</p>}
          {record.integrity!=='MATCH' && <p className="text-sm text-amber-600">บันทึกนี้ยังยืนยันความสมบูรณ์ไม่ได้ ไม่สามารถส่งออกเป็นบันทึกที่ตรวจ Hash แล้ว</p>}
          {record.outcomeIntegrity==='MISMATCH' && <p className="text-sm text-rose-500">รายงานผลไม่ตรงกับ Hash จึงไม่แสดงข้อมูลที่เสียหาย</p>}
          {record.history.map(review=><div key={review.version} className="rounded border border-slate-500/30 p-3 text-xs space-y-1">
            <p className="font-bold">v{review.version} · {labels[review.status]} {review.version!==latest?.version?'(ถูกแทนที่)':''}</p>
            <p>ผู้ตัดสินใจ: {review.actorDisplayName || (review.actorKind==='GUEST'?'Guest':review.actorId)}</p>
            <p className="whitespace-pre-wrap break-words">{review.selectedOption}</p>
            {review.conditions && <p className="whitespace-pre-wrap break-words">เงื่อนไข (ยังไม่ยืนยัน): {review.conditions}</p>}
            {review.notes && <p className="whitespace-pre-wrap break-words">เหตุผล: {review.notes}</p>}
            <details><summary className="cursor-pointer">เวลาและ Decision Hash</summary><p>{time(review.timestamp)}</p><p className="font-mono break-all">{review.decisionHash || 'ไม่บันทึก'}</p></details>
          </div>)}
          {exportable && <div className="flex flex-wrap gap-2">
            <button type="button" className="inline-flex gap-1 items-center border border-slate-500/50 rounded-lg px-3 py-2 text-xs" onClick={()=>downloadJson(record)}><FileDown className="w-4 h-4"/> JSON</button>
            <button type="button" className="inline-flex gap-1 items-center border border-slate-500/50 rounded-lg px-3 py-2 text-xs" onClick={()=>{if(!printRecord(record))setError('เบราว์เซอร์ปิดกั้นหน้าพิมพ์ กรุณาอนุญาตป๊อปอัป')}}><Printer className="w-4 h-4"/> พิมพ์ / บันทึก PDF</button>
          </div>}
          {record.outcomes.length>0 && <div className="space-y-2"><h3 className="font-semibold text-sm">ผลลัพธ์ที่ผู้ใช้รายงาน (ยังไม่ได้ตรวจสอบอิสระ)</h3>{record.outcomes.map(o=><div key={o.id} className="rounded border border-slate-500/30 p-2 text-xs break-words">
            <p className="font-semibold">v{o.decisionVersion} · {outcomeLabels[o.status]}</p><p className="whitespace-pre-wrap">{o.notes}</p>
            <p className={muted}>วันที่สังเกต: {o.observedOn || 'ไม่ระบุ'} · บันทึก: {time(o.reportedAt)}</p>
          </div>)}</div>}
          {exportable && canReport && record.history.some(d=>['ACCEPTED','CONDITIONAL'].includes(d.status) && d.decisionHash) &&
            <OutcomeForm record={record} isLight={isLight} onSaved={outcomes=>setRecords(prev=>prev.map(r=>r.auditHash===record.auditHash?{...r,outcomes}:r))}/>}
        </>}
      </article>;
    })}
    <div className="flex gap-2">
      <button type="button" disabled={offset===0||loading} onClick={()=>setOffset(n=>Math.max(0,n-10))} className="rounded border border-slate-500/40 px-3 py-2 text-xs disabled:opacity-40">ก่อนหน้า</button>
      <button type="button" disabled={next===null||loading} onClick={()=>{if(next!==null)setOffset(next)}} className="rounded border border-slate-500/40 px-3 py-2 text-xs disabled:opacity-40">ถัดไป</button>
    </div>
  </section>;
}

const stageLabels = {
  context_hydration: 'เตรียมบริบท',
  model_reasoning: 'สร้างคำตอบ',
  epistemic_standardization: 'ตรวจรูปแบบคำตอบ',
};

type DecisionSourceData = {
  sourceCount: number | null;
  claimCount: number | null;
  trace: Array<{ stage: keyof typeof stageLabels; status: 'COMPLETED' | 'FAILED'; durationMs: number | null }> | null;
};
type DecisionSourceState =
  | { kind: 'loading' | 'unavailable' | 'mismatch' | 'error' }
  | { kind: 'ready'; data: DecisionSourceData };

function DecisionSource({record}: {record: RecordItem}) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DecisionSourceState | null>(null);
  const { executionId, auditHash, responseHash } = record;
  useEffect(() => {
    if (!attempt || !responseHash) return;
    const controller = new AbortController();
    setState({ kind: 'loading' });
    const query = new URLSearchParams({ auditHash, responseHash });
    fetchWithAuthorization('/api/audit/'+encodeURIComponent(executionId)+'/human-decision/source?'+query,{signal:controller.signal})
      .then(async response => {
        const result: DecisionSourceState = response.ok
          ? { kind: 'ready', data: await response.json() }
          : { kind: response.status === 404 ? 'unavailable' : response.status === 409 ? 'mismatch' : 'error' };
        if (!controller.signal.aborted) setState(result);
      })
      .catch(() => { if (!controller.signal.aborted) setState({ kind: 'error' }); });
    return () => controller.abort();
  }, [attempt, executionId, auditHash, responseHash]);

  function toggle() {
    if (attempt) { setAttempt(0); setState(null); }
    else { setState({ kind: 'loading' }); setAttempt(1); }
  }

  return <div className="rounded border border-slate-500/30 p-3 text-xs space-y-2">
    <button type="button" aria-expanded={attempt>0} onClick={toggle} className="font-semibold underline underline-offset-2">
      {attempt ? 'ซ่อนต้นทางการตัดสินใจ' : 'ดูต้นทางการตัดสินใจ'}
    </button>
    {state?.kind==='loading' && <p role="status">กำลังตรวจบันทึกต้นทาง…</p>}
    {state?.kind==='unavailable' && <p role="status">ไม่พบบันทึกต้นทาง หรือพ้นระยะเก็บข้อมูลแล้ว ระบบไม่ใช้แชทอื่นมาทดแทน</p>}
    {state?.kind==='mismatch' && <p role="status">บันทึกต้นทางไม่ผ่านการตรวจความสมบูรณ์ จึงไม่แสดงข้อมูล</p>}
    {state?.kind==='error' && <p role="status">เปิดบันทึกต้นทางไม่สำเร็จ กรุณาซ่อนแล้วเปิดใหม่</p>}
    {state?.kind==='ready' && <>
      <p>แหล่งหลักฐานที่บันทึก: {state.data.sourceCount ?? 'N/A'} · ข้ออ้างในการวิเคราะห์: {state.data.claimCount ?? 'N/A'}</p>
      <p className="opacity-80">จำนวนแหล่งข้อมูลไม่ใช่การยืนยันว่าข้ออ้างถูกต้อง</p>
      {state.data.trace
        ? <ul aria-label="Trace ต้นทาง" className="list-disc pl-4 space-y-1">
          {state.data.trace.map((step,i)=><li key={step.stage+i}>
            {stageLabels[step.stage]} · {step.status==='COMPLETED'?'เสร็จแล้ว':'ไม่สำเร็จ'} · {step.durationMs===null?'N/A':step.durationMs+' ms'}
          </li>)}
        </ul>
        : <p>ไม่พบบันทึก Trace สำหรับคำตอบนี้</p>}
      <p className="opacity-80">ดูคำถามและคำตอบได้ในแชทเดิมหากยังอยู่ หน้านี้ไม่เพิ่มอายุเก็บข้อมูลต้นทาง</p>
    </>}
  </div>;
}

function OutcomeForm({record,isLight,onSaved}:{record:RecordItem;isLight:boolean;onSaved:(outcomes:Outcome[])=>void}) {
  const approvals=record.history.filter(d=>['ACCEPTED','CONDITIONAL'].includes(d.status)&&d.decisionHash);
  const [version,setVersion]=useState(approvals[approvals.length-1]?.version ?? 0);
  const [status,setStatus]=useState<OutcomeStatus>('UNKNOWN');
  const [notes,setNotes]=useState('');
  const [observedOn,setObservedOn]=useState('');
  const [id,setId]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const field='block w-full rounded-lg border px-3 py-2 text-sm '+(isLight?'bg-white border-slate-300':'bg-slate-950 border-slate-700');
  async function save(){
    const decision=approvals.find(d=>d.version===version);
    if(busy||!notes.trim()||!decision?.decisionHash)return;
    const reportId=id || crypto.randomUUID();
    setId(reportId);setBusy(true);setMessage('');
    try {
      const res=await fetchWithAuthorization('/api/audit/'+encodeURIComponent(record.executionId)+'/human-decision/outcomes',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:reportId,auditHash:record.auditHash,responseHash:record.responseHash,decisionVersion:version,decisionHash:decision.decisionHash,status,notes,observedOn:observedOn||null})
      });
      const data=await res.json();
      if(!res.ok||!data.report||!data.outcomes)throw new Error('บันทึกไม่สำเร็จ กรุณารีเฟรชหรือลองอีกครั้ง');
      onSaved(data.outcomes);setNotes('');setObservedOn('');setId(null);setMessage('บันทึกรายงานผลแล้ว');
    }catch(e){setMessage(e instanceof Error?e.message:'บันทึกไม่สำเร็จ');}
    finally{setBusy(false);}
  }
  return <div className="border-t border-slate-500/30 pt-3 space-y-2">
    <h3 className="font-semibold text-sm">รายงานผลการตัดสินใจจริง</h3>
    <p className="text-xs opacity-80">รายงานตามที่สังเกต ไม่ยืนยันว่า AI ถูกต้องหรือเงื่อนไขสำเร็จโดยอัตโนมัติ</p>
    <label className="block text-xs">เวอร์ชันที่นำไปใช้<select disabled={busy} className={field} value={version} onChange={e=>{setVersion(Number(e.target.value));setId(null)}}>{approvals.map(d=><option key={d.version} value={d.version}>v{d.version} · {labels[d.status]}</option>)}</select></label>
    <label className="block text-xs">สถานะผลลัพธ์<select disabled={busy} className={field} value={status} onChange={e=>{setStatus(e.target.value as OutcomeStatus);setId(null)}}>{Object.entries(outcomeLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label className="block text-xs">วันที่สังเกต (ไม่บังคับ)<input disabled={busy} type="date" className={field} value={observedOn} onChange={e=>{setObservedOn(e.target.value);setId(null)}}/></label>
    <label className="block text-xs">ผลที่เกิดขึ้น / หลักฐานที่ผู้ใช้ทราบ<textarea disabled={busy} rows={3} maxLength={2000} value={notes} onChange={e=>{setNotes(e.target.value);setId(null)}} className={field}/></label>
    <button type="button" disabled={busy||!notes.trim()} onClick={save} className="rounded-lg bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold disabled:opacity-40">{busy?'กำลังบันทึก…':'บันทึกรายงานผล'}</button>
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>;
}
