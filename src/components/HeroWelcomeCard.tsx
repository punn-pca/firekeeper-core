import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import React, { useState, useEffect } from 'react';
import { Flame, ChevronUp, ChevronDown, ShieldCheck, Layers, UserCheck, Sparkles, LogIn } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface HeroWelcomeCardProps {
  hasTurns?: boolean;
  isAuthenticated?: boolean;
  isGuest?: boolean;
  onStartGuest?: () => void;
  onOpenAuth?: () => void;
}

export const HeroWelcomeCard: React.FC<HeroWelcomeCardProps> = React.memo(
  ({ hasTurns = false, isAuthenticated = false, isGuest = false, onStartGuest, onOpenAuth }) => {
    const { theme } = useTheme();
    const isLight = theme === 'light';
    const [isCollapsed, setIsCollapsed] = useState<boolean>(hasTurns);

    useEffect(() => {
      if (hasTurns) setIsCollapsed(true);
    }, [hasTurns]);

    if (isCollapsed) {
      return (
        <div
          className={`relative overflow-hidden rounded-2xl border px-3.5 sm:px-5 py-3 flex items-center justify-between text-left transition-all ${
            isLight
              ? 'bg-white/90 border-slate-200/90 shadow-xs'
              : 'bg-[#12151C]/90 border-white/[0.08]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-amber-500" />
            </div>
            <div className="min-w-0 flex flex-wrap items-center gap-x-2">
              <span className={`font-bold text-xs sm:text-sm tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>
                FIRE KEEPER
              </span>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                AI ช่วยจัดโครงสร้างหลักฐานและความไม่แน่นอน · มนุษย์เป็นผู้ตัดสินใจ
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-mono flex items-center gap-1 transition-colors cursor-pointer shrink-0 ml-2 ${
              isLight
                ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border-white/10'
            }`}
            title="แสดงรายละเอียด"
          >
            <span>แสดง</span>
            <ChevronDown className="w-3 h-3 text-amber-500" />
          </button>
        </div>
      );
    }

    const pillars = [
      {
        icon: ShieldCheck,
        title: 'แยกข้อเท็จจริงและที่มา',
        desc: 'กำกับข้อความด้วย Epistemic Taxonomy แยกสิ่งที่ยืนยันแล้วออกจากข้ออนุมาน',
        tone: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      },
      {
        icon: Layers,
        title: 'สำรวจสมมติฐานและความเสี่ยง',
        desc: 'ชี้ทางเลือก เงื่อนไข ข้อจำกัด และช่องว่างของข้อมูลที่ต้องตรวจเพิ่ม',
        tone: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
      },
      {
        icon: UserCheck,
        title: 'มนุษย์คงอำนาจตัดสินใจ',
        desc: 'บันทึก SHA-256 Audit Trace ลง Cloudflare D1 เพื่อตรวจสอบย้อนหลังได้',
        tone: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      },
    ];

    return (
      <div
        className={`relative overflow-hidden rounded-3xl border p-5 sm:p-7 text-left transition-all ${
          isLight
            ? 'bg-gradient-to-br from-white via-orange-50/40 to-slate-50 border-slate-200/90 shadow-sm'
            : 'bg-[radial-gradient(ellipse_at_top_left,rgba(255,122,0,0.12),transparent_55%),linear-gradient(145deg,#13161F_0%,#0E1017_100%)] border-white/[0.08]'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsCollapsed(true)}
          className={`absolute top-4 right-4 px-2.5 py-1 rounded-lg border text-[10px] font-mono flex items-center gap-1 transition-colors cursor-pointer z-20 ${
            isLight
              ? 'bg-white/80 hover:bg-slate-100 text-slate-500 border-slate-200'
              : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 border-white/10'
          }`}
          title="ย่อการ์ดต้อนรับ"
        >
          <span>ย่อ</span>
          <ChevronUp className="w-3 h-3 text-amber-500" />
        </button>

        <div className="max-w-4xl mx-auto space-y-5">
          <div className="flex items-start gap-3.5 pr-14">
            <div className="w-11 h-11 rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-orange-600/10 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(255,122,0,0.2)]">
              <Flame className="w-5 h-5 text-amber-500" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-mono font-bold tracking-[0.1em] text-amber-500">
                <span>{FIREKEEPER_ARCHITECTURE_NAME}</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span>CLOUDFLARE WORKERS + D1</span>
              </div>
              <h1 className={`text-lg sm:text-xl font-bold tracking-tight mt-0.5 ${isLight ? 'text-slate-950' : 'text-white'}`}>
                พื้นที่วิเคราะห์และกำกับการตัดสินใจด้วยหลักฐาน
              </h1>
              <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                พิมพ์โจทย์ แนบเอกสาร (.txt, .md, .json, .docx หรือรูปภาพ) หรือเปิดค้นเว็บ เพื่อให้ระบบแยกข้อเท็จจริง สมมติฐาน ความเสี่ยง และสิ่งที่ต้องตรวจเพิ่ม
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {pillars.map(({ icon: Icon, title, desc, tone }) => (
              <div
                key={title}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isLight ? 'bg-white/90 border-slate-200/80' : 'bg-white/[0.025] border-white/[0.07]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${tone}`}>
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <h2 className={`text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{title}</h2>
                </div>
                <p className={`text-[11px] leading-relaxed mt-2 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  {desc}
                </p>
              </div>
            ))}
          </div>

          {!isAuthenticated && (onStartGuest || onOpenAuth) && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                isLight ? 'bg-amber-50/90 border-amber-200' : 'bg-amber-500/[0.07] border-amber-500/25'
              }`}
            >
              <div className="text-xs">
                <span className={`font-bold ${isLight ? 'text-amber-950' : 'text-amber-300'}`}>
                  เริ่มต้นใช้งานได้ทันที:
                </span>{' '}
                <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                  ทดลองโหมด Guest ฟรี 5 ครั้ง/วัน หรือสมัครสมาชิกฟรีเพื่อรับ 20 ครั้ง/วัน
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onStartGuest && (
                  <button
                    type="button"
                    onClick={onStartGuest}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      isLight
                        ? 'border-amber-300 bg-white hover:bg-amber-100 text-amber-900'
                        : 'border-amber-500/35 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>ทดลอง Guest</span>
                  </button>
                )}
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="fk-btn-flame px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>เข้าสู่ระบบ / สมัครฟรี</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {isAuthenticated && isGuest && onOpenAuth && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
                isLight ? 'bg-amber-50/80 border-amber-200 text-amber-900' : 'bg-amber-500/[0.07] border-amber-500/25 text-amber-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>กำลังใช้งานโหมด <strong>Guest Trial</strong> (5 ครั้ง/วัน · เก็บประวัติชั่วคราว 3 วัน)</span>
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className="font-bold text-amber-500 hover:underline cursor-pointer"
              >
                สมัครสมาชิกฟรีเพื่อบันทึกถาวร →
              </button>
            </div>
          )}
        </div>
      </div>
    );
  },
);
