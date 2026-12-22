import type { ReactNode } from 'react';
import { ArrowUpRight, Ellipsis, Flame, MessageSquare, Plus } from 'lucide-react';

const startingPoints = [
  ['เทียบทางเลือก', 'ช่วยเทียบทางเลือกที่มี พร้อมข้อดี ข้อเสีย ความเสี่ยง และข้อมูลที่ยังต้องหาเพิ่ม'],
  ['ตรวจหลักฐาน', 'ช่วยแยกว่าข้ออ้างไหนมีหลักฐานรองรับ อะไรยังตรวจไม่ได้ และควรตรวจจากแหล่งไหน'],
  ['เตรียมเรื่องตัดสินใจ', 'ช่วยจัดทำสรุปสำหรับผู้ตัดสินใจ โดยแยกข้อเท็จจริง สมมติฐาน ทางเลือก และข้อเสนอ'],
] as const;

export function CleanChatIntro({ onExample }: { onExample: (prompt: string) => void }) {
  return (
    <section aria-labelledby="clean-chat-intro" className="mx-auto max-w-2xl px-1 pb-5 pt-10 text-center sm:pb-8 sm:pt-16">
      <span data-chat-brand="firekeeper" role="img" aria-label="โลโก้ FIRE KEEPER"
      className="relative isolate mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-amber-500/35 bg-amber-500/10 text-amber-500 shadow-[0_0_28px_rgba(245,158,11,.18)] sm:h-24 sm:w-24">
        <Flame className="h-11 w-11 fill-amber-500/20 stroke-[1.8] sm:h-14 sm:w-14" aria-hidden="true" />
      </span>
      <h1 id="clean-chat-intro" className="mt-4 text-2xl font-semibold sm:text-3xl">วันนี้อยากวิเคราะห์เรื่องอะไร?</h1>
      <p className="mt-2 text-sm leading-relaxed opacity-75">พิมพ์คำถามหรือแนบไฟล์เพื่อเริ่ม หรือเลือกตัวอย่างมาแก้ก่อนส่ง</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2" aria-label="ตัวอย่างโจทย์">
        {startingPoints.map(([label, prompt]) => (
          <button key={label} type="button" onClick={() => onExample(prompt)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-current/15 px-3 text-sm font-medium hover:bg-current/5">
            {label}<ArrowUpRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  );
}

export function CleanChatSessionBar({
  title, onNew, children, isLight,
}: { title?: string | null; onNew: () => void; children?: ReactNode; isLight: boolean }) {
  return (
    <div className="fk-clean-session flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-current/10 px-3 py-1 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <MessageSquare className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
        <span className="min-w-0 truncate text-sm font-medium" title={title || undefined}>{title || 'การสนทนา'}</span>
      </div>
      <button type="button" onClick={() => onNew()} aria-label="แชทใหม่"
        className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${isLight ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' : 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'}`}>
        <Plus className="h-4 w-4" aria-hidden="true" />แชทใหม่
      </button>
      {children && (
        <details className="relative shrink-0">
          <summary aria-label="ตัวเลือกแชท" className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-current/15 hover:bg-current/5">
            <Ellipsis className="h-5 w-5" aria-hidden="true" />
          </summary>
          <div className={`absolute right-0 top-full z-20 mt-1 grid w-48 gap-1 rounded-xl border p-1.5 shadow-lg ${isLight ? 'border-slate-200 bg-white' : 'border-slate-700 bg-[#151820]'}`}>
            {children}
          </div>
        </details>
      )}
    </div>
  );
}

export function PendingChatQuestion({ text }: { text: string }) {
  return (
    <div aria-label="คำถามที่ส่งแล้ว" className="my-4 ml-auto max-w-[85%] rounded-2xl border border-current/15 bg-current/5 px-4 py-3 text-sm">
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    </div>
  );
}
