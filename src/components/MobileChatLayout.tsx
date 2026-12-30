import type { HumanDecisionFollowupReference } from '../shared/contracts/humanDecisionFollowup';
import React, { useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { CleanChatIntro, CleanChatSessionBar, PendingChatQuestion } from './CleanChatChrome';
import { MessageBubble, StreamingMessageBubble } from './MessageBubble';
import { ChatTranscriptExportButton } from './ChatTranscriptExportButton';
import { MobileComposer } from './MobileComposer';
import { ScrollControls } from './ScrollControls';
import { Turn, ToneMode, ReasoningProfile, AttachedFile } from '../types';
import { useTheme } from '../context/ThemeContext';
import { useConversation } from '../context/ConversationContext';
import { useAnswerStartScroll } from '../hooks/useAnswerStartScroll';

interface MobileChatLayoutProps {
  currentTurns: Turn[];
  isAnalyzing: boolean;
  showActiveStream: boolean;
  streamingStage: string;
  pendingQuestion: string;
  activeAnswerId: string | null;
  pendingPairId?: string;
  handledAnswerRef: React.RefObject<string | null>;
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
  ) => Promise<boolean | void>;
  onCancelAnalysis: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  isAuthenticated: boolean;
  isAdmin: boolean;
  tone: ToneMode;
  deepReasoning: boolean;
  webSearch: boolean;
  canUseWebSearch?: boolean;
  quotaMessage?: string | null;
  onToggleWebSearch: () => void;
  reasoningProfile: ReasoningProfile;
  errorMessage: string | null;
  onDismissError: () => void;
  conversationSaveIssue?: 'unavailable' | 'unsynced' | null;
  draftPrompt: string;
  exampleRevision: number;
  onPickExample: (prompt: string) => void;
  reviewActorId?: string;
  canSendTeamReview?: boolean;
}

export const MobileChatLayout: React.FC<MobileChatLayoutProps> = ({
  currentTurns,
  isAnalyzing,
  showActiveStream,
  streamingStage,
  pendingQuestion,
  activeAnswerId,
  pendingPairId,
  handledAnswerRef,
  streamingResponseText,
  streamingTokens,
  isTokenEstimated,
  onSendPrompt,
  onCancelAnalysis,
  onOpenSettings,
  onOpenAuth,
  isAuthenticated,
  isAdmin,
  tone,
  deepReasoning,
  webSearch,
  canUseWebSearch = false,
  quotaMessage,
  onToggleWebSearch,
  reasoningProfile,
  errorMessage,
  onDismissError,
  conversationSaveIssue,
  draftPrompt,
  exampleRevision,
  onPickExample,
  reviewActorId,
  canSendTeamReview = false,
}) => {
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const { activeConversation, createNewConversation } = useConversation();
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const answerStartRef = useRef<HTMLDivElement>(null);
  useAnswerStartScroll(activeAnswerId, answerStartRef, handledAnswerRef, messagesScrollRef);

  return (
    <div
      className={`fk-clean-chat flex flex-col h-full w-full overflow-hidden ${
        isLight ? 'bg-white text-slate-900' : 'bg-[#101216] text-white'
      }`}
    >
      <CleanChatSessionBar title={activeConversation?.title} isLight={isLight} onNew={createNewConversation}>
        {currentTurns.length > 0 ? <ChatTranscriptExportButton turns={currentTurns} pcaState={currentTurns.filter(t => t.role === 'assistant').at(-1)?.pcaState ?? null} canFetchTrace={Boolean(reviewActorId)} /> : null}
      </CleanChatSessionBar>
      {/* Error Alert Banner */}
      {errorMessage && !quotaMessage && (
        <div className="bg-rose-950/90 border-b border-rose-500/60 p-3 flex items-center justify-between text-rose-100 text-xs shrink-0 z-20">
          <div className="flex items-center space-x-2 min-w-0 pr-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="break-words min-w-0" role="alert">{errorMessage}</span>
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
              ปิด
            </button>
          </div>
        </div>
      )}

      {conversationSaveIssue && (
        <p role="status" className="px-3 py-2 text-sm text-amber-600">
          {conversationSaveIssue === 'unavailable'
            ? 'ไม่พบแชทนี้บนเซิร์ฟเวอร์ คัดลอกคำตอบรอบล่าสุดก่อนรีเฟรช ข้อมูลนี้แสดงชั่วคราวเท่านั้น'
            : 'บันทึกขึ้นเซิร์ฟเวอร์ไม่สำเร็จ คำตอบยังอยู่ในอุปกรณ์นี้'}
        </p>
      )}

      {/* Document-style Chat Container */}
      <div className="relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
        <div
          role="region"
          aria-label="ข้อความแชท"
          ref={messagesScrollRef}
          className="firekeeper-chat-scroll min-h-0 w-full flex-1 overflow-y-auto overscroll-contain px-3 py-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div ref={messagesContentRef}>
            {currentTurns.length === 0 && !showActiveStream ? (
              <CleanChatIntro onExample={onPickExample} />
            ) : (
              /* Conversation History */
              <div className="space-y-4">
                {[...currentTurns.map((turn, idx) => (
                  <div key={turn.id || `turn-${idx}`} ref={turn.id === activeAnswerId ? answerStartRef : undefined}
                    data-answer-start={turn.id === activeAnswerId ? true : undefined}>
                    <MessageBubble
                      turn={turn}
                      turnIndex={idx}
                      isAdmin={isAdmin}
                      previousTurn={idx > 0 ? currentTurns[idx - 1] : undefined}
                      reviewActorId={reviewActorId}
                      teamReviewConversationId={canSendTeamReview ? activeConversation?.id : undefined}
                      onInvestigate={idx === currentTurns.length - 1 && !isAnalyzing ? (notes, reference) => onSendPrompt('ขอข้อมูลและหลักฐานเพิ่มเติมสำหรับการวิเคราะห์ก่อนหน้า โดยเฉพาะ: ' + notes, undefined, undefined, undefined, undefined, undefined, reference) : undefined}
                    />
                  </div>
                )),
                ...(showActiveStream && pendingQuestion ? [<div key={`${pendingPairId}-user`}><PendingChatQuestion text={pendingQuestion} /></div>] : []),
                ...(showActiveStream && activeAnswerId ? [
                  <div key={activeAnswerId} ref={answerStartRef} data-answer-start className="fk-stream-answer-start">
                    <StreamingMessageBubble
                      streamingStage={streamingStage}
                      streamingText={streamingResponseText}
                      streamingTokens={streamingTokens}
                      isTokenEstimated={isTokenEstimated}
                      onยกเลิก={onCancelAnalysis}
                    />
                  </div>
                ] : [])]}
              </div>
            )}
          </div>
        </div>
        <ScrollControls isLight={isLight} activeTab="chat" scrollContainerRef={messagesScrollRef} scrollContentRef={messagesContentRef} />
      </div>

      {/* Docked Mobile Composer */}
      <footer className={`fk-clean-dock shrink-0 px-2 py-2 sm:px-3 ${
        isLight ? 'bg-white' : 'bg-[#101216]'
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
            isLoading={showActiveStream}
            blockedByOtherAnalysis={isAnalyzing && !showActiveStream}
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
            exampleRevision={exampleRevision}
          />
        </div>
      </footer>
    </div>
  );
};
