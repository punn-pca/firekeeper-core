import React, { useEffect, useRef, useState } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';
import { auth, onAuthStateChanged } from '../lib/firebase';

type Workspace = { id: string; name: string; ownerId: string; members?: Array<{ userId: string; role: string }> };
type Approval = { id: string; decisionId: string; status: string; requestedBy: string; reviewedBy?: string; createdAt: string; decision?: unknown; decisionHash?: string; kind?: 'TURN_REVIEW' };
type ReviewContent = { question: string; answer: string; model: string; executionId: string; auditHash: string; responseHash: string; createdAt: string };
const reviewRoles = ['owner', 'reviewer'];
const requestRoles = [...reviewRoles, 'analyst'];
const roleOf = (workspace: Workspace | undefined, actor: string) =>
  workspace?.ownerId === actor ? 'owner' : workspace?.members?.find(m => m.userId === actor)?.role || '';
const button = 'min-h-11 rounded-lg border border-amber-500/40 px-3 text-sm text-amber-400 disabled:opacity-50';
const field = 'min-w-0 flex-1 rounded-lg border border-current/15 bg-current/5 px-3 py-2 text-sm';

export const TeamWorkspacePanel: React.FC<{ isAdmin?: boolean }> = ({ isAdmin = false }) => {
  const actor = () => auth.currentUser && !auth.currentUser.isGuest ? auth.currentUser.uid : '';
  const [actorId, setActorId] = useState(actor);
  useEffect(() => onAuthStateChanged(auth, () => setActorId(actor())), []);
  return <WorkspacePanel key={actorId} actorId={actorId} isAdmin={isAdmin} />;
};

function TurnReviewCard({ approval, workspaceId, actorId, canReview, onReview }: {
  approval: Approval; workspaceId: string; actorId: string; canReview: boolean; onReview: (id: string, status: 'APPROVED' | 'REJECTED') => Promise<void>;
}) {
  const [content, setContent] = useState<ReviewContent | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = () => alive.current && auth.currentUser?.uid === actorId;
  async function open() {
    if (!current()) return;
    setLoading(true); setError(''); setContent(null);
    try {
      const r = await fetchWithAuthorization('/api/workspaces/' + encodeURIComponent(workspaceId) + '/approvals/' + encodeURIComponent(approval.id) + '/turn-review');
      const data = await r.json().catch(() => ({}));
      if (!current()) return;
      if (!r.ok || !data.content) { setError('ไม่พบเนื้อหาต้นทางที่ยังใช้งานได้ (ลบ อยู่ในถังขยะ หมดอายุ หรือข้อมูลไม่ตรงกัน)'); return; }
      setContent(data.content);
    } catch { if (current()) setError('โหลดคำตอบไม่สำเร็จ กรุณาลองใหม่'); }
    finally { if (current()) setLoading(false); }
  }
  return <div className="space-y-2">
    <span className="font-medium">ตรวจคำตอบจากแชท · {approval.status}</span>
    <p className="text-xs opacity-70 break-all">{approval.decisionId}</p>
    <p className="text-xs opacity-70">การตรวจของทีม ไม่ใช่การอนุมัติ Decision Object ตามนโยบายหรือการยืนยันความจริง</p>
    <button type="button" className={button} disabled={loading} onClick={() => content ? setContent(null) : void open()}>
      {loading ? 'กำลังโหลด…' : content ? 'ปิดคำตอบ' : 'เปิดคำถามและคำตอบ'}</button>
    {error && <p role="alert" className="text-xs text-amber-500">{error}</p>}
    {content && <div className="space-y-2 rounded-lg border border-current/15 p-3">
      <div className="max-h-80 overflow-auto whitespace-pre-wrap break-words text-sm">
        <strong>คำถาม</strong><p>{content.question || 'ไม่มีข้อความคำถาม'}</p><strong>คำตอบ ({content.model})</strong><p>{content.answer}</p>
      </div>
      <p className="text-xs break-all">Audit hash: {content.auditHash}</p>
      <p className="text-xs break-all">Response SHA-256: {content.responseHash}</p>
      {approval.status === 'PENDING' && canReview && <div className="flex flex-wrap gap-2">
        <button className={button+' text-emerald-500'} disabled={loading} onClick={async () => { setLoading(true); try { await onReview(approval.id, 'APPROVED'); } finally { if (current()) { setLoading(false); setContent(null); } } }}>อนุมัติการตรวจ</button>
        <button className={button+' text-rose-500'} disabled={loading} onClick={async () => { setLoading(true); try { await onReview(approval.id, 'REJECTED'); } finally { if (current()) { setLoading(false); setContent(null); } } }}>ตีกลับ</button>
      </div>}
    </div>}
  </div>;
}

function WorkspacePanel({actorId, isAdmin}: {actorId: string; isAdmin: boolean}) {
  const [plan, setPlan] = useState('free');
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [queue, setQueue] = useState<{ workspaceId: string; approvals: Approval[] }>({ workspaceId: '', approvals: [] });
  const [name, setName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [role, setRole] = useState('analyst');
  const [decisionId, setDecisionId] = useState('');
  const [decisionJson, setDecisionJson] = useState('');
  const [message, setMessage] = useState('');
  const alive = useRef(true);
  const current = () => alive.current && auth.currentUser?.uid === actorId && !auth.currentUser?.isGuest;
  const canUse = ['team', 'business', 'enterprise'].includes(plan);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const workspace = workspaces.find(w => w.id === selectedId);
  const currentRole = roleOf(workspace, actorId);
  const approvals = queue.workspaceId === selectedId ? queue.approvals : [];
  const loadWorkspaces = async (preferId?: string) => {
    if (!actorId || !current()) return;
    try {
      const p = await fetchWithAuthorization('/api/account/plan');
      if (!p.ok) throw Error('PLAN');
      const pd = await p.json();
      if (!current()) return;
      const currentPlan = isAdmin || pd?.isAdmin === true ? 'enterprise' : String(pd?.plan || 'free');
      setPlan(currentPlan);
      if (!['team','business','enterprise'].includes(currentPlan)) return;
      const r = await fetchWithAuthorization('/api/workspaces');
      if (!r.ok) throw Error('WORKSPACES');
      const data = await r.json();
      if (!current()) return;
      const list: Workspace[] = Array.isArray(data.workspaces) ? data.workspaces : [];
      setWorkspaces(list);
      setSelectedId(previous => list.some(w => w.id === (preferId || previous)) ? (preferId || previous) : list[0]?.id || '');
    } catch { if (current()) setMessage('โหลด Workspace ไม่สำเร็จ'); }
  };
  useEffect(() => { alive.current = true; void loadWorkspaces(); return () => { alive.current = false; }; }, []);
  const loadQueue = async (id: string, signal?: AbortSignal) => {
    if (!current() || !id) return;
    try {
      const r = await fetchWithAuthorization('/api/workspaces/' + encodeURIComponent(id) + '/approvals', { signal });
      if (!r.ok) throw Error('QUEUE');
      const data = await r.json();
      if (current() && !signal?.aborted && selectedRef.current === id) setQueue({workspaceId:id, approvals:Array.isArray(data.approvals) ? data.approvals : []});
    } catch { if (current() && !signal?.aborted && selectedRef.current === id) setMessage('โหลดคิวตรวจสอบไม่สำเร็จ'); }
  };
  useEffect(() => {
    setQueue({workspaceId:'',approvals:[]});
    setDecisionId(''); setDecisionJson(''); setMemberId('');
    const controller = new AbortController();
    void loadQueue(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId]);
  useEffect(() => {
    if (typeof location !== 'undefined' && location.hash === '#workspace-approval') document.getElementById('workspace-approval')?.scrollIntoView({block:'start'});
  }, [canUse, selectedId]);
  async function post(path: string, data: unknown, method = 'POST') {
    if (!current()) return null;
    try {
      const r = await fetchWithAuthorization(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const result = await r.json().catch(() => ({}));
      if (!current()) return null;
      if (!r.ok) {
        setMessage(result.error === 'TURN_REVIEW_SOURCE_UNAVAILABLE' ? 'ไม่สามารถตรวจได้ เพราะเนื้อหาต้นทางไม่พร้อมใช้งาน' :
          result.message || result.error || 'ดำเนินการไม่สำเร็จ');
        return null;
      }
      return result;
    } catch { if (current()) setMessage('เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่'); return null; }
  }
  const createWorkspace = async () => {
    setMessage('');
    const result = await post('/api/workspaces', { name });
    if (!result) return;
    setName(''); setMessage('สร้าง Workspace แล้ว'); await loadWorkspaces(result.workspace?.id);
  };
  const addMember = async () => {
    if (!workspace) return;
    const result = await post('/api/workspaces/' + encodeURIComponent(workspace.id) + '/members', { userId: memberId, role });
    if (!result) return;
    setMemberId(''); setMessage('เพิ่มสมาชิกแล้ว'); await loadWorkspaces(workspace.id);
  };
  const requestApproval = async () => {
    if (!workspace) return;
    let decision: unknown;
    try { decision = JSON.parse(decisionJson); } catch { setMessage('Decision JSON ไม่ถูกต้อง'); return; }
    if (!decision || typeof decision !== 'object' || Array.isArray(decision)) { setMessage('กรุณาระบุ Decision Object'); return; }
    const result = await post('/api/workspaces/' + encodeURIComponent(workspace.id) + '/approvals', { decisionId, decision });
    if (!result) return;
    setDecisionId(''); setDecisionJson(''); setMessage('ส่ง Approval แล้ว'); await loadQueue(workspace.id);
  };
  const review = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    if (!workspace) return;
    const result = await post('/api/workspaces/' + encodeURIComponent(workspace.id) + '/approvals/' + encodeURIComponent(id), {status}, 'PATCH');
    if (!result) return;
    setMessage('บันทึกผลตรวจแล้ว'); await loadQueue(workspace.id);
  };

  return <section id="workspace-approval" className="mt-10 scroll-mt-20 rounded-2xl border border-current/15 bg-current/[0.03] p-4 sm:p-6">
    <div className="flex items-center justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest text-amber-500">Team Governance</p><h2 className="mt-1 text-xl font-bold">Workspace & Approval</h2></div>
      <span className="rounded-full border border-amber-500/30 px-3 py-1 text-xs text-amber-500">{plan}</span>
    </div>
    {!canUse ? <p className="mt-4 text-sm opacity-75">ฟีเจอร์นี้ใช้ได้ตั้งแต่แพ็กเกจ Team ขึ้นไป</p> : <>
      <div className="mt-4 flex flex-wrap gap-2">
        {!!workspaces.length && <label className="min-w-0 flex-1 text-sm">เลือก Workspace
          <select aria-label="เลือก Workspace สำหรับคิว" className={field+' mt-1 block w-full'} value={selectedId} onChange={e=>setSelectedId(e.target.value)}>
            {workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
        {!workspace && <div className="flex w-full gap-2"><input value={name} onChange={e=>setName(e.target.value)} placeholder="ชื่อ Workspace" className={field}/><button className={button} onClick={createWorkspace}>สร้าง Workspace</button></div>}
      </div>
      {workspace && <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div><h3 className="font-semibold">{workspace.name}</h3><p className="mt-1 text-xs opacity-75">สมาชิก {workspace.members?.length || 0} คน · {currentRole}</p>
          {currentRole === 'owner' && <div className="mt-4 flex flex-wrap gap-2">
            <input value={memberId} onChange={e => setMemberId(e.target.value)} placeholder="User ID สมาชิก" className={field}/>
            <select value={role} onChange={e => setRole(e.target.value)} className="rounded-lg border border-current/15 bg-[var(--bg-surface)] px-2 text-sm"><option value="reviewer">Reviewer</option><option value="analyst">Analyst</option><option value="viewer">Viewer</option></select>
            <button onClick={addMember} className={button}>เพิ่ม</button>
          </div>}
        </div>
        <div><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Approval Queue</h3><button type="button" className={button} onClick={()=>void loadQueue(workspace.id)}>รีเฟรชคิว</button></div>
          <p className="mt-2 text-xs opacity-80">จากหน้าแชท กด “ส่งให้ทีมตรวจสอบ” ท้ายคำตอบ เลือก Workspace และยืนยัน ไม่ต้องกรอก JSON</p>
          {!approvals.length && <p className="mt-3 text-sm opacity-65">ยังไม่มีรายการส่งตรวจ</p>}
          <div className="mt-3 space-y-2">{approvals.map(a => {
            const canReview = reviewRoles.includes(currentRole);
            return <div key={workspace.id+':'+a.id} className="rounded-lg border border-current/15 p-3 text-xs">
              {a.kind === 'TURN_REVIEW' ? <TurnReviewCard approval={a} workspaceId={workspace.id} actorId={actorId} canReview={canReview} onReview={review}/> : <>
                <span className="break-all">{a.decisionId} · {a.status} · Decision Object</span>
                {a.decision ? <details className="mt-2"><summary className="cursor-pointer text-amber-500">ตรวจเนื้อหา Decision</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(a.decision, null, 2)}</pre></details> : <p className="mt-1 opacity-70">รายการนี้ยังไม่ได้ผูกเนื้อหา Decision</p>}
                {a.status === 'PENDING' && canReview && <div className="flex gap-2"><button onClick={()=>review(a.id,'APPROVED')} className={button+' text-emerald-500'}>อนุมัติ</button><button onClick={()=>review(a.id,'REJECTED')} className={button+' text-rose-500'}>ตีกลับ</button></div>}
              </>}
            </div>;
          })}</div>
          {requestRoles.includes(currentRole) && <details className="mt-4 border-t border-current/10 pt-3">
            <summary className="cursor-pointer text-xs opacity-75">ขั้นสูง: ส่ง Decision Object (JSON) สำหรับการเชื่อมระบบ</summary>
            <textarea value={decisionJson} onChange={e=>setDecisionJson(e.target.value)} rows={4} className="mt-2 w-full rounded-lg border border-current/15 bg-current/5 p-3 font-mono text-xs" placeholder="วาง Decision Object"/>
            <div className="mt-2 flex gap-2"><input value={decisionId} onChange={e=>setDecisionId(e.target.value)} placeholder="Decision ID" className={field}/><button onClick={requestApproval} className={button}>ส่งตรวจ</button></div>
          </details>}
        </div>
      </div>}
    </>}
    {message && <p role="status" className="mt-4 text-xs text-amber-500">{message}</p>}
  </section>;
}
