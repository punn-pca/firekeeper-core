import { FIREKEEPER_ARCHITECTURE_NAME } from '../content/firekeeperArchitectureName';
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronDown,
  ChevronRight,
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
  Waves,
  Code2,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

type MenuItem = { id: string; label: string; compactLabel?: string; adminOnly?: boolean; icon: typeof Flame };
const shortcuts: MenuItem[] = [
  { id: 'home', label: 'ภาพรวม', icon: Flame },
  { id: 'chat', label: 'แชท', icon: MessageSquare },
  { id: 'resources', label: 'คลังหลักฐาน', compactLabel: 'หลักฐาน', icon: FileText },
  { id: 'plans', label: 'แพ็กเกจ', icon: CreditCard },
];

const directItems: MenuItem[] = [
  { id: 'memory', label: 'ความจำและบริบท', icon: Database },
  { id: 'settings', label: 'บัญชีและการตั้งค่า', icon: Sliders },
];

const menuGroups: { id: string; label: string; icon: typeof Flame; links: MenuItem[] }[] = [
  {
    id: 'learn', label: 'คู่มือและเอกสาร', icon: BookOpen,
    links: [
      { id: 'guide', label: 'คู่มือเริ่มต้นใช้งาน', icon: BookOpen },
      { id: 'docs', label: 'สารบัญเอกสารทั้งหมด', icon: FileText },
      { id: 'publication', label: 'หนังสือ Firekeeper', icon: BookOpen },
      { id: 'punn-pca', label: FIREKEEPER_ARCHITECTURE_NAME, icon: Brain },
      { id: 'whitepaper', label: 'FIRE KEEPER Whitepaper', icon: FileText },
      { id: 'about', label: 'ปรัชญาและอำนาจตัดสินใจของมนุษย์', icon: UserCheck },
      { id: 'privacy-terms', label: 'ความเชื่อมั่นและความเป็นส่วนตัว', icon: ShieldCheck },
    ],
  },
  {
    id: 'extras', label: 'เครื่องมือและห้องทดลอง', icon: Sparkles,
    links: [
      { id: 'ai-passport', label: 'AI Passport Companion', icon: Sparkles },
      { id: 'flood-ai', label: 'Flood AI Lab — วิเคราะห์น้ำท่วม (ทดลอง)', icon: Waves, adminOnly: true },
    ],
  },
  {
    id: 'developer-tools', label: 'สำหรับนักพัฒนา', icon: Code2,
    links: [{ id: 'developers', label: 'Developer Center', icon: Code2 }],
  },
];
const adminItem: MenuItem = { id: 'admin', label: 'บริหารระบบ', icon: BarChart3 };

export function NavigationDrawerMenu({ activeTab, isAdmin, isLight, navigate }: {
  activeTab: string; isAdmin: boolean; isLight: boolean; navigate: (destination: string) => void;
}) {
  const panel = isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-white/[0.03]';
  const neutral = isLight ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-200 hover:bg-white/[0.07]';
  const active = 'border-amber-500/50 bg-amber-500/15 font-semibold text-amber-600 dark:text-amber-300';
  const visibleFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500';

  const renderItem = ({ id, label, compactLabel, icon: Icon }: MenuItem, shortcut = false) => {
    const isActive = activeTab === id;
    return (
      <button key={id} type="button" data-destination={id} onClick={() => navigate(id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={shortcut ? label : undefined}
        className={`flex min-h-11 w-full min-w-0 items-center rounded-xl leading-snug transition-colors ${visibleFocus} ${shortcut ? 'flex-col justify-center gap-1 border px-0.5 py-2 text-center text-[11px] sm:text-xs' : 'gap-2 px-3 py-2 text-left text-sm'} ${isActive ? active : `${neutral} ${shortcut ? panel : ''}`}`}>
        <Icon className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
        <span className="min-w-0 break-words">{shortcut ? compactLabel || label : label}</span>
      </button>
    );
  };

  return (<>
    <nav aria-label="ลิงก์ในเมนูทั้งหมด" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
      <div role="group" aria-label="ทางลัด" className="grid grid-cols-4 gap-1.5">
        {shortcuts.map(item => renderItem(item, true))}
      </div>
      <div role="group" aria-label="บัญชีและเครื่องมือหลัก" className={`mt-3 divide-y divide-current/10 rounded-xl border ${panel}`}>
        {directItems.map(item => renderItem(item))}
        {isAdmin && renderItem(adminItem)}
      </div>
      <div className="mt-2 space-y-2">
        {menuGroups.map(({ id, label, icon: Icon, links }) => {
          const visibleLinks = links.filter(item => !item.adminOnly || isAdmin);
          const containsCurrentPage = visibleLinks.some(item => item.id === activeTab);
          return (
            <details key={id} name="firekeeper-drawer-sections" className={`group rounded-xl border ${panel}`}>
              <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden ${neutral} ${visibleFocus}`}>
                <Icon className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                <span>{label}</span>
                {containsCurrentPage && <span className="text-[10px] font-normal text-amber-600 dark:text-amber-300">หน้าปัจจุบัน</span>}
                <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
              <div className="space-y-0.5 border-t border-current/10 p-1.5">
                {visibleLinks.map(item => renderItem(item))}
              </div>
            </details>
          );
        })}
      </div>
    </nav>
    <footer className="shrink-0 space-y-1.5 border-t border-current/10 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]" aria-label="ดาวน์โหลดและติดต่อ">
      <button type="button" data-destination="download-apk" onClick={() => navigate('download-apk')}
        className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${panel} ${neutral} ${visibleFocus}`}>
        <Smartphone className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
        <span>ดาวน์โหลด APK</span>
        <ExternalLink className="ml-auto h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
      </button>
      <a href="/about" onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate('about');
      }} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm ${panel} ${neutral} ${visibleFocus}`}>
        <UserCheck className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
        <span>ติดต่อผู้สร้าง (PUNN)</span>
        <ChevronRight className="ml-auto h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
      </a>
    </footer>
  </>);
}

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

  if (!isOpen || typeof document === 'undefined') return null;

  const navigate = (id: string) => {
    if (id === 'download-apk') {
      window.open('https://github.com/punn-pca/firekeeper-core/releases/download/v1.0.0/FIREKE.1.APK', '_blank', 'noopener,noreferrer');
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
          className={`h-14 shrink-0 px-3 sm:px-4 flex items-center justify-between border-b ${
            isLight ? 'border-slate-200 bg-white' : 'border-white/[0.07] bg-[#0C0E14]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <Flame className="w-[18px] h-[18px] text-amber-500" />
            </div>
            <h2 id="firekeeper-navigation-title" className={`!m-0 !border-0 !p-0 text-sm font-bold leading-none ${isLight ? 'text-slate-950' : 'text-white'}`}>
              เมนู
            </h2>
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

        <NavigationDrawerMenu activeTab={activeTab} isAdmin={isAdmin} isLight={isLight} navigate={navigate} />
      </aside>
    </dialog>,
    document.body,
  );
};

