import { useState, useId, type ReactNode } from 'react';
import { Activity, CheckCircle2, Flame, Link2, ShieldCheck } from 'lucide-react';
import { getTaxonomyMeta } from '../utils/taxonomyTokens';

const panes = [
  { id: 'answer', label: 'คำตอบ', icon: Flame },
  { id: 'evidence', label: 'ที่มาและหลักฐาน', icon: Link2 },
  { id: 'trace', label: 'Trace', icon: Activity },
] as const;

const decisions = ['อนุมัติคำแนะนำ', 'อนุมัติแบบมีเงื่อนไข', 'ปฏิเสธ / ยกเลิก', 'ขอข้อมูลเพิ่มเติม'] as const;
type Decision = typeof decisions[number];

export function DemoTag({ code }: { code: string }) {
  const meta = getTaxonomyMeta(code);
  return <span className={`taxonomy-badge taxonomy-badge-${code.toLowerCase().replace(/_/g, '-')}`}>{meta?.label || `[${code}]`}</span>;
}

export function DemoDecisionGate({ muted, status = 'รอการตัดสินใจ', guestMode = false }: { muted: string; status?: string; guestMode?: boolean }) {
  const titleId = useId();
  const [decision, setDecision] = useState<Decision | null>(null);
  const decisionHint = decision === 'อนุมัติแบบมีเงื่อนไข'
    ? 'ในแชทจริง ให้ระบุเงื่อนไขก่อนนำคำแนะนำไปใช้'
    : decision === 'ขอข้อมูลเพิ่มเติม'
      ? 'ในแชทจริง ให้ระบุข้อมูลหรือหลักฐานที่ต้องการเพิ่ม'
      : decision === 'ปฏิเสธ / ยกเลิก'
        ? 'ในแชทจริง ให้ระบุเหตุผลที่ปฏิเสธ'
        : 'ในแชทจริง ให้เลือกข้อความจากคำตอบแล้วกดยืนยันการตัดสินใจ';

  return (
          <section className="mt-4 rounded-xl border border-amber-500/30 p-3" aria-labelledby={titleId}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={titleId} className="inline-flex items-center gap-2 font-bold"><ShieldCheck className="h-4 w-4 text-amber-500" aria-hidden="true" />Human Decision Gate</h3>
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-xs font-medium">{status}</span>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {decisions.map(action => (
                <button key={action} type="button" aria-pressed={decision === action} disabled={guestMode && (action === decisions[0] || action === decisions[1])} onClick={() => setDecision(action)}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border px-2.5 text-left text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${decision === action ? 'border-amber-500 bg-amber-500/15' : 'border-current/15 hover:bg-current/5'}`}>
                  {action === 'อนุมัติคำแนะนำ' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />}{action}
                </button>
              ))}
            </div>
            <div className={`mt-2 text-xs leading-relaxed ${muted}`} aria-live="polite">
              {decision ? <><strong>ลองเลือก: {decision}</strong><br />{decisionHint} แต่เดโมนี้ไม่บันทึกการอนุมัติจริง</> : 'ทดลองกดได้ ไม่ใช่การอนุมัติจริง'}
              {guestMode && <p className="mt-1">Guest ขอข้อมูลเพิ่มหรือปฏิเสธได้ หากต้องการอนุมัติในแชทจริงต้องเข้าสู่ระบบสมาชิก</p>}
            </div>
          </section>
  );
}

type Pane = typeof panes[number]['id'];

export function DemoChatCard({ prefix, caption, muted, answer, evidence, trace }: {
  prefix: string; caption: string; muted: string;
  answer: (showEvidence: () => void) => ReactNode; evidence: ReactNode; trace: ReactNode;
}) {
  const [view, setView] = useState<Pane>('answer');
  return (
    <div className="mt-5 min-w-0 overflow-hidden rounded-2xl border border-current/15 bg-current/[.025]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-current/10 px-3 py-2.5 sm:px-4">
          <div className="inline-flex items-center gap-2 text-sm font-bold">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/25 bg-amber-500/10"><Flame className="h-4 w-4 text-amber-500" aria-hidden="true" /></span>
            FIRE KEEPER
          </div>
          <span className={`text-xs ${muted}`}>{caption}</span>
        </div>

        <div className="grid grid-cols-3 gap-1 border-b border-current/10 p-2" role="group" aria-label="มุมมองผลวิเคราะห์ตัวอย่าง">
          {panes.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={view === id} aria-controls={`${prefix}-${id}`}
              onClick={() => setView(id)} className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-1 text-xs font-semibold sm:text-sm ${view === id ? 'border-orange-500/45 bg-orange-500/15' : 'border-transparent hover:bg-current/5'}`}>
              <Icon className="hidden h-4 w-4 shrink-0 text-orange-500 sm:block" aria-hidden="true" />{label}
            </button>
          ))}
        </div>

      <div id={prefix + '-answer'} hidden={view !== 'answer'} className="p-3 sm:p-4">{answer(() => setView('evidence'))}</div>
      <div id={prefix + '-evidence'} hidden={view !== 'evidence'} className="p-3 sm:p-4">{evidence}</div>
      <div id={prefix + '-trace'} hidden={view !== 'trace'} className="p-3 sm:p-4">{trace}</div>
    </div>
  );
}
