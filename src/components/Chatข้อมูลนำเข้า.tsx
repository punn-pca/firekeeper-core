import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Paperclip,
  X,
  Sliders,
  FileText,
  FileSpreadsheet,
  FileCode,
  Image as ImageIcon,
  File as FileGeneric,
  Square,
  Globe,
  Sparkles,
} from 'lucide-react';
import { AttachedFile, ToneMode, ReasoningProfile } from '../types';
import { SamplePrompt } from '../data/pcaDefaults';
import {
  formatFileSize,
  getFileCategory,
  readFileAsAttachedFile,
  extractImagesFromClipboardEvent,
  MAX_ATTACHMENT_SIZE_BYTES,
} from '../utils/fileUtils';
import { safeLocalStorage, getDraftPromptStorageKey } from '../utils/safeStorage';
import { auth, onAuthStateChanged } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { useComposerSubmission } from './useComposerSubmission';
import { useModel } from '../context/ModelContext';

interface ChatInputProps {
  onSend?: (
    prompt: string,
    tone: ToneMode,
    deepReasoning: boolean,
    attachments: AttachedFile[],
    reasoningProfile: ReasoningProfile
  ) => Promise<boolean | void>;
  onส่ง?: (
    prompt: string,
    tone: ToneMode,
    deepReasoning: boolean,
    attachments: AttachedFile[],
    reasoningProfile: ReasoningProfile
  ) => Promise<boolean | void>;
  isLoading: boolean;
  blockedByOtherAnalysis?: boolean;
  onCancel?: () => void;
  onยกเลิก?: () => void;
  tone: ToneMode;
  deepReasoning: boolean;
  webSearch?: boolean;
  canUseWebSearch?: boolean;
  onToggleWebSearch?: () => void;
  reasoningProfile: ReasoningProfile;
  selectedModel?: string;
  onSelectSample?: (sample: SamplePrompt) => void;
  onOpenSettings?: () => void;
  onOpenตั้งค่า?: () => void;
  isAuthenticated?: boolean;
  isGuest?: boolean;
  onOpenAuth?: () => void;
  onStartGuest?: () => void;
  externalPrompt?: string;
  exampleRevision?: number;
}

export const ChatInput: React.FC<ChatInputProps> = (props) => {
  const {
    onSend,
    onส่ง,
    isLoading,
    blockedByOtherAnalysis = false,
    onCancel,
    onยกเลิก,
    tone,
    deepReasoning,
    webSearch = true,
    canUseWebSearch = false,
    onToggleWebSearch,
    reasoningProfile,
    selectedModel: selectedModelProp,
    onOpenSettings,
    onOpenตั้งค่า,
    isAuthenticated = false,
    onOpenAuth,
    onStartGuest,
    externalPrompt,
    exampleRevision = 0,
  } = props;

  const handleSend = onส่ง || onSend;
  const handleCancel = onยกเลิก || onCancel;
  const handleOpenSettings = onOpenตั้งค่า || onOpenSettings || (() => {});
  const { theme } = useTheme();
  const modelContext = useModel();
  const selectedModel = selectedModelProp || modelContext.selectedModel;
  const isLight = theme === 'light';
  const currentUid = auth.currentUser?.uid || null;
  const composerOwner = useRef(currentUid);
  const attachmentReadEpoch = useRef(0);

  const [prompt, setPrompt] = useState(() => {
    try {
      return externalPrompt || safeLocalStorage.getItem(getDraftPromptStorageKey(currentUid)) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      const uid = u?.uid || null;
      if (composerOwner.current === uid) return;
      composerOwner.current = uid;
      attachmentReadEpoch.current++;
      setIsUploading(false);
      const saved = safeLocalStorage.getItem(getDraftPromptStorageKey(uid)) || '';
      setPrompt(saved);
      setAttachments([]);
    });
    return () => unsub();
  }, []);

  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { submit, noteDraftEdit } = useComposerSubmission(setPrompt, setAttachments);

  useEffect(() => {
    if (externalPrompt !== undefined && externalPrompt !== '') {
      noteDraftEdit();
      setPrompt(externalPrompt);
      safeLocalStorage.setItem(getDraftPromptStorageKey(auth.currentUser?.uid || null), externalPrompt);
      textareaRef.current?.focus();
    }
  }, [externalPrompt, exampleRevision]);

  const processFileList = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    const epoch = attachmentReadEpoch.current;
    setIsUploading(true);
    try {
      const fileArray = Array.from(files);
      const parsedFiles = await Promise.all(fileArray.map((f) => readFileAsAttachedFile(f)));
      if (attachmentReadEpoch.current === epoch) setAttachments((prev) => [...prev, ...parsedFiles]);
    } catch (err) {
      console.error('Failed to parse attachments:', err);
    } finally {
      if (attachmentReadEpoch.current === epoch) setIsUploading(false);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const imageFiles = extractImagesFromClipboardEvent(e);
    if (imageFiles.length > 0) {
      e.preventDefault();
      const oversized = imageFiles.filter((f) => f.size > MAX_ATTACHMENT_SIZE_BYTES);
      if (oversized.length > 0) {
        alert(`ไฟล์รูปภาพมีขนาดใหญ่เกินกำหนด (${formatFileSize(MAX_ATTACHMENT_SIZE_BYTES)})`);
        return;
      }
      await processFileList(imageFiles);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!prompt.trim() && attachments.length === 0) || blockedByOtherAnalysis || isLoading || !handleSend) return;
    if (!isAuthenticated) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    await submit(prompt, attachments, () => handleSend(prompt, tone, deepReasoning, attachments, reasoningProfile));
  };

  const getFileIcon = (category: string) => {
    switch (category) {
      case 'pdf':
        return <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />;
      case 'data':
        return <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'code':
        return <FileCode className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
      case 'image':
        return <ImageIcon className="w-3.5 h-3.5 text-purple-400 shrink-0" />;
      default:
        return <FileGeneric className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    }
  };

  const hasContent = Boolean(prompt.trim() || attachments.length > 0);

  return (
    <div className="relative w-full max-w-4xl mx-auto">
      <input
        type="file"
        ref={fileInputRef}
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = '';
          void processFileList(files);
        }}
        multiple
        accept=".pdf,.doc,.docx,.txt,.csv,.json,.md,.js,.ts,.tsx,.py,.png,.jpg,.jpeg,.webp,.xlsx,.xls"
        className="hidden"
        id="chat-file-uploader"
      />

      <form
        onSubmit={handleSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) processFileList(e.dataTransfer.files);
        }}
        className={`fk-composer flex flex-col rounded-2xl border transition-colors duration-200 overflow-hidden ${
          isDragging
            ? 'border-amber-500 bg-amber-500/10 shadow-[0_0_28px_rgba(245,158,11,0.28)]'
            : isLight
              ? 'border-slate-200/90 bg-white focus-within:border-amber-400'
              : 'border-white/[0.09] bg-[#171a20] focus-within:border-amber-500/45'
        }`}
      >
        {/* Attached Files Strip */}
        {attachments.length > 0 && (
          <div
            className={`px-3.5 py-2.5 border-b flex flex-wrap gap-2 max-h-32 overflow-y-auto ${
              isLight ? 'border-slate-200/80 bg-slate-50/80' : 'border-white/[0.06] bg-white/[0.02]'
            }`}
          >
            {attachments.map((att) => {
              const category = getFileCategory(att.type, att.name);
              const isImg = category === 'image' && !!att.dataUrl;
              return (
                <div
                  key={att.id}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs transition-all ${
                    isLight
                      ? 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                      : 'bg-[#1A1E2B] border-white/10 text-slate-200'
                  }`}
                >
                  {isImg ? (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="w-5 h-5 rounded object-cover border border-white/10 shrink-0"
                    />
                  ) : (
                    getFileIcon(category)
                  )}
                  <span className="font-mono text-[11px] truncate max-w-[150px]" title={att.name}>
                    {att.name}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">({formatFileSize(att.size)})</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    className="p-0.5 rounded-md hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                    title={`ลบไฟล์ ${att.name}`}
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => setAttachments([])}
              className="text-[11px] text-rose-400 hover:underline px-1.5 py-0.5 self-center cursor-pointer"
            >
              ล้างทั้งหมด
            </button>
          </div>
        )}

        {/* Prompt Textarea */}
        <textarea
          ref={textareaRef}
          value={prompt}
          onPaste={handlePaste}
          onChange={(e) => {
            const val = e.target.value;
            noteDraftEdit();
            setPrompt(val);
            safeLocalStorage.setItem(getDraftPromptStorageKey(auth.currentUser?.uid || null), val);
          }}
          placeholder={
            isDragging
              ? 'วางไฟล์เพื่อแนบเข้าสู่การวิเคราะห์...'
              : 'พิมพ์คำถามหรือแนบไฟล์'
          }
          aria-label="พิมพ์คำถาม"
          rows={2}
          className={`w-full bg-transparent px-4 pt-3.5 pb-2 sm:px-5 sm:pt-4 text-sm sm:text-[15px] resize-none outline-none min-h-[70px] max-h-56 font-sans leading-relaxed ${
            isLight
              ? 'text-slate-900 placeholder:text-slate-400'
              : 'text-[#F5F7FA] placeholder:text-slate-500'
          }`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />

        {/* Unified Action Toolbar */}
        <div
          className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-t ${
            isLight ? 'bg-slate-50/70 border-slate-200/70' : 'bg-black/20 border-white/[0.06]'
          }`}
        >
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              title="แนบไฟล์ (.txt, .md, .json, .docx, รูปภาพ)"
              className={`h-8 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                isLight
                  ? 'text-slate-600 hover:text-amber-700 hover:bg-slate-200/60'
                  : 'text-slate-400 hover:text-amber-300 hover:bg-white/[0.06]'
              }`}
            >
              <Paperclip className="w-4 h-4" />
              <span className="hidden md:inline">แนบไฟล์</span>
              {attachments.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
                  {attachments.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={canUseWebSearch ? onToggleWebSearch : undefined}
              disabled={!canUseWebSearch}
              aria-disabled={!canUseWebSearch}
              title={canUseWebSearch ? (webSearch ? 'การสืบค้นบริบทเปิดอยู่ — คลิกเพื่อปิด' : 'คลิกเพื่อเปิดการสืบค้นบริบท') : 'เข้าสู่ระบบด้วยบัญชีสมาชิกเพื่อค้นเว็บ'}
              className={`h-8 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer shrink-0 ${
                webSearch && canUseWebSearch
                  ? isLight
                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                    : 'bg-sky-500/12 text-sky-300 border-sky-500/30'
                  : isLight
                    ? 'border-transparent text-slate-500 hover:bg-slate-200/60'
                    : 'border-transparent text-slate-400 hover:bg-white/[0.06]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ค้นเว็บ</span>
              {!canUseWebSearch && <span className="text-[10px] font-bold text-amber-500">สมาชิก</span>}
              <span className={`w-1.5 h-1.5 rounded-full ${webSearch && canUseWebSearch ? 'bg-sky-400' : 'bg-slate-500'}`} />
            </button>

            <button
              type="button"
              onClick={handleOpenSettings}
              title="ตั้งค่าโมเดล AI & BYOK API Key"
              className={`h-8 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                isLight
                  ? 'border-slate-200 bg-white text-slate-700 hover:border-amber-300'
                  : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:border-amber-500/35'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="max-w-[96px] sm:max-w-[140px] truncate font-mono text-[11px]">
                {selectedModel || 'deepseek-chat'}
              </span>
            </button>

          </div>

          {/* Right Submit / Guest / Cancel Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {!isAuthenticated && onStartGuest && !isLoading && (
              <button
                type="button"
                onClick={onStartGuest}
                title="เริ่มโหมด Guest ทันทีโดยไม่ต้องสมัครสมาชิก"
                className={`hidden sm:inline-flex h-9 px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 transition-all cursor-pointer ${
                  isLight
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Guest</span>
              </button>
            )}

            {isLoading ? (
              <button
                type="button"
                onClick={handleCancel}
                title="หยุดการวิเคราะห์"
                className="h-9 px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-400 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>หยุด</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={blockedByOtherAnalysis || !hasContent}
                title={!hasContent ? 'กรุณาพิมพ์คำถามหรือแนบไฟล์ก่อนส่ง' : 'ส่งวิเคราะห์ (Enter)'}
                className={`h-9 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                  !hasContent
                    ? isLight
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white/[0.06] text-slate-500 cursor-not-allowed'
                    : 'fk-btn-flame cursor-pointer active:scale-[0.98]'
                }`}
              >
                <span>วิเคราะห์</span>
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};

export const Chatข้อมูลนำเข้า = ChatInput;
