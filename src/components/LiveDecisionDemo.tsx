import { lazy, Suspense, useState } from 'react';
import { DemoChatCard, DemoDecisionGate, DemoTag } from './DemoChatCard';
import { solarGuestDemo as demo } from '../content/solarGuestDemo';

const SolarGuestTranscript = lazy(() => import('./SolarGuestTranscript'));
const clean = (text: string) => text.replace(/\*\*/g, '');
const rows = demo.answer.split('\n').filter(line => /^\| [ABC] \|/.test(line)).map(line => {
  const [vendor, price, saving, yearly, payback] = line.split('|').slice(1, -1).map(cell => clean(cell.trim()));
  return { vendor, price, saving, yearly, payback };
});
const highlights = demo.claims.filter((claim) => ['CONTRADICTION', 'HYPOTHESIS', 'DECISION_GAP'].includes(claim.tag));
const stageLabels: Record<string, string> = {
  context_hydration: 'เตรียมข้อมูลและบริบท',
  model_reasoning: 'โมเดลวิเคราะห์',
  epistemic_standardization: 'จัดหมวดข้ออ้างก่อนเผยแพร่',
};
const seconds = (ms: number) => (ms / 1000).toFixed(3);
const modelStage = demo.trace.find(stage => stage.stage === 'model_reasoning');

export function LiveDecisionDemo({ muted, surface }: { muted: string; surface: string }) {
  const [showTranscript, setShowTranscript] = useState(false);
  return (
    <section id="firekeeper-case" aria-labelledby="case-title" className={`scroll-mt-28 rounded-3xl border p-4 sm:p-7 ${surface}`}>
      <div className="text-xs font-bold tracking-wide text-orange-500">คำตอบจาก Production · Guest Mode · 26 ธ.ค. 2569</div>
      <h2 id="case-title" className="mt-2 font-bold">ติดโซลาร์เซลล์บ้าน ควรเลือกเจ้าไหน หรือรอก่อน?</h2>
      <p className={`mt-2 ${muted}`}>จำลองใบเสนอราคา 3 รายและข้อมูลครอบครัว แล้วส่งโจทย์ผ่านหน้าแชท Guest จริงของ FIRE KEEPER ตัวเลขและข้อเสนอเป็นข้อมูลสมมติ ไม่ใช่ราคาในตลาดหรือผลประหยัดที่รับรองได้ เดโมนี้เปิดดูได้โดยไม่เรียกโมเดลเพิ่ม</p>

      <DemoChatCard prefix="case-demo" caption="deepseek/deepseek-chat · Guest จริง" muted={muted}
        answer={showEvidence => <>
          <div className="mb-4 rounded-xl border border-current/15 bg-current/[.025] p-3 text-sm">
            <p className="font-bold">โจทย์จากผู้ใช้ (สมมติ)</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['ค่าไฟเฉลี่ย', '4,200 บาท/เดือน'], ['งบสูงสุด', '150,000 บาท'], ['ใช้ไฟกลางวัน', '35% (ประมาณ)'], ['อาจย้ายบ้าน', 'ภายใน 4 ปี']].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-current/10 p-2"><div className={`text-xs ${muted}`}>{label}</div><div className="mt-1 font-bold">{value}</div></div>
              ))}
            </div>
            <details className="mt-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold underline underline-offset-2">อ่านโจทย์จริงที่ส่งเข้า Guest</summary>
              <p className="mt-1 whitespace-pre-wrap leading-relaxed">{demo.question}</p>
            </details>
          </div>
          <h3 className="mb-2 font-bold">ผลคำนวณจากคำตอบจริง: เปรียบเทียบ 3 ใบเสนอราคา</h3>
          <p className={`mb-3 text-xs ${muted}`}><DemoTag code="INFERENCE" /> คำนวณตามคำอ้างผู้ขายเท่านั้น ไม่ใช่การยืนยันผลประหยัด</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {rows.map(row => (
              <article key={row.vendor} className="min-w-0 rounded-xl border border-current/15 p-3">
                <div className="text-xs font-semibold text-orange-500">ผู้ขาย {row.vendor}</div>
                <p className="mt-1 text-lg font-bold">{row.price} บาท</p>
                <p className={`mt-2 text-xs ${muted}`}>ประหยัดต่อเดือนตามคำอ้าง</p>
                <p className="mt-1 break-words text-sm font-semibold">{row.saving} บาท</p>
                <p className={`mt-2 text-xs ${muted}`}>ระยะคืนทุนอย่างง่าย</p>
                <p className="mt-1 break-words text-sm font-semibold">{row.payback}</p>
              </article>
            ))}
          </div>
          <div className="mt-4 space-y-2.5 text-sm leading-relaxed">
            {highlights.map(claim => (
              <div key={claim.tag} className={`rounded-xl border p-3 ${claim.tag === 'CONTRADICTION' ? 'border-rose-500/40 bg-rose-500/[.05]' : 'border-current/15'}`}>
                <DemoTag code={claim.tag} />{clean(claim.text)}
              </div>
            ))}
          </div>
          <p className={`mt-2 text-xs ${muted}`}>หมายเหตุ: ตัวเลข 3.26 ปี เทียบกับคำอ้าง 3 ปี ขึ้นกับการปัดเศษและสมมติฐาน จึงเป็นเหตุให้ขอวิธีคำนวณเพิ่มเติม ไม่ใช่ข้อพิสูจน์ว่าผู้ขายกล่าวเท็จ</p>
          <details className="mt-3 rounded-xl border border-current/15 p-3" onToggle={event => setShowTranscript(event.currentTarget.open)}>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">อ่านคำตอบจริงฉบับเต็ม</summary>
            {showTranscript && <Suspense fallback={<p role="status" className="mt-2 text-sm">กำลังเปิดคำตอบ…</p>}><SolarGuestTranscript /></Suspense>}
          </details>
          <button type="button" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2" onClick={showEvidence} aria-controls="case-demo-evidence">ดูว่าข้ออ้างใดมีหลักฐานรองรับ</button>
          <DemoDecisionGate muted={muted} guestMode />
        </>}
        evidence={<>
          <h3 className="font-bold">ที่มาและสถานะหลักฐานของคำตอบจริง</h3>
          <p className={`mt-2 text-sm ${muted}`}>ระบบบันทึก {demo.claimCount} รายการข้ออ้าง/หัวข้อประเมิน ทั้งหมดเป็น UNTESTED ({demo.claimStatuses.UNTESTED} รายการ) มีแหล่งที่ดึงมา {demo.sourceCount} แหล่ง ผูกลิงก์ {demo.linkedClaims} ข้อ โจทย์นี้ใช้เฉพาะข้อมูลที่ผู้ใช้ให้และไม่ได้ค้นเว็บ จึงไม่มีหลักฐานภายนอกที่ยืนยันคำอ้างผู้ขาย</p>
          <div className="mt-3 rounded-xl border border-current/15 p-3 text-sm">
            <div className="font-bold">แหล่งข้อมูลที่มี: โจทย์สมมติ</div>
            <p className="mt-1">ค่าไฟ งบประมาณ สัดส่วนไฟกลางวัน และข้อเสนอ A/B/C มาจากโจทย์ที่พิมพ์ใน Guest ไม่ใช่เอกสารจริงที่ตรวจแล้ว</p>
          </div>
          <ul className="mt-3 grid gap-2">
            {demo.claims.filter(claim=> ['USER_CLAIM','CONTRADICTION','DECISION_GAP'].includes(claim.tag)).map(claim => (
              <li key={claim.tag} className="rounded-xl border border-current/15 p-3 text-sm">
                <p><DemoTag code={claim.tag} />{clean(claim.text)}</p>
                <p className={`mt-2 text-xs ${muted}`}>สถานะจากรอบจริง: {claim.status} · ไม่มีลิงก์หลักฐานภายนอก</p>
              </li>
            ))}
          </ul>
          <p className={`mt-3 text-sm ${muted}`}>ต้องขอบิล/ข้อมูลมิเตอร์รายชั่วโมง ผลสำรวจหน้างาน ใบเสนอราคาแยกค่าใช้จ่าย เอกสารประกัน และวิธีคำนวณของผู้ขายก่อนนำคำแนะนำไปอนุมัติ</p>
        </>}
        trace={<>
          <h3 className="font-bold">Trace ที่บันทึกจริงบน Worker</h3>
          <p className={`mt-2 text-sm ${muted}`}>PARTIAL_RUNTIME_TRACE · แสดงเฉพาะ {demo.trace.length} ขั้นที่บันทึกจริง ไม่สร้างขั้นหรือเวลาที่ไม่มีในข้อมูล</p>
          <dl className="mt-3 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3 text-xs sm:text-sm">
            {[
              ['เวลารวมของ Worker', seconds(demo.executionTimeMs) + ' วินาที'],
              ['เวลาโมเดลวิเคราะห์', modelStage ? seconds(modelStage.duration_ms) + ' วินาที' : 'N/A'],
              ['เวลาที่บันทึกในแชท', seconds(demo.clientTimeMs) + ' วินาที'],
            ].map(([label,value])=><div key={label} className="rounded-lg border border-current/15 p-2"><dt>{label}</dt><dd className="mt-1 font-bold">{value}</dd></div>)}
          </dl>
          <ol className="mt-3 space-y-2">
            {demo.trace.map(stage => <li key={stage.stage} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-current/15 p-3 text-sm"><div><div className="font-semibold">{stageLabels[stage.stage] ?? stage.stage}</div><div className={`text-xs ${muted}`}>{stage.stage} · {stage.status}</div></div><span className="font-mono text-xs">{stage.duration_ms} ms</span></li>)}
          </ol>
          <p className={`mt-3 text-sm ${muted}`}>ขั้นอื่นที่ไม่มีการวัด: N/A · Human Agency: {demo.approvalStatus} (ให้คำแนะนำ ไม่อนุมัติแทนมนุษย์)</p>
          <div className="mt-3 rounded-lg border border-current/15 p-3">
            <p className="text-xs font-semibold">SHA-256 ของคำตอบจริง (ไม่ใช่หลักฐานยืนยันผลประหยัด)</p>
            <code className="mt-1 block max-w-full whitespace-normal break-all text-xs">{demo.sha256}</code>
          </div>
        </>}
      />
    </section>
  );
}
