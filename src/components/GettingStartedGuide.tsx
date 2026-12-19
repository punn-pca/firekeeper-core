import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  KeyRound,
  MessageSquareText,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface GettingStartedGuideProps {
  isAuthenticated: boolean;
  isGuest?: boolean;
  onOpenAuth: () => void;
  onStartGuest?: () => void;
  onOpenSettings: () => void;
  onStartAnalysis: () => void;
  onOpenPlans: () => void;
}

export const GettingStartedGuide: React.FC<GettingStartedGuideProps> = ({
  isAuthenticated,
  isGuest = false,
  onOpenAuth,
  onStartGuest,
  onOpenSettings,
  onStartAnalysis,
  onOpenPlans,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const [completed, setCompleted] = useState<number[]>([]);

  const steps = useMemo(
    () => [
      {
        title: isAuthenticated
          ? isGuest
            ? 'กำลังใช้งานโหมด Guest (อัปเกรดเป็นสมาชิกฟรีได้ทุกเมื่อ)'
            : 'บัญชีสมาชิกพร้อมใช้งานแล้ว'
          : 'เลือกวิธีเริ่มใช้งาน: โหมด Guest หรือสมัครสมาชิกฟรี',
        detail: isAuthenticated
          ? isGuest
            ? 'โหมด Guest ทดลองวิเคราะห์ได้ 5 ครั้ง/วัน (เก็บประวัติชั่วคราว 3 วัน) หากต้องการ 20 ครั้ง/วัน และเก็บประวัติตามระยะเวลาของบัญชีสมาชิก สามารถสมัครสมาชิกฟรีได้ทันที'
            : 'คุณเข้าสู่ระบบบน Cloudflare D1 แล้ว ระบบจะบันทึกประวัติการสนทนา ความจำ และ Audit Trace แยกตามบัญชีของคุณ'
          : 'ทดลองใช้งานแบบ Guest ได้ทันทีโดยไม่ต้องใช้รหัสผ่าน (5 ครั้ง/วัน) หรือสมัครสมาชิกด้วยอีเมลเพื่อรับสิทธิ์ฟรี 20 ครั้ง/วัน',
        action: isAuthenticated ? (isGuest ? 'สมัครสมาชิกฟรี' : 'พร้อมแล้ว') : 'เข้าสู่ระบบ / สมัครฟรี',
        secondaryAction: !isAuthenticated && onStartGuest ? 'ทดลอง Guest ทันที' : undefined,
        onSecondaryAction: !isAuthenticated ? onStartGuest : undefined,
        icon: KeyRound,
        onAction: isAuthenticated && !isGuest ? undefined : onOpenAuth,
      },
      {
        title: 'เลือกโมเดล AI หรือเชื่อมต่อ BYOK API Key',
        detail:
          'ระบบรองรับ DeepSeek และ Google Gemini บนเซิร์ฟเวอร์โดยตรง หรือใช้เมนูตั้งค่าโมเดลเพื่อใส่ API Key ของคุณเองเมื่อแพ็กเกจรองรับ BYOK (OpenAI, Anthropic, Groq, OpenRouter, Mistral, Perplexity, Ollama) พร้อมปุ่ม Test Connection',
        action: 'ตั้งค่าโมเดล',
        icon: Settings2,
        onAction: onOpenSettings,
      },
      {
        title: 'ส่งโจทย์วิเคราะห์พร้อมบริบทหรือไฟล์แนบ',
        detail:
          'ระบุเป้าหมาย ทางเลือก ข้อจำกัด หรือแนบไฟล์ (.txt, .md, .json, .docx และรูปภาพ) ระบบจะแยกบริบทและสืบค้นคลังเอกสารภายในของคุณบน Cloudflare D1',
        action: 'ไปหน้าวิเคราะห์',
        icon: MessageSquareText,
        onAction: onStartAnalysis,
      },
      {
        title: 'อ่าน Epistemic Tags และตรวจ Execution Trace',
        detail:
          'สังเกตป้ายกำกับสถานะความรู้ 16 ประเภท เช่น [FACT], [INFERENCE], [ASSUMPTION], [UNCERTAINTY], [DECISION_GAP] แล้วกดแท็บ Trace ใต้คำตอบเพื่อดูบันทึกการวิเคราะห์ก่อนตัดสินใจ ถ้าไม่มีเวลารายขั้น ระบบจะแสดง N/A',
        action: 'ทำเครื่องหมายว่าเข้าใจแล้ว',
        icon: ShieldCheck,
      },
      {
        title: 'ขยายสู่การทำงานร่วมกันแบบทีม (Workspaces & Approvals)',
        detail:
          'แพ็กเกจ Team ขึ้นไปรองรับการสร้าง Workspace เพิ่มผู้ทบทวน และบังคับหลัก Separation of Duties (ผู้เสนอกับผู้อนุมัติคนละคน) สำหรับการตัดสินใจสำคัญ',
        action: 'ดูสิทธิ์และแพ็กเกจ',
        icon: Users,
        onAction: onOpenPlans,
      },
    ],
    [isAuthenticated, isGuest, onOpenAuth, onStartGuest, onOpenPlans, onOpenSettings, onStartAnalysis],
  );

  const toggleComplete = (index: number) =>
    setCompleted((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    );
  const progress = Math.round((completed.length / steps.length) * 100);

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 pb-8 animate-fadeIn">
      <header
        className={`rounded-3xl border p-6 sm:p-8 fk-glass-panel ${
          isLight
            ? 'border-amber-200 bg-gradient-to-br from-white via-amber-50/60 to-slate-50'
            : 'border-amber-500/25 bg-gradient-to-br from-amber-500/12 via-[#131722] to-[#0D1017]'
        }`}
      >
        <div className="flex items-start gap-4">
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-amber-500">
            <Sparkles className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs font-bold tracking-widest text-amber-500">
              GETTING STARTED · CLOUDFLARE WORKERS + D1
            </p>
            <h1 className={`mt-2 text-2xl font-bold sm:text-3xl ${isLight ? 'text-slate-950' : 'text-white'}`}>
              เริ่มใช้งาน FIRE KEEPER ตามความสามารถจริงของระบบ
            </h1>
            <p className={`mt-2.5 max-w-2xl text-sm leading-6 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
              ทดลองได้ทันทีผ่านโหมด Guest หรือบัญชีสมาชิกฟรี ตั้งค่าโมเดล ส่งโจทย์จริง และตรวจทานหลักฐานก่อนตัดสินใจ
            </p>
          </div>
        </div>
        <div className="mt-6">
          <div className="mb-2 flex justify-between text-xs font-mono text-slate-400">
            <span>ความคืบหน้า</span>
            <span>
              {completed.length}/{steps.length} ขั้นตอน · {progress}%
            </span>
          </div>
          <div className={`h-2 overflow-hidden rounded-full ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
            <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </header>

      <div className="space-y-3">
        {steps.map((step, index) => {
          const done = completed.includes(index);
          const Icon = step.icon;
          return (
            <article
              key={step.title}
              className={`rounded-2xl border p-5 transition-all ${
                done
                  ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                  : isLight
                    ? 'border-slate-200 bg-white'
                    : 'border-white/[0.08] bg-[#12151E]'
              }`}
            >
              <div className="flex gap-4">
                <button
                  type="button"
                  aria-label={`ทำขั้นตอน ${index + 1} เสร็จแล้ว`}
                  aria-pressed={done}
                  onClick={() => toggleComplete(index)}
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold cursor-pointer ${
                    done
                      ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                      : isLight
                        ? 'border-slate-300 text-slate-700 hover:border-amber-500'
                        : 'border-slate-600 text-slate-300 hover:border-amber-400'
                  }`}
                >
                  {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Icon className="h-4 w-4 text-amber-500" />
                    <h2 className={`font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{index + 1}. {step.title}</h2>
                  </div>
                  <p className={`mt-2 text-sm leading-6 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {step.detail}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {step.onAction && (
                      <button
                        type="button"
                        onClick={() => {
                          step.onAction?.();
                          toggleComplete(index);
                        }}
                        className="fk-btn-flame inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                      >
                        {step.action}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {step.secondaryAction && step.onSecondaryAction && (
                      <button
                        type="button"
                        onClick={() => {
                          step.onSecondaryAction?.();
                          toggleComplete(index);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                          isLight
                            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                        {step.secondaryAction}
                      </button>
                    )}
                    {!step.onAction && (
                      <button
                        type="button"
                        onClick={() => toggleComplete(index)}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                          isLight
                            ? 'border-slate-300 text-slate-700 hover:border-emerald-500'
                            : 'border-slate-600 text-slate-200 hover:border-emerald-400'
                        }`}
                      >
                        {done ? 'ยกเลิกสถานะ' : step.action}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <p
        className={`rounded-2xl border p-4 text-sm leading-6 ${
          isLight
            ? 'border-sky-200 bg-sky-50 text-sky-900'
            : 'border-sky-500/25 bg-sky-500/[0.06] text-sky-200'
        }`}
      >
        FIRE KEEPER ช่วยจัดระเบียบหลักฐาน สมมติฐาน และความไม่แน่นอนเพื่อประกอบการพิจารณา แต่การตัดสินใจขั้นสุดท้ายยังเป็นของมนุษย์เสมอ
      </p>
    </section>
  );
};
