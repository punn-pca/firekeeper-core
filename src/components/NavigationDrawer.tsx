import React, { useMemo } from 'react';
import {
  X,
  MessageSquare,
  Brain,
  Database,
  BookOpen,
  FileText,
  BarChart3,
  Flame,
  Sparkles,
  UserCheck,
  ExternalLink,
  ShieldCheck,
  Sliders,
  Smartphone,
  CreditCard,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface NavigationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isAdmin: boolean;
  onOpenSettings?: () => void;
  onOpenตั้งค่า?: () => void;
}

export const NavigationDrawer: React.FC<NavigationDrawerProps> = ({
  isOpen,
  onClose,
  activeTab,
  setActiveTab,
  isAdmin,
  onOpenSettings,
  onOpenตั้งค่า,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const handleOpenSettings = onOpenตั้งค่า || onOpenSettings;

  // Every item is always visible — zero collapsed/hidden sections, with Conceptual Documents showcased prominently.
  const menuItems = useMemo(
    () => [
      { section: 'เอกสารแนวคิดและรากฐานทฤษฎี (Featured)' },
      { id: 'publication', label: 'ตำรา Firekeeper Theory (23 บท)', icon: BookOpen, badge: '23 CHAPTERS', featured: true },
      { id: 'punn-pca', label: 'ข้อกำหนดสถาปัตยกรรม PUNN PCA', icon: Brain, badge: 'SPEC', featured: true },
      { id: 'whitepaper', label: 'FIRE KEEPER Whitepaper', icon: FileText, badge: 'WHITEPAPER', featured: true },
      { id: 'about', label: 'ปรัชญาและอำนาจตัดสินใจของมนุษย์', icon: UserCheck, badge: 'PHILOSOPHY', featured: true },
      { id: 'docs', label: 'สารบัญเอกสารทั้งหมด', icon: FileText },
      { id: 'guide', label: 'คู่มือเริ่มต้นใช้งาน', icon: BookOpen, badge: 'START' },

      { section: 'พื้นที่ทำงานหลัก (Workspace)' },
      { id: 'home', label: 'ภาพรวม (Home)', icon: Flame },
      { id: 'chat', label: 'วิเคราะห์ด้วย PCA (Chat)', icon: MessageSquare },
      { id: 'resources', label: 'คลังเอกสารหลักฐาน', icon: FileText, badge: 'EVIDENCE' },
      { id: 'memory', label: 'ความจำและบริบท', icon: Database },
      { id: 'ai-passport', label: 'AI Passport Companion', icon: Sparkles },

      { section: 'บัญชี ความปลอดภัย และการตั้งค่า' },
      { id: 'plans', label: 'แพ็กเกจและสิทธิ์การใช้งาน', icon: CreditCard },
      { id: 'settings', label: 'ตั้งค่าโมเดล AI & BYOK', icon: Sliders },
      { id: 'privacy-terms', label: 'ความเชื่อมั่นและความเป็นส่วนตัว', icon: ShieldCheck },
      ...(isAdmin ? [{ id: 'admin', label: 'บริหารระบบ (Admin)', icon: BarChart3, badge: 'ADMIN' }] : []),
      { id: 'download-apk', label: 'ดาวน์โหลดแอป Android', icon: Smartphone, badge: 'APK' },
    ],
    [isAdmin],
  );

  if (!isOpen) return null;

  const navigate = (id: string) => {
    if (id === 'download-apk') {
      window.open('https://github.com/punn-pca/firekeeper-core/releases/download/v1.0.0/FIREKE.1.APK', '_blank');
      onClose();
      return;
    }
    if (id === 'ai-passport') {
      window.location.href = '/ai-passport';
      return;
    }
    if (id === 'settings') {
      handleOpenSettings?.();
      onClose();
      return;
    }
    setActiveTab(id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="FIRE KEEPER navigation">
      <div
        onClick={onClose}
        className={`fixed inset-0 backdrop-blur-[2px] animate-fadeIn ${isLight ? 'bg-slate-950/25' : 'bg-black/55'}`}
      />

      <aside
        className={`fk-navigation-drawer relative w-[min(360px,100vw)] sm:w-[360px] max-w-full h-full shadow-2xl flex flex-col z-10 border-r ${
          isLight ? 'bg-[#f8fafc] border-slate-200' : 'bg-[#11141B] border-white/[0.08]'
        }`}
      >
        <div
          className={`h-[68px] px-5 flex items-center justify-between border-b ${
            isLight ? 'border-slate-200 bg-white' : 'border-white/[0.07] bg-[#0C0E14]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <Flame className="w-[18px] h-[18px] text-amber-500" />
            </div>
            <div>
              <h2 className={`font-bold text-sm tracking-[0.08em] ${isLight ? 'text-slate-950' : 'text-white'}`}>
                FIRE KEEPER
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">เมนูทั้งหมด & เอกสารแนวคิด</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดเมนู"
            title="ปิดเมนู"
            className={`h-9 w-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isLight ? 'text-slate-500 hover:text-slate-950 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Primary navigation">
          {menuItems.map((item) => {
            if ('section' in item && item.section) {
              return (
                <div
                  key={item.section}
                  className="px-3 pb-1.5 pt-4 first:pt-1 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-500"
                >
                  {item.section}
                </div>
              );
            }
            if (!('id' in item) || !item.id || !item.icon) return null;
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full min-h-10 flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                  isActive
                    ? isLight
                      ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold'
                      : 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : item.featured
                      ? isLight
                        ? 'bg-amber-50/80 hover:bg-amber-100/90 border-amber-200 text-amber-950 font-semibold'
                        : 'bg-amber-500/[0.08] hover:bg-amber-500/[0.15] border-amber-500/25 text-amber-200 font-semibold'
                      : isLight
                        ? 'border-transparent text-slate-700 hover:text-slate-950 hover:bg-slate-200/60'
                        : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-slate-950' : item.featured ? 'text-amber-500' : 'text-current opacity-80'
                    }`}
                  />
                  <span className="text-xs sm:text-[13px] truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border shrink-0 ${
                      isActive
                        ? 'bg-black/15 text-slate-950 border-black/20'
                        : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 space-y-1.5 border-t border-white/[0.06]">
          <a
            href="https://www.facebook.com/punn.firekeeper"
            target="_blank"
            rel="noopener noreferrer"
            className={`w-full p-2.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
              isLight
                ? 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08] text-slate-300'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold truncate">ติดต่อผู้สร้าง (PUNN)</div>
              <div className="text-[9px] font-mono text-slate-500 truncate">fb.com/punn.firekeeper</div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </a>
        </div>
      </aside>
    </div>
  );
};
