import type { WorkerEnv } from '../types';

export const X_EDITORIAL_ACCOUNT = 'punn_firekeeper';
export const X_EDITORIAL_CALLBACK = '/api/admin/x/editorial/oauth/callback';
const scope = 'tweet.read tweet.write users.read offline.access';

type Connection = { user_id: string; username: string; refresh_cipher: string; generation: string };
type Token = { access_token?: string; refresh_token?: string; scope?: string; token_type?: string };
const utf8 = new TextEncoder();
const encoded = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decoded = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const random = (size = 32) => encoded(crypto.getRandomValues(new Uint8Array(size)));

function config(env: WorkerEnv) {
  const id = env.X_CLIENT_ID?.trim(), secret = env.X_CLIENT_SECRET?.trim();
  const uri = env.X_POST_OAUTH_REDIRECT_URI?.trim(), key = env.X_POST_TOKEN_KEY_B64?.trim();
  if (!id || !secret || !uri || !key || !env.APP_ORIGIN) return null;
  try {
    const callback = new URL(uri);
    const bytes = decoded(key);
    if (callback.protocol !== 'https:' || callback.origin !== new URL(env.APP_ORIGIN).origin ||
        callback.pathname !== X_EDITORIAL_CALLBACK || callback.search || callback.hash || callback.username ||
        callback.password || bytes.length !== 32) return null;
    return { id, secret, uri, bytes };
  } catch { return null; }
}

export const xOAuthConfigured = (env: WorkerEnv) => env.X_POST_QUEUE_ENABLED === 'true' && config(env) !== null;

async function tokenKey(env: WorkerEnv) {
  const c = config(env);
  if (!c) throw Error('x_oauth_not_configured');
  return crypto.subtle.importKey('raw', c.bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(env: WorkerEnv, id: string, value: string) {
  if (value.length > 8192) throw Error('x_token_invalid');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode('x-editorial:' + id) }, await tokenKey(env), utf8.encode(value));
  return encoded(iv) + '.' + encoded(new Uint8Array(cipher));
}

async function openToken(env: WorkerEnv, id: string, sealed: string) {
  const [iv, cipher] = sealed.split('.');
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decoded(iv), additionalData: utf8.encode('x-editorial:' + id) }, await tokenKey(env), decoded(cipher));
  return new TextDecoder().decode(data);
}

export const xConnection = (env: WorkerEnv) =>
  env.DB.prepare('SELECT user_id, username, refresh_cipher, generation FROM x_editorial_connection WHERE singleton = 1').first<Connection>();

export async function xIdentity(http: typeof fetch, token: string) {
  const res = await http('https://api.x.com/2/users/me', { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw Error('identity_http_' + res.status);
  const { data } = await res.json() as { data?: { id?: string; username?: string } };
  if (!data || typeof data.id !== 'string' || !/^[0-9]{1,20}$/.test(data.id) ||
      typeof data.username !== 'string' || data.username.toLowerCase() !== X_EDITORIAL_ACCOUNT) throw Error('account_mismatch');
  return { id: data.id, username: X_EDITORIAL_ACCOUNT };
}

async function tokenRequest(env: WorkerEnv, fields: Record<string, string>, http: typeof fetch) {
  const c = config(env);
  if (!c) throw Error('x_oauth_not_configured');
  const res = await http('https://api.x.com/2/oauth2/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Basic ' + btoa(c.id + ':' + c.secret), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });
  if (!res.ok) throw Error('oauth_http_' + res.status);
  const token = await res.json() as Token;
  if (typeof token.access_token !== 'string' || !token.access_token || token.token_type?.toLowerCase() !== 'bearer') throw Error('x_token_invalid');
  if (token.scope !== undefined && !scope.split(' ').every(s => token.scope!.split(/\s+/).includes(s))) throw Error('x_scope_missing');
  return token;
}

export async function startXOAuth(env: WorkerEnv, admin: string, now = Date.now()) {
  const c = config(env);
  if (!xOAuthConfigured(env) || !c || await xConnection(env)) throw Error('x_connect_unavailable');
  const state = random(), verifier = random();
  const challenge = encoded(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(verifier))));
  await env.DB.prepare('INSERT OR REPLACE INTO x_editorial_oauth_state (singleton, state, verifier, admin_id, expires_at) VALUES (1, ?, ?, ?, ?)')
    .bind(state, verifier, admin, now + 600_000).run();
  const url = new URL('https://x.com/i/oauth2/authorize');
  url.search = new URLSearchParams({ client_id: c.id, response_type: 'code', redirect_uri: c.uri, scope, state, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
  return url.toString();
}

export async function finishXOAuth(env: WorkerEnv, admin: string, state: string, code: string, http = fetch, now = Date.now()) {
  const c = config(env);
  if (!xOAuthConfigured(env) || !c || !state || !code || code.length > 4096 || await xConnection(env)) throw Error('x_connect_unavailable');
  const row = await env.DB.prepare('UPDATE x_editorial_oauth_state SET consumed = 1 WHERE singleton = 1 AND state = ? AND admin_id = ? AND expires_at > ? AND consumed = 0 RETURNING verifier')
    .bind(state, admin, now).first<{ verifier: string }>();
  if (!row) throw Error('x_state_invalid');
  const token = await tokenRequest(env, { grant_type: 'authorization_code', code, redirect_uri: c.uri, code_verifier: row.verifier }, http);
  if (typeof token.refresh_token !== 'string' || !token.refresh_token || typeof token.access_token !== 'string') throw Error('x_refresh_missing');
  const user = await xIdentity(http, token.access_token);
  const cipher = await seal(env, user.id, token.refresh_token);
  const chosen = await env.DB.prepare('INSERT INTO x_editorial_connection (singleton, user_id, username, refresh_cipher, generation, linked_by) SELECT 1, ?, ?, ?, ?, ? FROM x_editorial_oauth_state WHERE singleton = 1 AND state = ? AND admin_id = ? AND consumed = 1 AND expires_at > ?')
    .bind(user.id, user.username, cipher, crypto.randomUUID(), admin, state, admin, now).run();
  await env.DB.prepare('DELETE FROM x_editorial_oauth_state WHERE singleton = 1 AND state = ?').bind(state).run();
  if (chosen.meta.changes !== 1) throw Error('x_connection_changed');
  return user;
}

export async function refreshXEditorial(env: WorkerEnv, conn: Connection, http: typeof fetch) {
  const original = await openToken(env, conn.user_id, conn.refresh_cipher);
  const token = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: original }, http);
  const rotated = typeof token.refresh_token === 'string' && token.refresh_token ? token.refresh_token : original;
  const after = await seal(env, conn.user_id, rotated);
  const updated = await env.DB.prepare('UPDATE x_editorial_connection SET refresh_cipher = ? WHERE singleton = 1 AND generation = ? AND refresh_cipher = ?')
    .bind(after, conn.generation, conn.refresh_cipher).run();
  if (updated.meta.changes !== 1) throw Error('x_connection_changed');
  return token.access_token!;
}
