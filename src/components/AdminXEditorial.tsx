import React, { useEffect, useState } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';

type Draft = { id: string; chapter: string; text: string };
type Job = { id: string; state: string; runAt: number; targetId: string; dispatchAuthorized: number; remoteId: string | null };
type Info = { enabled: boolean; live?: boolean; targetId?: string; drafts: Draft[]; jobs: Job[] };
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
  useEffect(() => { void refresh().catch(() => setMessage('โหลดคิว X ไม่ได้')); }, []);
  const submit = async (action: 'queue' | 'cancel', draft: Draft) => {
    const runAt = Date.parse(times[draft.id] + ':00+07:00');
    if (action === 'queue' && (!data?.targetId || !Number.isFinite(runAt))) { setMessage('เลือกวัน เวลา และบัญชีปลายทางก่อน'); return; }
    if (action === 'queue' && !window.confirm('ยืนยันคิวข้อความนี้สำหรับบัญชี X หมายเลข ' + data?.targetId + ' เวลา ' + dateFormat.format(runAt) + ' (เวลาไทย)?')) return;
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
    <p className="text-sm">{data.live ? 'เปิดส่งตามเวลาที่แอดมินอนุมัติ' : 'โหมดเตรียมคิว ยังไม่ส่งไป X'} · {data.targetId ? 'บัญชีหมายเลข ' + data.targetId : 'ยังไม่ได้ตั้งบัญชีปลายทาง'}</p>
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
