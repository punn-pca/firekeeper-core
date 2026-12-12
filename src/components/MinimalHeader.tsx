import React from 'react';
import {
  BarChart3,
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Database,
  FileCheck2,
  FileText,
  Flame,
  History,
  Home as HomeIcon,
  Library,
  MessageSquare,
  Moon,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { useConversation } from '../context/การสนทนาContext';
import { useTheme } from '../context/ThemeContext';

interface MinimalHeaderProps {
  onOpenDrawer: () => void;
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

interface PrimaryNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  featured?: boolean;
  badge?: string;
}

export const MinimalHeader: React.FC<MinimalHeaderProps> = ({
  onOpenAuth,
  onStartGuest,
  isAuthenticated,
  isGuest = false,
  isAdmin = false,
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
  const navScrollRef = React.useRef<HTMLElement | null>(null);

  const surface = isLight
    ? 'bg-white/92 border-slate-200/90 text-slate-900 shadow-[0_2px_16px_rgba(15,23,42,0.05)]'
    : 'bg-[#0A0C10]/90 border-white/[0.08] text-white shadow-[0_6px_28px_rgba(0,0,0,0.42)]';

  const iconBtn = isLight
    ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 border-slate-200/70'
    : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border-white/[0.08]';

  const userShortLabel = userEmail ? userEmail.split('@')[0].slice(0, 14) : 'บัญชีผู้ใช้';

  const navItems: PrimaryNavItem[] = [
    { id: 'home', label: 'หน้าแรก', icon: HomeIcon },
    { id: 'chat', label: 'วิเคราะห์ PCA', icon: MessageSquare },
    { id: 'publication', label: 'ตำราแนวคิด (23 บท)', icon: BookOpen, featured: true, badge: 'TREATISE' },
    { id: 'punn-pca', label: 'สถาปัตยกรรม PCA', icon: Brain, featured: true },
    { id: 'whitepaper', label: 'Whitepaper', icon: FileCheck2, featured: true },
    { id: 'about', label: 'ปรัชญา & มนุษย์', icon: UserCheck, featured: true },
    { id: 'resources', label: 'คลังหลักฐาน', icon: FileText },
    { id: 'memory', label: 'ความจำบริบท', icon: Database },
    { id: 'docs', label: 'สารบัญเอกสาร', icon: Library },
    { id: 'plans', label: 'แพ็กเกจ', icon: CreditCard },
    { id: 'privacy-terms', label: 'ความเชื่อมั่น', icon: ShieldCheck },
    ...(isAdmin ? [{ id: 'admin', label: 'ผู้ดูแลระบบ', icon: BarChart3 }] : []),
  ];

  return (
    <header className={`sticky top-0 z-40 w-full border-b backdrop-blur-2xl transition-colors ${surface}`}>
      <div className="w-full max-w-[1640px] mx-auto px-3 sm:px-6 lg:px-8">
        {/* Top Row: Brand Identity, Quick Utilities & Auth/Guest Status */}
        <div className="h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => (onNavigateTab ? onNavigateTab('landing') : onNavigateLanding?.())}
              aria-label="หน้าแนะนำ FIRE KEEPER"
              className="group flex min-w-0 items-center gap-2.5 shrink-0 select-none cursor-pointer focus:outline-none"
            >
              <span className="relative h-9 w-9 rounded-xl bg-gradient-to-br from-amber-400/25 via-orange-500/15 to-amber-600/5 border border-amber-500/35 flex items-center justify-center transition-all group-hover:scale-105 group-hover:border-amber-400/70 shadow-[0_0_18px_rgba(255,122,0,0.2)]">
                <Flame className="w-[18px] h-[18px] text-amber-500" />
              </span>
              <div className="flex flex-col items-start leading-none">
                <span className="font-sans font-bold tracking-[0.12em] text-[13px] sm:text-[14px]">
                  FIRE KEEPER
                </span>
                <span className={`text-[9px] font-mono tracking-[0.14em] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  PUNN COGNITIVE ARCHITECTURE
                </span>
              </div>
            </button>

            {planLabel && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-semibold whitespace-nowrap ${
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

          {/* Right Controls: Chat History, Model Settings, Theme, Share & Auth */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openDrawer('history')}
              title="ประวัติการสนทนา"
              className={`h-9 px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${iconBtn}`}
            >
              <History className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden md:inline">ประวัติแชท</span>
            </button>

            {handleOpenSettings && (
              <button
                type="button"
                onClick={handleOpenSettings}
                title="ตั้งค่าโมเดล AI & BYOK API Key"
                className={`h-9 px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer ${iconBtn}`}
              >
                <Sliders className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden md:inline">ตั้งค่าโมเดล</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? 'สลับเป็นโหมดมืด' : 'สลับเป็นโหมดสว่าง'}
              title={isLight ? 'โหมดมืด (Dark Mode)' : 'โหมดสว่าง (Light Mode)'}
              className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${iconBtn}`}
            >
              {isLight ? <Moon className="w-4 h-4 text-slate-700" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>

            {handleOpenShare && (
              <button
                type="button"
                onClick={handleOpenShare}
                aria-label="แชร์ผลการวิเคราะห์"
                title="แชร์ผลการวิเคราะห์"
                className={`hidden sm:flex h-9 w-9 rounded-xl border items-center justify-center transition-all cursor-pointer ${iconBtn}`}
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
                    className={`h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      isLight
                        ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Guest</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="fk-btn-flame h-9 px-3 sm:px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>เข้าสู่ระบบ</span>
                </button>
              </div>
            ) : isGuest ? (
              <button
                type="button"
                onClick={onOpenAuth}
                title="กำลังใช้งานโหมด Guest — คลิกเพื่อสมัครสมาชิกฟรี (20 ครั้ง/วัน)"
                className={`h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isLight
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-amber-500/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Guest</span>
                <span className="hidden sm:inline text-[10px] opacity-85">· สมัครฟรี</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                aria-label={`บัญชี ${userEmail || 'ผู้ใช้'}`}
                title={userEmail || 'บัญชีผู้ใช้'}
                className={`h-9 pl-2 pr-2.5 sm:pr-3 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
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

        {/* Bottom Row: Always-Visible Open Navigation Bar (Zero Hidden Menus; Conceptual Docs Featured!) */}
        {onNavigateTab && (
          <div className="relative w-full min-w-0 border-t border-transparent">
            <button
              type="button"
              aria-label="เลื่อนเมนูไปทางซ้าย"
              onClick={() => navScrollRef.current?.scrollBy({ left: -320, behavior: 'smooth' })}
              className={`absolute left-0 top-1/2 z-10 -translate-y-1/2 h-8 w-7 flex items-center justify-center rounded-r-lg border shadow-sm ${isLight ? 'bg-white/95 border-slate-200 text-slate-700' : 'bg-slate-950/95 border-white/10 text-slate-200'}`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <nav
            ref={navScrollRef}
            aria-label="เมนูหลักและเอกสารแนวคิด FIRE KEEPER"
            className={`flex w-full min-w-0 max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain no-scrollbar py-2 px-8 border-t ${
              isLight ? 'border-slate-200/75' : 'border-white/[0.06]'
            }`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              let pillStyle = '';
              if (isActive) {
                pillStyle = isLight
                  ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold shadow-[0_4px_14px_rgba(245,158,11,0.28)]'
                  : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 border-amber-400 font-bold shadow-[0_4px_16px_rgba(255,122,0,0.32)]';
              } else if (item.featured) {
                pillStyle = isLight
                  ? 'bg-amber-50/90 hover:bg-amber-100 text-amber-950 border-amber-300/80 font-semibold'
                  : 'bg-amber-500/[0.09] hover:bg-amber-500/[0.18] text-amber-200 border-amber-500/30 font-semibold';
              } else {
                pillStyle = isLight
                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80 font-medium'
                  : 'bg-white/[0.03] hover:bg-white/[0.08] text-slate-300 border-white/[0.07] font-medium';
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`shrink-0 h-8 px-3 rounded-xl border text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${pillStyle}`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-slate-950' : item.featured ? 'text-amber-500' : 'opacity-80'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.badge && !isActive && (
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold tracking-wider ${
                        isLight
                          ? 'bg-amber-200/80 text-amber-950'
                          : 'bg-amber-500/25 text-amber-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            </nav>
            <button
              type="button"
              aria-label="เลื่อนเมนูไปทางขวา"
              onClick={() => navScrollRef.current?.scrollBy({ left: 320, behavior: 'smooth' })}
              className={`absolute right-0 top-1/2 z-10 -translate-y-1/2 h-8 w-7 flex items-center justify-center rounded-l-lg border shadow-sm ${isLight ? 'bg-white/95 border-slate-200 text-slate-700' : 'bg-slate-950/95 border-white/10 text-slate-200'}`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
