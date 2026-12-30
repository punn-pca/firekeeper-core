import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, UsersRound } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { fetchWithAuthorization } from '../config/authFetch';
import { auth } from '../lib/firebase';
import type { WorkspaceTurnReviewRef } from '../shared/contracts/workspaceTurnReview';

type Workspace = { id: string; name: string; ownerId: string; members: { userId: string; role: string }[] };
const canRequest = (w: Workspace, actor: string) => w.ownerId === actor ||
  w.members?.some(m => m.userId === actor && ['owner', 'reviewer', 'analyst'].includes(m.role));

export function TeamTurnReviewButton({ actorId, reference, question, answer }: {
  actorId: string; reference: WorkspaceTurnReviewRef; question: string; answer: string;
}) {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [sent, setSent] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const current = () => mounted.current && auth.currentUser?.uid === actorId && !auth.currentUser?.isGuest;
  const load = async () => {
    if (!current()) return;
    setOpen(true); setBusy(true); setNotice('');
    try {
      const r = await fetchWithAuthorization('/api/workspaces');
      if (!r.ok) throw Error('LOAD');
      const data = await r.json();
      if (!current()) return;
      const list = (Array.isArray(data.workspaces) ? data.workspaces : []).filter((w: Workspace) => canRequest(w, actorId));
      setWorkspaces(list);
      // The user must explicitly choose a destination, even if only one exists.
      setSelected(''); setConfirmed(false);
    } catch { if (current()) setNotice('โหลด Workspace ไม่สำเร็จ กรุณาลองใหม่'); }
    finally { if (current()) setBusy(false); }
  };
  const submit = async () => {
    if (!current() || !selected || !confirmed || busy) return;
    const dest = workspaces.find(w => w.id === selected);
    if (!dest) return;
    setBusy(true); setNotice('');
    try {
      const r = await fetchWithAuthorization('/api/workspaces/' + encodeURIComponent(selected) + '/turn-reviews', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({...reference, confirmShare: true}),
      });
      const data = await r.json().catch(() => ({}));
      if (!current()) return;
      if (!r.ok) {
        setNotice(data.error === 'TURN_REVIEW_SOURCE_UNAVAILABLE'
          ? 'ไม่พบคำตอบฉบับที่บันทึกตรงกัน กรุณารอให้แชทบันทึกสำเร็จ หรือบันทึกหมดอายุแล้ว'
          : 'ส่งตรวจไม่สำเร็จ กรุณาตรวจสิทธิ์และลองอีกครั้ง');
        return;
      }
      setSent(dest.name + ' · ' + data.approval.status + (data.duplicate ? ' (ส่งไว้แล้ว)' : ''));
      setOpen(false);
    } catch { if (current()) setNotice('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่'); }
    finally { if (current()) setBusy(false); }
  };
  if (auth.currentUser?.uid !== actorId || auth.currentUser?.isGuest) return null;
  return <section className="mt-3 w-full min-w-0 text-sm [overflow-wrap:anywhere]" data-export-ignore="true">
    <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined}
      className={'flex min-h-11 w-full min-w-0 items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold leading-snug transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:opacity-60 ' +
        (isLight ? 'border-amber-500/45 bg-amber-50/60 text-amber-800 hover:bg-amber-100' : 'border-amber-500/40 bg-amber-500/[0.04] text-amber-300 hover:bg-amber-500/10')}
      disabled={busy} onClick={() => open ? setOpen(false) : void load()}>
      <UsersRound aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="min-w-0 text-center">ส่งให้ทีมตรวจสอบ</span>
      <ChevronDown aria-hidden="true" className={'h-4 w-4 shrink-0 opacity-70 transition-transform ' + (open ? 'rotate-180' : '')} />
    </button>
    {sent && <p role="status" className="mt-2 min-w-0 text-center text-xs leading-relaxed">ส่งเข้าคิว {sent} <a className="underline" href="/plans#workspace-approval">เปิด Approval Queue</a></p>}
    {open && <div id={panelId} className="mt-2 min-w-0 space-y-3 rounded-xl border border-current/15 p-3">
      <label className="block text-xs">เลือก Workspace
        <select aria-label="เลือก Workspace ที่จะส่งตรวจ" className="mt-1 w-full min-w-0 rounded-lg border border-current/20 bg-[var(--bg-surface)] p-2" value={selected} disabled={busy}
          onChange={e => { setSelected(e.target.value); setConfirmed(false); }}>
          <option value="">เลือกทีมที่ต้องการส่ง</option>
          {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      {!busy && !workspaces.length && !notice && <p>ยังไม่มี Workspace ที่คุณมีสิทธิ์ส่งตรวจ <a className="underline" href="/plans#workspace-approval">จัดการ Workspace</a></p>}
      <details className="rounded-lg border border-current/15 p-2" open>
        <summary className="cursor-pointer font-medium">คำถามและคำตอบที่จะให้ทีมเปิดอ่าน</summary>
        <div className="mt-2 max-h-56 min-w-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] text-xs"><strong>คำถาม</strong><p>{question || 'ไม่มีข้อความคำถาม'}</p><strong>คำตอบ</strong><p>{answer}</p></div>
      </details>
      <p className="text-xs opacity-80">สมาชิก Workspace ที่มีสิทธิ์เข้าคิวจะเปิดอ่านเฉพาะข้อความคู่นี้ได้ ไม่ส่งไฟล์แนบหรือข้อมูล Trace ดิบ ไม่คัดลอกเนื้อหาเก็บใหม่ เมื่อแชทถูกลบ ย้ายเข้าถังขยะ หรือบันทึกหมดอายุจะเปิดอ่านไม่ได้ การตรวจของทีมไม่ใช่การยืนยันหลักฐานหรืออนุมัติ Decision Object ตามนโยบาย</p>
      <label className="flex min-w-0 items-start gap-2 text-xs"><input className="mt-0.5 shrink-0" type="checkbox" checked={confirmed} disabled={!selected || busy} onChange={e => setConfirmed(e.target.checked)} />ยืนยันให้สมาชิกทีมที่เลือกเปิดอ่านคำถามและคำตอบนี้</label>
      <button type="button" disabled={busy || !selected || !confirmed} onClick={() => void submit()}
        className="min-h-11 w-full rounded-lg bg-amber-500 px-4 font-semibold text-black disabled:opacity-50">{busy ? 'กำลังดำเนินการ…' : 'ยืนยันส่งตรวจ'}</button>
    </div>}
    {notice && <p role="alert" className="mt-2 text-xs text-amber-500">{notice}</p>}
  </section>;
}
