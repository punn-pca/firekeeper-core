import type { HumanDecisionFollowupReference } from '../shared/contracts/humanDecisionFollowup';
import React, { useRef, useEffect } from 'react';
import { Flame, AlertTriangle, History, MessageSquare, Plus } from 'lucide-react';
import { MessageBubble, StreamingMessageBubble } from './MessageBubble';
import { MobileComposer } from './MobileComposer';
import { Turn, ToneMode, ReasoningProfile, AttachedFile } from '../types';
import { useTheme } from '../context/ThemeContext';
import { useConversation } from '../context/การสนทนาContext';

interface MobileChatLayoutProps {
  currentTurns: Turn[];
  isAnalyzing: boolean;
  streamingStage: string;
  streamingResponseText: string;
  streamingTokens: number;
  isTokenEstimated: boolean;
  onSendPrompt: (
    prompt: string,
    tone?: ToneMode,
    deepReasoning?: boolean,
    attachments?: AttachedFile[],
    reasoningProfile?: ReasoningProfile,
    forceSessionId?: string,
    humanDecisionFollowup?: HumanDecisionFollowupReference
  ) => void;
  onCancelAnalysis: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  isAuthenticated: boolean;
  tone: ToneMode;
  deepReasoning: boolean;
  webSearch: boolean;
  canUseWebSearch?: boolean;
  quotaMessage?: string | null;
  onToggleWebSearch: () => void;
  reasoningProfile: ReasoningProfile;
  errorMessage: string | null;
  onDismissError: () => void;
  draftPrompt: string;
  reviewActorId?: string;
}

const QUICK_PROMPTS = [
  { label: '⚡ วิเคราะห์กลยุทธ์', prompt: 'วิเคราะห์กลยุทธ์การขยายตลาดและประเมินความเสี่ยงเชิงยุทธศาสตร์' },
  { label: '🛡️ ตรวจสอบนโยบาย', prompt: 'ตรวจสอบนโยบายองค์กรและกำกับดูแลธรรมาภิบาล AI ตามมาตรฐาน' },
  { label: '📊 ประเมินความเสี่ยง', prompt: 'ประเมินปัจจัยความเสี่ยงและแนวทางการรับมือทางธุรกิจ' },
  { label: '💡 คิดค้นสมมติฐาน', prompt: 'สรุปสมมติฐานหลักและฉากทัศน์ที่เป็นไปได้ (Scenarios)' },
];

export const MobileChatLayout: React.FC<MobileChatLayoutProps> = ({
  currentTurns,
  isAnalyzing,
  streamingStage,
  streamingResponseText,
  streamingTokens,
  isTokenEstimated,
  onSendPrompt,
  onCancelAnalysis,
  onOpenSettings,
  onOpenAuth,
  isAuthenticated,
  tone,
  deepReasoning,
  webSearch,
  canUseWebSearch = false,
  quotaMessage,
  onToggleWebSearch,
  reasoningProfile,
  errorMessage,
  onDismissError,
  draftPrompt,
  reviewActorId,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const { openDrawer, activeConversation, createNewConversation } = useConversation();
  const messagesScrollRef = useRef<HTMLElement>(null);
  const shouldFollowOutputRef = useRef(true);
  const previousTurnCountRef = useRef(currentTurns.length);

  // Keep the mobile scroll inside the chat panel. Do not pull the page back down
  // when the user has intentionally scrolled up to read earlier messages.
  useEffect(() => {
    const addedTurn = currentTurns.length > previousTurnCountRef.current;
    const latestTurn = currentTurns[currentTurns.length - 1];
    const submittedNewTurn = addedTurn && latestTurn?.role === 'user';
    if (submittedNewTurn) {
      shouldFollowOutputRef.current = true;
    }
    previousTurnCountRef.current = currentTurns.length;

    const container = messagesScrollRef.current;
    if (!container || !shouldFollowOutputRef.current) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: isAnalyzing || submittedNewTurn ? 'auto' : 'smooth',
    });
  }, [currentTurns.length, streamingResponseText, isAnalyzing]);

  return (
    <div
      className={`firekeeper-document-surface flex flex-col h-full w-full overflow-hidden ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#060a16] text-white'
      }`}
    >
      {/* Top Conversation History & Session Bar */}
      <div className={`shrink-0 border-b px-3.5 py-2 flex items-center justify-between gap-2 z-10 font-mono text-xs ${
        isLight ? 'bg-white/90 border-slate-200 text-slate-800' : 'bg-[#060a16]/90 border-white/10 text-slate-200'
      } backdrop-blur-md`}>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openDrawer('history')}
            aria-label="ประวัติแชท"
            className={`flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer shrink-0 ${
              isLight
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/30'
            }`}
            title="เปิดประวัติการสนทนา"
          >
            <History className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="hidden sm:inline font-bold text-xs font-mono">ประวัติแชท</span>
          </button>

          <div className="h-4 w-px bg-white/10 shrink-0" />

          <div className="flex items-center gap-1.5 truncate">
            <MessageSquare className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="font-semibold truncate max-w-[140px] sm:max-w-[280px]">
              {activeConversation?.title || 'การสนทนาปัจจุบัน'}
            </span>
            {currentTurns.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                {currentTurns.length} ข้อความ
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => createNewConversation()}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition-all shadow-[0_0_10px_rgba(245,158,11,0.2)] cursor-pointer shrink-0"
          title="เริ่มการสนทนาใหม่"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span className="hidden sm:inline">เริ่มใหม่</span>
        </button>
      </div>
      {/* Error Alert Banner */}
      {errorMessage && !quotaMessage && (
        <div className="bg-rose-950/90 border-b border-rose-500/60 p-3 flex items-center justify-between text-rose-100 text-xs shrink-0 z-20">
          <div className="flex items-center space-x-2 min-w-0 pr-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="truncate">{errorMessage}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {errorMessage.includes('AUTH') && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2 py-1 rounded bg-amber-500 text-black font-bold text-[10px]"
              >
                เข้าสู่ระบบ
              </button>
            )}
            <button type="button" onClick={onDismissError} className="p-1 text-rose-300">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Document-style Chat Container */}
      <main
        ref={messagesScrollRef}
        onScroll={(event) => {
          const container = event.currentTarget;
          shouldFollowOutputRef.current =
            container.scrollHeight - container.scrollTop - container.clientHeight <= 160;
        }}
        className="firekeeper-chat-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4 space-y-4 w-full max-w-3xl mx-auto"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {currentTurns.length === 0 && !isAnalyzing ? (
          /* Empty State: Centered Firekeeper Branding & Quick Prompt Cards */
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4 space-y-6 animate-fadeIn">
            <div className="w-16 h-16 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex items-center justify-center shadow-[0_0_35px_rgba(245,158,11,0.25)]">
              <Flame className="w-8 h-8 text-amber-500 animate-pulse" />
            </div>
            <div>
              <h1 className="text-2xl font-black font-mono tracking-wider bg-clip-text text-transparent bg-gradient-to-r from-amber-400 to-orange-500 uppercase">
                FIREKEEPER
              </h1>
              <p className="text-xs text-amber-400 font-mono mt-1 font-semibold">
                PUNN PREDICTIVE COGNITIVE ARCHITECTURE (PCA v3.0)
              </p>
              <p className="text-xs text-slate-400 mt-2 max-w-xs mx-auto">
                Decision Intelligence Workspace • คิดให้ลึกซึ้ง • ตรวจสอบความน่าเชื่อถือ • ตัดสินใจอย่างปลอดภัย
              </p>
            </div>

            {/* Quick Prompts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-md pt-2">
              {QUICK_PROMPTS.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSendPrompt(item.prompt, tone, deepReasoning, [], reasoningProfile)}
                  className={`p-3.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                    isLight
                      ? 'bg-white border-slate-200 hover:border-amber-500 text-slate-800 shadow-xs'
                      : 'bg-white/[0.03] border-white/10 hover:border-amber-500/40 text-slate-200 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="font-semibold block mb-1">{item.label}</span>
                  <span className="text-[11px] text-slate-400 line-clamp-1">{item.prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Conversation History */
          <div className="space-y-4">
            {currentTurns.map((turn, idx) => (
              <MessageBubble
                key={turn.id || `turn-${idx}`}
                turn={turn}
                turnIndex={idx}
                previousTurn={idx > 0 ? currentTurns[idx - 1] : undefined}
                reviewActorId={reviewActorId}
                onInvestigate={idx === currentTurns.length - 1 && !isAnalyzing ? (notes, reference) => onSendPrompt('ขอข้อมูลและหลักฐานเพิ่มเติมสำหรับการวิเคราะห์ก่อนหน้า โดยเฉพาะ: ' + notes, undefined, undefined, undefined, undefined, undefined, reference) : undefined}
              />
            ))}

            {isAnalyzing && (
              <StreamingMessageBubble
                streamingStage={streamingStage}
                streamingText={streamingResponseText}
                streamingTokens={streamingTokens}
                isTokenEstimated={isTokenEstimated}
                onยกเลิก={onCancelAnalysis}
              />
            )}
          </div>
        )}
      </main>

      {/* Docked Mobile Composer */}
      <footer className={`shrink-0 border-t p-2 sm:p-3 ${
        isLight ? 'bg-white border-slate-200' : 'bg-[#060a16] border-white/10'
      }`}>
        <div className="max-w-3xl mx-auto w-full">
          {quotaMessage && (
            <div role="alert" className={`mb-2 rounded-xl border p-3 text-xs ${isLight ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-amber-500/40 bg-amber-500/10 text-amber-100'}`}>
              <div className="font-semibold">โควตาการใช้งานครบแล้ว</div>
              <p className="mt-1 leading-relaxed">{quotaMessage}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={onOpenAuth} className="rounded-lg bg-amber-500 px-3 py-2 font-bold text-slate-950">สมัครสมาชิกฟรี / เข้าสู่ระบบ</button>
                <button type="button" onClick={onOpenSettings} className={`rounded-lg border px-3 py-2 font-semibold ${isLight ? 'border-amber-400 text-amber-900' : 'border-amber-400/40 text-amber-200'}`}>ตั้งค่า BYOK</button>
                <button type="button" onClick={onDismissError} className="px-2 py-2 opacity-70">ปิด</button>
              </div>
            </div>
          )}
          <MobileComposer
            onSendPrompt={onSendPrompt}
            isLoading={isAnalyzing}
            onCancel={onCancelAnalysis}
            tone={tone}
            deepReasoning={deepReasoning}
            webSearch={webSearch}
            canUseWebSearch={canUseWebSearch}
            onToggleWebSearch={onToggleWebSearch}
            reasoningProfile={reasoningProfile}
            onOpenSettings={onOpenSettings}
            isAuthenticated={isAuthenticated}
            onOpenAuth={onOpenAuth}
            externalPrompt={draftPrompt}
          />
        </div>
      </footer>
    </div>
  );
};
