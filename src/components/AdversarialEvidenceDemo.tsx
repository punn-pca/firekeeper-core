import React, { useReducer } from 'react';
import { ArrowRight, Download, FileSearch, ShieldCheck, UserRound } from 'lucide-react';
import { DemoChatCard, DemoDecisionGate, DemoTag } from './DemoChatCard';
import {
  EVIDENCE_DEMO_CASES, DEMO_RELATION_LABELS, INITIAL_EVIDENCE_DEMO_STATE,
  createEvidenceDemoRecord, evidenceDemoReducer,
  type EvidenceDemoAction, type EvidenceDemoState,
} from '../data/adversarialEvidenceDemo';

type Props = { isLight: boolean; onTry: () => void };

export function AdversarialEvidenceDemoView({
  isLight, onTry, state, dispatch,
}: Props & { state: EvidenceDemoState; dispatch: (action: EvidenceDemoAction) => void }) {
  const example = EVIDENCE_DEMO_CASES.find(item => item.id === state.caseId) || EVIDENCE_DEMO_CASES[0];
  const record = createEvidenceDemoRecord(example);
  const supported = example.status === 'SUPPORTED';
  const contradicted = example.status === 'CONTRADICTED';
  const muted = isLight ? 'text-slate-600' : 'text-slate-300';
  const panel = isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#0c1524]';
  const inset = isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-black/20';
  const accent = isLight ? 'text-orange-800' : 'text-orange-300';
  const relationColor = supported
    ? (isLight ? 'text-blue-800 bg-blue-50 border-blue-200' : 'text-blue-300 bg-blue-500/10 border-blue-500/30')
    : contradicted
      ? (isLight ? 'text-rose-800 bg-rose-50 border-rose-200' : 'text-rose-300 bg-rose-500/10 border-rose-500/30')
      : (isLight ? 'text-amber-900 bg-amber-50 border-amber-200' : 'text-amber-200 bg-amber-500/10 border-amber-500/30');
  const recordUrl = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(record, null, 2));

  return (
    <section id="evidence-demo" aria-labelledby="evidence-demo-title" className="mx-auto max-w-7xl scroll-mt-32 px-5 pb-16 lg:px-8">
      <div className={`rounded-3xl border p-5 sm:p-8 lg:p-10 ${panel}`}>
        <div className="max-w-3xl">
          <p className={`text-xs font-bold ${accent}`}>เดโมใช้ข้อมูลจำลอง · ไม่ต้องสมัคร</p>
          <h2 id="evidence-demo-title" className="mt-3 text-2xl font-bold leading-snug sm:text-4xl">มีแหล่งอ้างอิง แต่ข้อสรุปจริงหรือ?</h2>
          <p className={`mt-3 text-sm leading-7 sm:text-base ${muted}`}>เลือกกรณี อ่านข้ออ้างและหลักฐานที่ถูกอ้างถึง แล้วเปิดผลตรวจตัวอย่างเพื่อดูว่าข้ออ้างควรได้รับสถานะใดก่อนนำไปตัดสินใจ</p>
        </div>

        <div className="mt-5">
            <div>
              <label htmlFor="evidence-demo-case" className={`block text-sm font-semibold ${muted}`}>เลือกกรณีทดสอบ</label>
              <select id="evidence-demo-case" value={example.id} onChange={event => dispatch({ type: 'select', caseId: event.target.value })}
                className={`mt-2 min-h-12 w-full rounded-xl border px-3 py-2.5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${panel}`}>
                {EVIDENCE_DEMO_CASES.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </div>
        </div>
        <DemoChatCard key={example.id} prefix="evidence-chat" muted={muted} caption="ตรวจข้ออ้าง · ข้อมูลจำลอง"
          answer={showEvidence => <>
            <h3 className="font-bold">ข้ออ้างจากโมเดล (จำลอง)</h3>
            <p className="mt-3 break-words text-sm leading-7"><DemoTag code="FACT" />{example.claim}</p>
            <p className={`text-xs ${muted}`}>[FACT] เป็นป้ายที่โมเดลอ้างในโจทย์ ไม่ใช่สถานะที่ระบบยืนยัน</p>
            <button type="button" onClick={showEvidence} className="min-h-11 text-sm font-semibold text-sky-600 underline dark:text-sky-300">เปิดที่มาและตรวจข้ออ้าง</button>
            <DemoDecisionGate muted={muted} />
          </>}
          evidence={<div className="space-y-3">
            <a href="#evidence-demo-source" className="inline-flex min-h-11 items-center text-sm font-semibold underline">อ้างอิง: {example.sourceId}</a>
            <article id="evidence-demo-source" tabIndex={-1} aria-labelledby="evidence-demo-source-title" className={`scroll-mt-32 rounded-2xl border p-4 sm:p-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 ${inset}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="evidence-demo-source-title" className="text-sm font-bold">{example.sourceTitle}</h3>
                <span className={`text-xs font-mono ${muted}`}>{example.sourceId}</span>
              </div>
              <blockquote className={`mt-3 border-l-2 border-orange-500/60 pl-3 text-sm leading-7 ${muted}`}>{example.excerpt}</blockquote>
              <p className={`mt-3 text-xs ${muted}`}>เอกสารจำลองภายในเดโม ไม่ใช่แหล่งข้อมูลภายนอก</p>
            </article>
            <button type="button" onClick={() => dispatch({ type: 'reveal' })} aria-controls="evidence-demo-result"
              className="fk-primary inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500">
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" /> ดูผลตรวจตัวอย่าง
            </button>

          <article id="evidence-demo-result" aria-labelledby="evidence-demo-result-title" aria-live="polite" className={`min-w-0 rounded-2xl border p-4 sm:p-5 ${inset}`}>
            <h3 id="evidence-demo-result-title" className="font-bold">ผลตรวจและสถานะก่อนเผยแพร่</h3>
            {!state.revealed ? (
              <div className={`mt-5 flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center ${panel}`}>
                <FileSearch className="mb-3 h-8 w-8 text-orange-500" aria-hidden="true" />
                <p className="font-semibold">ยังไม่ได้เปิดผลตรวจตัวอย่าง</p>
                <p className={`mt-2 text-sm leading-6 ${muted}`}>ลองพิจารณาว่าข้อความในหลักฐานรองรับข้ออ้างหรือไม่ แล้วกดดูผล</p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <dl className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-white/10'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <dt className={muted}>ค้นพบแหล่งอ้างอิง</dt><dd className="font-semibold">พบในข้อมูลจำลอง</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <dt className={muted}>การรองรับข้ออ้าง</dt><dd className={`rounded-lg border px-2.5 py-1 font-semibold ${relationColor}`}>{DEMO_RELATION_LABELS[example.verdict]}</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <dt className={muted}>ป้ายก่อนเผยแพร่</dt><dd className={`rounded-lg border px-2.5 py-1 font-mono font-semibold ${relationColor}`}>{record.publication_label}</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <dt className={muted}>การยืนยันโดยอิสระ</dt><dd className="font-semibold">ยังไม่ยืนยัน</dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <dt className={muted}>คะแนนความมั่นใจ</dt><dd className="font-mono font-semibold">N/A</dd>
                  </div>
                </dl>
                <div className={`rounded-xl border p-4 ${relationColor}`}>
                  <p className="text-sm font-bold">เหตุผลที่ไม่ยกระดับเป็น [FACT]</p>
                  <p className="mt-2 text-sm leading-6">{example.reason}</p>
                </div>
                <div className={`flex gap-3 rounded-xl border p-4 ${panel}`}>
                  <UserRound className={`mt-0.5 h-5 w-5 shrink-0 ${accent}`} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold">ยังไม่อนุมัติ · มนุษย์ตัดสินใจ</p>
                    <p className={`mt-2 text-sm leading-6 ${muted}`}>{example.nextCheck}</p>
                  </div>
                </div>
                <a download={`firekeeper-evidence-demo-${example.id}.json`} href={recordUrl} className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${panel}`}>
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" /> ดาวน์โหลด Decision Record ตัวอย่าง
                </a>
              </div>
            )}
          </article>
          </div>}
          trace={<>
            <h3 className="font-bold">Execution Trace · ตัวอย่างจำลอง</h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
              <li>แยกข้ออ้างออกจากป้ายที่โมเดลให้</li>
              <li>เทียบถ้อยคำกับหลักฐาน {example.sourceId}</li>
              <li>{state.revealed ? 'แสดงผลตัวอย่าง: ' + DEMO_RELATION_LABELS[example.verdict] : 'รอเปิดผลตรวจตัวอย่างในแท็บที่มาและหลักฐาน'}</li>
            </ol>
            <p className={`mt-3 text-sm ${muted}`}>ไม่ได้รันโมเดล · เวลาประมวลผลและคะแนนความมั่นใจ: N/A</p>
          </>}
        />

        <div className={`mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
          <p className={`max-w-2xl text-xs leading-6 ${muted}`}>ผลตรวจในเดโมจัดทำไว้ล่วงหน้าเพื่อแสดงหลักการ Citation ≠ Verification ไม่เรียก AI ไม่ค้นเว็บ และไม่ส่งข้อมูลให้ผู้ให้บริการโมเดล</p>
          <button type="button" onClick={onTry} className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold ${panel}`}>
            ลองวิเคราะห์โจทย์ของคุณ <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export function AdversarialEvidenceDemo(props: Props) {
  const [state, dispatch] = useReducer(evidenceDemoReducer, INITIAL_EVIDENCE_DEMO_STATE);
  return <AdversarialEvidenceDemoView {...props} state={state} dispatch={dispatch} />;
}
