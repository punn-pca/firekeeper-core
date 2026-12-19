import { ArrowUpRight } from 'lucide-react';
import { DemoChatCard, DemoDecisionGate, DemoTag } from './DemoChatCard';

const sources = {
  workers: { title: 'Cloudflare Docs: Workers', href: 'https://developers.cloudflare.com/workers/platform/limits/' },
  d1: { title: 'Cloudflare Docs: D1', href: 'https://developers.cloudflare.com/d1/platform/pricing/' },
};

type SourceKey = keyof typeof sources;
type Claim = { tag: string; text: string; source?: SourceKey };
const answer: readonly Claim[] = [
  { tag: 'USER_CLAIM', text: 'Analytics ช่วง 1–19 ธ.ค. รวม Production กับ Staging: ยอดสูงสุดต่ำกว่า 1% ของเพดานรายวัน พบข้อผิดพลาดด้านทรัพยากรในวันหนึ่ง แต่ไม่พบซ้ำในช่วงที่ติดตาม' },
  { tag: 'UNVERIFIED', text: 'Workers Free: 100,000 คำขอต่อวัน ส่วน CPU 10 ms เป็นเพดานต่อคำขอ ไม่ใช่โควตารายวัน', source: 'workers' },
  { tag: 'UNVERIFIED', text: 'Workers Paid: คำตอบของโมเดลระบุว่าไม่มีเพดานคำขอรายวันแบบ Free และให้เวลา CPU ต่อคำขอสูงขึ้น แต่เพดานหน่วยความจำ 128 MB ต่อ isolate ยังเท่าเดิม', source: 'workers' },
  { tag: 'UNVERIFIED', text: 'D1 Free: อ่าน 5 ล้านแถวและเขียน 100,000 แถวต่อวัน พื้นที่รวม 5 GB และสร้างได้ 10 ฐานข้อมูล', source: 'd1' },
  { tag: 'INFERENCE', text: 'ยอดที่ให้ยังห่างจากเพดานรายวัน ข้อผิดพลาดจึงไม่น่ามาจากโควตารายวัน' },
  { tag: 'HYPOTHESIS', text: 'อาจชนเพดาน CPU ต่อคำขอหรือหน่วยความจำต่อ isolate แต่ยังพิสูจน์ไม่ได้' },
  { tag: 'UNKNOWN', text: 'ยังไม่ทราบว่าชนเพดานใด หรือคำขอหลังเหตุการณ์ครอบคลุมงานแบบเดียวกันหรือไม่' },
  { tag: 'CONSTRAINT', text: 'ยอดสูงสุดรายวันรวมสองสภาพแวดล้อม จึงใช้ชี้งานที่ทำให้เกิดปัญหาหรือวัดรายคำขอไม่ได้' },
  { tag: 'DECISION_GAP', text: 'ต้องดูรายละเอียดข้อผิดพลาด วัด CPU/หน่วยความจำต่อคำขอ และแยก Production ออกจาก Staging' },
  { tag: 'INFERENCE', text: 'ใช้ Free ต่อก่อน แต่ควรตรวจสาเหตุของข้อผิดพลาดก่อนตัดสินใจเปลี่ยนแพ็กเกจ' },
  { tag: 'SCENARIO', text: 'ถ้า CPU ชนเพดานบ่อย ให้ประเมิน Paid ใหม่ ถ้าชนหน่วยความจำ ให้แก้การใช้งานด้วย เพราะคำตอบระบุว่าเพดานนี้เท่ากันทั้งสองแพ็กเกจ' },
  { tag: 'CONSTRAINT', text: 'คำแนะนำนี้ไม่เปลี่ยนแพ็กเกจและไม่ถือเป็นการอนุมัติแทนคน' },
];
const linked = answer.filter((claim): claim is Claim & {source: SourceKey} => claim.source !== undefined);
const sourceCount = new Set(linked.map(claim => claim.source)).size;

function SourceLink({ name }: { name: SourceKey }) {
  const source = sources[name];
  return <a href={source.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-words font-semibold text-sky-600 underline underline-offset-2 dark:text-sky-300">{source.title}<ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></a>;
}

export function LiveDecisionDemo({ muted, surface }: { muted: string; surface: string }) {
  return (
    <section id="firekeeper-case" aria-labelledby="case-title" className={`scroll-mt-28 rounded-3xl border p-4 sm:p-7 ${surface}`}>
      <div className="text-xs font-bold tracking-wide text-orange-500">จากแชทจริงบน Production · 19 ธ.ค. 2569</div>
      <h2 id="case-title" className="mt-2 font-bold">เว็บเราอยู่ Cloudflare Free ต่อได้ไหม?</h2>
      <p className={`mt-2 ${muted}`}>ใช้ Transcript ของ FIRE KEEPER เป็นตัวอย่าง เรียบเรียงจากคำตอบจริงและปกปิดยอดบัญชีดิบ ผลวิเคราะห์นี้เป็นของวันนั้น ไม่ใช่ข้อมูลแพ็กเกจปัจจุบัน ลองกดได้โดยไม่เรียกโมเดลหรือบันทึกผล</p>

      <DemoChatCard prefix="case-demo" caption="DeepSeek-V3 · เดโมจากแชทจริง" muted={muted}
        answer={showEvidence => <>
          <div className="mb-4 rounded-xl border border-current/15 bg-current/[.025] p-3 text-sm">
            <p className="font-bold">โจทย์จากผู้ใช้</p>
            <p className="mt-1">FIRE KEEPER ควรใช้ Cloudflare Workers Free ต่อหรืออัปเกรด? ช่วยแยกยอดที่เราให้จากเพดานในเอกสารทางการ ผูกลิงก์กับแต่ละข้อ และบอกอะไรที่ยังไม่รู้ โดยไม่เปลี่ยนแพ็กเกจหรืออนุมัติแทน</p>
          </div>
          <h3 className="mb-3 font-bold">สรุปเพื่อประกอบการตัดสินใจ (Workers Free vs Paid)</h3>
          <p className="mb-3 text-sm"><strong>ใช้ Free ต่อก่อน</strong> และเก็บข้อมูลรายคำขอถ้าข้อผิดพลาดเกิดซ้ำ</p>
          <ul className="space-y-2.5 text-sm leading-relaxed">
            {answer.map((claim, i) => (
              <li key={i} className="min-w-0 break-words">
                <DemoTag code={claim.tag} />{claim.text} {claim.source && <><span aria-hidden="true"> · </span><SourceLink name={claim.source} /></>}
              </li>
            ))}
          </ul>
          <button type="button" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2" onClick={showEvidence} aria-controls="case-demo-evidence">ดูว่าลิงก์ผูกกับข้ออ้างไหน</button>
          <DemoDecisionGate muted={muted} />
        </>}
        evidence={<>
          <h3 className="font-bold">ที่มาและสถานะหลักฐาน</h3>
          <p className={`mt-2 text-sm ${muted}`}>ในไฟล์มี {answer.length} ข้ออ้าง ผูกลิงก์กับ {linked.length} ข้อจาก {sourceCount} แหล่ง ส่วนอีก {answer.length - linked.length} ข้อไม่มีลิงก์ที่ผูกไว้ ทั้ง {linked.length} ข้อที่มีลิงก์ยังไม่ผ่านการยืนยันในรอบนั้น</p>
          <ul className="mt-3 grid gap-2">
            {linked.map(claim => (
              <li key={claim.text} className="rounded-xl border border-current/15 p-3 text-sm">
                <p><DemoTag code={claim.tag} />{claim.text}</p>
                <p className="mt-2"><SourceLink name={claim.source} /> <span className={muted}>· ยังไม่ได้ยืนยัน (UNTESTED)</span></p>
              </li>
            ))}
          </ul>
          <p className={`mt-3 text-sm ${muted}`}>ลิงก์เอกสารใช้ชี้ที่มาของเพดาน ไม่ได้ยืนยันยอด Analytics ที่ผู้ใช้ให้</p>
        </>}
        trace={<>
          <h3 className="font-bold">Execution Trace · ตามที่ไฟล์ส่งออกแสดง</h3>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-xs sm:text-sm">
            <div className="rounded-lg border border-current/15 p-2"><dt>โมเดล</dt><dd className="font-bold">DeepSeek-V3</dd></div>
            <div className="rounded-lg border border-current/15 p-2"><dt>เวลาในแชท</dt><dd className="font-bold">7.22 วินาที</dd></div>
            <div className="rounded-lg border border-current/15 p-2"><dt>เวลารายขั้น</dt><dd className="font-bold">N/A</dd></div>
          </dl>
          <p className={`mt-3 text-sm ${muted}`}>7.22 วินาทีคือเวลาที่แสดงข้างคำตอบ ไฟล์ไม่มีเวลาที่บันทึกแยกตามขั้นใน Trace จึงแสดง N/A ตามต้นฉบับ ระบบให้คำแนะนำ (Advisory) และยังรอคนตัดสินใจ</p>
        </>}
      />
    </section>
  );
}
