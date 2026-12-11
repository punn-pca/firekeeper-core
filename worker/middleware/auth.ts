import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { getSessionByRawToken } from '../lib/db';
import type { AuthUser, WorkerAppEnv, WorkerEnv } from '../types';

export const SESSION_COOKIE_NAME = 'fk_session';

export function isConfiguredAdmin(env: WorkerEnv, userId: string, email: string, dbRole?: string | null): boolean {
  if (dbRole === 'admin') return true;
  if (env.ADMIN_UID && userId === env.ADMIN_UID.trim()) return true;
  if (env.ADMIN_EMAILS && email) {
    const allowed = env.ADMIN_EMAILS.split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.includes(email.toLowerCase())) return true;
  }
  return false;
}

export function extractRequestToken(c: Context<WorkerAppEnv>): string | null {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  return cookieToken?.trim() || null;
}

export async function resolveAuthUser(c: Context<WorkerAppEnv>): Promise<AuthUser | null> {
  const token = extractRequestToken(c);
  if (!token) return null;

  const session = await getSessionByRawToken(c.env.DB, token);
  if (!session) return null;

  const isGuest = session.is_guest === 1;
  const role: 'admin' | 'user' =
    !isGuest && isConfiguredAdmin(c.env, session.user_id, session.email, session.user_role)
      ? 'admin'
      : 'user';

  return {
    userId: session.user_id,
    email: session.email,
    displayName: session.display_name || session.email.split('@')[0] || 'User',
    role,
    planId: session.user_plan_id || 'free',
    isGuest,
    token,
  };
}

export async function optionalAuthMiddleware(c: Context<WorkerAppEnv>, next: Next) {
  try {
    const user = await resolveAuthUser(c);
    c.set('authUser', user);
  } catch {
    c.set('authUser', null);
  }
  await next();
}

export async function requireAuth(c: Context<WorkerAppEnv>, next: Next) {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json(
      { error: 'Unauthorized', message: 'AUTHENTICATION_FAILED: Missing or expired session token' },
      401,
    );
  }
  if (user.isGuest) {
    return c.json(
      { error: 'Unauthorized', message: 'AUTHENTICATION_FAILED: Guest session cannot access protected endpoints' },
      401,
    );
  }
  c.set('authUser', user);
  await next();
}

/**
 * Allows both registered members and isolated D1 Guest sessions (3-day TTL, 5 analyses/day quota).
 * Enterprise/Admin/Billing/Workspace endpoints continue using `requireAuth`.
 */
export async function requireUserOrGuest(c: Context<WorkerAppEnv>, next: Next) {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json(
      { error: 'Unauthorized', message: 'AUTHENTICATION_FAILED: Missing or expired session token' },
      401,
    );
  }
  c.set('authUser', user);
  await next();
}

export async function requireAdmin(c: Context<WorkerAppEnv>, next: Next) {
  const user = c.get('authUser');
  if (!user) {
    return c.json(
      { error: 'Unauthorized', message: 'AUTHENTICATION_REQUIRED: User not authenticated' },
      401,
    );
  }
  if (user.role !== 'admin') {
    return c.json(
      { error: 'Forbidden', message: 'FORBIDDEN: Admin privileges required.' },
      403,
    );
  }
  await next();
}
