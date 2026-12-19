import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle, Search, ShieldCheck } from 'lucide-react';
import { fetchWithAuthorization } from '../config/authFetch';

import type { HumanDecisionFollowupReference } from '../shared/contracts/humanDecisionFollowup';

type Status = 'ACCEPTED' | 'CONDITIONAL' | 'REJECTED' | 'REQUEST_MORE_EVIDENCE' | 'REVOKED';
type Review = { status: Status; notes: string; timestamp: string; actorId: string; actorDisplayName: string | null; actorKind: 'ACCOUNT' | 'GUEST' | null; selectedOption: string | null; decisionHash: string | null; authorityScope: 'ACCOUNT_OWNER' | 'GUEST_SESSION' | null; version: number; previousDecisionHash: string | null; conditions: string | null };
const options = [
  { status: 'ACCEPTED', label: 'อนุมัติคำแนะนำ', icon: CheckCircle2, tone: 'border-emerald-500/60', light: 'text-emerald-700', dark: 'text-emerald-300' },
  { status: 'CONDITIONAL', label: 'อนุมัติแบบมีเงื่อนไข', icon: CheckCircle2, tone: 'border-amber-500/60', light: 'text-amber-800', dark: 'text-amber-300' },
  { status: 'REJECTED', label: 'ปฏิเสธ / ยกเลิก', icon: XCircle, tone: 'border-rose-500/60', light: 'text-rose-700', dark: 'text-rose-300' },
  { status: 'REQUEST_MORE_EVIDENCE', label: 'ขอข้อมูลเพิ่มเติม', icon: Search, tone: 'border-amber-500/60', light: 'text-amber-800', dark: 'text-amber-300' },
  { status: 'REVOKED', label: 'ถอนการอนุมัติ', icon: XCircle, tone: 'border-rose-500/60', light: 'text-rose-700', dark: 'text-rose-300' },
] as const;

export function HumanDecisionGate({ executionId, auditHash, responseHash, content, isLight, onInvestigate }: {
  executionId: string; auditHash: string; responseHash: string; content: string;
  isLight: boolean; onInvestigate?: (notes: string, reference: HumanDecisionFollowupReference) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [history, setHistory] = useState<Review[]>([]);
  const [editing, setEditing] = useState(false);
  const [conditions, setConditions] = useState('');
  const [selected, setSelected] = useState<Status | null>(null);
  const [notes, setNotes] = useState('');
  const [selectedOption, setSelectedOption] = useState('');
  const [permission, setPermission] = useState<{ canAccept: boolean; reason: string | null }>({ canAccept: false, reason: null });
  const [integrity, setIntegrity] = useState<'MATCH' | 'NOT_RECORDED' | null>(null);
  const isApproval = selected === 'ACCEPTED' || selected === 'CONDITIONAL';
  const optionValid = Boolean(selectedOption.trim()) && content.includes(selectedOption.trim());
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
    setHistory([]);
    setEditing(false);
    setPermission({ canAccept: false, reason: null });
    setIntegrity(null);
    (async () => {
      try {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
        const renderedHash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
        if (renderedHash !== responseHash) throw new Error('ผลวิเคราะห์ไม่ครบหรือไม่ตรงกับฉบับที่บันทึก จึงยังตัดสินใจไม่ได้');
        if (controller.signal.aborted) return;
        const query = new URLSearchParams({ auditHash, responseHash: renderedHash });
        const res = await fetchWithAuthorization(endpoint + '?' + query, { signal: controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.includes('INTEGRITY') ? 'พบความไม่ตรงกันของ Audit / Decision Hash ไม่สามารถรับรองบันทึกนี้ได้' : 'ไม่พบผลวิเคราะห์ที่ตรวจสอบย้อนกลับได้ หรือหมดอายุการเก็บข้อมูลแล้ว');
        if (!controller.signal.aborted) {
          setReview(data.review); setHistory(data.history || []); setIntegrity(data.integrity); setPermission(data.permission); setReady(true);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'โหลดข้อมูลไม่ได้');
      }
    })();
    return () => controller.abort();
  }, [endpoint, auditHash, responseHash, content, retry]);

  async function save() {
    if (!selected || !ready || busy || pending.current || (review && (!editing || integrity !== 'MATCH')) || ((selected !== 'ACCEPTED' || review) && !notes.trim()) || (isApproval && (!permission.canAccept || !optionValid)) || (selected === 'CONDITIONAL' && !conditions.trim())) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await fetchWithAuthorization(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auditHash, responseHash, status: selected, notes, expectedVersion: review?.version ?? 0, expectedDecisionHash: review?.decisionHash ?? null, ...(isApproval ? { selectedOption: selectedOption.trim(), publishedResponse: content } : {}), ...(selected === 'CONDITIONAL' ? { conditions } : {}) }),
      });
      const data = await res.json();
      if (res.status === 409 && data.review) {
        setReview(data.review);
        setHistory(data.history || []);
        setEditing(false);
        setIntegrity(data.integrity);
        setSelected(null);
        setError('มีการบันทึกเวอร์ชันใหม่แล้ว กรุณาตรวจสอบก่อนเปลี่ยนอีกครั้ง');
        return;
      }
      if (!res.ok || !data.review) throw new Error(data.error === 'FORMAL_APPROVAL_REQUIRED' ? 'บัญชีต้องผ่านขั้นตอนอนุมัติอย่างเป็นทางการ' : data.error?.includes('MISMATCH') ? 'Hash ไม่ตรงกัน ไม่ได้บันทึกการตัดสินใจ' : 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
      setReview(data.review);
      setHistory(data.history || []);
      setEditing(false);
      setIntegrity(data.integrity);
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
    {review && <div className="space-y-2">
      <p className="text-xs font-semibold">เวอร์ชันปัจจุบัน: {review.version} {review.status === 'CONDITIONAL' && ' · ยังไม่ถือว่าเงื่อนไขสำเร็จ'}</p>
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
      {review.selectedOption && <div className="rounded-lg border border-amber-500/40 p-3"><p className="text-xs font-semibold">ตัวเลือก / ข้อเสนอที่อนุมัติ (ข้อความจากผลวิเคราะห์)</p><p className="mt-1 text-sm whitespace-pre-wrap break-words">{review.selectedOption}</p></div>}
      {integrity === 'MATCH' ? <details className={'text-xs ' + muted}><summary className="cursor-pointer">Decision Hash — ตรงกับบันทึก</summary><p className="mt-1 font-mono break-all">{review.decisionHash}</p><p>ขอบเขต: การตัดสินใจส่วนบุคคล ({review.authorityScope})</p></details> : <p className="text-xs text-amber-500">บันทึกเดิมไม่มี Decision Hash — ยังยืนยันความสมบูรณ์ไม่ได้</p>}
      {review.conditions && <div className="rounded-lg border border-amber-500/40 p-3"><p className="text-xs font-semibold">เงื่อนไขที่ต้องปฏิบัติ (ยังไม่ยืนยันว่าเสร็จ)</p><p className="mt-1 text-sm whitespace-pre-wrap break-words">{review.conditions}</p></div>}
      {review.notes && <p className="text-sm whitespace-pre-wrap break-words">{review.notes}</p>}
      <time className={'block text-xs ' + muted} dateTime={review.timestamp}>{new Date(review.timestamp).toLocaleString('th-TH')}</time>
      {review.status === 'REQUEST_MORE_EVIDENCE' && review.decisionHash && integrity === 'MATCH' && onInvestigate && !editing &&
        <button type="button" className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold" onClick={() => onInvestigate(review.notes, { executionId, auditHash, responseHash, decisionHash: review.decisionHash!, version: review.version })}>ส่งคำขอวิเคราะห์เพิ่มเติม</button>}
      {history.length > 1 && <details className={'text-xs ' + muted}>
        <summary className="cursor-pointer font-semibold">ประวัติการตัดสินใจ ({history.length} เวอร์ชัน)</summary>
        <ol className="mt-2 space-y-2">{[...history].reverse().map(item => <li key={item.version} className="rounded border border-slate-500/30 p-2 break-words">
          <p className="font-semibold">v{item.version} · {options.find(o => o.status === item.status)?.label} {item.version !== review.version && '(ถูกแทนที่)'}</p>
          <p>{item.actorDisplayName || (item.actorKind === 'GUEST' ? 'Guest' : item.actorId)} · {new Date(item.timestamp).toLocaleString('th-TH')}</p>
          {item.selectedOption && <p className="whitespace-pre-wrap">{item.selectedOption}</p>}
          {item.conditions && <p className="whitespace-pre-wrap">เงื่อนไข: {item.conditions}</p>}
          {item.notes && <p className="whitespace-pre-wrap">{item.notes}</p>}
          <p className="font-mono break-all">{item.decisionHash}</p>
        </li>)}</ol>
      </details>}
      {!editing && integrity === 'MATCH' && review.version < 100 && <button type="button" className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold" onClick={() => { setEditing(true); setSelected(null); setNotes(''); setConditions(''); setSelectedOption(''); }}>บันทึกการตัดสินใจใหม่ / ถอนการอนุมัติ</button>}
    </div>}
    {ready && (!review || editing) ? <>
      {!permission.canAccept && <p className={'text-xs ' + muted}>{permission.reason === 'ACCOUNT_REQUIRED' ? 'Guest สามารถปฏิเสธหรือขอข้อมูลเพิ่มได้ หากต้องการอนุมัติให้เข้าสู่ระบบด้วยบัญชีสมาชิก' : 'ผลนี้ต้องผ่านขั้นตอนอนุมัติอย่างเป็นทางการของบัญชี / Workspace จึงไม่สามารถอนุมัติส่วนบุคคลแทนได้'}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {options.filter(o => o.status !== 'REVOKED' || (review && ['ACCEPTED', 'CONDITIONAL'].includes(review.status))).map(o => <button key={o.status} type="button" disabled={busy || (['ACCEPTED', 'CONDITIONAL'].includes(o.status) && !permission.canAccept)} aria-pressed={selected === o.status}
          className={'flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-xs font-semibold disabled:opacity-50 ' + o.tone + ' ' + (isLight ? o.light : o.dark) + (selected === o.status ? ' ring-2 ring-amber-500' : '')}
          onClick={() => { setSelected(o.status); setError(''); setConditions(''); }}><o.icon className="w-4 h-4 shrink-0" />{o.label}</button>)}
      </div>
      {selected && <div className="space-y-2">
        {isApproval && <label className="block text-xs font-semibold">ตัวเลือกหรือข้อเสนอที่ต้องการอนุมัติ (จำเป็น)<textarea rows={3} maxLength={2000} value={selectedOption} onChange={e => setSelectedOption(e.target.value)} disabled={busy} placeholder="คัดลอกข้อความตัวเลือกจากผลวิเคราะห์ด้านบน" className={'mt-1 block w-full rounded-lg border px-3 py-2 text-sm ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} /><span className={'block mt-1 ' + muted}>{optionValid ? 'พบข้อความตรงกับผลวิเคราะห์ฉบับนี้' : 'ต้องตรงกับข้อความต้นฉบับ ไม่ใช่ตัวเลือกที่สร้างขึ้นใหม่'}</span></label>}
        {selected === 'CONDITIONAL' && <label className="block text-xs font-semibold">เงื่อนไขก่อนนำคำแนะนำไปใช้ (จำเป็น)<textarea rows={3} maxLength={2000} value={conditions} disabled={busy} onChange={e => setConditions(e.target.value)} className={'mt-1 block w-full rounded-lg border p-2 ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} /></label>}
        <label className="block text-xs font-semibold">{selected === 'REQUEST_MORE_EVIDENCE' ? 'ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่ม' : selected === 'REJECTED' ? 'เหตุผลที่ปฏิเสธ (จำเป็น)' : selected === 'REVOKED' ? 'เหตุผลที่ถอนการอนุมัติ (จำเป็น)' : selected === 'CONDITIONAL' || review ? 'เหตุผลประกอบ (จำเป็น)' : 'เหตุผลประกอบ (ไม่บังคับ)'}
          <textarea maxLength={2000} rows={3} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} className={'mt-1 block w-full rounded-lg border px-3 py-2 text-sm ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} />
        </label>
        <p className={'text-xs ' + muted}>ยืนยันแล้วจะเพิ่มเวอร์ชันใหม่โดยเก็บการตัดสินใจเดิมไว้ทั้งหมด</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || ((selected !== 'ACCEPTED' || !!review) && !notes.trim()) || (isApproval && (!permission.canAccept || !optionValid)) || (selected === 'CONDITIONAL' && !conditions.trim())} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50" onClick={save}>{busy ? 'กำลังบันทึก…' : 'ยืนยันการตัดสินใจ'}</button>
          <button type="button" disabled={busy} className="rounded-lg border border-slate-500 px-3 py-2 text-sm" onClick={() => { setSelected(null); setNotes(''); setEditing(false); }}>กลับ</button>
        </div>
      </div>}
    </> : !ready && !error ? <p className={'text-xs ' + muted}>กำลังตรวจผลวิเคราะห์กับ Audit Record…</p> : null}
    {editing && !selected && <button type="button" className="text-xs underline" onClick={() => setEditing(false)}>ยกเลิกการเปลี่ยนแปลง</button>}
    {error && <p role="alert" className="text-xs text-rose-500">{error} {!ready && <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>ลองอีกครั้ง</button>}</p>}
  </section>;
}
