import { ArrowUpRight } from 'lucide-react';
import { DemoChatCard, DemoDecisionGate, DemoTag } from './DemoChatCard';

const sources = {
  workers: { title: 'Cloudflare Docs: Workers', href: 'https://developers.cloudflare.com/workers/platform/limits/' },
  d1: { title: 'Cloudflare Docs: D1', href: 'https://developers.cloudflare.com/d1/platform/pricing/#billing-metrics' },
};
type SourceKey = keyof typeof sources;
const answer = [
  { tag: 'USER_CLAIM', text: 'Cloudflare Analytics ช่วง 1–19 ธ.ค.: ยอดใช้งานวันสูงสุดต่ำกว่า 1% ของเพดานรายวันทั้ง Workers และ D1' },
  { tag: 'UNVERIFIED', text: 'Workers Free: 100,000 คำขอต่อวัน ส่วน CPU เป็นเพดานต่อคำขอ (10 ms) ไม่ใช่โควตารายวัน', source: 'workers' },
  { tag: 'UNVERIFIED', text: 'D1 Free: อ่าน 5 ล้านแถวต่อวัน และเขียน 100,000 แถวต่อวัน', source: 'd1' },
  { tag: 'UNKNOWN', text: 'ยังพิสูจน์ไม่ได้ว่าข้อผิดพลาดด้านทรัพยากรที่เคยพบเกิดจาก CPU หรือหน่วยความจำ' },
  { tag: 'INFERENCE', text: 'ใช้ Free ต่อก่อน หากพบข้อผิดพลาดซ้ำ ให้เก็บข้อมูลต่อคำขอแล้วประเมินใหม่' },
] as const satisfies readonly {tag:string;text:string;source?:SourceKey}[];

function SourceLink({ name }: { name: SourceKey }) {
  const source = sources[name];
  return <a href={source.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-words font-semibold text-sky-600 underline underline-offset-2 dark:text-sky-300">{source.title}<ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></a>;
}

export function LiveDecisionDemo({ muted, surface }: { muted: string; surface: string }) {
  return (
    <section id="firekeeper-case" aria-labelledby="case-title" className={`scroll-mt-28 rounded-3xl border p-4 sm:p-7 ${surface}`}>
      <div className="text-xs font-bold tracking-wide text-orange-500">จากคำตอบจริงบน Production · 19 ธ.ค. 2569</div>
      <h2 id="case-title" className="mt-2 font-bold">เว็บเราอยู่ Cloudflare Free ต่อได้ไหม?</h2>
      <p className={`mt-2 ${muted}`}>เดโมตัดทอนจากเคสจริงของ FIRE KEEPER โดยปกปิดตัวเลขบัญชีดิบ ลองสลับมุมมองและกดปุ่มตัดสินใจได้ ไม่เรียกโมเดลและไม่บันทึกผล</p>

      <DemoChatCard prefix="case-demo" caption="DeepSeek-V3 · ภาพจำลองหน้าแชท" muted={muted}
        answer={() => <>
          <h3 className="mb-3 font-bold">สรุปเพื่อประกอบการตัดสินใจ (Workers Free vs Paid)</h3>
          <ul className="space-y-2.5 text-sm leading-relaxed">
            {answer.map((claim, i) => (
              <li key={i} className="min-w-0 break-words">
                <DemoTag code={claim.tag} />{claim.text} {'source' in claim && <><span aria-hidden="true"> · </span><SourceLink name={claim.source} /></>}
              </li>
            ))}
          </ul>
          <DemoDecisionGate muted={muted} />
        </>}
        evidence={<>
          <h3 className="font-bold">ที่มาและสถานะหลักฐาน</h3>
          <p className={`mt-2 text-sm ${muted}`}>พบ 2 แหล่งที่ผูกกับข้ออ้าง ทั้งคู่ยังเป็น UNVERIFIED ในรอบนั้น ลิงก์แสดงแหล่งที่ใช้ ไม่ได้แปลว่าตรวจข้ออ้างผ่าน</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            <li className="rounded-xl border border-current/15 p-3 text-sm"><SourceLink name="workers" /><p className="mt-1">ผูกกับเพดานคำขอรายวันและ CPU ต่อคำขอ</p></li>
            <li className="rounded-xl border border-current/15 p-3 text-sm"><SourceLink name="d1" /><p className="mt-1">ผูกกับเพดานอ่านและเขียนแถวต่อวัน</p></li>
          </ul>
          <p className={`mt-3 text-sm ${muted}`}>สัดส่วนใช้โควตามาจาก Analytics ภายในช่วง 1–19 ธ.ค. 2569 ไม่ได้อ้างว่าเอกสาร Cloudflare ยืนยันยอดของบัญชีนี้</p>
        </>}
        trace={<>
          <h3 className="font-bold">Execution Trace · ตัดทอนจากรอบจริง</h3>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-xs sm:text-sm">
            <div className="rounded-lg border border-current/15 p-2"><dt>ข้ออ้างในรอบจริง</dt><dd className="text-lg font-bold">16</dd></div>
            <div className="rounded-lg border border-current/15 p-2"><dt>แหล่งที่ผูก</dt><dd className="text-lg font-bold">2</dd></div>
            <div className="rounded-lg border border-current/15 p-2"><dt>ข้ออ้างที่ประเมินแล้ว</dt><dd className="text-lg font-bold">0</dd></div>
          </dl>
          <ol className="mt-3 list-decimal space-y-1 border-t border-current/10 pt-3 pl-5 text-sm">
            <li>โหลดบริบทและค้นเอกสาร Workers กับ D1</li>
            <li>ให้ DeepSeek-V3 วิเคราะห์ทางเลือก</li>
            <li>จัดแท็กและผูกข้ออ้างกับแหล่งก่อนแสดงคำตอบ</li>
          </ol>
          <p className={`mt-3 text-sm ${muted}`}>แสดงเฉพาะ 3 ขั้นที่บันทึกว่ารันจริง ไม่ใส่เวลาที่ไม่ได้แสดงในเดโม และไม่อ้างว่าตรวจข้อเท็จจริงหรืออนุมัติแล้ว</p>
        </>}
      />
    </section>
  );
}
