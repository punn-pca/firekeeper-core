import { ArrowRight, Download, FileText } from 'lucide-react';
import { DemoChatCard, DemoDecisionGate, DemoTag } from './DemoChatCard';

export const PROCUREMENT_PILOT_LINK = 'mailto:hello@firekeeper.site?subject=' +
  encodeURIComponent('FIRE KEEPER: ขอคุยเรื่องทดลองใช้กับทีมจัดซื้อ');

const quotes = [
  { id: 'A', ref: 'DEMO-A', price: '42,000 บาท', delivery: 'ยังไม่ระบุค่าขนส่งและติดตั้ง', warranty: 'ยังไม่ระบุการรับประกัน' },
  { id: 'B', ref: 'DEMO-B', price: '45,000 บาท', delivery: 'รวมค่าขนส่งและติดตั้ง', warranty: 'รับประกัน 12 เดือน' },
];
const finding = 'ราคาเสนอของ A ต่ำกว่า B อยู่ 3,000 บาท แต่ยอดทั้งสองยังเทียบกันตรง ๆ ไม่ได้';
const nextStep = 'ให้ผู้ซื้อขอใบเสนอราคา A ที่รวมค่าขนส่ง ติดตั้ง และเงื่อนไขรับประกัน แล้วส่งให้ผู้อนุมัติเปรียบเทียบใหม่';
const record = [
  'FIRE KEEPER | สรุปเปรียบเทียบใบเสนอราคา',
  'เดโมจำลอง · ไม่ใช่ผลวิเคราะห์จาก AI หรือเอกสารจริง',
  '', 'สถานะ: รอข้อมูลเพิ่ม ยังไม่อนุมัติ', '', 'ข้อสรุปจากข้อมูลจำลอง: ' + finding,
  ...quotes.map(q => q.ref + ' | ' + q.price + ' | ' + q.delivery + ' | ' + q.warranty),
  '', 'ต้นทุนรวมของ A: ยังไม่ทราบ', 'ถ้าค่าใช้จ่ายที่ยังไม่ระบุของ A เกิน 3,000 บาท ราคาที่ต่ำกว่าอาจไม่ใช่ทางเลือกที่ถูกกว่า', '',
  'ก่อนอนุมัติ: ' + nextStep,
].join('\n');

export function ProcurementDemo({ isLight, onTry }: { isLight: boolean; onTry: () => void }) {
  const muted = isLight ? 'text-slate-600' : 'text-slate-300';
  const panel = isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0c1524]';
  const source = isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/20';
  const accent = isLight ? 'text-orange-800' : 'text-orange-300';
  return (
    <section id="decision-record" aria-labelledby="procurement-demo-title" className="mx-auto max-w-7xl scroll-mt-32 px-5 pb-16 lg:px-8">
      <div className={`rounded-3xl border p-5 sm:p-8 lg:p-10 ${panel}`}>
        <div className="space-y-4">
          <div className="min-w-0">
            <p className={`text-xs font-bold tracking-wide ${accent}`}>เดโมใช้ข้อมูลจำลอง · ไม่ต้องสมัคร</p>
            <h2 id="procurement-demo-title" className="mt-3 text-2xl font-bold leading-snug sm:text-4xl">ราคาถูกกว่า 3,000 บาท<br />แต่คุ้มกว่าจริงไหม?</h2>
            <p className={`mt-4 text-sm leading-7 sm:text-base ${muted}`}>ลองเปิดใบเสนอราคาทั้งสองใบใต้ข้อสรุป จะเห็นทันทีว่าตัวเลขไหนมาจากเอกสาร และข้อมูลไหนยังต้องขอเพิ่มก่อนส่งอนุมัติ</p>
            <a download="firekeeper-ตัวอย่างสรุปใบเสนอราคา.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(record)}`} className={`mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold ${source}`}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" /> ดาวน์โหลดสรุปตัวอย่าง
            </a>
          </div>

          <DemoChatCard prefix="procurement-chat" caption="เทียบใบเสนอราคา · ข้อมูลจำลอง" muted={muted}
            answer={showEvidence => <>
              <h3 className="mb-3 font-bold">สรุปให้ผู้อนุมัติ</h3>
              <ul className="space-y-3 text-sm leading-relaxed">
                <li><DemoTag code="EVIDENCE" />{finding}{' '}<button type="button" onClick={showEvidence} className="min-h-11 text-sky-600 underline dark:text-sky-300">ดูใบเสนอราคา A และ B</button></li>
                <li><DemoTag code="UNKNOWN" />ต้นทุนรวมของ A: ยังไม่ทราบ</li>
                <li><DemoTag code="INFERENCE" />ถ้าค่าใช้จ่ายที่ยังไม่ระบุของ A เกิน 3,000 บาท ลำดับราคาอาจกลับกัน</li>
                <li><DemoTag code="INFERENCE" />{nextStep}</li>
              </ul>
              <DemoDecisionGate muted={muted} status="รอข้อมูลเพิ่ม · ยังไม่อนุมัติ" />
            </>}
            evidence={<>
              <h3 className="font-bold">ใบเสนอราคาที่ใช้ในเดโม</h3>
              <p className={`mt-2 text-sm ${muted}`}>สองเอกสารเป็นข้อมูลจำลอง ไม่ใช่การยืนยันราคาจากผู้ขาย</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {quotes.map(q => (
                  <details key={q.id} className={`min-w-0 rounded-xl border ${panel}`}>
                    <summary className="min-h-11 cursor-pointer rounded-xl px-3 py-3 text-sm font-semibold">
                      เปิดใบเสนอราคา {q.id} <span className={`ml-1 text-xs ${accent}`}>{q.ref}</span>
                    </summary>
                    <dl className={`space-y-2 p-3 pt-0 text-sm leading-6 ${muted}`}>
                      <div><dt className="font-semibold">ราคาที่ระบุ</dt><dd>{q.price}</dd></div>
                      <div><dt className="font-semibold">ขนส่งและติดตั้ง</dt><dd>{q.delivery}</dd></div>
                      <div><dt className="font-semibold">การรับประกัน</dt><dd>{q.warranty}</dd></div>
                    </dl>
                  </details>
                ))}
              </div>
            </>}
            trace={<>
              <h3 className="font-bold">Execution Trace · ตัวอย่างจำลอง</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
                <li>อ่านราคาและเงื่อนไขจาก DEMO-A และ DEMO-B</li>
                <li>เทียบส่วนต่าง 3,000 บาท แล้วแยกต้นทุนที่ยังไม่ทราบ</li>
                <li>เสนอขอข้อมูลเพิ่มก่อนลงมติ</li>
              </ol>
              <p className={`mt-3 text-sm ${muted}`}>ไม่ได้รันโมเดล · เวลาประมวลผลและคะแนนความมั่นใจ: N/A</p>
            </>}
          />

        </div>

        <div className={`mt-7 flex flex-wrap items-center gap-3 border-t pt-5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
          <button type="button" onClick={onTry} className="fk-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold">
            ลองวิเคราะห์โจทย์ของคุณฟรี <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
          <a href={PROCUREMENT_PILOT_LINK} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${source}`}>
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" /> คุยเรื่องทดลองใช้กับทีม
          </a>
          <p className={`w-full text-xs leading-6 ${muted}`}>เดโมนี้ไม่เรียก AI หรือส่งข้อมูลให้ผู้ให้บริการโมเดล ใบเสนอราคาทั้งสองและผลสรุปเป็นตัวอย่างที่จัดทำไว้ล่วงหน้า</p>
        </div>
      </div>
    </section>
  );
}
