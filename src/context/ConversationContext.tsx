import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AttachedFile, ConversationSession, ConversationTurn, PCAState, CompressedContextSummary } from '../types';
import { safeLocalStorage, safeSessionStorage, purgeLegacyUnscopedStorage } from '../utils/safeStorage';
import { auth, onAuthStateChanged } from '../lib/firebase';
import { fetchWithAuthorization } from '../config/authFetch';
import { sanitizeConversationForFirestore } from '../utils/auditSanitizer';
import { appendTurnPair } from '../utils/conversationTurnMerge';
import { canRetryNewConversation, conversationDeleteMode } from '../utils/conversationSavePolicy';
import { selectOwnedConversationId } from '../utils/conversationSelection';

// Purge legacy un-scoped storage on module load
try {
  purgeLegacyUnscopedStorage();
} catch {}

export interface TrashedConversation {
  id: string;
  title: string;
  recoverUntil: string;
}

interface ConversationContextType {
  conversations: ConversationSession[];
  การสนทนาs: ConversationSession[];
  currentConversationId: string | null;
  activeConversation: ConversationSession | null;
  activeการสนทนา: ConversationSession | null;
  createNewConversation: (title?: string) => string;
  createNewการสนทนา: (title?: string) => string;
  selectConversation: (id: string) => void;
  เลือกการสนทนา: (id: string) => void;
  deleteConversation: (id: string) => Promise<void>;
  canUseTrash: boolean;
  historyPolicyLoaded: boolean;
  activeConversationSaveIssue: 'unavailable' | 'unsynced' | null;
  loadTrash: () => Promise<TrashedConversation[]>;
  restoreConversation: (id: string) => Promise<void>;
  purgeConversation: (id: string) => Promise<'deleted' | 'pending'>;
  deleteการสนทนา: (id: string) => Promise<void>;
  addTurnToActive: (
    userContent: string,
    assistantContent: string,
    pcaState?: PCAState,
    attachments?: AttachedFile[],
    targetSessionId?: string,
    tokensUsed?: number,
    isTokenEstimated?: boolean,
    compressedContext?: CompressedContextSummary,
    durationMs?: number,
    userSentTimestamp?: string,
    assistantReceivedTimestamp?: string,
    model?: string,
    submittedPairId?: string
  ) => void;
  addTurnToActiveการสนทนา: (
    userContent: string,
    assistantContent: string,
    pcaState?: PCAState,
    attachments?: AttachedFile[],
    targetSessionId?: string,
    tokensUsed?: number,
    isTokenEstimated?: boolean,
    compressedContext?: CompressedContextSummary,
    durationMs?: number,
    userSentTimestamp?: string,
    assistantReceivedTimestamp?: string,
    model?: string,
    submittedPairId?: string
  ) => void;
  updateCompressedContext: (sessionId: string, compressedContext: CompressedContextSummary) => void;
  compressActiveSession: () => Promise<void>;
  isCompressingActive: boolean;
  isDrawerOpen: boolean;
  drawerTab: 'history' | 'strategy';
  openDrawer: (tab?: 'history' | 'strategy') => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  setDrawerTab: (tab: 'history' | 'strategy') => void;
  clearAllUserState: (userId?: string | null) => void;
}

const ConversationContext = createContext<ConversationContextType | undefined>(undefined);

const sanitizeSession = (session: ConversationSession) => sanitizeConversationForFirestore(session);

const GENERIC_CONVERSATION_TITLES = new Set([
  'การวิเคราะห์ PCA ใหม่',
  'เซสชันการวิเคราะห์เริ่มต้น',
  'เซสชันการวิเคราะห์',
  'การวิเคราะห์ PCA',
]);

const deriveConversationTitle = (session: ConversationSession): string => {
  const firstUserTurn = (session.turns || []).find(turn => turn.role === 'user' && turn.content?.trim());
  if (!firstUserTurn) {
    return session.title || 'การสนทนาใหม่';
  }
  const normalized = firstUserTurn.content
    .replace(/\s+/g, ' ')
    .replace(/^[#>*\-\s]+/, '')
    .trim();
  if (!normalized) return session.title || 'การสนทนาใหม่';
  const maxLength = 60;
  return normalized.length > maxLength
    ? normalized.slice(0, maxLength).trimEnd() + '…'
    : normalized;
};

const needsConversationTitleMigration = (session: ConversationSession): boolean => {
  const title = (session.title || '').trim();
  return GENERIC_CONVERSATION_TITLES.has(title) && Boolean(
    (session.turns || []).some(turn => turn.role === 'user' && turn.content?.trim())
  );
};

export const getConversationsStorageKey = (userId: string | null): string => {
  const uid = userId && userId.trim() ? userId.trim() : 'guest';
  return `fire_keeper_conversations_user_${uid}`;
};

export const getCurrentConversationKey = (userId: string | null): string => {
  const uid = userId && userId.trim() ? userId.trim() : 'guest';
  return `fire_keeper_current_conversation_id_user_${uid}`;
};

export function persistLocalSessions(
  arg1: string | null | ConversationSession[],
  arg2?: string | null | ConversationSession[]
): void {
  let userId: string | null = null;
  let sessions: ConversationSession[] = [];

  if (Array.isArray(arg1)) {
    sessions = arg1;
    userId = typeof arg2 === 'string' ? arg2 : null;
  } else {
    userId = typeof arg1 === 'string' ? arg1 : null;
    sessions = Array.isArray(arg2) ? arg2 : [];
  }

  try {
    const expectedUserId = userId && userId.trim() ? userId.trim() : 'guest';
    const storageKey = getConversationsStorageKey(expectedUserId);
    const userOnlySessions = sessions.filter(s => s && s.id && s.userId === expectedUserId);
    const serialized = JSON.stringify(userOnlySessions);
    safeLocalStorage.setItem(storageKey, serialized);
    safeSessionStorage.setItem(storageKey, serialized);
  } catch (e) {
    console.warn('[ConversationContext] Failed to persist conversations to local cache', e);
  }
}

export const loadLocalConversationsForUser = (userId: string | null = null): ConversationSession[] => {
  try {
    const expectedUserId = userId && userId.trim() ? userId.trim() : 'guest';
    const storageKey = getConversationsStorageKey(expectedUserId);
    let localSessions: ConversationSession[] = [];

    const localRaw = safeLocalStorage.getItem(storageKey);
    if (localRaw) {
      try {
        const parsed = JSON.parse(localRaw);
        if (Array.isArray(parsed)) localSessions = parsed;
      } catch {}
    } else {
      const sessionRaw = safeSessionStorage.getItem(storageKey);
      if (sessionRaw) {
        try {
          const parsed = JSON.parse(sessionRaw);
          if (Array.isArray(parsed)) localSessions = parsed;
        } catch {}
      }
    }

    return localSessions.filter(s => s && s.id && s.userId === expectedUserId
      && (!s.expires_at || Date.parse(s.expires_at) > Date.now()));
  } catch (e) {
    console.warn('[ConversationContext] Failed to read local cache for user', e);
  }
  return [];
};

export const loadInitialLocalConversations = loadLocalConversationsForUser;

export const ConversationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    return auth.currentUser ? auth.currentUser.uid : null;
  });

  const currentUserIdRef = useRef<string | null>(currentUserId);
  currentUserIdRef.current = currentUserId;

  const authGenerationRef = useRef<number>(0);
  const pendingSessionCreationRef = useRef<Map<string, Promise<void>>>(new Map());
  // Only a local creation with an unconfirmed POST may make a bounded empty-session retry.
  const unconfirmedCreationsRef = useRef(new Map<string, ConversationSession>());
  const unavailableIdsRef = useRef(new Set<string>());
  const seenOwnerRef = useRef<string | null | undefined>(undefined);

  const persistOwnedSessions = (userId: string, sessions: ConversationSession[]) =>
    persistLocalSessions(userId, sessions.filter(session => !unavailableIdsRef.current.has(session.id)));


  const persistNewSession = (session: ConversationSession, errorContext: string) => {
    const initialGeneration = authGenerationRef.current;
    unconfirmedCreationsRef.current.set(session.id, session);
    const pending = fetchWithAuthorization('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizeSession(session)),
    })
      .then((res) => {
        if (authGenerationRef.current !== initialGeneration || session.userId !== currentUserIdRef.current) return;
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
          unconfirmedCreationsRef.current.delete(session.id);
        }
        if (!res.ok) {
          console.warn(`[ConversationContext] ${errorContext} returned HTTP ${res.status}`);
        }
      })
      .catch((err) => {
        console.warn(`[ConversationContext] ${errorContext} failed:`, err);
      })
      .finally(() => {
        if (pendingSessionCreationRef.current.get(session.id) === pending) pendingSessionCreationRef.current.delete(session.id);
      });
    pendingSessionCreationRef.current.set(session.id, pending);
  };

  const [conversations, setConversations] = useState<ConversationSession[]>(() => {
    return loadLocalConversationsForUser(currentUserId);
  });

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [conversationSaveIssues, setConversationSaveIssues] = useState<Record<string, 'unavailable' | 'unsynced'>>({});

  const [currentConversationId, setCurrentConversationId] = useState<string | null>(() => {
    const initial = loadLocalConversationsForUser(currentUserId);
    const lastSavedId = safeLocalStorage.getItem(getCurrentConversationKey(currentUserId));
    return selectOwnedConversationId(initial, currentUserId, lastSavedId);
  });

  const [trashEnabled, setTrashEnabled] = useState<boolean | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'history' | 'strategy'>('history');
  const [isCompressingActive, setIsCompressingActive] = useState<boolean>(false);

  const openDrawer = (tab: 'history' | 'strategy' = 'history') => {
    setDrawerTab(tab);
    setIsDrawerOpen(true);
  };

  const closeDrawer = () => setIsDrawerOpen(false);

  const toggleDrawer = () => {
    if (isDrawerOpen && drawerTab === 'history') {
      setIsDrawerOpen(false);
    } else {
      setDrawerTab('history');
      setIsDrawerOpen(true);
    }
  };

  const clearAllUserState = (userId?: string | null) => {
    const targetUid = userId !== undefined ? userId : currentUserIdRef.current;
    const convKey = getConversationsStorageKey(targetUid);
    const currentConvKey = getCurrentConversationKey(targetUid);
    try {
      safeLocalStorage.removeItem(convKey);
      safeLocalStorage.removeItem(currentConvKey);
      safeSessionStorage.removeItem(convKey);
      safeSessionStorage.removeItem(currentConvKey);
    } catch {}
    if (targetUid === currentUserIdRef.current) {
      setConversations([]);
      setCurrentConversationId(null);
    }
  };

  // Auth State & Cloudflare D1 Authoritative Sync
  useEffect(() => {
    let isCancelled = false;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      const nextUid = user ? user.uid : null;
      if (seenOwnerRef.current === nextUid) return;
      seenOwnerRef.current = nextUid;
      const authGeneration = ++authGenerationRef.current;
      unconfirmedCreationsRef.current.clear();
      unavailableIdsRef.current.clear();
      setConversationSaveIssues({});
      const storedConversationId = safeLocalStorage.getItem(getCurrentConversationKey(nextUid));
      currentUserIdRef.current = nextUid;
      setCurrentUserId(nextUid);
      setTrashEnabled(null);

      if (nextUid) {
        // 1. Instant local cache paint
        const cachedSessions = loadLocalConversationsForUser(nextUid);
        if (!isCancelled && authGenerationRef.current === authGeneration && currentUserIdRef.current === nextUid) {
          setConversations(cachedSessions);
          const orderedCache = [...cachedSessions].sort((a, b) => {
            const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
            const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
            return timeB - timeA;
          });
          setCurrentConversationId(selectOwnedConversationId(orderedCache, nextUid, storedConversationId));
        }

        // 2. Authoritative load from Cloudflare D1 (/api/conversations)
        void (async () => {
          try {
            const response = await fetchWithAuthorization('/api/conversations');
            if (!response.ok) return;
            const body = await response.json();
            if (isCancelled || authGenerationRef.current !== authGeneration || currentUserIdRef.current !== nextUid) {
              return;
            }

            setTrashEnabled(body?.trashEnabled === true);

            const remoteSessions: ConversationSession[] = Array.isArray(body?.conversations)
              ? body.conversations.filter((s: any) => s && s.id && s.userId === nextUid)
              : [];

            remoteSessions.sort((a, b) => {
              const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
              const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
              return timeB - timeA;
            });

            for (const session of remoteSessions) {
              if (needsConversationTitleMigration(session)) {
                const migratedTitle = deriveConversationTitle(session);
                session.title = migratedTitle;
                void fetchWithAuthorization(`/api/conversations/${encodeURIComponent(session.id)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title: migratedTitle, updated_at: session.updated_at }),
                }).catch(() => {});
              }
            }

            let finalSessions = remoteSessions;
            if (finalSessions.length === 0) {
              const defaultSession: ConversationSession = {
                id: 'session-' + crypto.randomUUID(),
                userId: nextUid,
                title: 'เซสชันการวิเคราะห์เริ่มต้น',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                turns: [],
                compressedContext: undefined,
              };
              finalSessions = [defaultSession];
              persistNewSession(defaultSession, 'defaultSessionCreation');
            }

            persistOwnedSessions(nextUid, finalSessions);
            setConversations(finalSessions);
            setCurrentConversationId((prevId) =>
              selectOwnedConversationId(finalSessions, nextUid, prevId, storedConversationId)
            );
          } catch (err) {
            console.warn('[ConversationContext] D1 conversations sync error (using local cache):', err);
          }
        })();
      } else {
        const guestSessions = loadLocalConversationsForUser(null);
        if (!isCancelled && authGenerationRef.current === authGeneration) {
          if (guestSessions.length > 0) {
            setConversations(guestSessions);
            setCurrentConversationId(selectOwnedConversationId(guestSessions, null, storedConversationId));
          } else {
            const freshGuest: ConversationSession = {
              id: 'session-' + crypto.randomUUID(),
              userId: 'guest',
              title: 'เซสชันการวิเคราะห์เริ่มต้น',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              turns: [],
            };
            persistOwnedSessions('guest', [freshGuest]);
            setConversations([freshGuest]);
            setCurrentConversationId(freshGuest.id);
          }
        }
      }
    });

    return () => {
      isCancelled = true;
      seenOwnerRef.current = undefined;
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (currentConversationId) {
      safeLocalStorage.setItem(getCurrentConversationKey(currentUserId), currentConversationId);
    }
  }, [currentConversationId, currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    const syncLocalHistory = (event: StorageEvent) => {
      if (event.key !== getConversationsStorageKey(currentUserId) || currentUserIdRef.current !== currentUserId) return;
      const own = loadLocalConversationsForUser(currentUserId);
      setConversations(own);
      setCurrentConversationId(previous => selectOwnedConversationId(own, currentUserId, previous));
    };
    window.addEventListener('storage', syncLocalHistory);
    return () => window.removeEventListener('storage', syncLocalHistory);
  }, [currentUserId]);

  const createNewConversation = (title = 'การวิเคราะห์ PCA ใหม่'): string => {
    const userId = currentUserIdRef.current || 'guest';
    const newSession: ConversationSession = {
      id: 'session-' + crypto.randomUUID(),
      userId,
      title,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      turns: [],
      compressedContext: undefined,
    };

    setConversations((prev) => {
      const filteredPrev = prev.filter(s => s.userId === userId);
      const updated = [newSession, ...filteredPrev];
      persistOwnedSessions(userId, updated);
      return updated;
    });
    setCurrentConversationId(newSession.id);

    if (userId !== 'guest') {
      persistNewSession(newSession, 'createNewConversation');
    }

    return newSession.id;
  };

  const selectConversation = (id: string) => {
    const userId = currentUserIdRef.current || 'guest';
    if (conversations.some((c) => c.id === id && c.userId === userId)) {
      setCurrentConversationId(id);
    }
    setIsDrawerOpen(false);
  };

  const removeLocalConversation = (userId: string, id: string) => {
    if ((currentUserIdRef.current || 'guest') !== userId) return;
    unconfirmedCreationsRef.current.delete(id);
    unavailableIdsRef.current.delete(id);
    setConversationSaveIssues(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setConversations((prev) => {
      const remaining = prev.filter(session => session.userId === userId && session.id !== id);
      persistOwnedSessions(userId, remaining);
      setCurrentConversationId(previous => previous === id ? remaining[0]?.id ?? null : previous);
      return remaining;
    });
  };

  const loadTrash = async (): Promise<TrashedConversation[]> => {
    const userId = currentUserIdRef.current;
    const generation = authGenerationRef.current;
    if (!userId) return [];
    const response = await fetchWithAuthorization('/api/conversations/trash');
    if (!response.ok) throw new Error('TRASH_LOAD_FAILED');
    const result = await response.json();
    if (currentUserIdRef.current !== userId || authGenerationRef.current !== generation) return [];
    return Array.isArray(result.items) ? result.items : [];
  };

  const deleteConversation = async (id: string): Promise<void> => {
    const userId = currentUserIdRef.current;
    const mode = conversationDeleteMode(userId, Boolean(auth.currentUser?.isGuest), trashEnabled, unavailableIdsRef.current.has(id));
    if (!userId || mode === 'local') {
      removeLocalConversation(userId || 'guest', id);
      return;
    }
    if (mode !== 'trash') throw new Error('TRASH_NOT_AVAILABLE');
    await pendingSessionCreationRef.current.get(id);
    if (currentUserIdRef.current !== userId) throw new Error('SESSION_CHANGED');
    const response = await fetchWithAuthorization(`/api/conversations/${encodeURIComponent(id)}/trash`, { method: 'POST' });
    // A different client may already have removed it. Require successful storage before removing a local draft.
    if (!response.ok) throw new Error('TRASH_MOVE_FAILED');
    removeLocalConversation(userId, id);
  };

  const restoreConversation = async (id: string): Promise<void> => {
    const userId = currentUserIdRef.current;
    const generation = authGenerationRef.current;
    if (!userId) return;
    const response = await fetchWithAuthorization(`/api/conversations/${encodeURIComponent(id)}/restore`, { method: 'POST' });
    if (!response.ok) throw new Error(response.status === 404 ? 'TRASH_EXPIRED' : 'TRASH_RESTORE_FAILED');
    const { conversation } = await response.json();
    if (authGenerationRef.current !== generation || currentUserIdRef.current !== userId) return;
    if (!conversation || conversation.id !== id || conversation.userId !== userId) throw new Error('TRASH_RESTORE_FAILED');
    unavailableIdsRef.current.delete(id);
    setConversationSaveIssues(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setConversations((prev) => {
      const next = [conversation, ...prev.filter((session) => session.id !== id && session.userId === userId)];
      persistOwnedSessions(userId, next);
      return next;
    });
    setCurrentConversationId(previous => previous ?? id);
  };

  const purgeConversation = async (id: string): Promise<'deleted' | 'pending'> => {
    const userId = currentUserIdRef.current;
    if (!userId || unavailableIdsRef.current.has(id)) {
      removeLocalConversation(userId || 'guest', id);
      return 'deleted';
    }
    await pendingSessionCreationRef.current.get(id);
    if (currentUserIdRef.current !== userId) throw new Error('SESSION_CHANGED');
    const response = await fetchWithAuthorization(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error(response.status === 404 ? 'TRASH_EXPIRED' : 'TRASH_PURGE_FAILED');
    removeLocalConversation(userId, id);
    return response.status === 202 ? 'pending' : 'deleted';
  };

  const updateCompressedContext = (sessionId: string, compressedContext: CompressedContextSummary) => {
    if (unavailableIdsRef.current.has(sessionId)) return;
    const userId = currentUserIdRef.current || 'guest';
    setConversations((prev) => {
      const updated = prev.map((s) => {
        if (s.id === sessionId && s.userId === userId) {
          const updatedItem = { ...s, compressedContext, updated_at: new Date().toISOString() };
          if (userId !== 'guest') {
            void fetchWithAuthorization(`/api/conversations/${encodeURIComponent(sessionId)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                compressedContext: sanitizeSession(updatedItem).compressedContext ?? null,
                updated_at: updatedItem.updated_at,
              }),
            }).catch((err) => console.warn('[ConversationContext] updateCompressedContext failed:', err));
          }
          return updatedItem;
        }
        return s;
      });
      persistOwnedSessions(userId, updated);
      return updated;
    });
  };

  const addTurnToActive = (
    userContent: string,
    assistantContent: string,
    pcaState?: PCAState,
    attachments?: AttachedFile[],
    targetSessionId?: string,
    tokensUsed?: number,
    isTokenEstimated?: boolean,
    compressedContext?: CompressedContextSummary,
    durationMs?: number,
    userSentTimestamp?: string,
    assistantReceivedTimestamp?: string,
    model?: string,
    submittedPairId?: string
  ) => {
    const targetId = targetSessionId || currentConversationId;
    if (!targetId) return;
    const userId = currentUserIdRef.current || 'guest';

    const nowIso = new Date().toISOString();
    const userIso = userSentTimestamp || (pcaState as any)?.start_time || nowIso;
    const assistantIso = assistantReceivedTimestamp || (pcaState as any)?.end_time || nowIso;
    let calculatedDuration = durationMs;
    if (calculatedDuration === undefined && pcaState?.execution_time_ms) calculatedDuration = pcaState.execution_time_ms;
    if (calculatedDuration === undefined) {
      const diff = new Date(assistantIso).getTime() - new Date(userIso).getTime();
      if (diff >= 0) calculatedDuration = diff;
    }
    const fallbackStoredModel = safeLocalStorage.getItem('fire_keeper_selected_model');
    const resolvedModel = model || pcaState?.llm_model || fallbackStoredModel || 'deepseek-chat';
    const pairId = submittedPairId || `turn-${crypto.randomUUID()}`;
    const userTurn: ConversationTurn = {
      id: `${pairId}-user`,
      role: 'user',
      content: userContent,
      attachments,
      timestamp: userIso,
      model: resolvedModel,
    };
    const assistantTurn: ConversationTurn = {
      id: `${pairId}-assistant`,
      role: 'assistant',
      content: assistantContent,
      pcaState: pcaState ? { ...pcaState, llm_model: pcaState.llm_model || resolvedModel } : undefined,
      model: resolvedModel,
      tokensUsed,
      isTokenEstimated,
      timestamp: assistantIso,
      durationMs: calculatedDuration,
      userSentTimestamp: userIso,
    };
    const displayTitle = userContent.trim()
      ? (() => {
          const normalized = userContent
            .replace(/\s+/g, ' ')
            .replace(/^[#>*\-\s]+/, '')
            .trim();
          const maxLength = 60;
          return normalized.length > maxLength
            ? normalized.slice(0, maxLength).trimEnd() + '…'
            : normalized;
        })()
      : (attachments && attachments.length > 0 ? `วิเคราะห์ไฟล์: ${attachments[0].name}` : 'การวิเคราะห์ PCA');

    const currentSession = conversationsRef.current.find(session => session.id === targetId && session.userId === userId);
    const localCreation = unconfirmedCreationsRef.current.get(targetId);
    const isFirstTurn = (currentSession ?? localCreation)?.turns.length === 0;
    const generation = authGenerationRef.current;
    const isSameOwner = () => (currentUserIdRef.current || 'guest') === userId && authGenerationRef.current === generation;

    if (userId !== 'guest' && !unavailableIdsRef.current.has(targetId)) {
      void (async () => {
        await pendingSessionCreationRef.current.get(targetId);
        if (!isSameOwner()) return;
        const cleanPair = sanitizeSession({ turns: [userTurn, assistantTurn] } as ConversationSession).turns;
        const patch = () => fetchWithAuthorization(`/api/conversations/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appendTurns: cleanPair,
            updated_at: nowIso,
            ...(isFirstTurn ? { title: displayTitle } : {}),
            ...(compressedContext
              ? { compressedContext: sanitizeSession({ compressedContext } as ConversationSession).compressedContext }
              : {}),
          }),
        });
        let patchRes = await patch();
        if (!isSameOwner()) return;
        const localNew = unconfirmedCreationsRef.current.get(targetId);
        if (patchRes.status === 404 && canRetryNewConversation(localNew, userId, trashEnabled, Date.now())) {
          // The Worker fences deleted IDs. Never POST an existing conversation or its transcript.
          unconfirmedCreationsRef.current.delete(targetId);
          const created = await fetchWithAuthorization('/api/conversations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sanitizeSession(localNew)),
          });
          if (!isSameOwner()) return;
          if (created.ok) patchRes = await patch();
        }
        if (!isSameOwner()) return;
        if (patchRes.status === 404) {
          // This may be a deletion from another device. Do not recreate the original,
          // persist it again, or hide the newly received answer. Offer that turn in
          // memory only, without older history/Trace, until the user leaves or reloads.
          unavailableIdsRef.current.add(targetId);
          unconfirmedCreationsRef.current.delete(targetId);
          setConversationSaveIssues(prev => ({ ...prev, [targetId]: 'unavailable' }));
          setConversations(prev => {
            if (!isSameOwner()) return prev;
            const next = prev.map(session => session.id === targetId && session.userId === userId ? {
              ...session,
              title: displayTitle,
              turns: [userTurn, { ...assistantTurn, pcaState: undefined }],
              compressedContext: undefined,
            } : session);
            persistOwnedSessions(userId, next);
            return next;
          });
        } else if (!patchRes.ok) {
          setConversationSaveIssues(prev => ({ ...prev, [targetId]: 'unsynced' }));
          console.warn('[ConversationContext] addTurnToActive save failed:', patchRes.status);
        } else {
          unconfirmedCreationsRef.current.delete(targetId);
          setConversationSaveIssues(prev => {
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
        }
      })().catch((err) => {
        if (isSameOwner()) setConversationSaveIssues(prev => ({ ...prev, [targetId]: 'unsynced' }));
        console.warn('[ConversationContext] addTurnToActive persist failed:', err);
      });
    }

    setConversations((prev) => {
      let found = false;
      const updated = prev.map((session) => {
        if (session.id === targetId && session.userId === userId) {
          found = true;
          return appendTurnPair(session, userTurn, assistantTurn, displayTitle, compressedContext);
        }
        return session;
      });

      if (found) {
        persistOwnedSessions(userId, updated);
        return updated;
      }
      return prev;
    });
  };

  const activeConversation =
    conversations.find((c) => c.id === currentConversationId && c.userId === (currentUserId || 'guest')) || null;

  const compressActiveSession = async () => {
    const userId = currentUserIdRef.current || 'guest';
    setIsCompressingActive(true);
    try {
      let targetId = currentConversationId;
      if (!targetId || !conversations.some((c) => c.id === targetId && c.userId === userId)) {
        targetId = createNewConversation();
      }
      if (unavailableIdsRef.current.has(targetId)) return;
      const targetSession = conversations.find((c) => c.id === targetId && c.userId === userId) || activeConversation;
      const history = targetSession ? targetSession.turns || [] : [];
      const existingCompressed = targetSession ? targetSession.compressedContext : undefined;

      const response = await fetchWithAuthorization('/api/compress-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: targetId,
          history,
          existingCompressed,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.compressedContext && targetId) {
          updateCompressedContext(targetId, data.compressedContext);
        }
      }
    } catch (err) {
      console.error('Failed to compress active session:', err);
    } finally {
      setIsCompressingActive(false);
    }
  };

  return (
    <ConversationContext.Provider
      value={{
        conversations,
        การสนทนาs: conversations,
        currentConversationId,
        activeConversation,
        activeการสนทนา: activeConversation,
        createNewConversation,
        createNewการสนทนา: createNewConversation,
        selectConversation,
        เลือกการสนทนา: selectConversation,
        deleteConversation,
        canUseTrash: conversationDeleteMode(currentUserId, Boolean(auth.currentUser?.isGuest), trashEnabled) === 'trash',
        historyPolicyLoaded: conversationDeleteMode(currentUserId, Boolean(auth.currentUser?.isGuest), trashEnabled) !== null,
        activeConversationSaveIssue: activeConversation ? conversationSaveIssues[activeConversation.id] ?? null : null,
        loadTrash,
        restoreConversation,
        purgeConversation,
        deleteการสนทนา: deleteConversation,
        addTurnToActive,
        addTurnToActiveการสนทนา: addTurnToActive,
        updateCompressedContext,
        compressActiveSession,
        isCompressingActive,
        isDrawerOpen,
        drawerTab,
        openDrawer,
        closeDrawer,
        toggleDrawer,
        setDrawerTab,
        clearAllUserState,
      }}
    >
      {children}
    </ConversationContext.Provider>
  );
};

export const useConversation = () => {
  const context = useContext(ConversationContext);
  if (!context) {
    throw new Error('useConversation must be used within a ConversationProvider');
  }
  return context;
};
