import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { fetchWithAuthorization } from '../config/authFetch';
import { markdownToPlainText } from '../utils/markdownToPlainText';
import { decisionActions, HumanDecisionActions, type DecisionStatus as Status } from './HumanDecisionActions';

import type { HumanDecisionFollowupReference } from '../shared/contracts/humanDecisionFollowup';

type Review = { status: Status; notes: string; timestamp: string; actorId: string; actorDisplayName: string | null; actorKind: 'ACCOUNT' | 'GUEST' | null; selectedOption: string | null; decisionHash: string | null; authorityScope: 'ACCOUNT_OWNER' | 'GUEST_SESSION' | null; version: number; previousDecisionHash: string | null; conditions: string | null };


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
  const [excerptLimit, setExcerptLimit] = useState(4);
  const confirmationHelpId = useId();
  const [permission, setPermission] = useState<{ canAccept: boolean; reason: string | null }>({ canAccept: false, reason: null });
  const [integrity, setIntegrity] = useState<'MATCH' | 'NOT_RECORDED' | null>(null);
  const isApproval = selected === 'ACCEPTED' || selected === 'CONDITIONAL';
  const optionValid = Boolean(selectedOption.trim()) && content.includes(selectedOption.trim());
  const excerpts = useMemo(() => {
    if (!isApproval) return [];
    // The readable label is for display only; save the original, exact excerpt.
    const lines = [...new Set(content.split(/\r?\n/).map(line => line.trim()))];
    const optionLead = /^(?:ทางเลือก|ตัวเลือก|ข้อเสนอ|options?|recommendation)(?:\s+(?:ที่\s*)?[a-z\dก-ฮ]+)?\s*[:：.–—-]\s*\S/i;
    const choices = lines.flatMap(original => {
      if (!original || original.length > 2000 || /^(?:\x60{3}|~~~|[-–—|: ]+$)/.test(original)) return [];
      const label = markdownToPlainText(original).replace(/^•\s+/, '').trim();
      if (!label) return [];
      const isOption = optionLead.test(label) || /^(?:ข้อเสนอแนะ|คำแนะนำ)\s*[:：]\s*\S/.test(label);
      return isOption || !/^#{1,6}\s/.test(original) ? [{ original, label, isOption }] : [];
    });
    return [...choices.filter(c => c.isOption), ...choices.filter(c => !c.isOption)];
  }, [content, isApproval]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const pending = useRef(false);
  const missingInputs = selected ? [
    ...(isApproval && !permission.canAccept ? ['บัญชีนี้ไม่มีสิทธิ์อนุมัติผลวิเคราะห์ฉบับนี้'] : []),
    ...(isApproval && !optionValid ? [selectedOption.trim()
      ? 'ข้อความไม่ตรงกับต้นฉบับ ให้เลือกจากคำตอบโดยตรง'
      : 'แตะเลือกข้อเสนอที่จะอนุมัติ'] : []),
    ...(selected === 'CONDITIONAL' && !conditions.trim() ? ['ระบุเงื่อนไขก่อนนำคำแนะนำไปใช้'] : []),
    ...((selected !== 'ACCEPTED' || !!review) && !notes.trim()
      ? [selected === 'REQUEST_MORE_EVIDENCE' ? 'ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่ม' : 'ระบุเหตุผลประกอบ'] : []),
  ] : [];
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
    if (!selected || !ready || busy || pending.current || (review && (!editing || integrity !== 'MATCH')) || missingInputs.length > 0) return;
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
      <span className="ml-auto text-xs font-semibold" role="status">{review ? 'บันทึกแล้ว · ' + decisionActions.find(o => o.status === review.status)?.label : ready ? 'รอการตัดสินใจ' : error ? 'ยังไม่พร้อม' : 'กำลังโหลดบันทึก…'}</span>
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
          <p className="font-semibold">v{item.version} · {decisionActions.find(o => o.status === item.status)?.label} {item.version !== review.version && '(ถูกแทนที่)'}</p>
          <p>{item.actorDisplayName || (item.actorKind === 'GUEST' ? 'Guest' : item.actorId)} · {new Date(item.timestamp).toLocaleString('th-TH')}</p>
          {item.selectedOption && <p className="whitespace-pre-wrap">{item.selectedOption}</p>}
          {item.conditions && <p className="whitespace-pre-wrap">เงื่อนไข: {item.conditions}</p>}
          {item.notes && <p className="whitespace-pre-wrap">{item.notes}</p>}
          <p className="font-mono break-all">{item.decisionHash}</p>
        </li>)}</ol>
      </details>}
      {!editing && integrity === 'MATCH' && review.version < 100 && <button type="button" className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold" onClick={() => { setEditing(true); setSelected(null); setNotes(''); setConditions(''); setSelectedOption(''); }}>เปลี่ยนการตัดสินใจ</button>}
    </div>}
    {ready && (!review || editing) ? <>
      {!permission.canAccept && <p className={'text-xs ' + muted}>{permission.reason === 'ACCOUNT_REQUIRED' ? 'Guest สามารถปฏิเสธหรือขอข้อมูลเพิ่มได้ หากต้องการอนุมัติให้เข้าสู่ระบบด้วยบัญชีสมาชิก' : 'ผลนี้ต้องผ่านขั้นตอนอนุมัติอย่างเป็นทางการของบัญชี / Workspace จึงไม่สามารถอนุมัติส่วนบุคคลแทนได้'}</p>}
      <HumanDecisionActions
        isLight={isLight} busy={busy} selected={selected} canAccept={permission.canAccept}
        canRevoke={Boolean(review && ['ACCEPTED', 'CONDITIONAL'].includes(review.status))}
        onSelect={(status) => { setSelected(status); setError(''); setConditions(''); setExcerptLimit(4); }}
      />
      {selected && <div className="space-y-2">
        <p className={'text-xs font-semibold ' + muted}>บันทึกเมื่อกด «ยืนยันการตัดสินใจ» เท่านั้น</p>
        {isApproval && <div className="space-y-2">
          {excerpts.length > 0 && <div role="group" aria-label="เลือกข้อเสนอจากคำตอบ" className="space-y-2">
            <p className="text-sm font-semibold">เลือกข้อเสนอที่จะอนุมัติ</p>
            {excerpts.slice(0, excerptLimit).map(({ original, label }) => <button
              key={original} type="button" disabled={busy} aria-pressed={selectedOption === original}
              className="flex min-h-11 w-full items-start gap-2 whitespace-pre-wrap break-words rounded-lg border border-current/20 px-3 py-2 text-start text-sm aria-pressed:border-amber-500 aria-pressed:bg-amber-500/10"
              onClick={() => setSelectedOption(original)}
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
              {selectedOption === original && <Check className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />}
            </button>)}
            {excerptLimit < excerpts.length && <button type="button" className="min-h-11 px-2 text-sm underline" onClick={() => setExcerptLimit(n => n + 8)}>ดูข้อความอื่นจากคำตอบ</button>}
          </div>}
          {optionValid && <p className={'text-xs ' + muted} role="status">เลือกแล้ว กดยืนยันเมื่อพร้อม</p>}
          <details className="text-xs">
            <summary className="min-h-8 cursor-pointer font-semibold">ระบุข้อความอื่นเอง</summary>
            <label className="block">ข้อความต้นฉบับของข้อเสนอ
              <textarea rows={3} maxLength={2000} value={selectedOption} onChange={e => setSelectedOption(e.target.value)} disabled={busy} className={'mt-1 block w-full rounded-lg border px-3 py-2 text-sm ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} />
            </label>
          </details>
        </div>}
        {selected === 'CONDITIONAL' && <label className="block text-xs font-semibold">เงื่อนไขก่อนนำคำแนะนำไปใช้ (จำเป็น)<textarea rows={3} maxLength={2000} value={conditions} disabled={busy} onChange={e => setConditions(e.target.value)} className={'mt-1 block w-full rounded-lg border p-2 ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} /></label>}
        <label className="block text-xs font-semibold">{selected === 'REQUEST_MORE_EVIDENCE' ? 'ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่ม' : selected === 'REJECTED' ? 'เหตุผลที่ปฏิเสธ (จำเป็น)' : selected === 'REVOKED' ? 'เหตุผลที่ถอนการอนุมัติ (จำเป็น)' : selected === 'CONDITIONAL' || review ? 'เหตุผลประกอบ (จำเป็น)' : 'เหตุผลประกอบ (ไม่บังคับ)'}
          <textarea maxLength={2000} rows={3} value={notes} disabled={busy} onChange={e => setNotes(e.target.value)} className={'mt-1 block w-full rounded-lg border px-3 py-2 text-sm ' + (isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700')} />
        </label>
        <p className={'text-xs ' + muted}>ยืนยันแล้วจะเพิ่มเวอร์ชันใหม่โดยเก็บการตัดสินใจเดิมไว้ทั้งหมด</p>
        <div id={confirmationHelpId} aria-live="polite">
          {missingInputs.length > 0 && <p className={'text-xs ' + muted}>ก่อนยืนยัน: {missingInputs.join(' · ')}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-describedby={confirmationHelpId} disabled={busy || missingInputs.length > 0} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50" onClick={save}>{busy ? 'กำลังบันทึก…' : 'ยืนยันการตัดสินใจ'}</button>
          <button type="button" disabled={busy} className="rounded-lg border border-slate-500 px-3 py-2 text-sm" onClick={() => { setSelected(null); setNotes(''); setEditing(false); }}>กลับ</button>
        </div>
      </div>}
    </> : !ready && !error ? <p className={'text-xs ' + muted}>กำลังตรวจผลวิเคราะห์กับ Audit Record…</p> : null}
    {editing && !selected && <button type="button" className="text-xs underline" onClick={() => setEditing(false)}>ยกเลิกการเปลี่ยนแปลง</button>}
    {error && <p role="alert" className="text-xs text-rose-500">{error} {!ready && <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>ลองอีกครั้ง</button>}</p>}
  </section>;
}
