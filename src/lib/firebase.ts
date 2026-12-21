/**
 * Cloudflare Workers + D1 Authentication Client.
 * Replaces the legacy Firebase Auth & Firestore client SDK while preserving the
 * exported auth interface used across Firekeeper UI components.
 */

import { APP_CONFIG, getApiEndpoint } from '../config/env';
import { safeLocalStorage } from '../utils/safeStorage';

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  role?: 'admin' | 'user';
  planId?: string;
  isGuest?: boolean;
  providerData?: Array<{ providerId: string }>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export interface UserCredential {
  user: AuthUser;
}

type AuthStateListener = (user: AuthUser | null) => void;

interface StoredAuthPayload {
  token: string;
  user: {
    uid: string;
    email: string | null;
    displayName?: string | null;
    role?: 'admin' | 'user';
    planId?: string;
    isGuest?: boolean;
  };
}

class CloudflareAuthError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'CloudflareAuthError';
    this.code = code;
  }
}

function createAuthUser(payload: StoredAuthPayload): AuthUser {
  const token = payload.token;
  return {
    uid: payload.user.uid,
    email: payload.user.email ?? null,
    displayName: payload.user.displayName ?? null,
    role: payload.user.role,
    planId: payload.user.planId,
    isGuest: Boolean(payload.user.isGuest),
    providerData: [{ providerId: 'password' }],
    async getIdToken(forceRefresh?: boolean): Promise<string> {
      if (forceRefresh) {
        try {
          const res = await fetch(getApiEndpoint('/api/auth/me'), {
            credentials: 'include',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.authenticated && data?.token) {
              return data.token;
            }
          }
        } catch {}
      }
      return token;
    },
  };
}

function readCachedAuth(): StoredAuthPayload | null {
  try {
    const token = safeLocalStorage.getItem(APP_CONFIG.TOKEN_KEY);
    const rawUser = safeLocalStorage.getItem(APP_CONFIG.USER_KEY);
    if (!token || !rawUser) return null;
    const parsed = JSON.parse(rawUser);
    if (!parsed?.uid) return null;
    return { token, user: parsed };
  } catch {
    return null;
  }
}

function writeCachedAuth(payload: StoredAuthPayload | null): void {
  try {
    if (!payload) {
      safeLocalStorage.removeItem(APP_CONFIG.TOKEN_KEY);
      safeLocalStorage.removeItem(APP_CONFIG.USER_KEY);
    } else {
      safeLocalStorage.setItem(APP_CONFIG.TOKEN_KEY, payload.token);
      safeLocalStorage.setItem(APP_CONFIG.USER_KEY, JSON.stringify(payload.user));
    }
  } catch {}
}

class CloudflareD1Auth {
  currentUser: AuthUser | null = null;
  private listeners = new Set<AuthStateListener>();
  private hydrated = false;
  private hydration: Promise<void> | null = null;
  private sessionRevision = 0;
  private retryAfterOffline = false;

  constructor() {
    if (typeof window !== 'undefined') {
      void this.hydrateFromServer();
      window.addEventListener('online', () => {
        if (this.retryAfterOffline) void this.hydrateFromServer();
      });
    }
  }

  private emit() {
    for (const listener of this.listeners) {
      try {
        listener(this.currentUser);
      } catch (err) {
        console.warn('[CloudflareAuth] Listener error:', err);
      }
    }
  }

  setSession(payload: StoredAuthPayload | null) {
    this.sessionRevision += 1;
    this.retryAfterOffline = false;
    writeCachedAuth(payload);
    this.currentUser = payload ? createAuthUser(payload) : null;
    this.hydrated = true;
    this.emit();
  }

  private hydrateFromServer(allowRetry = true): Promise<void> {
    if (this.hydration) return this.hydration;
    const revision = this.sessionRevision;
    const cached = readCachedAuth();
    const retryOnce = () => {
      if (!allowRetry) return;
      setTimeout(() => {
        if (this.sessionRevision === revision) void this.hydrateFromServer(false);
      }, 750);
    };
    const request = async (): Promise<void> => {
      try {
        // Let the optional session endpoint validate the cached token before
        // publishing an account to hooks that load protected records.
        const res = await fetch(getApiEndpoint('/api/auth/me'), {
          credentials: 'include',
          headers: cached ? { Authorization: `Bearer ${cached.token}` } : {},
        });
        if (this.sessionRevision !== revision) return;
        if (!res.ok) {
          if (res.status >= 500) retryOnce();
          return;
        }
        const data = await res.json();
        if (this.sessionRevision !== revision) return;
        if (data?.authenticated && data?.user?.uid && data?.token) {
          this.setSession({ token: data.token, user: data.user });
        } else if (data?.authenticated === false) {
          const wasSignedIn = this.currentUser !== null;
          writeCachedAuth(null);
          this.retryAfterOffline = false;
          this.currentUser = null;
          if (wasSignedIn) this.emit();
        }
      } catch {
        if (this.sessionRevision !== revision) return;
        // An explicitly offline browser can still open its local history.
        // A rejected session above is never restored from this fallback.
        if (window.navigator.onLine === false) {
          this.retryAfterOffline = true;
          if (cached && !this.currentUser) {
            this.currentUser = createAuthUser(cached);
            this.emit();
          }
        } else {
          retryOnce();
        }
      } finally {
        this.hydrated = true;
      }
    };
    this.hydration = request().finally(() => { this.hydration = null; });
    return this.hydration;
  }

  async waitForSessionHydration(): Promise<void> {
    await this.hydration;
  }

  getSessionRevision(): number {
    return this.sessionRevision;
  }

  subscribe(listener: AuthStateListener): () => void {
    this.listeners.add(listener);
    // Notify immediately with current user state
    listener(this.currentUser);
    if (!this.hydrated && typeof window !== 'undefined') {
      void this.hydrateFromServer();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const auth = new CloudflareD1Auth();
export const app = null;
export const db = null;

function mapServerErrorToCode(serverCode?: string): string {
  switch (serverCode) {
    case 'INVALID_EMAIL':
      return 'auth/invalid-email';
    case 'WEAK_PASSWORD':
      return 'auth/weak-password';
    case 'EMAIL_ALREADY_IN_USE':
      return 'auth/email-already-in-use';
    case 'INVALID_CREDENTIALS':
      return 'auth/invalid-credential';
    default:
      return 'auth/internal-error';
  }
}

export async function signInWithEmailAndPassword(
  _authInstance: CloudflareD1Auth,
  email: string,
  password: string,
): Promise<UserCredential> {
  const response = await fetch(getApiEndpoint('/api/auth/login'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.user || !data?.token) {
    throw new CloudflareAuthError(
      mapServerErrorToCode(data?.error),
      data?.message || 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
    );
  }

  auth.setSession({ token: data.token, user: data.user });
  return { user: auth.currentUser! };
}

export async function createUserWithEmailAndPassword(
  _authInstance: CloudflareD1Auth,
  email: string,
  password: string,
): Promise<UserCredential> {
  const response = await fetch(getApiEndpoint('/api/auth/register'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.user || !data?.token) {
    throw new CloudflareAuthError(
      mapServerErrorToCode(data?.error),
      data?.message || 'ไม่สามารถสร้างบัญชีผู้ใช้ได้',
    );
  }

  auth.setSession({ token: data.token, user: data.user });
  return { user: auth.currentUser! };
}

export async function signInAsGuest(): Promise<UserCredential> {
  // A trial CTA is not a sign-out. Let an existing browser session finish
  // hydrating before deciding whether a Guest identity is needed at all.
  await auth.waitForSessionHydration();
  if (auth.currentUser) return { user: auth.currentUser };
  const revision = auth.getSessionRevision();
  const cachedToken = readCachedAuth()?.token;
  const response = await fetch(getApiEndpoint('/api/auth/guest'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(cachedToken ? { Authorization: `Bearer ${cachedToken}` } : {}) },
  });

  const data = await response.json().catch(() => ({}));
  // A slower guest response must not replace a member login completed meanwhile.
  if (auth.getSessionRevision() !== revision) {
    if (auth.currentUser) return { user: auth.currentUser };
    throw new CloudflareAuthError('auth/session-changed', 'เซสชันเปลี่ยนแล้ว กรุณาลองใหม่');
  }
  if (!response.ok || !data?.token) {
    throw new CloudflareAuthError(
      'auth/guest-failed',
      data?.message || 'ไม่สามารถเริ่มเซสชัน Guest ได้ กรุณาลองใหม่อีกครั้ง',
    );
  }

  const guestUser = data.user || {
    uid: data.userId || `guest-${Date.now()}`,
    email: null,
    displayName: 'Guest Analyst',
    role: 'user' as const,
    planId: 'free',
    isGuest: true,
  };

  auth.setSession({ token: data.token, user: { ...guestUser, isGuest: true } });
  return { user: auth.currentUser! };
}

export async function signOut(_authInstance?: CloudflareD1Auth): Promise<void> {
  const token = safeLocalStorage.getItem(APP_CONFIG.TOKEN_KEY);
  try {
    await fetch(getApiEndpoint('/api/auth/logout'), {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {}
  auth.setSession(null);
}

export function onAuthStateChanged(
  authInstance: CloudflareD1Auth,
  callback: AuthStateListener,
): () => void {
  return authInstance.subscribe(callback);
}

// Compatibility exports for legacy callers that check Firestore quota/persistence helpers
export const inMemoryPersistence = {};
export async function setPersistence(): Promise<void> {}
export function getIsFirestoreQuotaExhausted(): boolean {
  return false;
}
export function setFirestoreQuotaExhausted(): void {}
export function handleFirestoreError(_err: unknown, _context?: string): boolean {
  return false;
}

export class GoogleAuthProvider {
  setCustomParameters(_params: Record<string, string>) {}
}
export class OAuthProvider {
  constructor(public providerId: string) {}
}
export async function signInWithPopup(): Promise<UserCredential> {
  throw new CloudflareAuthError(
    'auth/operation-not-allowed',
    'กรุณาเข้าสู่ระบบด้วยอีเมลและรหัสผ่าน (Cloudflare D1 Auth)',
  );
}
