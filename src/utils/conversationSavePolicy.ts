import type { ConversationSession } from '../types';

export function canRetryNewConversation(
  session: ConversationSession | undefined,
  userId: string,
  trashEnabled: boolean | null,
  now: number,
): session is ConversationSession {
  if (!session || session.userId !== userId || trashEnabled !== true || session.turns.length || session.expires_at) {
    return false;
  }
  // Capture only known local creations; the Worker rejects stale timestamps,
  // deleted identifiers and updates that would overwrite existing turns.
  const age = now - Date.parse(session.created_at);
  return Number.isFinite(age) && age >= 0 && age < 10 * 60_000;
}

export type ConversationDeleteMode = 'trash' | 'permanent' | 'local';

export function conversationDeleteMode(
  userId: string | null,
  isGuest: boolean,
  trashEnabled: boolean | null,
  ephemeral = false,
): ConversationDeleteMode | null {
  if (ephemeral || !userId) return 'local';
  if (isGuest || trashEnabled === false) return 'permanent';
  return trashEnabled === true ? 'trash' : null;
}
