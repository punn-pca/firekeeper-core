import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  createSession,
  createUser,
  deleteSessionByRawToken,
  findUserByEmail,
  getSessionByRawToken,
  touchUserLogin,
} from '../lib/db';
import { generateSessionToken, hashPassword, verifyPassword } from '../lib/crypto';
import {
  extractRequestToken,
  isConfiguredAdmin,
  resolveAuthUser,
  SESSION_COOKIE_NAME,
} from '../middleware/auth';
import type { WorkerAppEnv } from '../types';

const SESSION_TTL_MS = 30 * 86_400_000; // 30 days
const GUEST_TTL_MS = 3 * 86_400_000; // 3 days
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isSecureRequest(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return true;
  }
}

function setSessionCookie(c: any, rawToken: string, maxAgeSeconds: number) {
  setCookie(c, SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isSecureRequest(c.req.url),
    sameSite: 'Lax',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

export const authRoutes = new Hono<WorkerAppEnv>();

authRoutes.post('/api/auth/register', async (c) => {
  try {
    const body: { email?: string; password?: string; displayName?: string } =
      await c.req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const displayName = String(body.displayName || '').trim() || email.split('@')[0] || 'User';

    if (!EMAIL_REGEX.test(email)) {
      return c.json({ error: 'INVALID_EMAIL', message: 'รูปแบบอีเมลไม่ถูกต้อง' }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return c.json({ error: 'WEAK_PASSWORD', message: 'รหัสผ่านต้องมีความยาว 6–128 ตัวอักษร' }, 400);
    }

    const existing = await findUserByEmail(c.env.DB, email);
    if (existing) {
      return c.json({ error: 'EMAIL_ALREADY_IN_USE', message: 'อีเมลนี้ถูกใช้งานแล้ว' }, 409);
    }

    const userId = `usr_${crypto.randomUUID().replace(/-/g, '')}`;
    const role: 'admin' | 'user' = isConfiguredAdmin(c.env, userId, email) ? 'admin' : 'user';
    const { salt, hash } = await hashPassword(password);

    const created = await createUser(c.env.DB, {
      id: userId,
      email,
      displayName,
      passwordHash: hash,
      passwordSalt: salt,
      role,
    });

    const rawToken = generateSessionToken();
    const { expiresAt } = await createSession(c.env.DB, {
      rawToken,
      userId: created.id,
      email: created.email,
      displayName: created.display_name || displayName,
      isGuest: false,
      ttlMs: SESSION_TTL_MS,
    });

    setSessionCookie(c, rawToken, Math.floor(SESSION_TTL_MS / 1000));

    return c.json(
      {
        success: true,
        token: rawToken,
        expiresAt,
        user: {
          uid: created.id,
          email: created.email,
          displayName: created.display_name,
          role: created.role,
          planId: created.plan_id,
          isGuest: false,
        },
      },
      201,
    );
  } catch (err) {
    console.error(JSON.stringify({ message: 'register failed', error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: 'REGISTER_FAILED', message: 'ไม่สามารถสร้างบัญชีผู้ใช้ได้' }, 500);
  }
});

authRoutes.post('/api/auth/login', async (c) => {
  try {
    const body: { email?: string; password?: string } = await c.req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return c.json({ error: 'INVALID_CREDENTIALS', message: 'กรุณากรอกอีเมลและรหัสผ่าน' }, 400);
    }

    const user = await findUserByEmail(c.env.DB, email);
    if (!user) {
      return c.json({ error: 'INVALID_CREDENTIALS', message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, 401);
    }

    const valid = await verifyPassword(password, user.password_salt, user.password_hash);
    if (!valid) {
      return c.json({ error: 'INVALID_CREDENTIALS', message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, 401);
    }

    await touchUserLogin(c.env.DB, user.id);

    const rawToken = generateSessionToken();
    const { expiresAt } = await createSession(c.env.DB, {
      rawToken,
      userId: user.id,
      email: user.email,
      displayName: user.display_name || user.email.split('@')[0],
      isGuest: false,
      ttlMs: SESSION_TTL_MS,
    });

    setSessionCookie(c, rawToken, Math.floor(SESSION_TTL_MS / 1000));

    const resolvedRole: 'admin' | 'user' = isConfiguredAdmin(c.env, user.id, user.email, user.role)
      ? 'admin'
      : 'user';

    return c.json({
      success: true,
      token: rawToken,
      expiresAt,
      user: {
        uid: user.id,
        email: user.email,
        displayName: user.display_name,
        role: resolvedRole,
        planId: user.plan_id,
        isGuest: false,
      },
    });
  } catch (err) {
    console.error(JSON.stringify({ message: 'login failed', error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: 'LOGIN_FAILED', message: 'ไม่สามารถเข้าสู่ระบบได้' }, 500);
  }
});

authRoutes.post('/api/auth/logout', async (c) => {
  const token = extractRequestToken(c);
  if (token) {
    await deleteSessionByRawToken(c.env.DB, token).catch(() => {});
  }
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
  return c.json({ success: true });
});

authRoutes.get('/api/auth/me', async (c) => {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json({ authenticated: false, user: null });
  }
  return c.json({
    authenticated: true,
    isGuest: user.isGuest,
    token: user.token,
    user: {
      uid: user.userId,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      planId: user.planId,
      isGuest: user.isGuest,
    },
  });
});

authRoutes.post('/api/auth/guest', async (c) => {
  try {
    const requestToken = extractRequestToken(c);
    const cookieToken = getCookie(c, SESSION_COOKIE_NAME)?.trim();
    // A guest request may carry a cached token as well as a newer member
    // cookie. Check both rather than overwriting either valid member session.
    const tokens = [...new Set([requestToken, cookieToken].filter((token): token is string => Boolean(token)))];
    const sessions = await Promise.all(tokens.map(token => getSessionByRawToken(c.env.DB, token)));
    if (sessions.some(session => session && session.is_guest !== 1)) {
      return c.json({ error: 'MEMBER_SESSION_ACTIVE', message: 'มีบัญชีสมาชิกอยู่แล้ว กรุณาใช้งานต่อด้วยบัญชีเดิม' }, 409);
    }

    const guestId = `guest-${crypto.randomUUID().slice(0, 12)}`;
    const guestToken = generateSessionToken();
    const displayName = `Guest Analyst ${guestId.slice(-4).toUpperCase()}`;
    const guestEmail = `${guestId}@guest.firekeeper.site`;

    const { expiresAt } = await createSession(c.env.DB, {
      rawToken: guestToken,
      userId: guestId,
      email: guestEmail,
      displayName,
      isGuest: true,
      ttlMs: GUEST_TTL_MS,
    });

    setSessionCookie(c, guestToken, Math.floor(GUEST_TTL_MS / 1000));

    return c.json({
      success: true,
      token: guestToken,
      expiresAt,
      userId: guestId,
      user: {
        uid: guestId,
        email: null,
        displayName,
        role: 'user',
        planId: 'free',
        isGuest: true,
      },
    });
  } catch (err) {
    return c.json({ error: 'GUEST_LOGIN_FAILED', message: err instanceof Error ? err.message : 'Guest login failed' }, 500);
  }
});
