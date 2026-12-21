import React, { useEffect, useState } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';

type Draft = { id: string; chapter: string; text: string };
type Job = { id: string; state: string; runAt: number; targetId: string; dispatchAuthorized: number; remoteId: string | null };
type Info = { enabled: boolean; live?: boolean; targetId?: string; account?: string; connectReady?: boolean; drafts: Draft[]; jobs: Job[] };
const endpoint = '/api/admin/x/editorial';
const states: Record<string, string> = { queued: 'อยู่ในคิว', expired: 'พ้นเวลาแล้ว ไม่ส่งย้อนหลัง', sending: 'กำลังส่งหรือรอตรวจสอบ', posted: 'โพสต์แล้ว', cancelled: 'ยกเลิกแล้ว', attention: 'ต้องตรวจสอบ ไม่ส่งซ้ำอัตโนมัติ' };
const dateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

export function AdminXEditorial() {
  const [data, setData] = useState<Info | null>(null);
  const [times, setTimes] = useState<Record<string,string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    const res = await fetchWithAuthorization(endpoint);
    if (!res.ok) throw Error('โหลดคิวไม่ได้');
    setData(await res.json());
  };
  useEffect(() => {
    void refresh().catch(() => setMessage('โหลดคิว X ไม่ได้'));
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get('x_connect');
    if (!outcome) return;
    url.searchParams.delete('x_connect');
    window.history.replaceState(window.history.state, '', url);
    setMessage(outcome === 'connected' ? 'เชื่อมบัญชี X แล้ว ยังไม่มีการส่งโพสต์'
      : outcome === 'wrong_account' ? 'เชื่อมไม่ได้: บัญชี X ไม่ตรงกับ @punn_firekeeper'
      : 'เชื่อมบัญชี X ไม่สำเร็จ กรุณาตรวจการตั้งค่าและลองใหม่');
  }, []);
  const connectionAction = async (action: 'start' | 'disconnect') => {
    if (action === 'disconnect' && !window.confirm('หยุดการเชื่อมต่อและยกเลิกคิวที่ยังไม่ส่งใช่ไหม?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetchWithAuthorization(endpoint + '/oauth/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!response.ok) throw Error();
      if (action === 'start') {
        const url = new URL((await response.json()).url);
        if (url.origin !== 'https://x.com' || url.pathname !== '/i/oauth2/authorize') throw Error();
        window.location.assign(url);
      } else {
        await refresh();
        setMessage('ตัดการเชื่อมต่อแล้ว หากต้องการเพิกถอนสิทธิ์ทั้งหมด ให้ลบ App ในหน้า Connected apps ของ X');
      }
    } catch { setMessage('จัดการการเชื่อมต่อ X ไม่สำเร็จ'); }
    finally { setBusy(false); }
  };
  const submit = async (action: 'queue' | 'cancel', draft: Draft) => {
    const runAt = Date.parse(times[draft.id] + ':00+07:00');
    if (action === 'queue' && (!data?.targetId || !Number.isFinite(runAt))) { setMessage('เลือกวัน เวลา และบัญชีปลายทางก่อน'); return; }
    if (action === 'queue' && !window.confirm('ยืนยันคิวข้อความนี้สำหรับ @' + data?.account + ' เวลา ' + dateFormat.format(runAt) + ' (เวลาไทย)?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetchWithAuthorization(endpoint + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: draft.id, runAt, targetId: data?.targetId }),
      });
      if (!response.ok) throw Error('บันทึกไม่ได้ กรุณาตรวจสถานะคิวและเลือกเวลาที่ยังไม่ถูกใช้');
      await refresh();
      setMessage(action === 'queue' ? 'บันทึกเข้าคิวแล้ว ยังไม่ใช่การยืนยันว่าโพสต์สำเร็จ' : 'ยกเลิกคิวแล้ว');
    } catch (err) { setMessage(err instanceof Error ? err.message : 'บันทึกไม่ได้'); }
    finally { setBusy(false); }
  };
  if (!data?.enabled) return null;
  return <section className="mt-8 space-y-4 rounded-2xl border border-slate-500/30 p-5">
    <h2 className="text-xl font-bold">คิวโพสต์ X จากหนังสือ</h2>
    <p className="text-sm">{data.live && data.targetId ? 'เปิดส่งตามเวลาที่แอดมินอนุมัติ' : 'ยังไม่ส่งไป X'} · @{data.account}</p>
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {data.targetId ? <button disabled={busy} className="rounded border px-3 py-1" onClick={() => void connectionAction('disconnect')}>หยุดเชื่อมบัญชี X</button>
        : <button disabled={busy || !data.connectReady} className="rounded border px-3 py-1 disabled:opacity-50" onClick={() => void connectionAction('start')}>เชื่อมบัญชี X</button>}
      {!data.connectReady && <span>ยังไม่ได้ตั้งค่า OAuth ฝั่งเซิร์ฟเวอร์</span>}
    </div>
    {data.drafts.map(draft => {
      const job = data.jobs.find(j => j.id === draft.id);
      return <article key={draft.id} className="space-y-3 rounded-xl border border-slate-500/30 p-4">
        <h3 className="font-semibold">{draft.chapter}</h3><p className="text-sm">{draft.text}</p>
        {job && job.state !== 'cancelled' ? <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{job.dispatchAuthorized === 0 && 'คิวทดลอง · '}{job.state === 'queued' && Date.now() - job.runAt >= 900_000 ? states.expired : (states[job.state] ?? job.state)} · {dateFormat.format(job.runAt)} น.</span>
          {job.remoteId && <a className="underline" href={'https://x.com/i/web/status/' + job.remoteId}>ดูโพสต์</a>}
          {job.state === 'queued' && <button disabled={busy} className="rounded border px-3 py-1" onClick={() => void submit('cancel', draft)}>ยกเลิกคิว</button>}
        </div> : <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">เวลาไทย (ทุก 15 นาที)<input className="block rounded border bg-transparent px-2 py-1" type="datetime-local" step={900} value={times[draft.id] ?? ''} onChange={e => setTimes({ ...times, [draft.id]: e.target.value })}/></label>
          <button disabled={busy || !data.targetId} className="rounded border px-3 py-1 disabled:opacity-50" onClick={() => void submit('queue', draft)}>อนุมัติเข้าคิว</button>
        </div>}
      </article>;
    })}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
