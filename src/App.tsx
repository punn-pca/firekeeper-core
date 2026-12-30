import { fetchWithAuthorization } from './config/authFetch';
import type { HumanDecisionFollowupReference } from './shared/contracts/humanDecisionFollowup';
import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { MinimalHeader } from './components/MinimalHeader';
import { NavigationDrawer } from './components/NavigationDrawer';
import { ChatInput } from './components/ChatInput';
import { MessageSkeleton } from './components/Skeletons';
import { safeLocalStorage, safeSessionStorage, getDraftPromptStorageKey } from './utils/safeStorage';
import { getSafePathname } from './utils/safeLocation';
import { auth, onAuthStateChanged, signInAsGuest } from './lib/firebase';
import { trackAnalysisStarted, trackAnalysisCompleted, trackAnalysisFailed, trackPageView } from './lib/analytics';
import { recordPcaAuditLog } from './services/usageTracker';
import { verifyAdminStatusAsync, checkIsAdminSync } from './config/adminConfig';

import { Footer } from './components/Footer';
import { ScrollControls } from './components/ScrollControls';
import { ConversationDrawer } from './components/ConversationDrawer';
import { CleanChatIntro, CleanChatSessionBar, PendingChatQuestion } from './components/CleanChatChrome';
import { ExamplePromptCards } from './components/ExamplePromptCards';
import { LandingPage } from './components/LandingPage';
import { TaxonomyTag } from './components/TaxonomyTag';
import { INFORMATION_TAXONOMY_LIST, TAXONOMY_PILLARS, TaxonomyPillar } from './utils/taxonomyTokens';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AttachedFile, การสนทนาTurn, PCAState, ToneMode, ReasoningProfile } from './types';
import { SamplePrompt } from './data/pcaDefaults';
import { Flame, Trash2, Brain, Sparkles, RefreshCw, AlertTriangle, Download, ShieldCheck, Activity, Plus, LayoutGrid, ChevronUp, EyeOff, Eye, LogIn, Lock, ArrowUp, ArrowDown, FileText } from 'lucide-react';

import { ConversationProvider, useConversation } from './context/ConversationContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ModelProvider, useModel } from './context/ModelContext';
import { APP_CONFIG, getApiEndpoint } from './config/env';
import { formatUnfinishedAnswer, readAnalysisStream } from './utils/readAnalysisStream';
import { useAnswerStartScroll } from './hooks/useAnswerStartScroll';
import { estimateTokenCount } from './utils/tokenUtils';
import { getThemeTokens } from './utils/themeTokens';
import { useMemoryBank } from './services/useMemoryBank';
import { AccountPlan } from './services/planEntitlements';

// Lazy-loaded heavy Application Layer components to keep Public Layer light & resilient
// Keep markdown, Trace/report rendering and authenticated workspace views off
// the public landing route. The desktop composer and header stay interactive
// while a saved or streaming answer's component is fetched.
const Home = lazy(() => import('./components/Home').then(m => ({ default: m.Home })));
const DecisionHistoryDashboard = lazy(() => import('./components/DecisionHistoryDashboard').then(m => ({ default: m.DecisionHistoryDashboard })));
const MobileChatLayout = lazy(() => import('./components/MobileChatLayout').then(m => ({ default: m.MobileChatLayout })));
const MessageBubble = lazy(() => import('./components/MessageBubble').then(m => ({ default: m.MessageBubble })));
const StreamingMessageBubble = lazy(() => import('./components/MessageBubble').then(m => ({ default: m.StreamingMessageBubble })));
const ChatTranscriptExportButton = lazy(() => import('./components/ChatTranscriptExportButton').then(m => ({ default: m.ChatTranscriptExportButton })));
const AdminUsageDashboard = lazy(() => import('./components/AdminUsageDashboard').then(m => ({ default: m.AdminUsageDashboard })));
const MemoryManager = lazy(() => import('./components/MemoryManager').then(m => ({ default: m.MemoryManager })));
const PunnPcaCanonicalPage = lazy(() => import('./components/PunnPcaCanonicalPage').then(m => ({ default: m.PunnPcaCanonicalPage })));
const AboutPunnPage = lazy(() => import('./components/AboutPunnPage').then(m => ({ default: m.AboutPunnPage })));
const ChatSettingsModal = lazy(() => import('./components/ChatSettingsModal').then(m => ({ default: m.ChatSettingsModal })));
const ShareModal = lazy(() => import('./components/ShareModal').then(m => ({ default: m.ShareModal })));
const AuthModal = lazy(() => import('./components/AuthModal').then(m => ({ default: m.AuthModal })));
const GlossaryModal = lazy(() => import('./components/GlossaryModal').then(m => ({ default: m.GlossaryModal })));
const PrivacyTermsPage = lazy(() => import('./components/Legal').then(m => ({ default: m.PrivacyTermsPage })));
const FirekeeperPublicationPage = lazy(() => import('./components/FirekeeperPublicationPage').then(m => ({ default: m.FirekeeperPublicationPage })));
const WhitepaperPage = lazy(() => import('./components/WhitepaperPage').then(m => ({ default: m.WhitepaperPage })));
const PlansPage = lazy(() => import('./components/PlansPage').then(m => ({ default: m.PlansPage })));
const AdminConsolePage = lazy(() => import('./components/AdminConsolePage').then(m => ({ default: m.AdminConsolePage })));
const GettingStartedGuide = lazy(() => import('./components/GettingStartedGuide').then(m => ({ default: m.GettingStartedGuide })));
const FloodAiLab = lazy(() => import('./components/FloodAiLab').then(m => ({ default: m.FloodAiLab })));
const DocumentResourcesPage = lazy(() => import('./components/DocumentResourcesPage').then(m => ({ default: m.DocumentResourcesPage })));

export type DashboardLayer = 'executive' | 'analyst' | 'governance' | 'auditor' | 'developer';
export type AppTabType = 'landing' | 'home' | 'chat' | 'memory' | 'guide' | 'docs' | 'whitepaper' | 'plans' | 'developers' | 'admin' | 'punn-pca' | 'about' | 'privacy-terms' | 'publication' | 'flood-ai' | 'resources';

function SuspenseFallback({ text = '' }: { text?: string }) {
  // Public routes should never present a blocking "loading page".
  // Keep the fallback visually neutral while a lazy chunk is fetched.
  return (
    <div
      role="status"
      aria-label={text || 'กำลังโหลด'}
      className="w-full min-h-[120px] flex items-center justify-center px-4 py-8"
    >
      <div className="w-full max-w-3xl space-y-3 fk-route-loading-art" aria-hidden="true">
        <div className="h-3 w-1/4 rounded bg-slate-300/50 dark:bg-slate-700/60" />
        <div className="h-8 w-2/3 rounded-lg bg-slate-300/50 dark:bg-slate-700/60" />
        <div className="h-3 w-full rounded bg-slate-200/70 dark:bg-slate-800/70" />
        <div className="h-3 w-5/6 rounded bg-slate-200/70 dark:bg-slate-800/70" />
      </div>
    </div>
  );
}

function getInitialTabFromLocation(): AppTabType {
  try {
    const pathname = getSafePathname().toLowerCase();
    const hash = (typeof window !== 'undefined' ? window.location.hash : '').toLowerCase();
    
    // Check if user has already entered the workspace once
    let hasSeenLanding = false;
    try {
      hasSeenLanding = localStorage.getItem('fire_keeper_has_seen_landing') === 'true';
    } catch (e) {}

    if (pathname === '/resources' || pathname === '/document-resources' || hash === '#resources') return 'resources';
    if (pathname === '/flood-ai' || hash === '#flood-ai') return 'flood-ai';
    if (pathname === '/publication' || pathname === '/book' || hash === '#publication' || hash === '#book') {
      return 'publication';
    }
    if (pathname === '/about' || pathname === '/about-punn' || hash === '#about' || hash === '#about-punn') {
      return 'about';
    }
    if (pathname === '/punn-pca' || pathname === '/pca' || hash === '#punn-pca' || hash === '#pca') {
      return 'punn-pca';
    }
    if (pathname === '/whitepaper' || hash === '#whitepaper') {
      return 'whitepaper';
    }
    if (pathname === '/plans' || hash === '#plans') return 'plans';
    if (pathname === '/guide' || pathname === '/getting-started' || hash === '#guide') return 'guide';
    if (pathname === '/docs' || hash === '#docs') {
      return 'docs';
    }
    if (pathname === '/developers' || pathname === '/developer' || hash === '#developers' || hash === '#developer') {
      return 'developers';
    }
    if (pathname === '/admin' || pathname === '/admin-dashboard' || hash === '#admin' || hash === '#admin-dashboard' || hash === '#admin-usage') {
      return 'admin';
    }
    if (pathname === '/chat' || hash === '#chat') {
      return 'chat';
    }
    if (pathname === '/memory' || hash === '#memory') {
      return 'memory';
    }
    if (pathname === '/privacy-terms' || pathname === '/privacy' || pathname === '/terms' || pathname === '/security' || hash === '#privacy' || hash === '#terms') {
      return 'privacy-terms';
    }
    if (pathname === '/home' || hash === '#home') {
      return 'home';
    }

    // Check if running inside React Native WebView (APK App)
    const isReactNativeWebView = typeof window !== 'undefined' && Boolean((window as any).ReactNativeWebView);
    if (isReactNativeWebView) {
      return 'chat';
    }

    // Default case for root path "/", empty path, or android asset path
    if (pathname === '/' || pathname === '' || pathname.includes('android_asset') || pathname.endsWith('index.html')) {
      // Root always starts at the public landing page. Chat is still directly accessible via /chat or #chat.
      return 'landing';
    }
  } catch (e) {
    console.warn('[Router] Error resolving initial route:', e);
  }
  return 'landing';
}

function MainWorkspace() {

  const fetchWithAuthลองใหม่ = async (url: string, options: RequestInit = {}): Promise<Response> => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('User not authenticated');
    const response = await fetchWithAuthorization(url, options);
    if (response.status !== 401 || auth.currentUser?.uid !== uid || options.signal?.aborted) return response;
    const headers = new Headers(options.headers);
    headers.set('X-Refresh-Token', 'true');
    return fetchWithAuthorization(url, { ...options, headers });
  };

  const { theme } = useTheme();
  const isLight = theme === 'light';
  const tokens = getThemeTokens(isLight);

  const {
    selectedModel,
    setSelectedModel,
    ollamaUrl,
    setOllamaUrl,
    activeProvider,
    activeConfig,
    providerConfigs,
    modelDetails
  } = useModel();

  const [activeTab, setActiveTab] = useState<AppTabType>(() => getInitialTabFromLocation());
  const [isกำลังวิเคราะห์, setIsกำลังวิเคราะห์] = useState(false);
  const [streamingStage, setStreamingStage] = useState<string>('');
  const [streamingResponseText, setStreamingResponseText] = useState<string>('');
  const [streamingTokens, setStreamingTokens] = useState<number>(0);
  const [isTokenEstimated, setIsTokenEstimated] = useState<boolean>(true);
  const [workspaceError, setErrorMessage] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<{ uid: string; sessionId: string; text: string } | null>(null);
  const [isGlossaryOpen, setIsGlossaryOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isChatBoxCollapsed, setIsChatBoxCollapsed] = useState(false);
  const [isตั้งค่าModalOpen, setIsตั้งค่าModalOpen] = useState(false);
  const [isChatFooterVisible, setIsChatFooterVisible] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(() => auth.currentUser);
  const memoryBank = useMemoryBank(currentUser, activeTab === 'memory');
  const [accountPlan, setAccountPlan] = useState<AccountPlan | null>(null);
  const canUseWebSearch = Boolean(!currentUser?.isGuest && accountPlan?.features?.includes('web_search'));
  const [isAdmin, setIsAdmin] = useState<boolean>(() => checkIsAdminSync(auth.currentUser));

  const refreshAccountPlan = useCallback(async (signal?: AbortSignal) => {
    if (!currentUser) { setAccountPlan(null); return; }
    const uid = currentUser.uid;
    if (auth.currentUser?.uid !== uid) return;
    const epoch = workspaceAuthEpoch.current;
    const stillActive = () => !signal?.aborted && auth.currentUser?.uid === uid && workspaceAuthEpoch.current === epoch;
    try {
      const response = await fetchWithAuthลองใหม่('/api/account/plan', { signal, cache: 'no-store' });
      const data = response.ok ? await response.json() : null;
      if (!stillActive()) return;
      setAccountPlan(data);
      // The server remains authoritative for both entitlements and admin status.
      if (typeof data?.isAdmin === 'boolean') setIsAdmin(data.isAdmin);
    } catch {
      if (stillActive()) setAccountPlan(null);
    }
  }, [currentUser]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshAccountPlan(controller.signal);
    return () => controller.abort();
  }, [refreshAccountPlan]);
  const [exampleRevision, setExampleRevision] = useState(0);
  const prepareExample = (prompt: string) => { setDraftPrompt(prompt); setExampleRevision(value => value + 1); };
  const [draftPrompt, setDraftPrompt] = useState<string>(() => {
    try {
      const uid = auth.currentUser?.uid || null;
      return safeLocalStorage.getItem(getDraftPromptStorageKey(uid)) || '';
    } catch {
      return '';
    }
  });
  const [hasBackendDeepSeekKey, setHasBackendDeepSeekKey] = useState<boolean>(false);
  const [isMobileView, setIsMobileView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).ReactNativeWebView) || window.innerWidth < 768;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobileView(Boolean((window as any).ReactNativeWebView) || window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const updateAppHeight = () => {
      const vh = typeof window !== 'undefined' && window.visualViewport ? window.visualViewport.height : window.innerHeight;
      document.documentElement.style.setProperty('--app-height', `${vh}px`);
    };
    updateAppHeight();
    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateAppHeight);
      window.visualViewport.addEventListener('scroll', updateAppHeight);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', updateAppHeight);
    }
    return () => {
      if (typeof window !== 'undefined' && window.visualViewport) {
        window.visualViewport.removeEventListener('resize', updateAppHeight);
        window.visualViewport.removeEventListener('scroll', updateAppHeight);
      } else if (typeof window !== 'undefined') {
        window.removeEventListener('resize', updateAppHeight);
      }
    };
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const workspaceOwnerRef = useRef<string | null | undefined>(undefined);
  const workspaceAuthEpoch = useRef(0);

  const handleยกเลิกAnalysis = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  useEffect(() => {
    fetch(getApiEndpoint('/api/config/status'))
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.hasDeepSeekKey) {
          setHasBackendDeepSeekKey(true);
        }
      })
      .catch((err) => console.warn('Could not fetch backend config status:', err));
  }, []);

  // Track authenticated workspace and admin status.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const uid = user?.uid || null;
      const changed = workspaceOwnerRef.current !== uid;
      workspaceOwnerRef.current = uid;
      const epoch = ++workspaceAuthEpoch.current;
      setCurrentUser(user);
      if (changed) {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        setIsกำลังวิเคราะห์(false);
        setPendingQuestion(null);
        setSubmittedPair(null);
        setStreamingStage('');
        setStreamingResponseText('');
        setStreamingTokens(0);
        setAnalysisError(null);
        setErrorMessage(null);
        setAccountPlan(null);
        setIsAdmin(false);
        // Rehydrate only on an account change, not a same-account auth refresh.
        setDraftPrompt(safeLocalStorage.getItem(getDraftPromptStorageKey(uid)) || '');
      }

      if (user) {
        // Prefer the server-authoritative admin claim used by protected /api/admin/*
        // routes. Client Firestore checks can fail because of rules/network and must
        // not make a valid admin menu disappear.
        let adminCheck = checkIsAdminSync(user);
        try {
          const planResponse = await fetchWithAuthลองใหม่('/api/account/plan');
          if (planResponse.ok) {
            const planData = await planResponse.json();
            if (workspaceAuthEpoch.current !== epoch) return;
            setAccountPlan(planData);
            if (typeof planData?.isAdmin === 'boolean') adminCheck = planData.isAdmin;
          } else if (!adminCheck) {
            adminCheck = await verifyAdminStatusAsync(user);
          }
        } catch {
          if (!adminCheck) adminCheck = await verifyAdminStatusAsync(user);
        }
        if (workspaceAuthEpoch.current === epoch) setIsAdmin(adminCheck);

      } else {
        setIsAdmin(false);
      }
    });
    return () => {
      unsubscribe();
      workspaceAuthEpoch.current++;
      workspaceOwnerRef.current = undefined;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  // Track Page Views in Analytics
  useEffect(() => {
    trackPageView(`Fire Keeper - ${activeTab}`, getSafePathname());
  }, [activeTab]);

  // Pathname-based sub-page client router & Hash router with popstate/hashchange sync
  useEffect(() => {
    const handleLocationChange = () => {
      try {
        const initialTab = getInitialTabFromLocation();
        setActiveTab((prev) => (prev !== initialTab ? initialTab : prev));
      } catch (e) {
        console.warn('[Router] Direct pathname routing was restricted by the browser context:', e);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', handleLocationChange);
      window.addEventListener('hashchange', handleLocationChange);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('popstate', handleLocationChange);
        window.removeEventListener('hashchange', handleLocationChange);
      }
    };
  }, []);

  const navigateToTab = useCallback((tab: AppTabType) => {
    setActiveTab(tab);
    
    // Mark landing as seen when entering the workspace
    if (tab !== 'landing') {
      try {
        localStorage.setItem('fire_keeper_has_seen_landing', 'true');
      } catch (e) {}
    }

    try {
      const routeMap: Record<AppTabType, string> = {
        landing: '/',
        home: '/home',
        chat: '/chat',
        memory: '/memory',
        guide: '/guide',
        docs: '/docs',
        whitepaper: '/whitepaper',
        plans: '/plans',
        developers: '/developers',
        admin: '/admin',
        'punn-pca': '/punn-pca',
        about: '/about',
        'privacy-terms': '/privacy-terms',
        publication: '/publication',
        'flood-ai': '/flood-ai',
        resources: '/resources',
      };
      const targetPath = routeMap[tab] || '/';
      if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
        window.history.pushState({ tab }, '', targetPath);
      }
    } catch (e) {
      // Sandbox security fallback
    }
  }, []);

  const PIPELINE_STEPPER_STAGES = [
    { id: 's1', label: 'ข้อมูลนำเข้า', thai: 'รับคำสั่ง', icon: '📥' },
    { id: 's2', label: 'Context', thai: 'บริบท', icon: '🧠' },
    { id: 's3', label: 'PCA v2', thai: '12-Stage', icon: '⚡' },
    { id: 's4', label: 'Governance', thai: 'ISO 42001', icon: '🛡️' },
    { id: 's5', label: 'Validation', thai: 'สอบทาน', icon: '⚖️' },
    { id: 's6', label: 'Executive Dossier', thai: 'รายงาน', icon: '📊' },
  ];

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Configuration Panel Controls State
  const [tone, setTone] = useState<ToneMode>('Formal Architect');
  const [deepReasoning, setDeepReasoning] = useState<boolean>(true);
  const [webSearch, setWebSearch] = useState<boolean>(() => {
    try {
      const saved = safeLocalStorage.getItem('fire_keeper_web_search');
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [reasoningProfile, setReasoningProfile] = useState<ReasoningProfile>('Auto');

  useEffect(() => {
    try {
      safeLocalStorage.setItem('fire_keeper_web_search', String(webSearch));
    } catch {}
  }, [webSearch]);

  const {
    activeการสนทนา, addTurnToActive, createNewการสนทนา, deleteการสนทนา,
    purgeConversation, canUseTrash, historyPolicyLoaded, activeConversationSaveIssue,
    compressActiveSession, isCompressingActive, openDrawer,
  } = useConversation();
  const [deletingConversation, setDeletingConversation] = useState(false);

  const currentTurns = activeการสนทนา?.turns || [];
  const [pendingQuestion, setPendingQuestion] = useState<{ uid: string; sessionId: string; text: string; pairId: string } | null>(null);
  const [submittedPair, setSubmittedPair] = useState<{ uid: string; sessionId: string; pairId: string } | null>(null);
  const scopedPair = submittedPair && submittedPair.uid === currentUser?.uid &&
    submittedPair.uid === auth.currentUser?.uid && submittedPair.sessionId === activeการสนทนา?.id
    ? submittedPair : null;
  const submittedAnswerId = scopedPair ? `${scopedPair.pairId}-assistant` : null;
  const savedSubmittedAnswer = Boolean(submittedAnswerId && currentTurns.some(turn => turn.id === submittedAnswerId));
  const showActiveStream = Boolean(isกำลังวิเคราะห์ && pendingQuestion && auth.currentUser?.uid === pendingQuestion.uid &&
    pendingQuestion.uid === currentUser?.uid && pendingQuestion.sessionId === activeการสนทนา?.id && !savedSubmittedAnswer);
  const activePendingQuestion = showActiveStream ? pendingQuestion?.text ?? '' : '';
  const activeAnswerId = (showActiveStream || savedSubmittedAnswer) ? submittedAnswerId : null;
  const activeAnalysisError = analysisError?.uid === currentUser?.uid &&
    analysisError?.sessionId === activeการสนทนา?.id ? analysisError?.text : null;
  const errorMessage = activeAnalysisError || workspaceError;
  const dismissError = () => {
    if (activeAnalysisError) setAnalysisError(null);
    else setErrorMessage(null);
  };
  const answerStartRef = useRef<HTMLDivElement>(null);
  const handledAnswerRef = useRef<string | null>(null);
  // A response may finish before a token is rendered. Its saved turn has the
  // same identity, so this also handles a complete-only response.
  useAnswerStartScroll(!isMobileView && activeTab === 'chat' ? activeAnswerId : null, answerStartRef, handledAnswerRef);

  // Export uses only PCA state from the currently selected chat.
  const latestPcaState = [...currentTurns].reverse().find(turn => turn.role === 'assistant' && turn.pcaState)?.pcaState;

  // Handle Prompt Submission with SSE Streaming Real-Time Tokens
  const handleส่งPrompt = async (
    promptText: string,
    submitTone: ToneMode = tone,
    submitDeepReasoning: boolean = deepReasoning,
    attachments: AttachedFile[] = [],
    submitReasoningProfile: ReasoningProfile = reasoningProfile,
    forceSessionId?: string,
    humanDecisionFollowup?: HumanDecisionFollowupReference
  ) => {
    if ((!promptText.trim() && attachments.length === 0) || isกำลังวิเคราะห์ || abortControllerRef.current) return false;

    const user = auth.currentUser;
    if (!user) {
      // User is not signed in: preserve draft and prompt to sign in immediately without pipeline failure
      setDraftPrompt(promptText);
      safeLocalStorage.setItem(getDraftPromptStorageKey(null), promptText);
      setErrorMessage('AUTH_REQUIRED: กรุณาเข้าสู่ระบบก่อนส่งคำขอ (Please sign in first)');
      setIsAuthModalOpen(true);
      return;
    }

    const targetSessionId = forceSessionId || activeการสนทนา?.id;
    if (!forceSessionId && activeConversationSaveIssue === 'unavailable') {
      setErrorMessage('แชทนี้ไม่อยู่บนเซิร์ฟเวอร์ กรุณาคัดลอกคำตอบหากต้องการเก็บไว้ แล้วเริ่มแชทใหม่');
      return false;
    }
    if (!targetSessionId) {
      setErrorMessage('ยังไม่พบแชทที่เปิดอยู่ กรุณารอให้ประวัติโหลด หรือกดเริ่มแชทใหม่แล้วส่งอีกครั้ง');
      return false;
    }
    // New-chat isolation: createNewConversation() updates React state asynchronously.
    // When forceSessionId points to the newly-created session, activeการสนทนา/currentTurns
    // can still refer to the previous chat during this same tick. Never leak that context.
    const isActiveTargetSession = Boolean(targetSessionId) && targetSessionId === activeการสนทนา?.id;
    const targetHistory = isActiveTargetSession ? currentTurns : [];
    const targetCompressedContext = isActiveTargetSession ? activeการสนทนา?.compressedContext : undefined;

    setErrorMessage(null);
    setAnalysisError(null);
    setIsกำลังวิเคราะห์(true);
    const pairId = `turn-${crypto.randomUUID()}`;
    setSubmittedPair({ uid: user.uid, sessionId: targetSessionId, pairId });
    setPendingQuestion({ uid: user.uid, sessionId: targetSessionId, text: promptText, pairId });
    setStreamingStage('กำลังเชื่อมต่อเอนจิน FIRE KEEPER และประมวลผลไฟล์แนบ...');
    setStreamingResponseText('');

    const hasPdf = attachments.some(
      (a) => a.name.toLowerCase().endsWith('.pdf') || a.type?.includes('pdf')
    );
    const analysisStartTime = Date.now();

    // Completed usage is counted authoritatively by the backend.
    trackAnalysisStarted({
      tone: submitTone,
      deepReasoning: submitDeepReasoning,
      reasoningProfile: submitReasoningProfile,
      attachmentCount: attachments.length,
      hasPdf,
    });

    const initialPromptTokens = estimateTokenCount(promptText, attachments);
    setStreamingTokens(initialPromptTokens);
    setIsTokenEstimated(true);
    let realTotalTokens: number | undefined = undefined;

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const requestIsCurrent = () => abortControllerRef.current === abortController && auth.currentUser?.uid === user.uid;
    const showRequestError = (text: string) => {
      if (requestIsCurrent()) setAnalysisError({ uid: user.uid, sessionId: targetSessionId, text });
    };
    let isAbortedByผู้ใช้ = false;


    try {
      let idToken = await user.getIdToken(true);
      if (!requestIsCurrent() || abortController.signal.aborted) return false;
      const activeProviderConfig = providerConfigs[activeProvider] || activeConfig;
      // One logical analysis gets one stable id. The same payload is reused by the
      // one-time 401 token refresh retry below, preventing duplicate hosted work.
      const analysisRequestId = crypto.randomUUID();
      const requestPayload = {
        analysisRequestId,
        ...(humanDecisionFollowup ? { humanDecisionFollowup } : {}),
        conversationId: targetSessionId,
        question: promptText,
        tone: submitTone,
        deepReasoning: submitDeepReasoning,
        webSearch: canUseWebSearch && webSearch,
        reasoningProfile: submitReasoningProfile,
        model: selectedModel,
        provider: activeProvider,
        apiKey: activeProviderConfig?.apiKey || '',
        customBaseUrl: activeProviderConfig?.baseUrl || '',
        ...(activeProvider === 'deepseek' ? { deepSeekApiKey: activeProviderConfig?.apiKey || '' } : {}),
        ollamaBaseUrl: ollamaUrl || activeProviderConfig?.baseUrl || '',
        personalContext: '',
        // Bind contextual payload to the session it was resolved from. The backend
        // rejects history/compressed context when this identity differs from conversationId.
        contextConversationId: isActiveTargetSession ? activeการสนทนา?.id : targetSessionId,
        history: targetHistory.map((t) => ({ role: t.role, content: t.content })),
        attachments,
        compressedContext: targetCompressedContext,
      };

      let response = await fetch(getApiEndpoint('/api/pca/stream'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify(requestPayload),
        signal: abortController.signal,
      });

      console.log('[AUTH DEBUG]', {
        firebaseผู้ใช้: !!user,
        uidPresent: !!user?.uid,
        idTokenPresent: !!idToken,
        authorizationHeaderPresent: true,
        backendStatus: response.status
      });

      if (response.status === 401 && user) {
        console.warn('[AUTH DEBUG] Backend returned 401. Attempting exactly ONE fresh token refresh and retry...');
        idToken = await user.getIdToken(true);
        if (!requestIsCurrent() || abortController.signal.aborted) return false;
        response = await fetch(getApiEndpoint('/api/pca/stream'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`,
          },
          body: JSON.stringify(requestPayload),
          signal: abortController.signal,
        });

        console.log('[AUTH DEBUG RETRY]', {
          firebaseผู้ใช้: !!user,
          uidPresent: !!user?.uid,
          idTokenPresent: !!idToken,
          authorizationHeaderPresent: true,
          backendStatus: response.status
        });

        if (response.status === 401) {
          throw new Error('AUTHENTICATION_FAILED: การยืนยันตัวตนล้มเหลว (401 Unauthorized)');
        }
      }

      if (!response.ok || !response.body) {
        let serverErrMsg = '';
        try {
          const errClone = response.clone();
          const errData = await errClone.json();
          serverErrMsg = errData.message || errData.error || '';
        } catch {}

        if (response.status === 401) {
          throw new Error('AUTH_REQUIRED: กรุณาเข้าสู่ระบบก่อนส่งคำขอ (401 Unauthorized)');
        }
        if (response.status === 429) {
          await refreshAccountPlan();
          throw new Error(`DAILY_QUOTA_EXCEEDED:${serverErrMsg || 'โควต้ารายวันครบแล้ว'}`);
        }
        if (response.status === 403) {
          if (serverErrMsg === 'FEATURE_NOT_AVAILABLE') {
            throw new Error('ตรวจสิทธิ์บัญชีอีกครั้ง: ค้นเว็บได้ตั้งแต่แพ็กเกจ Free ส่วน BYOK เริ่มที่ Starter');
          }
          if (serverErrMsg === 'POLICY_PROVIDER_DENIED') {
            const providerLabel = activeProvider === 'gemini' ? 'Gemini' : (activeProvider || 'โมเดลที่เลือก');
            throw new Error(`${providerLabel} ถูกปิดโดย Account Policy — ไปที่ Admin Policy > Allowed Providers เพื่ออนุญาต provider นี้`);
          }
          if (serverErrMsg === 'POLICY_CUSTOM_ENDPOINT_DENIED') {
            throw new Error('Base URL ที่กำหนดเองถูกปิดโดย Account Policy — ไปที่ Admin Policy > Allowed Providers แล้วอนุญาต custom เพิ่มเติม');
          }
          if (serverErrMsg === 'POLICY_TOPIC_RESTRICTED') {
            throw new Error('คำขอนี้ถูกจำกัดโดย Account Policy ของบัญชี');
          }
          throw new Error(serverErrMsg || 'สิทธิ์การเข้าถึงไม่เพียงพอ (403 Forbidden)');
        }
        if (response.status === 413) {
          throw new Error('ขนาดของข้อมูลที่ส่งใหญ่เกินขีดจำกัด (HTTP 413 Payload Too Large)');
        }
        throw new Error(serverErrMsg || `การเชื่อมต่อเซิร์ฟเวอร์ล้มเหลว (HTTP ${response.status})`);
      }

      const reader = response.body.getReader();
      let accumulatedText = '';
      let finalPcaState: PCAState | null = null;
      let finalCompressedContext: any = null;
      let isStreamComplete = false;

      const processEventBlock = (eventStr: string) => {
        if (!requestIsCurrent()) return;
        if (!eventStr.trim()) return;

        let eventName = 'message';
        let dataStr = '';

        const lines = eventStr.split(/\r?\n/);
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataStr = line.slice(5).trim();
          }
        }

        if (dataStr === '[DONE]' || eventName === 'done') {
          isStreamComplete = true;
          return;
        }

        if (eventName === 'pipeline_stage' && dataStr) {
          try {
            const parsed = JSON.parse(dataStr);
            const stageText = parsed.detail || parsed.stage || parsed.message || parsed.description || '';
            setStreamingStage(stageText);
          } catch (e) {}
        } else if (eventName === 'token' && dataStr) {
          let tokenText = '';
          try {
            const parsed = JSON.parse(dataStr);
            tokenText = parsed.token ?? parsed.text ?? parsed.content ?? parsed.answer ?? parsed.chunk ?? parsed.delta ?? parsed.response ?? '';
            const apiTokens = parsed.totalTokens ?? parsed.usageMetadata?.totalTokenCount ?? parsed.tokenUsage?.totalTokens;
            if (typeof apiTokens === 'number' && apiTokens > 0) {
              realTotalTokens = apiTokens;
              setStreamingTokens(apiTokens);
              setIsTokenEstimated(false);
            }
          } catch (e) {
            tokenText = dataStr;
          }

          if (tokenText && typeof tokenText === 'string') {
            accumulatedText += tokenText;
            setStreamingResponseText(accumulatedText);
            if (realTotalTokens === undefined) {
              const currentCompletionEst = estimateTokenCount(accumulatedText);
              setStreamingTokens(initialPromptTokens + currentCompletionEst);
              setIsTokenEstimated(true);
            }
          }
        } else if (eventName === 'state' && dataStr) {
          try {
            const parsed = JSON.parse(dataStr);
            finalPcaState = parsed;
          } catch (e) {}
        } else if (eventName === 'complete' && dataStr) {
          try {
            const parsed = JSON.parse(dataStr);
            finalPcaState = parsed.pcaState || parsed.result || parsed.state || finalPcaState;
            finalCompressedContext = parsed.compressedContext || null;
            const completeText =
              parsed.fullResponse ??
              parsed.response ??
              parsed.answer ??
              parsed.content ??
              parsed.text ??
              parsed.pcaState?.response ??
              parsed.pcaState?.answer ??
              parsed.pcaState?.content;
            if (typeof completeText === 'string' && completeText.trim().length > 0) {
              accumulatedText = completeText;
              setStreamingResponseText(accumulatedText);
            }

            const apiTokens = parsed.totalTokens ?? parsed.pcaState?.executiveMetrics?.tokenUsage?.totalTokens ?? parsed.usageMetadata?.totalTokenCount ?? parsed.tokenUsage?.totalTokens;
            if (typeof apiTokens === 'number' && apiTokens > 0) {
              realTotalTokens = apiTokens;
              setStreamingTokens(apiTokens);
              setIsTokenEstimated(false);
            }
            isStreamComplete = true;
          } catch {
            throw new Error('ข้อมูลปิดท้ายคำตอบไม่สมบูรณ์');
          }
        } else if (eventName === 'error' && dataStr) {
          let errorMsg = dataStr;
          try {
            const parsed = JSON.parse(dataStr);
            errorMsg = parsed.message || parsed.error || dataStr;
          } catch (e) {}
          throw new Error(errorMsg);
        } else if (dataStr) {
          let textCandidate = '';
          try {
            const parsed = JSON.parse(dataStr);
            textCandidate = parsed.token ?? parsed.text ?? parsed.content ?? parsed.answer ?? parsed.response ?? '';
            const apiTokens = parsed.totalTokens ?? parsed.usageMetadata?.totalTokenCount ?? parsed.tokenUsage?.totalTokens;
            if (typeof apiTokens === 'number' && apiTokens > 0) {
              realTotalTokens = apiTokens;
              setStreamingTokens(apiTokens);
              setIsTokenEstimated(false);
            }
          } catch (e) {}

          if (textCandidate && typeof textCandidate === 'string') {
            accumulatedText += textCandidate;
            setStreamingResponseText(accumulatedText);
            if (realTotalTokens === undefined) {
              const currentCompletionEst = estimateTokenCount(accumulatedText);
              setStreamingTokens(initialPromptTokens + currentCompletionEst);
              setIsTokenEstimated(true);
            }
          }
        }
      };

      let streamError: unknown;
      try {
        const outcome = await readAnalysisStream(reader, abortController.signal, frame => {
          processEventBlock(frame);
          return isStreamComplete;
        });
        isAbortedByผู้ใช้ = outcome === 'cancelled';
        if (outcome === 'interrupted') {
          streamError = new Error('การเชื่อมต่อขาดก่อนคำตอบจบ');
        }
      } catch (error) {
        const isAbort = abortController.signal.aborted || (error instanceof Error && error.name === 'AbortError');
        if (isAbort) isAbortedByผู้ใช้ = true;
        else streamError = error;
      }

      // Do not publish final-state metadata from a response that never finished.
      if (!isStreamComplete) {
        finalPcaState = null;
        finalCompressedContext = null;
        realTotalTokens = undefined;
      }

      // Handle final text resolution
      if (!accumulatedText || !accumulatedText.trim()) {
        if (finalPcaState?.response && finalPcaState.response.trim()) {
          accumulatedText = finalPcaState.response;
        } else if ((finalPcaState as any)?.answer && (finalPcaState as any).answer.trim()) {
          accumulatedText = (finalPcaState as any).answer;
        } else if ((finalPcaState as any)?.content && (finalPcaState as any).content.trim()) {
          accumulatedText = (finalPcaState as any).content;
        } else if ((finalPcaState as any)?.text && (finalPcaState as any).text.trim()) {
          accumulatedText = (finalPcaState as any).text;
        } else if (!isAbortedByผู้ใช้) {
          throw streamError ?? new Error('ไม่ได้รับข้อมูลตอบกลับจากเซิร์ฟเวอร์ กรุณาลองใหม่');
        }
      }

      // If we have accumulated text (even if user cancelled halfway or stream completed normally):
      // NEVER delete or hide completed/accumulated answers!
      if (accumulatedText && accumulatedText.trim()) {
        if (!requestIsCurrent()) return false;
        const finalTurnTokens = realTotalTokens ?? (initialPromptTokens + estimateTokenCount(accumulatedText));
        const finalIsEstimated = realTotalTokens === undefined;

        const durationMs = Date.now() - analysisStartTime;
        
        console.log(JSON.stringify({ 
          event: 'client_total_latency_telemetry', 
          client_total_ms: durationMs,
          timestamp: new Date().toISOString()
        }));

        if (isStreamComplete) trackAnalysisCompleted({
          tone: submitTone,
          deepReasoning: submitDeepReasoning,
          reasoningProfile: submitReasoningProfile,
          totalTokens: finalTurnTokens,
          isPdf: hasPdf,
          durationMs,
        });
        if (user?.uid) {
          const uid = user.uid;
          
          if (finalPcaState) {
            recordPcaAuditLog(uid, finalPcaState).catch(e => console.warn('Audit log failed:', e));
          }
        }

        const userSentIso = new Date(analysisStartTime).toISOString();
        const assistantReceivedIso = new Date().toISOString();
        const responseModel = (finalPcaState as any)?.llm_model || selectedModel;

        addTurnToActive(
          promptText,
          isStreamComplete
            ? accumulatedText
            : formatUnfinishedAnswer(accumulatedText, isAbortedByผู้ใช้),
          finalPcaState || undefined,
          attachments,
          targetSessionId,
          finalTurnTokens,
          finalIsEstimated,
          finalCompressedContext || undefined,
          durationMs,
          userSentIso,
          assistantReceivedIso,
          responseModel,
          pairId
        );

        if (!isAbortedByผู้ใช้ && isStreamComplete && user && attachments.length === 0) {
          void memoryBank.queueFromChat(promptText, user);
        }

        if (streamError) {
          showRequestError('คำตอบขาดช่วง เก็บส่วนที่ได้รับไว้ในแชทแล้ว คุณส่งคำถามใหม่ได้');
          trackAnalysisFailed({ errorType: 'stream_interrupted' });
        }

        // Refresh the server-authoritative daily quota after a completed analysis.
        if (isStreamComplete) await refreshAccountPlan(abortController.signal);
        if (!requestIsCurrent()) return false;
        setDraftPrompt(previous => previous === promptText ? '' : previous);
        return true;
      }
      return false;
    } catch (err: any) {
      if (!requestIsCurrent()) return false;
      const isAbort = err?.name === 'AbortError' || abortController.signal.aborted || isAbortedByผู้ใช้;
      if (isAbort) {
        console.log('[FIRE KEEPER] Stream generation cancelled by user or timeout.');
      } else {
        console.error('PCA Stream Error:', err);
        const errText = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการประมวลผลสตรีมมิง';
        showRequestError(errText);
        trackAnalysisFailed({
          errorType: errText.slice(0, 60),
        });
      }
      return false;
    } finally {
      if (abortControllerRef.current === abortController) {
        abortControllerRef.current = null;
        setPendingQuestion(null);
        setIsกำลังวิเคราะห์(false);
        setStreamingStage('');
        setStreamingResponseText('');
      }
    }
  };

  const handleSelectSamplePrompt = (sample: SamplePrompt) => {
    setTone(sample.tone);
    setDeepReasoning(sample.deepReasoning);
    
    if (!currentUser && !auth.currentUser) {
      setDraftPrompt(sample.prompt);
      safeLocalStorage.setItem(getDraftPromptStorageKey(null), sample.prompt);
      setErrorMessage('AUTH_REQUIRED: กรุณาเข้าสู่ระบบก่อนส่งคำขอ (Please sign in first)');
      setIsAuthModalOpen(true);
      return;
    }

    handleส่งPrompt(sample.prompt, sample.tone, sample.deepReasoning, [], reasoningProfile);
  };

  const isGuestUser = Boolean(currentUser?.isGuest);
  const quotaMessage = errorMessage?.startsWith('DAILY_QUOTA_EXCEEDED:')
    ? errorMessage.slice('DAILY_QUOTA_EXCEEDED:'.length)
    : null;

  const handleStartGuestMode = useCallback(async (goToChat = true) => {
    try {
      setErrorMessage(null);
      await signInAsGuest();
      if (goToChat) navigateToTab('chat');
    } catch (err: any) {
      setErrorMessage(err?.message || 'ไม่สามารถเริ่มเซสชัน Guest ได้ กรุณาลองใหม่อีกครั้ง');
    }
  }, []);

  // State for Navigation Drawer
  const [isNavigationDrawerOpen, setIsNavigationDrawerOpen] = useState(false);

  return (
    <div className={`firekeeper-document-surface w-full flex flex-col font-sans transition-all fk-geometric-bg ${
      activeTab === 'chat' && isMobileView ? 'h-[var(--app-height,100dvh)] overflow-hidden fk-clean-app' : activeTab === 'chat' ? 'min-h-screen fk-clean-app' : 'min-h-screen'
    } ${
      isLight
        ? 'text-[#111827] selection:bg-[#F59E0B] selection:text-white'
        : 'text-white selection:bg-[#F59E0B] selection:text-slate-950'
    }`}>
      {/* Global Minimal Header */}
      {activeTab !== 'landing' && (
        <MinimalHeader
          onOpenDrawer={() => setIsNavigationDrawerOpen(true)}
          navigationOpen={isNavigationDrawerOpen}
          isAuthenticated={!!currentUser}
          isGuest={isGuestUser}
          isAdmin={isAdmin}
          activeTab={activeTab}
          onNavigateTab={(tab) => navigateToTab(tab as any)}
          onStartGuest={() => handleStartGuestMode(true)}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onOpenSettings={() => setIsตั้งค่าModalOpen(true)}
          onOpenตั้งค่า={() => setIsตั้งค่าModalOpen(true)}
          onOpenแชร์={() => setIsShareModalOpen(true)}
          userEmail={currentUser?.email}
          planLabel={accountPlan ? `${accountPlan.name.replace('FIREKEEPER ', '')}${accountPlan.dailyLimit !== null ? ` · ${accountPlan.dailyUsed}/${accountPlan.dailyLimit}` : ''}` : undefined}
        />
      )}

      <NavigationDrawer
        isOpen={isNavigationDrawerOpen}
        onClose={() => setIsNavigationDrawerOpen(false)}
        activeTab={activeTab}
        setActiveTab={(tab) => navigateToTab(tab as any)}
        isAdmin={isAdmin}
        onOpenSettings={() => setIsตั้งค่าModalOpen(true)}
        onOpenตั้งค่า={() => setIsตั้งค่าModalOpen(true)}
      />

      {/* Main Container */}
      <main className={`firekeeper-chat-mobile min-w-0 overflow-x-hidden flex-1 min-h-0 w-full ${
        (activeTab === 'landing' || (activeTab === 'chat' && isMobileView)) ? 'p-0 m-0 flex flex-col' : 'main-container py-4 flex flex-col space-y-4'
      }`}>
        {activeTab === 'chat' && memoryBank.notice && (
          <div role="status" className="mx-3 flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 px-3 py-2 text-sm">
            <span>{memoryBank.notice}</span>
            <button type="button" className="font-semibold underline" onClick={() => { memoryBank.clearNotice(); navigateToTab('memory'); }}>เปิดคลังความจำ</button>
            <button type="button" className="ml-auto underline" onClick={memoryBank.clearNotice}>ปิดข้อความ</button>
          </div>
        )}
        {/* Error Alert with Smart Auth Call-To-Action */}
        {errorMessage && !(activeTab === 'chat' && (quotaMessage || isMobileView)) && (
          <div className="bg-rose-950/90 border border-rose-500/60 p-3.5 sm:p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between text-rose-100 text-xs sm:text-sm shadow-xl gap-2.5 animate-fadeIn">
            <div className="flex items-center space-x-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
              <span className="font-medium break-words">{errorMessage}</span>
            </div>
            <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
              {(errorMessage.includes('AUTH_REQUIRED') || errorMessage.includes('เข้าสู่ระบบ') || errorMessage.includes('401')) && (
                <>
                  <button
                    type="button"
                    onClick={() => handleStartGuestMode(false)}
                    className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>ทดลอง Guest</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>เข้าสู่ระบบ</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={dismissError}
                className="px-2.5 py-1.5 text-xs text-rose-300 hover:text-white hover:bg-rose-900/50 rounded-lg transition-colors font-mono cursor-pointer"
              >
                [Dismiss]
              </button>
            </div>
          </div>
        )}

        {/* TAB 0: LANDING */}
        {activeTab === 'landing' && (
          <LandingPage
            onEnter={() => navigateToTab('home')}
            onStartGuest={() => handleStartGuestMode(true)}
            onNavigateDocs={() => navigateToTab('docs')}
            onNavigateDevelopers={() => navigateToTab('developers')}
            onNavigatePublication={() => navigateToTab('publication')}
            onNavigateBooks={() => navigateToTab('publication')}
            onNavigatePca={() => navigateToTab('punn-pca')}
            onNavigateWhitepaper={() => navigateToTab('whitepaper')}
            onNavigateAbout={() => navigateToTab('about')}
            onNavigatePlans={() => navigateToTab('plans')}
            isLight={isLight}
          />
        )}

        {/* TAB 1: HOME */}
        {activeTab === 'home' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล หน้าแรก (Home)">
            <Suspense fallback={<SuspenseFallback />}>
              <Home
                onExecute={(promptText, attachments, submitTone, submitDeep, submitProfile) => {
                  const newSessionId = createNewการสนทนา();
                  navigateToTab('chat');
                  handleส่งPrompt(
                    promptText,
                    submitTone || tone,
                    submitDeep !== undefined ? submitDeep : deepReasoning,
                    attachments || [],
                    submitProfile || reasoningProfile,
                    newSessionId
                  );
                }}
                isAuthenticated={!!currentUser}
                isGuest={isGuestUser}
                onStartGuest={() => handleStartGuestMode(true)}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                onOpenSettings={() => setIsตั้งค่าModalOpen(true)}
                onOpenตั้งค่า={() => setIsตั้งค่าModalOpen(true)}
                onViewArchitecture={() => navigateToTab('punn-pca')}
                onLearnPCA={() => navigateToTab('punn-pca')}
                onNavigatePublication={() => navigateToTab('publication')}
                onNavigateWhitepaper={() => navigateToTab('whitepaper')}
                onNavigateAbout={() => navigateToTab('about')}
                onSelectActivity={() => navigateToTab('chat')}
                onSelectDecision={(decision) => {
                  if (decision.fullLog) {
                    navigateToTab('chat');
                  }
                }}
                onNavigateDocs={() => navigateToTab('docs')}
                tone={tone}
                setTone={setTone}
                deepReasoning={deepReasoning}
                setDeepReasoning={setDeepReasoning}
                reasoningProfile={reasoningProfile}
                setReasoningProfile={setReasoningProfile}
                selectedModel={selectedModel}
                setSelectedModel={setSelectedModel}
                webSearch={webSearch}
                canUseWebSearch={canUseWebSearch}
                onToggleWebSearch={() => { if (canUseWebSearch) setWebSearch(!webSearch); }}
                isกำลังวิเคราะห์={isกำลังวิเคราะห์}
                isLight={isLight}
                userId={currentUser?.uid}
              />
              {currentUser?.uid && <DecisionHistoryDashboard key={currentUser.uid} isLight={isLight} />}
            </Suspense>
          </ErrorBoundary>
        )}

        {/* TAB 2: Chat & Executive Analysis View */}
        {activeTab === 'chat' && isMobileView ? (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผลแชท">
            <Suspense fallback={<SuspenseFallback />}>
              <MobileChatLayout
                currentTurns={currentTurns}
                isAnalyzing={isกำลังวิเคราะห์}
                showActiveStream={showActiveStream}
                streamingStage={showActiveStream ? streamingStage : ''}
                pendingQuestion={activePendingQuestion}
                activeAnswerId={activeAnswerId}
                pendingPairId={showActiveStream ? pendingQuestion?.pairId : undefined}
                handledAnswerRef={handledAnswerRef}
                streamingResponseText={showActiveStream ? streamingResponseText : ''}
                streamingTokens={showActiveStream ? streamingTokens : 0}
                isTokenEstimated={isTokenEstimated}
                onSendPrompt={handleส่งPrompt}
                onCancelAnalysis={handleยกเลิกAnalysis}
                onOpenSettings={() => setIsตั้งค่าModalOpen(true)}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                isAuthenticated={!!currentUser}
                isAdmin={Boolean(currentUser && !isGuestUser && isAdmin)}
                tone={tone}
                deepReasoning={deepReasoning}
                webSearch={webSearch}
                canUseWebSearch={canUseWebSearch}
                quotaMessage={quotaMessage}
                onToggleWebSearch={() => { if (canUseWebSearch) setWebSearch(!webSearch); }}
                reasoningProfile={reasoningProfile}
                errorMessage={errorMessage}
                onDismissError={dismissError}
                conversationSaveIssue={activeConversationSaveIssue}
                draftPrompt={draftPrompt}
                exampleRevision={exampleRevision}
                onPickExample={prepareExample}
                reviewActorId={currentUser?.uid}
                canSendTeamReview={Boolean(currentUser && !isGuestUser && (isAdmin || accountPlan?.features?.includes('approval_workflow')))}
              />
            </Suspense>
          </ErrorBoundary>
        ) : activeTab === 'chat' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล สนทนา & วิเคราะห์">
            <div className="fk-clean-chat mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col">
              <CleanChatSessionBar title={activeการสนทนา?.title} isLight={isLight} onNew={() => createNewการสนทนา()}>
                {currentTurns.length > 0 && (
                  <Suspense fallback={null}>
                    <ChatTranscriptExportButton turns={currentTurns} pcaState={latestPcaState ?? null} canFetchTrace={Boolean(currentUser?.uid)} />
                  </Suspense>
                )}
                <button type="button" onClick={event => {
                  setIsChatFooterVisible(!isChatFooterVisible);
                  const details = event.currentTarget.closest('details');
                  if (details) details.open = false;
                }} className="min-h-11 rounded-lg px-2 text-left text-xs hover:bg-slate-500/10">
                  {isChatFooterVisible ? 'ซ่อนช่องพิมพ์' : 'แสดงช่องพิมพ์'}
                </button>
                {activeการสนทนา && currentTurns.length > 0 && historyPolicyLoaded && (
                  <button type="button" disabled={deletingConversation || isกำลังวิเคราะห์} onClick={async () => {
                    const uid = auth.currentUser?.uid ?? null;
                    const id = activeการสนทนา.id;
                    const moveToTrash = canUseTrash && activeConversationSaveIssue !== 'unavailable';
                    const localOnly = activeConversationSaveIssue === 'unavailable' || !uid;
                    const confirmation = localOnly
                      ? 'นำแชทนี้ออกจากอุปกรณ์นี้หรือไม่?'
                      : moveToTrash ? 'ย้ายแชทนี้ไปถังขยะหรือไม่?' : 'ลบแชทนี้ถาวรจากพื้นที่ใช้งานหรือไม่? การลบนี้กู้คืนไม่ได้';
                    if (!window.confirm(confirmation)) return;
                    setDeletingConversation(true);
                    try {
                      if (moveToTrash) await deleteการสนทนา(id);
                      else await purgeConversation(id);
                    } catch {
                      if ((auth.currentUser?.uid ?? null) === uid) {
                        if (uid) setAnalysisError({ uid, sessionId: id, text: 'ลบแชทไม่สำเร็จ ข้อมูลยังอยู่ กรุณาลองอีกครั้ง' });
                        else setErrorMessage('ลบแชทไม่สำเร็จ ข้อมูลยังอยู่ กรุณาลองอีกครั้ง');
                      }
                    } finally {
                      setDeletingConversation(false);
                    }
                  }} className="min-h-11 rounded-lg px-2 text-left text-xs text-rose-500 hover:bg-rose-500/10">
                    {canUseTrash && activeConversationSaveIssue !== 'unavailable' ? 'ย้ายแชทไปถังขยะ' : 'ลบแชทนี้'}
                  </button>
                )}
              </CleanChatSessionBar>
              {activeConversationSaveIssue && (
                <p role="status" className="px-4 py-2 text-sm text-amber-600">
                  {activeConversationSaveIssue === 'unavailable'
                    ? 'ไม่พบแชทนี้บนเซิร์ฟเวอร์ คัดลอกหรือส่งออกคำตอบรอบล่าสุดก่อนรีเฟรช ข้อมูลนี้แสดงชั่วคราวเท่านั้น'
                    : 'บันทึกขึ้นเซิร์ฟเวอร์ไม่สำเร็จ คำตอบยังอยู่ในอุปกรณ์นี้'}
                </p>
              )}
              <div className="min-w-0 flex-1 px-2 pt-3 sm:px-4">
                {currentTurns.length === 0 && !showActiveStream &&
                  <CleanChatIntro onExample={prompt => { setIsChatFooterVisible(true); prepareExample(prompt); }} />}
                <div id="conversation-turns-container" className="space-y-7">
                  {[...currentTurns.map((turn, idx) => (
                    <div key={turn.id || `turn-${idx}-${turn.timestamp || idx}`} id={`turn-${idx}`}
                      ref={turn.id === activeAnswerId ? answerStartRef : undefined}
                      data-answer-start={turn.id === activeAnswerId ? true : undefined}>
                      <Suspense fallback={<SuspenseFallback />}>
                        <MessageBubble
                          turn={turn}
                          turnIndex={idx}
                          previousTurn={idx > 0 ? currentTurns[idx - 1] : undefined}
                          isAdmin={isAdmin}
                          reviewActorId={currentUser?.uid}
                          teamReviewConversationId={currentUser && !isGuestUser && (isAdmin || accountPlan?.features?.includes('approval_workflow')) ? activeการสนทนา?.id : undefined}
                          onInvestigate={idx === currentTurns.length - 1 && !isกำลังวิเคราะห์ ? (notes, reference) => handleส่งPrompt('ขอข้อมูลและหลักฐานเพิ่มเติมสำหรับการวิเคราะห์ก่อนหน้า โดยเฉพาะ: ' + notes, undefined, undefined, undefined, undefined, undefined, reference) : undefined}
                        />
                      </Suspense>
                    </div>
                  )),
                  ...(showActiveStream && activePendingQuestion ? [<div key={`${pendingQuestion?.pairId}-user`}><PendingChatQuestion text={activePendingQuestion} /></div>] : []),
                  ...(showActiveStream && activeAnswerId ? [
                    <div key={activeAnswerId} ref={answerStartRef} data-answer-start className="fk-stream-answer-start">
                      <Suspense fallback={<div><MessageSkeleton streamingStage={streamingStage} /><button type="button" onClick={handleยกเลิกAnalysis} className="min-h-10 px-3 text-sm">หยุด</button></div>}>
                        <StreamingMessageBubble
                          streamingStage={streamingStage}
                          streamingText={streamingResponseText}
                          streamingTokens={streamingTokens}
                          isTokenEstimated={isTokenEstimated}
                          onยกเลิก={handleยกเลิกAnalysis}
                          modelName={selectedModel}
                        />
                      </Suspense>
                    </div>
                  ] : [])]}
                </div>

                {/* Fixed Chat ข้อมูลนำเข้า Footer inside tab (Pinned at Bottom) */}
                {isChatFooterVisible && (
                  <div className={`fk-clean-dock sticky bottom-0 z-10 shrink-0 px-1 py-2 sm:px-0 sm:py-3 ${isLight ? 'bg-white' : 'bg-[#101216]'}`}>
                    {quotaMessage && (
                      <div role="alert" className={`mb-3 rounded-xl border p-3 text-xs ${isLight ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-amber-500/40 bg-amber-500/10 text-amber-100'}`}>
                        <div className="font-semibold">โควตาการใช้งานครบแล้ว</div>
                        <p className="mt-1 leading-relaxed">{quotaMessage}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button type="button" onClick={() => setIsAuthModalOpen(true)} className="rounded-lg bg-amber-500 px-3 py-2 font-bold text-slate-950">สมัครสมาชิกฟรี / เข้าสู่ระบบ</button>
                          <button type="button" onClick={() => setIsตั้งค่าModalOpen(true)} className={`rounded-lg border px-3 py-2 font-semibold ${isLight ? 'border-amber-400 text-amber-900' : 'border-amber-400/40 text-amber-200'}`}>ตั้งค่า BYOK</button>
                          <button type="button" onClick={dismissError} className="px-2 py-2 opacity-70">ปิด</button>
                        </div>
                      </div>
                    )}
                    <ChatInput
                      onส่ง={handleส่งPrompt}
                      isLoading={showActiveStream}
                      blockedByOtherAnalysis={isกำลังวิเคราะห์ && !showActiveStream}
                      onยกเลิก={handleยกเลิกAnalysis}
                      tone={tone}
                      deepReasoning={deepReasoning}
                      webSearch={webSearch}
                      canUseWebSearch={canUseWebSearch}
                      onToggleWebSearch={() => { if (canUseWebSearch) setWebSearch(!webSearch); }}
                      reasoningProfile={reasoningProfile}
                      selectedModel={selectedModel}
                      onSelectSample={handleSelectSamplePrompt}
                      onOpenตั้งค่า={() => setIsตั้งค่าModalOpen(true)}
                      isAuthenticated={!!currentUser}
                      isGuest={isGuestUser}
                      onStartGuest={() => handleStartGuestMode(false)}
                      onOpenAuth={() => setIsAuthModalOpen(true)}
                      externalPrompt={draftPrompt}
                      exampleRevision={exampleRevision}
                    />
                  </div>
                )}
              </div>
            </div>
          </ErrorBoundary>
        )}

        {activeTab === 'resources' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Document Resources">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลดคลังเอกสาร..." />}>
              <DocumentResourcesPage
                isGuest={isGuestUser}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                onGoToChat={() => navigateToTab('chat')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

                {/* TAB 3: ความจำ Bank Manager */}
        {activeTab === 'memory' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล ความจำ Bank Manager">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด ความจำ Bank Manager..." />}>
              <MemoryManager
                key={currentUser?.uid ?? 'signed-out'}
                bank={memoryBank}
                isAuthenticated={Boolean(currentUser)}
                isGuest={isGuestUser}
                onSignIn={() => setIsAuthModalOpen(true)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* TAB 4: PUNN PCA Specification */}
        {activeTab === 'punn-pca' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล PUNN PCA">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด PUNN Predictive Cognitive Architecture (PCA) Spec..." />}>
              <PunnPcaCanonicalPage
                onBackToApp={() => navigateToTab('home')}
                onNavigateHome={() => navigateToTab('home')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* TAB 5: About Punn */}
        {activeTab === 'about' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล About Punn">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด About Punn..." />}>
              <AboutPunnPage
                onBackToApp={() => navigateToTab('home')}
                onNavigateHome={() => navigateToTab('home')}
                onNavigatePca={() => navigateToTab('punn-pca')}
                onNavigateChat={() => navigateToTab('chat')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'flood-ai' && (
          currentUser && !currentUser.isGuest && isAdmin ? (
            <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Flood AI Lab">
              <Suspense fallback={<SuspenseFallback text="กำลังโหลด Flood AI Lab..." />}>
                <FloodAiLab onBack={() => navigateToTab('home')} />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <section className="mx-auto max-w-xl px-4 py-16 text-center">
              <h1 className="text-2xl font-bold">Flood AI Lab</h1>
              <p className="mt-3">ห้องทดลองนี้สำหรับผู้ดูแลระบบเท่านั้น</p>
              <button type="button" className="mt-4 rounded-lg border px-4 py-2" onClick={() => navigateToTab('home')}>กลับหน้าภาพรวม</button>
            </section>
          )
        )}

        {/* TAB: Firekeeper Publication */}
        {activeTab === 'publication' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Firekeeper Publication">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด Firekeeper Theory Publication..." />}>
              <FirekeeperPublicationPage
                onBackToApp={() => navigateToTab('home')}
                onNavigateHome={() => navigateToTab('home')}
                onNavigatePca={() => navigateToTab('punn-pca')}
                onNavigateAbout={() => navigateToTab('about')}
                onNavigateChat={() => navigateToTab('chat')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* TAB 6: Privacy & Security */}
        {activeTab === 'privacy-terms' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Security & Governance">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลดหน้าความปลอดภัย..." />}>
              <PrivacyTermsPage />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* TAB 7: Developers */}
        {activeTab === 'developers' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Developer Documentation">
            <div className={`p-6 sm:p-8 rounded-xl border space-y-6 max-w-5xl mx-auto ${
              isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-900 border-slate-850 text-slate-200'
            }`}>
              <div className="flex items-start justify-between gap-4 flex-wrap pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-500 mb-2">Developer Documentation</div>
                  <h2 className={`text-2xl font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>FIRE KEEPER Developer Docs</h2>
                  <p className="text-sm text-slate-500 mt-2 max-w-3xl">
                    Integration boundary only — API surface, contracts, schemas, validation and versioning.
                  </p>
                </div>
                <button onClick={() => navigateToTab('docs')} className="px-3 py-2 rounded-lg border border-white/10 bg-black/20 text-xs font-mono text-slate-300 hover:text-white hover:border-emerald-500/40 transition-all cursor-pointer">
                  ← Documentation Hub
                </button>
              </div>

              <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4 text-sm text-slate-500">
                Cognitive architecture, PCA stages, evidence taxonomy and governance theory are intentionally not duplicated here.
                Use <button type="button" onClick={() => navigateToTab('punn-pca')} className="mx-1 font-mono text-sky-400 hover:underline">/punn-pca</button>
                as the canonical architecture specification.
              </div>

              <section className="space-y-3">
                <h3 className={`text-lg font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>Integration Surface</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[
                    ['Authentication', 'Identity/session boundary for protected operations.'],
                    ['Inference / Chat', 'Submit requests and consume governed response events.'],
                    ['Decision Trace', 'Consume canonical runtime trace and evidence state; do not synthesize audit data client-side.'],
                    ['Memory', 'User-controlled context persistence operations and boundaries.'],
                    ['Validation', 'Validate machine-readable contracts before downstream use.'],
                    ['Events', 'Asynchronous integration points where the deployment enables them.'],
                  ].map(([title, desc]) => (
                    <div key={title} className={`p-4 rounded-xl border ${isLight ? 'border-slate-200 bg-slate-50' : 'border-white/5 bg-black/10'}`}>
                      <div className="font-mono text-sm font-bold mb-1">{title}</div>
                      <div className="text-xs text-slate-500 leading-relaxed">{desc}</div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h3 className={`text-lg font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>Contract Rules</h3>
                <div className="space-y-2 text-sm text-slate-500">
                  <p>Decision Object and validation output are integration contracts. Internal model reasoning is not a public API contract.</p>
                  <p>Confidence, evidence status and audit fields must preserve null/unknown states; clients must not manufacture fallback scores or verification.</p>
                  <p>Breaking changes to machine-readable fields or validation semantics require a new schema version.</p>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className={`text-lg font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>Developer Reference Map</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5"><strong>API Reference</strong><p className="mt-1 text-xs text-slate-500">Endpoints, authentication and response/event shapes.</p></div>
                  <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5"><strong>Versioned Schemas</strong><p className="mt-1 text-xs text-slate-500">Decision Object and validation contracts.</p></div>
                  <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5"><strong>Errors & Validation</strong><p className="mt-1 text-xs text-slate-500">Repair, reject and escalation semantics.</p></div>
                  <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5"><strong>Examples & Changelog</strong><p className="mt-1 text-xs text-slate-500">Integration examples and contract evolution.</p></div>
                </div>
              </section>
            </div>
          </ErrorBoundary>
        )}

        {/* TAB: Enterprise Whitepaper */}
        {activeTab === 'whitepaper' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Whitepaper">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด FIRE KEEPER Whitepaper..." />}>
              <WhitepaperPage onBack={() => navigateToTab('docs')} />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'plans' && <Suspense fallback={<SuspenseFallback text="กำลังโหลดแพ็กเกจ..." />}><PlansPage isAdmin={isAdmin} onBack={() => navigateToTab('chat')} onCheckout={async (planId) => {
          if (planId === 'free') return navigateToTab('chat');
          // Firebase Anonymous users have a currentUser too, but cannot purchase plans.
          // Require a registered account before starting Stripe Checkout.
          if (!currentUser || isGuestUser) return setIsAuthModalOpen(true);
          try {
            const response = await fetchWithAuthลองใหม่('/api/billing/create-checkout-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId }) });
            const data = await response.json();
            if (response.ok && data.url) window.location.assign(data.url);
            else setErrorMessage(data.message || 'ยังไม่สามารถเปิดหน้าชำระเงินได้');
          } catch { setErrorMessage('ไม่สามารถเชื่อมต่อระบบชำระเงินได้'); }
        }} /></Suspense>}

        {/* Guided onboarding */}
        {activeTab === 'guide' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผลคู่มือเริ่มต้นใช้งาน">
            <Suspense fallback={<SuspenseFallback text="กำลังโหลดคู่มือเริ่มต้นใช้งาน..." />}>
              <GettingStartedGuide
                isAuthenticated={!!currentUser}
                isGuest={isGuestUser}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                onStartGuest={() => handleStartGuestMode(true)}
                onOpenSettings={() => setIsตั้งค่าModalOpen(true)}
                onStartAnalysis={() => navigateToTab('chat')}
                onOpenPlans={() => navigateToTab('plans')}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        {/* TAB 8: Docs */}
        {activeTab === 'docs' && (
          <ErrorBoundary fallbackTitle="เกิดข้อผิดพลาดในการแสดงผล Documentation">
            <div className={`p-6 sm:p-8 rounded-xl border space-y-6 max-w-4xl mx-auto ${
              isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-900 border-slate-850 text-slate-200'
            }`}>
              <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-8 h-8 text-emerald-500" />
                  <div>
                    <h2 className={`text-xl font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      FIRE KEEPER Documentation
                    </h2>
                    <p className="text-xs text-slate-500 font-mono">
                      Repository-backed documentation · one canonical source per topic
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button type="button" onClick={() => navigateToTab('guide')}
                  className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-left hover:border-emerald-500/50 transition-colors cursor-pointer sm:col-span-2">
                  <div className="font-mono text-sm font-bold text-emerald-400 flex items-center justify-between"><span>คู่มือเริ่มต้นใช้งาน</span><span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">START HERE</span></div>
                  <p className="mt-1 text-xs text-slate-400">เส้นทางใช้งานตั้งแต่เริ่มวิเคราะห์ จัดการสิทธิ์สมาชิก ไปจนถึง Workspace และ Approval</p>
                </button>
                <button type="button" onClick={() => navigateToTab('publication')}
                  className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-left hover:border-amber-500/50 transition-colors cursor-pointer sm:col-span-2">
                  <div className="font-mono text-sm font-bold text-amber-400 flex items-center justify-between">
                    <span>หนังสือ FIRE KEEPER: Firekeeper Theory และ Sacred Flame</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono">PUBLICATION</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">อ่านออนไลน์พร้อมสารบัญ หรือดาวน์โหลด EPUB สำหรับอ่านแบบออฟไลน์ ลิงก์ HTML และ Markdown อยู่ในตัวอ่านของแต่ละเล่ม</p>
                </button>

                <button type="button" onClick={() => navigateToTab('punn-pca')}
                  className="p-4 rounded-xl border border-sky-500/20 bg-sky-500/5 text-left hover:border-sky-500/40 transition-colors cursor-pointer">
                  <div className="font-mono text-sm font-bold text-sky-400">PUNN PCA Specification</div>
                  <p className="mt-1 text-xs text-slate-400">Canonical architecture, reasoning pipeline, epistemic controls and decision governance.</p>
                </button>

                <button type="button" onClick={() => navigateToTab('whitepaper')}
                  className="p-4 rounded-xl border border-orange-500/25 bg-orange-500/5 text-left hover:border-orange-500/50 transition-colors cursor-pointer">
                  <div className="font-mono text-sm font-bold text-orange-400 flex items-center justify-between">
                    <span>FIRE KEEPER Whitepaper</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-orange-500/15 text-orange-300 font-mono">WHITEPAPER</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">เอกสารสรุปแนวคิด สถาปัตยกรรม PCA ระบบกำกับดูแล และหลักการทำงานของ FIRE KEEPER</p>
                </button>

                <button type="button" onClick={() => navigateToTab('about')}
                  className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/5 text-left hover:border-amber-500/40 transition-colors cursor-pointer">
                  <div className="font-mono text-sm font-bold text-amber-400">Philosophy & Human Agency</div>
                  <p className="mt-1 text-xs text-slate-400">Project origin, Firekeeper Theory and the human-authority principle. No duplicate PCA specification.</p>
                </button>

                <button type="button" onClick={() => navigateToTab('privacy-terms')}
                  className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-left hover:border-emerald-500/40 transition-colors cursor-pointer">
                  <div className="font-mono text-sm font-bold text-emerald-400">Trust, Privacy & Security</div>
                  <p className="mt-1 text-xs text-slate-400">Implementation-backed privacy, security and governance information.</p>
                </button>

                <button type="button" onClick={() => window.open('https://github.com/punn-pca/firekeeper-core/blob/main/LICENSE', '_blank', 'noopener,noreferrer')}
                  className="p-4 rounded-xl border border-slate-500/20 bg-slate-500/5 text-left hover:border-slate-500/40 transition-colors cursor-pointer">
                  <div className="font-mono text-sm font-bold text-slate-300">Source-Available License</div>
                  <p className="mt-1 text-xs text-slate-400">Business Source License 1.1 · repository source of truth.</p>
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/10 p-4">
                <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500 mb-2">Documentation boundary</div>
                <p className="text-xs leading-relaxed text-slate-400">
                  This page is an index, not a second copy of the project specification. Architecture belongs to the PCA specification;
                  philosophy belongs to About; trust and security belong to the Trust page. Links should point to the canonical source instead of duplicating content.
                </p>
              </div>
            </div>
          </ErrorBoundary>
        )}

        {/* TAB 9: ADMIN USAGE DASHBOARD (ADMIN ONLY) */}
        {activeTab === 'admin' && (
          <ErrorBoundary>
            <Suspense fallback={<SuspenseFallback text="กำลังโหลด Admin Dashboard..." />}>
              {isAdmin ? <AdminConsolePage /> : <AdminUsageDashboard isAdmin={false} onNavigateToChat={() => navigateToTab('chat')} />}
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      {/* Global Scroll Controls for all pages */}
      {activeTab !== 'landing' && !(activeTab === 'chat' && isMobileView) && <ScrollControls isLight={isLight} activeTab={activeTab} />}

      {/* Chat ตั้งค่า Modal */}
      <Suspense fallback={null}>
        {isตั้งค่าModalOpen && (
          <ChatSettingsModal
            isOpen={isตั้งค่าModalOpen}
            onClose={() => setIsตั้งค่าModalOpen(false)}
            tone={tone}
            setTone={setTone}
            deepReasoning={deepReasoning}
            setDeepReasoning={setDeepReasoning}
            webSearch={webSearch}
            setWebSearch={setWebSearch}
            canUseWebSearch={canUseWebSearch}
            reasoningProfile={reasoningProfile}
            setReasoningProfile={setReasoningProfile}
            selectedModel={selectedModel}
            setSelectedModel={setSelectedModel}
            hasBackendDeepSeekKey={hasBackendDeepSeekKey}
            ollamaUrl={ollamaUrl}
            setOllamaUrl={setOllamaUrl}
            isLight={isLight}
          />
        )}
      </Suspense>

      {/* Plain Language Glossary Modal Dialog */}
      <Suspense fallback={null}>
        {isGlossaryOpen && (
          <GlossaryModal
            isOpen={isGlossaryOpen}
            onClose={() => setIsGlossaryOpen(false)}
          />
        )}
      </Suspense>

      {/* แชร์ Link & Social Preview Modal Dialog */}
      <Suspense fallback={null}>
        {isShareModalOpen && (
          <ShareModal
            isOpen={isShareModalOpen}
            onClose={() => setIsShareModalOpen(false)}
          />
        )}
      </Suspense>

      {/* Authentication & ผู้ใช้ Account Modal Dialog */}
      <Suspense fallback={null}>
        {isAuthModalOpen && (
          <AuthModal
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
          />
        )}
      </Suspense>

      <ConversationDrawer onNavigateToChat={() => navigateToTab('chat')} />

      {/* Single Global Footer across all views (Hidden on Landing and Mobile Chat) */}
      {activeTab !== 'landing' && !(activeTab === 'chat' && isMobileView) && (
        <Footer isLight={isLight} navigateToTab={navigateToTab} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ModelProvider>
        <ConversationProvider>
          <MainWorkspace />
        </ConversationProvider>
      </ModelProvider>
    </ThemeProvider>
  );
}
