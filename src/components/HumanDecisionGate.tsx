import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle, Search, ShieldCheck } from 'lucide-react';
import { fetchWithAuthorization } from '../config/authFetch';

type Status = 'ACCEPTED' | 'REJECTED' | 'REQUEST_MORE_EVIDENCE';
type Review = { status: Status; notes: string; timestamp: string; actorId: string; actorDisplayName: string | null; actorKind: 'ACCOUNT' | 'GUEST' | null };
const options = [
  { status: 'ACCEPTED', label: 'อนุมัติคำแนะนำ', icon: CheckCircle2, tone: 'border-emerald-500/60', light: 'text-emerald-700', dark: 'text-emerald-300' },
  { status: 'REJECTED', label: 'ปฏิเสธ / ยกเลิก', icon: XCircle, tone: 'border-rose-500/60', light: 'text-rose-700', dark: 'text-rose-300' },
  { status: 'REQUEST_MORE_EVIDENCE', label: 'ขอข้อมูลเพิ่มเติม', icon: Search, tone: 'border-amber-500/60', light: 'text-amber-800', dark: 'text-amber-300' },
] as const;

export function HumanDecisionGate({ executionId, auditHash, responseHash, content, isLight, onInvestigate }: {
  executionId: string; auditHash: string; responseHash: string; content: string;
  isLight: boolean; onInvestigate?: (notes: string) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [selected, setSelected] = useState<Status | null>(null);
  const [notes, setNotes] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const pending = useRef(false);
  const endpoint = '/api/audit/' + encodeURIComponent(executionId) + '/human-decision';

  useEffect(() => {
    const controller = new AbortController();
    setReady(false);
    setError('');
    setReview(null);
    (async () => {
      try {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
        const renderedHash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
        if (renderedHash !== responseHash) throw new Error('ผลวิเคราะห์ไม่ครบหรือไม่ตรงกับฉบับที่บันทึก จึงยังตัดสินใจไม่ได้');
        if (controller.signal.aborted) return;
        const query = new URLSearchParams({ auditHash, responseHash: renderedHash });
        const res = await fetchWithAuthorization(endpoint + '?' + query, { signal: controller.signal });
        if (!res.ok) throw new Error('ไม่พบผลวิเคราะห์ที่ตรวจสอบย้อนกลับได้ หรือหมดอายุการเก็บข้อมูลแล้ว');
        const data = await res.json();
        if (!controller.signal.aborted) { setReview(data.review); setReady(true); }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่ได้');
      }
    })();
    return () => controller.abort();
  }, [endpoint, auditHash, responseHash, content, retry]);

  async function save() {
    if (!selected || !ready || busy || pending.current || review || (selected !== 'ACCEPTED' && !notes.trim())) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await fetchWithAuthorization(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auditHash, responseHash, status: selected, notes }),
      });
      const data = await res.json();
      if (res.status === 409 && data.review) {
        setReview(data.review);
        setSelected(null);
        setError('มีการบันทึกการตัดสินใจสำหรับผลนี้แล้ว');
        return;
      }
      if (!res.ok || !data.review) throw new Error('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
      setReview(data.review);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally { pending.current = false; setBusy(false); }
  }

  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  return <section aria-label="Human Decision Gate" className={'mt-5 rounded-xl border border-amber-500/40 p-4 space-y-3 ' + (isLight ? 'bg-amber-50/40 text-slate-900' : 'bg-slate-950/50 text-slate-100')}>
    <div className="flex flex-wrap items-center gap-2">
      <ShieldCheck className="w-5 h-5 shrink-0 text-amber-500" />
      <h3 className="text-sm font-bold">Human Decision Gate</h3>
      <span className="ml-auto text-xs font-semibold" role="status">{review ? options.find(o => o.status === review.status)?.label : ready ? 'รอการตัดสินใจ' : 'ยังไม่พร้อม'}</span>
    </div>
    <p className={'text-xs leading-relaxed ' + muted}>บันทึกการตัดสินใจส่วนบุคคลต่อผลวิเคราะห์ฉบับนี้ ไม่ใช่การยืนยันหลักฐานหรือการอนุมัติแทนองค์กร และไม่สั่งดำเนินการอัตโนมัติ</p>
    {review ? <div className="space-y-2">
      <dl className="space-y-1 text-xs">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <dt className={muted}>{review.status === 'ACCEPTED' ? 'ผู้อนุมัติ:' : 'ผู้ตัดสินใจ:'}</dt>
          <dd className="font-semibold break-all">{review.actorKind === 'GUEST' ? 'ผู้ใช้ Guest (ไม่ยืนยันชื่อบุคคล)' : review.actorDisplayName || 'ไม่บันทึกชื่อ'}</dd>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <dt className={muted}>{review.actorKind === 'GUEST' ? 'Guest ID:' : 'Actor ID:'}</dt>
          <dd className="font-mono break-all">{review.actorId}</dd>
        </div>
      </dl>
      {review.notes && <p className="text-sm whitespace-pre-wrap break-words">{review.notes}</p>}
      <time className={'block text-xs ' + muted} dateTime={review.timestamp}>{new Date(review.timestamp).toLocaleString('th-TH')}</time>
      {review.status === 'REQUEST_MORE_EVIDENCE' && onInvestigate &&
        <button type="button" className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold" onClick={() => onInvestigate(review.notes)}>ส่งคำขอวิเคราะห์เพิ่มเติม</button>}
    </div> : ready ? <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {options.map(o => <button key={o.status} type="button" disabled={busy} aria-pressed={selected === o.status}
          className={'flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-xs font-semibold disabled:opacity-50 ' + o.tone + ' ' + (isLight ? o.light : o.dark) + (selected === o.status ? ' ring-2 ring-amber-500' : '')}
          onClick={() => { setSelected(o.status); setError(''); }}><o.icon className="w-4 h-4 shrink-0" />{o.label}</button>)}
      </div>
      {selected && <div className="space-y-2">
        <label className="block text-xs font-semibold">{selected === 'REQUEST_MORE_EVIDENCE' ? 'ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่ม' : selected === 'REJECTED' ? 'เหตุผลที่ปฏิเสธ (จำเป็น)' : 'เหตุผลประกอบ (ไม่บังคับ)'}
          <textarea maxLength={2000} rows={3} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} className={'mt-1 block w-full rounded-lg border px-3 py-2 text-sm ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} />
        </label>
        <p className={'text-xs ' + muted}>ยืนยันแล้วจะบันทึกถาวรสำหรับผลฉบับนี้ หากต้องการเปลี่ยนให้วิเคราะห์ฉบับใหม่</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || (selected !== 'ACCEPTED' && !notes.trim())} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50" onClick={save}>{busy ? 'กำลังบันทึก…' : 'ยืนยันการตัดสินใจ'}</button>
          <button type="button" disabled={busy} className="rounded-lg border border-slate-500 px-3 py-2 text-sm" onClick={() => { setSelected(null); setNotes(''); }}>กลับ</button>
        </div>
      </div>}
    </> : !error ? <p className={'text-xs ' + muted}>กำลังตรวจผลวิเคราะห์กับ Audit Record…</p> : null}
    {error && <p role="alert" className="text-xs text-rose-500">{error} {!ready && <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>ลองอีกครั้ง</button>}</p>}
  </section>;
}
