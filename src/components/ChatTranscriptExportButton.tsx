import { useState } from 'react';
import { fetchWithAuthorization } from '../config/authFetch';
import type { ConversationTurn, PCAState } from '../types';
import { exportToHtmlReport } from '../utils/exportUtils';
import { CHAT_EXPORT_FORMATS, chatExportBaseName, downloadChatTextExport, type ChatExportFormat } from '../utils/chatFileExport';
import { AndroidTextReportUnavailable } from '../utils/androidReportExport';

interface Props {
  turns: ConversationTurn[];
  pcaState: PCAState | null;
  canFetchTrace: boolean;
}

export function ChatTranscriptExportButton({ turns, pcaState, canFetchTrace }: Props) {
  const [busy, setBusy] = useState<ChatExportFormat | null>(null);
  const [error, setError] = useState('');
  const handleExport = async (format: ChatExportFormat) => {
    const fetchRecordedTrace = canFetchTrace ? fetchWithAuthorization : undefined;
    setBusy(format);
    setError('');
    try {
      if (format === 'html') {
        await exportToHtmlReport(turns, pcaState, [], {
          includeConversation: true, includePcaState: true, includeMemories: false, includeTrace: true,
          reportCategory: 'full_combined', offlineChat: { startIndex: 0, fetchRecordedTrace },
        }, chatExportBaseName(turns, 'chat'), undefined, 'conversation-turns-container');
      } else {
        await downloadChatTextExport(turns, 'chat', format, fetchRecordedTrace);
      }
    } catch (e) {
      setError(e instanceof AndroidTextReportUnavailable
        ? 'แอป Android รุ่นนี้ยังไม่รองรับ MD/TXT กรุณาเปิดเว็บใน Chrome เพื่อส่งออก'
        : 'ส่งออกไม่สำเร็จ กรุณาลองใหม่');
    } finally { setBusy(null); }
  };
  return <>
    {CHAT_EXPORT_FORMATS.map(format => <button key={format} type="button" disabled={busy !== null}
      aria-label={'ส่งออกทั้งแชท ' + format.toUpperCase()} onClick={() => void handleExport(format)}
      className="min-h-11 rounded-lg px-2 text-left text-xs hover:bg-slate-500/10 disabled:opacity-50">
      {busy === format ? 'กำลังส่งออก...' : 'ส่งออก ' + format.toUpperCase()}
    </button>)}
    {error && <p role="alert" className="px-2 text-xs text-amber-600">{error}</p>}
  </>;
}
