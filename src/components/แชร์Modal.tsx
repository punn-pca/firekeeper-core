import React, { useState } from 'react';
import { 
  X, 
  Share2, 
  Copy, 
  Check, 
  Download, 
  Sparkles, 
  ShieldCheck, 
  Globe,
  Flame,
  ExternalLink
} from 'lucide-react';
import { copyToClipboard } from '../utils/fileUtils';
import { getSafeOrigin } from '../utils/safeLocation';
import { useTheme } from '../context/ThemeContext';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const shareUrl = getSafeOrigin();
  const shareTitle = 'FIRE KEEPER — Model-Agnostic AI Governance & Decision Intelligence Workspace';
  const shareDescription = 'FIRE KEEPER is a working AI governance MVP that helps structure AI-assisted analysis around evidence, uncertainty, risks, options, and human decision authority.';

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    try {
      const success = await copyToClipboard(shareUrl);
      if (success) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch (e) {
      // Suppress clipboard errors in restricted iframe
    }
  };

  const handleDownloadCover = async () => {
    try {
      const response = await fetch('/og-image.jpg');
      if (!response.ok) throw new Error('Cover download was unavailable');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'firekeeper-og-cover.jpg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (e) {
      const a = document.createElement('a');
      a.href = '/og-image.jpg';
      a.download = 'firekeeper-og-cover.jpg';
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      a.click();
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && window.isSecureContext && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareDescription,
          url: shareUrl,
        });
      } catch (err) {
        // User cancelled or share failed or insecure context
      }
    } else {
      handleCopyLink();
    }
  };

  const shareOptions = [
    {
      name: 'X (Twitter)',
      icon: '𝕏',
      url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTitle + '\n' + shareDescription)}&url=${encodeURIComponent(shareUrl)}`,
      color: 'hover:bg-slate-800 text-slate-200'
    },
    {
      name: 'LINE',
      icon: '🟢',
      url: `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareUrl)}`,
      color: 'hover:bg-emerald-950/60 text-emerald-400'
    },
    {
      name: 'Facebook',
      icon: '📘',
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      color: 'hover:bg-blue-950/60 text-blue-400'
    },
    {
      name: 'LinkedIn',
      icon: '💼',
      url: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
      color: 'hover:bg-indigo-950/60 text-indigo-400'
    },
    {
      name: 'Telegram',
      icon: '✈️',
      url: `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`,
      color: 'hover:bg-cyan-950/60 text-cyan-400'
    }
  ];

  return (
    <div className="fk-share-modal fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain p-2 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn" style={{ paddingTop: 'max(env(safe-area-inset-top), 0.5rem)', paddingBottom: 'max(env(safe-area-inset-bottom), 0.5rem)' }}>
      <div 
        className={`relative w-full max-w-2xl min-h-0 max-h-[calc(100dvh-1rem)] sm:max-h-[92dvh] ${isLight ? 'bg-white text-slate-900' : 'bg-[#090C12] text-slate-100'} border border-amber-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col `}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className={`flex items-center justify-between px-5 py-4 border-b ${isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-[#0E131E]'}`}>
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center shadow-md">
              <Share2 className="w-4 h-4 text-slate-950" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-1.5">
                แชร์ลิงก์ระบบ FIRE KEEPER PCA
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  Open Graph & Social Share
                </span>
              </h2>
              <p className="text-xs text-slate-400">รูปภาพหน้าปกและพรีวิวลิงก์ระดับผู้บริหาร (Executive Cover Preview)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="min-h-11 min-w-11 p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto overscroll-contain touch-pan-y space-y-5">
          {/* Social Share Preview Card (Book Cover Presentation) */}
          <div className={`fk-share-preview rounded-xl border border-amber-500/30 ${isLight ? 'bg-slate-50' : 'bg-gradient-to-b from-[#13100B] to-[#0A0C10]'} p-4 shadow-xl`}>
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400/90 font-bold mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Live Link Sharing Preview (Card Representation)
              </span>
              <span className="text-slate-400 font-normal">1200 x 630 / 16:9 HD</span>
            </div>

            {/* Visual Cover Display - High Fidelity Rendered Cover */}
            <div className="relative rounded-xl overflow-hidden border border-slate-700/80 bg-[#040711] group aspect-[1.91/1] sm:aspect-[16/9] flex items-center justify-center shadow-2xl">
              <img 
                src="/og-image.jpg"
                alt="FIRE KEEPER Link Cover" 
                className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-500 origin-center"
                onError={(e) => {
                  // Fallback to svg if png fails
                  (e.target as HTMLImageElement).src = '/og-image.svg';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-60 pointer-events-none" />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs pointer-events-none">
                <div className="flex items-center space-x-1.5 text-amber-300 font-mono font-semibold drop-shadow-md text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>FIRE KEEPER V1 // 1200×630 HD Link Cover</span>
                </div>
                <button
                  onClick={handleDownloadCover}
                  className="min-h-11 px-3 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold font-mono text-sm flex items-center space-x-1.5 shadow-lg pointer-events-auto cursor-pointer transition-all"
                  title="ดาวน์โหลดภาพหน้าปก JPG สำหรับแชร์"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ดาวน์โหลดรูปปกลิงก์ JPG</span>
                </button>
              </div>
            </div>

            {/* Metadata Preview Snippet */}
            <div className="mt-3.5 pt-3 border-t border-slate-800/80 space-y-1">
              <div className="text-xs font-mono text-emerald-400 flex items-center gap-1">
                <Globe className="w-3 h-3" /> firekeeper.site
              </div>
              <h3 className="text-sm font-bold text-slate-100">{shareTitle}</h3>
              <p className="text-xs text-slate-400 line-clamp-2">{shareDescription}</p>
            </div>
          </div>

          {/* Copy Link Input Bar */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>ลิงก์สำหรับแชร์ (Shareable URL):</span>
              {copied && <span className="text-emerald-400 text-xs font-bold flex items-center gap-1"><Check className="w-3.5 h-3.5" /> คัดลอกสำเร็จ!</span>}
            </label>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-200 font-mono text-xs focus:outline-none focus:border-amber-500"
              />
              <button
                onClick={handleCopyLink}
                className={`px-4 py-2.5 rounded-xl font-semibold text-sm transition-all flex items-center space-x-1.5 cursor-pointer shrink-0 shadow-sm ${
                  copied 
                    ? 'bg-emerald-500 text-slate-950 font-bold' 
                    : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950'
                }`}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'คัดลอกลิงก์'}</span>
              </button>
            </div>
          </div>

          {/* Quick Share Buttons */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-300">แชร์ไปยังโซเชียลมีเดีย:</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {shareOptions.map((opt) => (
                <a
                  key={opt.name}
                  href={opt.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-16 flex flex-col items-center justify-center p-3 rounded-xl bg-[#0F1420] border border-slate-800 transition-all ${opt.color} text-center group`}
                >
                  <span className="text-lg mb-1 group-hover:scale-110 transition-transform">{opt.icon}</span>
                  <span className="text-sm font-semibold">{opt.name}</span>
                </a>
              ))}
            </div>
          </div>

          {/* Native Web Share API trigger */}
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button
              onClick={handleNativeShare}
              className="w-full min-h-11 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-sm font-semibold border border-slate-700 transition-all flex items-center justify-center space-x-2 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-amber-400" />
              <span>แชร์ผ่านหน้าต่างแชร์ของอุปกรณ์ (Native Device Share)</span>
            </button>
          )}

          {/* Governance & Open Graph Compliance Badge */}
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-start space-x-2.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-300">SEO & Social Meta Tag Verified:</span>{' '}
              ระบบติดตั้ง Open Graph (`og:image`, `og:title`, `og:description`) และ Twitter Large Image Card แล้ว เมื่อนำลิงก์ไปวางบนแพลตฟอร์มต่างๆ รูปปกลิงก์ FIRE KEEPER V1 ขนาด 1200×630 HD จะแสดงผลตาม metadata ปัจจุบัน
            </div>
          </div>

          {/* Official Creator Contact */}
          <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 font-mono text-[11px]">ติดต่อผู้สร้างและติดตามอัปเดตระบบ:</span>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <a
                href="https://www.facebook.com/punn.firekeeper"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-blue-400 hover:text-blue-300 transition-colors font-mono text-sm group"
              >
                <span>📘 Facebook</span>
                <ExternalLink className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </a>
              <span className="text-white/20 hidden sm:inline">|</span>
              <a
                href="mailto:official@firekeeper.site"
                className="inline-flex items-center gap-1.5 font-semibold text-amber-400 hover:text-amber-300 transition-colors font-mono text-sm group"
              >
                <span>📧 Email: official@firekeeper.site</span>
                <ExternalLink className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
export const แชร์Modal = ShareModal;
