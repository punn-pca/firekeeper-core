import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import React from 'react';
import { Flame, History, Menu, MessageSquare, Moon, Share2, Sliders, Sparkles, Sun, User, UserCheck } from 'lucide-react';
import { useConversation } from '../context/การสนทนาContext';
import { useTheme } from '../context/ThemeContext';

interface MinimalHeaderProps {
  onOpenDrawer: () => void;
  navigationOpen?: boolean;
  onOpenAuth: () => void;
  onStartGuest?: () => void;
  isAuthenticated: boolean;
  isGuest?: boolean;
  isAdmin?: boolean;
  activeTab?: string;
  onNavigateTab?: (tab: string) => void;
  onOpenSettings?: () => void;
  onOpenตั้งค่า?: () => void;
  onOpenShare?: () => void;
  onOpenแชร์?: () => void;
  userEmail?: string | null;
  onNavigateLanding?: () => void;
  planLabel?: string;
}

export const MinimalHeader: React.FC<MinimalHeaderProps> = ({
  onOpenDrawer,
  navigationOpen = false,
  onOpenAuth,
  onStartGuest,
  isAuthenticated,
  isGuest = false,
  activeTab = 'home',
  onNavigateTab,
  onOpenSettings,
  onOpenตั้งค่า,
  onOpenShare,
  onOpenแชร์,
  userEmail,
  onNavigateLanding,
  planLabel,
}) => {
  const handleOpenShare = onOpenแชร์ || onOpenShare;
  const handleOpenSettings = onOpenตั้งค่า || onOpenSettings;
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const { openDrawer } = useConversation();

  const surface = isLight
    ? 'bg-white/92 border-slate-200/90 text-slate-900 shadow-[0_2px_16px_rgba(15,23,42,0.05)]'
    : 'bg-[#0A0C10]/90 border-white/[0.08] text-white shadow-[0_6px_28px_rgba(0,0,0,0.42)]';

  const iconBtn = isLight
    ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 border-slate-200/70'
    : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border-white/[0.08]';

  const compactSignedOut = !isAuthenticated && !!onStartGuest;
  const showPublicHomeLabel = ['home', 'plans', 'docs', 'about'].includes(activeTab ?? '');
  const userShortLabel = userEmail ? userEmail.split('@')[0].slice(0, 14) : 'บัญชีผู้ใช้';

  const quickButton = 'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-transparent px-1.5 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 sm:px-3 sm:text-sm';
  const quietButton = isLight
    ? 'text-slate-700 hover:bg-slate-200/80'
    : 'text-slate-200 hover:bg-white/10';
  const quickActive = isLight
    ? 'border-amber-400 bg-amber-100 text-amber-950 shadow-sm'
    : 'border-amber-400/45 bg-amber-400/20 text-amber-100 shadow-sm';
  const workGroup = isLight ? 'border-amber-200/85 bg-amber-50/70' : 'border-amber-500/20 bg-amber-500/[0.08]';
  const utilityGroup = isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.04]';

  return (
    <header className={`sticky top-0 z-40 w-full border-b backdrop-blur-2xl transition-colors ${surface}`}>
      <div className="w-full max-w-[1640px] mx-auto px-3 sm:px-6 lg:px-8">
        {/* Top Row: Brand Identity, Quick Utilities & Auth/Guest Status */}
        <div className="h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <a
              href="/"
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                if (!onNavigateTab && !onNavigateLanding) return;
                // Let the URL change natively from legacy /#... aliases so the hash is cleared.
                if (typeof window !== 'undefined' && window.location.pathname === '/' && window.location.hash) return;
                event.preventDefault();
                if (onNavigateTab) onNavigateTab('landing');
                else onNavigateLanding?.();
              }}
              aria-label={showPublicHomeLabel ? 'หน้าแรก FIRE KEEPER' : 'หน้าแนะนำ FIRE KEEPER'}
              className={`group flex min-w-0 min-h-11 items-center gap-2 select-none cursor-pointer shrink md:shrink-0 ${compactSignedOut ? 'max-[359px]:gap-1' : ''}`}
            >
              <span className="relative h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-amber-400/25 via-orange-500/15 to-amber-600/5 border border-amber-500/35 flex items-center justify-center transition-all group-hover:scale-105 group-hover:border-amber-400/70 shadow-[0_0_18px_rgba(255,122,0,0.2)]">
                <Flame className="w-[18px] h-[18px] text-amber-500" />
              </span>
              <div className="flex min-w-0 flex-col items-start leading-none">
                <span data-firekeeper-wordmark className={`font-sans font-bold text-start max-md:text-[clamp(1rem,4.6vw,1.375rem)] max-[359px]:text-[14px]! max-md:font-black max-md:[overflow-wrap:anywhere] max-md:leading-[1.02] md:text-[14px] md:tracking-[0.12em] md:whitespace-nowrap ${isLight ? 'max-md:text-[#b54b00]' : 'max-md:text-[#ffb15c]'}`}>
                  FIRE KEEPER
                </span>
                {showPublicHomeLabel && (
                  <span className={`mt-0.5 text-[10px] font-semibold leading-tight ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>หน้าแรก</span>
                )}
                {!showPublicHomeLabel && (
                  <span className={`hidden lg:inline text-[9px] font-mono tracking-[0.14em] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {FIREKEEPER_ARCHITECTURE_NAME}
                  </span>
                )}
              </div>
            </a>

            {planLabel && (
              <span
                className={`hidden sm:inline-flex shrink-0 items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-semibold whitespace-nowrap ${
                  isGuest
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                    : isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                      : 'bg-white/[0.05] border-white/[0.08] text-slate-300'
                }`}
              >
                {planLabel}
              </span>
            )}
          </div>

          {/* Account controls stay separate from the four common workspace actions. */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? 'สลับเป็นโหมดมืด' : 'สลับเป็นโหมดสว่าง'}
              title={isLight ? 'โหมดมืด (Dark Mode)' : 'โหมดสว่าง (Light Mode)'}
              className={`h-11 w-11 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${iconBtn}`}
            >
              {isLight ? <Moon className="w-4 h-4 text-slate-700" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>

            {handleOpenShare && (
              <button
                type="button"
                onClick={handleOpenShare}
                aria-label="แชร์ผลการวิเคราะห์"
                title="แชร์ผลการวิเคราะห์"
                className={`flex h-11 w-11 rounded-xl border items-center justify-center transition-all cursor-pointer ${iconBtn}`}
              >
                <Share2 className="w-4 h-4" />
              </button>
            )}

            {!isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                {onStartGuest && (
                  <button
                    type="button"
                    onClick={onStartGuest}
                    title="ทดลองใช้งานทันทีโดยไม่ต้องสมัครสมาชิก (5 ครั้ง/วัน)"
                    aria-label="ผู้เยี่ยมชม"
                    className={`min-h-11 px-2 sm:px-3 max-[479px]:w-11 max-[479px]:justify-center rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      isLight
                        ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span className="hidden min-[480px]:inline">ผู้เยี่ยมชม</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenAuth}
                  aria-label="เข้าสู่ระบบ"
                  title="เข้าสู่ระบบ"
                  className={`fk-btn-flame min-h-11 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer max-[479px]:w-11 max-[479px]:justify-center`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="hidden min-[480px]:inline">เข้าสู่ระบบ</span>
                </button>
              </div>
            ) : isGuest ? (
              <button
                type="button"
                onClick={onOpenAuth}
                title="กำลังใช้งานโหมด Guest — คลิกเพื่อสมัครสมาชิกฟรี (20 ครั้ง/วัน)"
                className={`min-h-11 px-2 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isLight
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-amber-500/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>ผู้เยี่ยมชม</span>
                <span className="hidden sm:inline text-[10px] opacity-85">· สมัครฟรี</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                aria-label={`บัญชี ${userEmail || 'ผู้ใช้'}`}
                title={userEmail || 'บัญชีผู้ใช้'}
                className={`min-h-11 pl-2 pr-2.5 sm:pr-3 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
                  isLight
                    ? 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                    : 'border-white/10 bg-white/[0.05] hover:bg-white/[0.09] text-slate-200'
                }`}
              >
                <span className="h-6 w-6 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-3.5 h-3.5" />
                </span>
                <span className="hidden sm:inline max-w-[110px] truncate">{userShortLabel}</span>
              </button>
            )}
          </div>
        </div>

        {/* Four labeled shortcuts, no horizontal scrolling. Secondary destinations live in the drawer. */}
        {onNavigateTab && (
          <nav aria-label="เมนูหลัก FIRE KEEPER" className="mx-auto grid w-full max-w-[52rem] grid-cols-4 gap-2 pb-2 sm:gap-3">
            <div role="group" aria-label="การสนทนา" className={`col-span-2 grid grid-cols-2 gap-0.5 rounded-xl border p-0.5 sm:gap-1 sm:p-1 ${workGroup}`}>
              <button type="button" onClick={() => onNavigateTab('chat')} aria-current={activeTab === 'chat' ? 'page' : undefined}
                className={`${quickButton} ${activeTab === 'chat' ? quickActive : quietButton}`}>
                <MessageSquare className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" /><span>แชท</span>
              </button>
              <button type="button" onClick={() => openDrawer('history')} aria-label="ประวัติแชท" className={`${quickButton} ${quietButton}`}>
                <History className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" /><span>ประวัติ</span>
              </button>
            </div>
            <div role="group" aria-label="เครื่องมือและเมนู" className={`col-span-2 grid grid-cols-2 gap-0.5 rounded-xl border p-0.5 sm:gap-1 sm:p-1 ${utilityGroup}`}>
              {handleOpenSettings && (
                <button type="button" onClick={handleOpenSettings} aria-label="ตั้งค่าโมเดล" className={`${quickButton} ${quietButton}`}>
                  <Sliders className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" /><span>ตั้งค่า</span>
                </button>
              )}
              <button type="button" onClick={onOpenDrawer} aria-haspopup="dialog" aria-expanded={navigationOpen}
                aria-controls={navigationOpen ? 'firekeeper-navigation' : undefined} aria-label="เมนูทั้งหมด"
                className={`${quickButton} ${navigationOpen ? quickActive : quietButton} ${handleOpenSettings ? '' : 'col-span-2'}`}>
                <Menu className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" /><span>เมนู</span>
              </button>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
};
