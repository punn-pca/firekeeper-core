import { CheckCircle2, XCircle, Search } from 'lucide-react';

export const decisionActions = [
  { status: 'ACCEPTED', label: 'อนุมัติคำแนะนำ', icon: CheckCircle2, tone: 'border-emerald-500/60', light: 'text-emerald-700', dark: 'text-emerald-300' },
  { status: 'CONDITIONAL', label: 'อนุมัติแบบมีเงื่อนไข', icon: CheckCircle2, tone: 'border-amber-500/60', light: 'text-amber-800', dark: 'text-amber-300' },
  { status: 'REJECTED', label: 'ปฏิเสธ / ยกเลิก', icon: XCircle, tone: 'border-rose-500/60', light: 'text-rose-700', dark: 'text-rose-300' },
  { status: 'REQUEST_MORE_EVIDENCE', label: 'ขอข้อมูลเพิ่มเติม', icon: Search, tone: 'border-amber-500/60', light: 'text-amber-800', dark: 'text-amber-300' },
  { status: 'REVOKED', label: 'ถอนการอนุมัติ', icon: XCircle, tone: 'border-rose-500/60', light: 'text-rose-700', dark: 'text-rose-300' },
] as const;

export type DecisionStatus = (typeof decisionActions)[number]['status'];

export function HumanDecisionActions({ isLight, busy, selected, canAccept, canRevoke, onSelect }: {
  isLight: boolean;
  busy: boolean;
  selected: DecisionStatus | null;
  canAccept: boolean;
  canRevoke: boolean;
  onSelect: (status: DecisionStatus) => void;
}) {
  const renderAction = (action: (typeof decisionActions)[number]) => (
    <button key={action.status} type="button"
      disabled={busy || ((action.status === 'ACCEPTED' || action.status === 'CONDITIONAL') && !canAccept)}
      aria-pressed={selected === action.status}
      className={'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold leading-snug disabled:opacity-50 sm:gap-2 sm:py-3 '
        + action.tone + ' ' + (isLight ? action.light : action.dark) + (selected === action.status ? ' ring-2 ring-amber-500' : '')}
      onClick={() => onSelect(action.status)}>
      <action.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words text-center">{action.label}</span>
    </button>
  );

  return <>
    <div role="group" aria-label="ตัวเลือกการตัดสินใจ" className="grid grid-cols-2 gap-2">
      {decisionActions.filter((action) => action.status !== 'REVOKED').map(renderAction)}
    </div>
    {canRevoke && <div className="flex">{decisionActions.filter((action) => action.status === 'REVOKED').map(renderAction)}</div>}
  </>;
}
