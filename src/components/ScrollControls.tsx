import React, { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';

interface ScrollControlsProps {
  isLight: boolean;
  activeTab?: string;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  scrollContentRef?: React.RefObject<HTMLDivElement | null>;
}

export const ScrollControls: React.FC<ScrollControlsProps> = ({ isLight, activeTab, scrollContainerRef, scrollContentRef }) => {
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const inChat = activeTab === 'chat';

  useEffect(() => {
    if (activeTab === 'plans') return;
    const container = scrollContainerRef?.current;
    if (scrollContainerRef && !container) return;
    const scrollTarget = container ?? window;
    const update = () => {
      const doc = document.scrollingElement ?? document.documentElement;
      const top = container?.scrollTop ?? window.scrollY;
      const height = container?.scrollHeight ?? doc.scrollHeight;
      const viewport = container?.clientHeight ?? doc.clientHeight;
      setShowScrollTop(top > (inChat ? 2 : 250));
      setShowScrollBottom(height - viewport - top > (inChat ? 2 : 200));
    };
    update();
    scrollTarget.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(container ?? document.documentElement);
    const content = scrollContentRef?.current ?? (!container ? document.body : null);
    if (content && content !== container) observer?.observe(content);
    return () => {
      scrollTarget.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [activeTab, inChat, scrollContainerRef, scrollContentRef]);

  const scrollToEdge = (edge: 'top' | 'bottom') => {
    const container = scrollContainerRef?.current;
    if (scrollContainerRef && !container) return;
    const doc = document.scrollingElement ?? document.documentElement;
    const target = container ?? window;
    target.scrollTo({
      top: edge === 'top' ? 0 : (container?.scrollHeight ?? doc.scrollHeight),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  if (activeTab === 'plans' || (!showScrollTop && !showScrollBottom)) {
    return null;
  }

  return (
    <div
      role="group"
      className={`flex flex-col gap-2 pointer-events-none ${scrollContainerRef ? 'absolute bottom-7 right-3 z-20' : 'fixed right-4 sm:right-6 bottom-20 sm:bottom-24 z-40'}`}
      aria-label={inChat ? 'เลื่อนข้อความแชท' : 'Page scroll controls'}
    >
      {showScrollTop && (
        <button
          type="button"
          onClick={() => scrollToEdge('top')}
          className={`pointer-events-auto grid min-h-11 min-w-11 place-items-center p-2.5 sm:p-3 rounded-full shadow-2xl border transition-all animate-fadeIn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer ${
            isLight
              ? 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-amber-500 shadow-slate-300/50'
              : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-amber-400 backdrop-blur-sm shadow-black/60'
          }`}
          aria-label={inChat ? 'ขึ้นไปบนสุด' : 'Scroll to top'}
          title="ขึ้นไปบนสุด (Scroll to top)"
        >
          <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      )}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => scrollToEdge('bottom')}
          className={`pointer-events-auto grid min-h-11 min-w-11 place-items-center p-2.5 sm:p-3 rounded-full shadow-2xl border transition-all animate-fadeIn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer ${
            isLight
              ? 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-amber-500 shadow-slate-300/50'
              : 'bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-amber-400 backdrop-blur-sm shadow-black/60'
          }`}
          aria-label={inChat ? 'ลงไปล่างสุด' : 'Scroll to bottom'}
          title="ลงไปล่างสุด (Scroll to bottom)"
        >
          <ArrowDown className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      )}
    </div>
  );
};
