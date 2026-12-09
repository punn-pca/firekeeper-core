import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AttachedFile, ConversationSession, ConversationTurn, PCAState, CompressedContextSummary } from '../types';
import { safeLocalStorage, safeSessionStorage, purgeLegacyUnscopedStorage } from '../utils/safeStorage';
import { auth, onAuthStateChanged } from '../lib/firebase';
import { fetchWithAuthorization } from '../config/authFetch';
import { sanitizeConversationForFirestore } from '../utils/auditSanitizer';
import { appendTurnPair } from '../utils/conversationTurnMerge';

// Purge legacy un-scoped storage on module load
try {
  purgeLegacyUnscopedStorage();
} catch {}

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
    model?: string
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
    model?: string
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

    return localSessions.filter(s => s && s.id && s.userId === expectedUserId);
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

  const persistNewSession = (session: ConversationSession, errorContext: string) => {
    const pending = fetchWithAuthorization('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizeSession(session)),
    })
      .then((res) => {
        if (!res.ok) {
          console.warn(`[ConversationContext] ${errorContext} returned HTTP ${res.status}`);
        }
      })
      .catch((err) => {
        console.warn(`[ConversationContext] ${errorContext} failed:`, err);
      })
      .finally(() => {
        pendingSessionCreationRef.current.delete(session.id);
      });
    pendingSessionCreationRef.current.set(session.id, pending);
  };

  const [conversations, setConversations] = useState<ConversationSession[]>(() => {
    return loadLocalConversationsForUser(currentUserId);
  });

  const [currentConversationId, setCurrentConversationId] = useState<string | null>(() => {
    const initial = loadLocalConversationsForUser(currentUserId);
    const lastSavedId = safeLocalStorage.getItem(getCurrentConversationKey(currentUserId));
    if (lastSavedId && initial.some(s => s.id === lastSavedId)) {
      return lastSavedId;
    }
    return initial.length > 0 ? initial[0].id : null;
  });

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
      const authGeneration = ++authGenerationRef.current;
      const nextUid = user ? user.uid : null;
      currentUserIdRef.current = nextUid;
      setCurrentUserId(nextUid);

      if (nextUid) {
        // 1. Instant local cache paint
        const cachedSessions = loadLocalConversationsForUser(nextUid);
        if (!isCancelled && authGenerationRef.current === authGeneration && currentUserIdRef.current === nextUid) {
          setConversations(cachedSessions);
          if (cachedSessions.length > 0) {
            const latestCached = [...cachedSessions].sort((a, b) => {
              const timeA = new Date(a.updated_at || a.created_at || 0).getTime();
              const timeB = new Date(b.updated_at || b.created_at || 0).getTime();
              return timeB - timeA;
            })[0];
            setCurrentConversationId(latestCached?.id || cachedSessions[0].id);
          }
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

            persistLocalSessions(nextUid, finalSessions);
            setConversations(finalSessions);
            setCurrentConversationId((prevId) => {
              if (prevId && finalSessions.some((s) => s.id === prevId && s.userId === nextUid)) {
                return prevId;
              }
              return finalSessions.length > 0 ? finalSessions[0].id : null;
            });
          } catch (err) {
            console.warn('[ConversationContext] D1 conversations sync error (using local cache):', err);
          }
        })();
      } else {
        const guestSessions = loadLocalConversationsForUser(null);
        if (!isCancelled && authGenerationRef.current === authGeneration) {
          if (guestSessions.length > 0) {
            setConversations(guestSessions);
            setCurrentConversationId(guestSessions[0].id);
          } else {
            const freshGuest: ConversationSession = {
              id: 'session-' + crypto.randomUUID(),
              userId: 'guest',
              title: 'เซสชันการวิเคราะห์เริ่มต้น',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              turns: [],
            };
            persistLocalSessions('guest', [freshGuest]);
            setConversations([freshGuest]);
            setCurrentConversationId(freshGuest.id);
          }
        }
      }
    });

    return () => {
      isCancelled = true;
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (currentConversationId) {
      safeLocalStorage.setItem(getCurrentConversationKey(currentUserId), currentConversationId);
    }
  }, [currentConversationId, currentUserId]);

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
      persistLocalSessions(userId, updated);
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

  const deleteConversation = async (id: string): Promise<void> => {
    const userId = currentUserIdRef.current || 'guest';

    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id && c.userId === userId);
      let nextSessions = filtered;

      if (filtered.length === 0) {
        const freshId = 'session-' + crypto.randomUUID();
        const freshSession: ConversationSession = {
          id: freshId,
          userId,
          title: 'เซสชันการวิเคราะห์เริ่มต้น',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          turns: [],
        };
        if (userId !== 'guest') {
          persistNewSession(freshSession, 'freshSessionCreationOnDeleteAll');
        }
        setCurrentConversationId(freshId);
        nextSessions = [freshSession];
      } else if (currentConversationId === id) {
        setCurrentConversationId(filtered[0].id);
      }

      persistLocalSessions(userId, nextSessions);
      return nextSessions;
    });

    if (userId !== 'guest') {
      try {
        await fetchWithAuthorization(`/api/conversations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      } catch (err) {
        console.warn('[ConversationContext] Delete failed:', err);
      }
    }
  };

  const updateCompressedContext = (sessionId: string, compressedContext: CompressedContextSummary) => {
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
      persistLocalSessions(userId, updated);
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
    model?: string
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
    const fallbackStoredModel = typeof window !== 'undefined' ? localStorage.getItem('fire_keeper_selected_model') : null;
    const resolvedModel = model || pcaState?.llm_model || fallbackStoredModel || 'deepseek-chat';
    const pairId = `turn-${crypto.randomUUID()}`;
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

    const isFirstTurn = conversations.some(
      session => session.id === targetId && session.userId === userId && session.turns.length === 0
    );

    if (userId !== 'guest') {
      void (async () => {
        await pendingSessionCreationRef.current.get(targetId);
        const cleanPair = sanitizeSession({ turns: [userTurn, assistantTurn] } as ConversationSession).turns;
        const patchRes = await fetchWithAuthorization(`/api/conversations/${encodeURIComponent(targetId)}`, {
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
        // If session did not exist on D1 yet (e.g., created offline), upsert full session
        if (patchRes.status === 404) {
          await fetchWithAuthorization('/api/conversations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: targetId,
              userId,
              title: displayTitle,
              turns: cleanPair,
              compressedContext,
              created_at: userIso,
              updated_at: nowIso,
            }),
          });
        }
      })().catch((err) => console.warn('[ConversationContext] addTurnToActive persist failed:', err));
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
        persistLocalSessions(userId, updated);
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
export const การสนทนาProvider = ConversationProvider;
export const useการสนทนา = useConversation;
