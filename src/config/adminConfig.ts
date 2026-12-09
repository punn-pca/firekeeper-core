import type { AuthUser } from '../lib/firebase';
import { fetchWithAuthorization } from './authFetch';

/**
 * Enterprise Admin Access Control Configuration.
 * Server-authoritative role resolution backed by Cloudflare D1 (`/api/account/plan`).
 */
export const ADMIN_WHITELIST_UIDS: readonly string[] = [];
export const ADMIN_WHITELIST_EMAILS: readonly string[] = [];

export function checkIsAdminSync(
  user: AuthUser | { uid?: string; email?: string | null; role?: string } | null,
): boolean {
  if (!user) return false;
  if ('role' in user && user.role === 'admin') return true;
  if (user.uid && ADMIN_WHITELIST_UIDS.includes(user.uid)) return true;
  if (user.email && ADMIN_WHITELIST_EMAILS.includes(user.email.toLowerCase())) return true;
  return false;
}

export async function verifyAdminStatusAsync(
  user: AuthUser | { uid?: string; email?: string | null; role?: string } | null,
): Promise<boolean> {
  if (!user || !user.uid) return false;
  if (checkIsAdminSync(user)) return true;

  try {
    const response = await fetchWithAuthorization('/api/account/plan');
    if (response.ok) {
      const data = await response.json();
      return Boolean(data?.isAdmin);
    }
  } catch (err) {
    console.warn('[Admin Security] Worker admin check error:', err);
  }
  return false;
}
