import { useEffect, useRef, useState } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';
import { auth } from '../lib/firebase';
import type { WorkspaceTurnReviewRef } from '../shared/contracts/workspaceTurnReview';

type Workspace = { id: string; name: string; ownerId: string; members: { userId: string; role: string }[] };
const canRequest = (w: Workspace, actor: string) => w.ownerId === actor ||
  w.members?.some(m => m.userId === actor && ['owner', 'reviewer', 'analyst'].includes(m.role));

export function TeamTurnReviewButton({ actorId, reference, question, answer }: {
  actorId: string; reference: WorkspaceTurnReviewRef; question: string; answer: string;
}) {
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
  return <section className="mt-4 rounded-xl border border-current/15 p-3 text-sm" data-export-ignore="true">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="min-h-11 rounded-lg border border-amber-500/50 px-3 font-semibold text-amber-500 disabled:opacity-60"
        disabled={busy} onClick={() => open ? setOpen(false) : void load()}>ส่งให้ทีมตรวจสอบ</button>
      {sent && <span role="status" className="text-xs">ส่งเข้าคิว {sent} <a className="underline" href="/plans#workspace-approval">เปิด Approval Queue</a></span>}
    </div>
    {open && <div className="mt-3 space-y-3">
      <label className="block text-xs">เลือก Workspace
        <select aria-label="เลือก Workspace ที่จะส่งตรวจ" className="mt-1 w-full rounded-lg border border-current/20 bg-[var(--bg-surface)] p-2" value={selected} disabled={busy}
          onChange={e => { setSelected(e.target.value); setConfirmed(false); }}>
          <option value="">เลือกทีมที่ต้องการส่ง</option>
          {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      {!busy && !workspaces.length && !notice && <p>ยังไม่มี Workspace ที่คุณมีสิทธิ์ส่งตรวจ <a className="underline" href="/plans#workspace-approval">จัดการ Workspace</a></p>}
      <details className="rounded-lg border border-current/15 p-2" open>
        <summary className="cursor-pointer font-medium">คำถามและคำตอบที่จะให้ทีมเปิดอ่าน</summary>
        <div className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-xs"><strong>คำถาม</strong><p>{question || 'ไม่มีข้อความคำถาม'}</p><strong>คำตอบ</strong><p>{answer}</p></div>
      </details>
      <p className="text-xs opacity-80">สมาชิก Workspace ที่มีสิทธิ์เข้าคิวจะเปิดอ่านเฉพาะข้อความคู่นี้ได้ ไม่ส่งไฟล์แนบหรือข้อมูล Trace ดิบ ไม่คัดลอกเนื้อหาเก็บใหม่ เมื่อแชทถูกลบ ย้ายเข้าถังขยะ หรือบันทึกหมดอายุจะเปิดอ่านไม่ได้ การตรวจของทีมไม่ใช่การยืนยันหลักฐานหรืออนุมัติ Decision Object ตามนโยบาย</p>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={!selected || busy} onChange={e => setConfirmed(e.target.checked)} />ยืนยันให้สมาชิกทีมที่เลือกเปิดอ่านคำถามและคำตอบนี้</label>
      <button type="button" disabled={busy || !selected || !confirmed} onClick={() => void submit()}
        className="min-h-11 rounded-lg bg-amber-500 px-4 font-semibold text-black disabled:opacity-50">{busy ? 'กำลังดำเนินการ…' : 'ยืนยันส่งตรวจ'}</button>
    </div>}
    {notice && <p role="alert" className="mt-2 text-xs text-amber-500">{notice}</p>}
  </section>;
}
