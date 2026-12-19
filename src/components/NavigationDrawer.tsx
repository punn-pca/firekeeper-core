import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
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

  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [isOpen]);

  // Group secondary destinations; leave the workspace shortcuts visible in the header.
  const menuItems = useMemo(
    () => [
      { section: 'พื้นที่ทำงาน' },
      { id: 'home', label: 'ภาพรวม', icon: Flame },
      { id: 'chat', label: 'แชทและวิเคราะห์', icon: MessageSquare },
      { id: 'resources', label: 'คลังหลักฐาน', icon: FileText },
      { id: 'memory', label: 'ความจำและบริบท', icon: Database },
      { id: 'ai-passport', label: 'AI Passport Companion', icon: Sparkles },

      { section: 'เรียนรู้และเอกสาร' },
      { id: 'guide', label: 'คู่มือเริ่มต้นใช้งาน', icon: BookOpen },
      { id: 'docs', label: 'สารบัญเอกสารทั้งหมด', icon: FileText },
      { id: 'publication', label: 'ตำรา Firekeeper Theory (23 บท)', icon: BookOpen },
      { id: 'punn-pca', label: 'สถาปัตยกรรม PUNN PCA', icon: Brain },
      { id: 'whitepaper', label: 'FIRE KEEPER Whitepaper', icon: FileText },
      { id: 'about', label: 'ปรัชญาและอำนาจตัดสินใจของมนุษย์', icon: UserCheck },

      { section: 'บัญชีและระบบ' },
      { id: 'plans', label: 'แพ็กเกจและสิทธิ์การใช้งาน', icon: CreditCard },
      { id: 'settings', label: 'ตั้งค่าโมเดล AI และ API key', icon: Sliders },
      { id: 'privacy-terms', label: 'ความเชื่อมั่นและความเป็นส่วนตัว', icon: ShieldCheck },
      ...(isAdmin ? [{ id: 'admin', label: 'บริหารระบบ', icon: BarChart3 }] : []),
      { id: 'download-apk', label: 'ดาวน์โหลดแอป Android', icon: Smartphone },
    ],
    [isAdmin],
  );

  if (!isOpen || typeof document === 'undefined') return null;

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

  return createPortal(
    <dialog
      id="firekeeper-navigation"
      ref={dialogRef}
      aria-labelledby="firekeeper-navigation-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className={`fixed inset-0 m-0 open:flex justify-end h-full w-full max-h-none max-w-none overflow-hidden bg-transparent p-0 ${isLight ? 'backdrop:bg-slate-950/30' : 'backdrop:bg-black/65'}`}
    >
      <aside
        className={`fk-navigation-drawer fk-navigation-drawer-right relative w-[min(360px,100vw)] sm:w-[360px] max-w-full h-full shadow-2xl flex flex-col z-10 border-l ${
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
              <h2 id="firekeeper-navigation-title" className={`font-bold text-sm tracking-[0.08em] ${isLight ? 'text-slate-950' : 'text-white'}`}>
                เมนูทั้งหมด
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">FIRE KEEPER</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดเมนู"
            title="ปิดเมนู"
            className={`h-11 w-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isLight ? 'text-slate-500 hover:text-slate-950 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
            }`}
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-1" aria-label="ลิงก์ในเมนูทั้งหมด">
          {menuItems.map((item) => {
            if ('section' in item && item.section) {
              return (
                <div
                  key={item.section}
                  className="px-3 pb-1.5 pt-4 first:pt-1 text-xs font-bold tracking-wide text-amber-500"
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
                className={`w-full min-h-11 flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                  isActive
                    ? isLight
                      ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold'
                      : 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : isLight
                      ? 'border-transparent text-slate-700 hover:text-slate-950 hover:bg-slate-200/60'
                      : 'border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-slate-950' : 'text-current opacity-80'
                    }`}
                  />
                  <span className="text-sm leading-snug">{item.label}</span>
                </div>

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
    </dialog>,
    document.body,
  );
};
