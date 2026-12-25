import { fetchWithAuthorization } from '../config/authFetch';
import type { ConversationTurn, PCAState } from '../types';
import { exportToHtmlReport } from '../utils/exportUtils';

interface Props {
  turns: ConversationTurn[];
  pcaState: PCAState | null;
  canFetchTrace: boolean;
}

// This control is mounted only when a transcript exists. Keep the report
// generator out of the public entry while preserving the immediate click
// semantics (no new deferred import between selecting a chat and exporting it).
export function ChatTranscriptExportButton({ turns, pcaState, canFetchTrace }: Props) {
  return (
    <button
      type="button"
      onClick={() => exportToHtmlReport(
        turns, pcaState, [],
        {
          includeConversation: true,
          includePcaState: true,
          includeMemories: false,
          includeTrace: true,
          reportCategory: 'full_combined',
          offlineChat: { startIndex: 0, fetchRecordedTrace: canFetchTrace ? fetchWithAuthorization : undefined },
        },
        `FIRE-KEEPER-Transcript-${new Date().toISOString().slice(0, 10)}`, undefined, 'conversation-turns-container'
      )}
      className="min-h-11 rounded-lg px-2 text-left text-xs hover:bg-slate-500/10"
    >
      ส่งออก HTML
    </button>
  );
}
