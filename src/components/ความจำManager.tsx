import { useState, type FormEvent } from 'react';
import { Database, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { containsLikelyMemorySecret, USER_MEMORY_LAYERS, type UserMemoryLayer } from '../shared/contracts/memoryBank';
import type { useMemoryBank } from '../services/useMemoryBank';

const layers: Record<UserMemoryLayer, string> = {
  Context: 'บริบท', Fact: 'ข้อมูลที่ผู้ใช้ระบุ', Preference: 'ความชอบ', Constraint: 'ข้อกำหนดของผู้ใช้',
};
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-current/20 px-3 text-sm font-semibold disabled:opacity-50';
const formatDate = (value: string) => new Date(value).toLocaleDateString('th-TH', {day: 'numeric', month: 'short', year: 'numeric'});

export function MemoryManager({bank, isAuthenticated, isGuest, onSignIn}: {
  bank: ReturnType<typeof useMemoryBank>;
  isAuthenticated: boolean;
  isGuest: boolean;
  onSignIn: () => void;
}) {
  const [content, setContent] = useState('');
  const [layer, setLayer] = useState<UserMemoryLayer>('Context');
  const [pendingAction, setPendingAction] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{error: boolean; text: string} | null>(null);

  const act = async (operation: () => Promise<void>, success: string) => {
    if (pendingAction) return false;
    setPendingAction(true);
    setFeedback(null);
    try {
      await operation();
      setFeedback({error: false, text: success});
      return true;
    } catch {
      setFeedback({error: true, text: 'ทำรายการไม่สำเร็จ กรุณารีเฟรชคลังเพื่อตรวจสถานะก่อนลองใหม่'});
      return false;
    } finally {
      setPendingAction(false);
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!content.trim()) return;
    if (containsLikelyMemorySecret(content)) {
      setFeedback({error: true, text: 'ไม่ควรเก็บรหัสผ่านหรือ API key ในคลังความจำ'});
      return;
    }
    if (await act(() => bank.add(content.trim(), layer), 'บันทึกลงคลังความจำแล้ว')) setContent('');
  };

  return (
    <div className="fk-memory-page mx-auto w-full max-w-4xl space-y-5 px-3 pb-12">
      <header className="rounded-2xl border border-current/15 bg-current/[0.025] p-4 sm:p-6">
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold">
          <Database className="h-5 w-5 text-amber-500" aria-hidden="true" /> คลังความจำและบริบท
          {isAuthenticated && bank.loaded && <span className="rounded-full border border-amber-500/30 px-2 py-0.5 text-xs">{bank.memories.length} รายการที่ใช้ได้</span>}
        </h1>
        <p className="mt-2 text-sm opacity-80">ใช้รายการที่คุณบันทึกหรืออนุมัติเป็นข้อมูลประกอบในแชท ไม่ใช่ข้อเท็จจริงที่ระบบยืนยันแล้ว</p>
        {isGuest && <p className="mt-2 text-sm">โหมดผู้เยี่ยมชม: ความจำผูกกับเซสชันนี้และมีอายุสูงสุด 3 วัน</p>}
      </header>

      {!isAuthenticated ? (
        <section className="rounded-2xl border border-current/15 p-4">
          <p className="mb-3 text-sm">เข้าสู่ระบบเพื่อดูและจัดการคลังความจำของคุณ</p>
          <button type="button" className={button} onClick={onSignIn}>เข้าสู่ระบบ</button>
        </section>
      ) : <>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={button} onClick={() => void act(bank.refresh, '')} disabled={pendingAction}><RefreshCw className="h-4 w-4" aria-hidden="true" />โหลดข้อมูลใหม่</button>
          {!bank.loaded && !bank.error && <span role="status" className="text-sm">กำลังโหลดคลังความจำ…</span>}
          {bank.error && <p role="alert" className="text-sm text-rose-500">{bank.error}</p>}
        </div>
        {feedback?.text && <p role={feedback.error ? 'alert' : 'status'} aria-live="polite" className="text-sm">{feedback.text}</p>}

        <form onSubmit={add} className="space-y-3 rounded-2xl border border-current/15 p-4">
          <h2 className="font-bold">เพิ่มความจำด้วยตัวเอง</h2>
          <label className="block text-sm">ข้อความที่ต้องการจำ
            <textarea value={content} onChange={e => setContent(e.target.value)} required maxLength={4000}
              className="mt-1 block min-h-20 w-full rounded-lg border border-current/20 bg-transparent p-3" />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">ประเภท
              <select value={layer} onChange={e => setLayer(e.target.value as UserMemoryLayer)} className="ml-2 min-h-11 rounded-lg border border-current/20 bg-[var(--fk-bg)] px-3">
                {USER_MEMORY_LAYERS.map(key => <option key={key} value={key}>{layers[key]}</option>)}
              </select>
            </label>
            <button className={button + ' border-amber-500/40'} type="submit" disabled={pendingAction || !bank.loaded || !content.trim()}><Plus className="h-4 w-4" aria-hidden="true" />บันทึกความจำ</button>
          </div>
          <p className="text-xs opacity-75">ข้อความที่บันทึกอาจถูกส่งเป็นบริบทให้โมเดลที่เลือก ไม่ควรใส่รหัสผ่าน คีย์ หรือข้อมูลลับ</p>
        </form>

        <section className="space-y-3 rounded-2xl border border-current/15 p-4" aria-labelledby="memory-pending-title">
          <h2 id="memory-pending-title" className="font-bold">คิวความจำรอตรวจ {bank.queueAvailable ? `(${bank.pending.length})` : ''}</h2>
          <p className="text-sm opacity-80">เริ่มข้อความในแชทด้วย «จำไว้ว่า» เช่น «จำไว้ว่าฉันชอบคำตอบภาษาไทยแบบสั้น» ระบบจะเสนอให้ตรวจ ไม่บันทึกเข้าคลังเอง</p>
          {bank.queueAvailable && bank.pending.length === 0 && <p className="text-sm opacity-75">ยังไม่มีรายการรอตรวจ</p>}
          {bank.pending.map(item => (
            <article key={item.id} className="space-y-2 rounded-xl border border-amber-500/30 p-3">
              <p className="text-xs opacity-75">{layers[item.layer]} · ข้อความจากแชท · หมดอายุ {formatDate(item.expires_at)}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{item.content}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={button} disabled={pendingAction} onClick={() => void act(() => bank.review(item.id, 'approve'), 'อนุมัติและบันทึกลงคลังแล้ว')}>อนุมัติและบันทึก</button>
                <button type="button" className={button} disabled={pendingAction} onClick={() => void act(() => bank.review(item.id, 'dismiss'), 'ละทิ้งรายการแล้ว')}>ละทิ้ง</button>
              </div>
            </article>
          ))}
          {bank.decisions.length > 0 && <details>
            <summary className="cursor-pointer py-2 text-sm font-semibold">ประวัติการตรวจล่าสุด</summary>
            <ul className="space-y-1 text-sm">{bank.decisions.map(item => <li key={item.id}>{item.status === 'APPROVED' ? 'อนุมัติ' : 'ละทิ้ง'} · {layers[item.layer]}{item.reviewed_at ? ' · ' + formatDate(item.reviewed_at) : ''}</li>)}</ul>
          </details>}
        </section>

        <section className="space-y-3 rounded-2xl border border-current/15 p-4" aria-labelledby="memory-active-title">
          <h2 id="memory-active-title" className="font-bold">ความจำที่บันทึกแล้ว</h2>
          {bank.loaded && bank.memories.length === 0 && <p className="text-sm opacity-75">คลังยังว่าง ลองเพิ่มข้อความหรืออนุมัติรายการจากคิว</p>}
          {bank.memories.map(item => (
            <article key={item.id} className="space-y-2 rounded-xl border border-current/15 p-3">
              <p className="text-xs opacity-75">{layers[item.layer as UserMemoryLayer] ?? item.layer} · {item.source === 'Chat · user approved' ? 'อนุมัติจากแชท' : 'คลังของบัญชี'}{item.expires_at ? ' · หมดอายุ ' + formatDate(item.expires_at) : ''}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{item.content}</p>
              {item.id && (confirmDelete === item.id ? <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">ลบความจำนี้ออกจากบริบทของแชทใหม่?</span>
                <button type="button" className={button} disabled={pendingAction} onClick={async () => {
                  if (await act(() => bank.remove(item.id!), 'ลบจากคลังความจำแล้ว')) setConfirmDelete(null);
                }}>ยืนยันลบ</button>
                <button type="button" className={button} disabled={pendingAction} onClick={() => setConfirmDelete(null)}>ยกเลิก</button>
              </div> : <button type="button" className={button} disabled={pendingAction} onClick={() => setConfirmDelete(item.id!)}><Trash2 className="h-4 w-4" aria-hidden="true" />ลบความจำ</button>)}
            </article>
          ))}
        </section>
      </>}
    </div>
  );
}
export const ความจำManager = MemoryManager;
