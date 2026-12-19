import { ArrowUpRight, Check } from 'lucide-react';

const workersLimits = 'https://developers.cloudflare.com/workers/platform/limits/';
const d1Limits = 'https://developers.cloudflare.com/d1/platform/pricing/#billing-metrics';
const comparisons = [
  { name: 'คำขอ Workers', limit: '100,000 คำขอ / วัน', source: workersLimits, label: 'เพดาน Workers' },
  { name: 'การอ่าน D1', limit: '5,000,000 แถว / วัน', source: d1Limits, label: 'เพดานอ่าน D1' },
  { name: 'การเขียน D1', limit: '100,000 แถว / วัน', source: d1Limits, label: 'เพดานเขียน D1' },
];

export function LiveDecisionDemo({ muted, surface }: { muted: string; surface: string }) {
  return (
    <section id="firekeeper-case" aria-labelledby="case-title" className={`scroll-mt-28 rounded-3xl border p-5 sm:p-8 ${surface}`}>
      <div className="grid gap-7 lg:grid-cols-[1fr_.8fr] lg:items-start">
        <div>
          <div className="text-xs font-bold tracking-wide text-orange-500">เคสจริงของ FIRE KEEPER · 19 ธ.ค. 2569</div>
          <h2 id="case-title" className="mt-2 font-bold">เว็บเราอยู่ Cloudflare Free ต่อได้ไหม?</h2>
          <p className={`mt-2 ${muted}`}>ทีมใช้ FIRE KEEPER เทียบยอดใช้งานของเว็บกับเอกสารผู้ให้บริการ ก่อนตัดสินใจว่าจำเป็นต้องจ่ายเพิ่มหรือไม่</p>
        </div>
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/[.09] p-4 sm:p-5">
          <div className="text-xs font-bold text-orange-500">ข้อเสนอ ณ วันทดสอบ</div>
          <h3 className="mt-1 font-bold">ใช้ Free ต่อก่อน</h3>
          <p className={`mt-1 ${muted}`}>ยอดวันสูงสุดยังต่ำกว่า 1% ของเพดานรายวันทั้งสามรายการ ไม่มีเหตุให้จ่ายเพิ่มจากปริมาณใช้งานเพียงอย่างเดียว</p>
        </div>
      </div>

      <details className="fk-case-details mt-6 border-t border-current/10">
        <summary className="min-h-12 cursor-pointer py-3 font-bold">ดูข้อมูลที่ใช้และเปิดแหล่งอ้างอิง</summary>
        <p className={`mb-3 ${muted}`}>ข้อมูลใช้งานมาจาก Analytics ภายในช่วง 1–19 ธ.ค. 2569 แสดงเฉพาะสัดส่วนของวันที่ใช้สูงสุด ไม่เปิดตัวเลขบัญชีดิบ</p>
        <ul className="grid gap-2 sm:grid-cols-3">
          {comparisons.map(({ name, limit, source, label }) => (
            <li key={name} className="min-w-0 rounded-xl border border-current/10 p-3">
              <div className="font-bold">{name}</div>
              <div className="mt-1 font-bold text-orange-500">ใช้ไม่ถึง 1%</div>
              <div className={`mt-1 text-sm ${muted}`}>{limit}</div>
              <a href={source} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-10 items-center gap-1 text-sm font-semibold underline underline-offset-4">{label}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></a>
            </li>
          ))}
        </ul>
        <p className={`mt-3 ${muted}`}>ลิงก์ในผลวิเคราะห์ชี้ไปที่เอกสารจริง แต่ผลตรวจอัตโนมัติในรอบนี้ยังไม่รับรองข้ออ้างเป็นข้อเท็จจริง</p>
      </details>
      <details className="fk-case-details border-t border-current/10">
        <summary className="min-h-12 cursor-pointer py-3 font-bold">อะไรที่ตัวเลขยังตอบไม่ได้?</summary>
        <p className={`pb-3 ${muted}`}>การใช้โควตาน้อยไม่ได้บอกว่า CPU หรือหน่วยความจำต่อคำขอจะไม่ชนเพดาน เคยมีข้อผิดพลาดด้านทรัพยากร แต่ข้อมูลที่เหลือไม่พอแยกสาเหตุ ถ้าเกิดซ้ำ ให้เก็บข้อมูลของคำขอที่มีปัญหาแล้วค่อยประเมินการอัปเกรดใหม่</p>
      </details>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-current/10 pt-3 text-sm">
        <span className="inline-flex items-center gap-2 font-semibold"><Check className="h-4 w-4 text-emerald-500" aria-hidden="true" /> ข้อเสนอเพื่อให้คนตัดสินใจ ไม่ใช่การอนุมัติหรือเปลี่ยนแพ็กเกจ</span>
      </div>
    </section>
  );
}

