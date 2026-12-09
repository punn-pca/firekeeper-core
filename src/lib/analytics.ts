/**
 * Zero-PII Client Telemetry Layer (Cloudflare Workers migration — Firebase Analytics removed).
 * Preserves the full public tracking API without shipping Google/Firebase Analytics SDKs.
 */

export async function initAnalytics(): Promise<null> {
  return null;
}

export function identifyUserInAnalytics(_uid: string | null): void {}

export function trackEvent(eventName: string, eventParams?: Record<string, unknown>): void {
  if ((import.meta as any).env?.DEV) {
    console.log(`[Analytics Event] ${eventName}`, eventParams || '');
  }
}

export function trackSignUp(method: 'email_password' | 'google' | 'other' = 'email_password'): void {
  trackEvent('signup', { method, timestamp: Date.now() });
}

export function trackLogin(method: 'email_password' | 'google' | 'other' = 'email_password'): void {
  trackEvent('login', { method, timestamp: Date.now() });
}

export function trackLogout(): void {
  trackEvent('logout', { timestamp: Date.now() });
}

export function trackAnalysisStarted(params: {
  tone?: string;
  deepReasoning?: boolean;
  reasoningProfile?: string;
  attachmentCount?: number;
  hasPdf?: boolean;
}): void {
  trackEvent('analysis_started', {
    tone: params.tone || 'balanced',
    deep_reasoning: !!params.deepReasoning,
    reasoning_profile: params.reasoningProfile || 'executive',
    attachment_count: params.attachmentCount || 0,
    has_pdf: !!params.hasPdf,
    timestamp: Date.now(),
  });
}

export function trackAnalysisCompleted(params: {
  tone?: string;
  deepReasoning?: boolean;
  reasoningProfile?: string;
  totalTokens?: number;
  isPdf?: boolean;
  durationMs?: number;
}): void {
  trackEvent('analysis_completed', {
    tone: params.tone || 'balanced',
    deep_reasoning: !!params.deepReasoning,
    reasoning_profile: params.reasoningProfile || 'executive',
    total_tokens: params.totalTokens || 0,
    is_pdf: !!params.isPdf,
    duration_ms: params.durationMs || 0,
    timestamp: Date.now(),
  });
}

export function trackAnalysisFailed(params: {
  errorType: string;
  errorCode?: string;
}): void {
  trackEvent('analysis_failed', {
    error_type: params.errorType,
    error_code: params.errorCode || 'UNKNOWN',
    timestamp: Date.now(),
  });
}

export function trackPdfUploaded(params: {
  fileSizeKb?: number;
  count?: number;
}): void {
  trackEvent('pdf_uploaded', {
    file_size_kb: Math.round(params.fileSizeKb || 0),
    file_count: params.count || 1,
    timestamp: Date.now(),
  });
}

export function trackQuestionSubmitted(params: {
  questionLength: number;
  hasAttachments: boolean;
}): void {
  trackEvent('question_submitted', {
    question_length: params.questionLength,
    has_attachments: params.hasAttachments,
    timestamp: Date.now(),
  });
}

export function trackPageView(pageTitle: string, pagePath: string): void {
  trackEvent('page_view', {
    page_title: pageTitle,
    page_location: pagePath,
    timestamp: Date.now(),
  });
}
