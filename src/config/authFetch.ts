import { auth } from '../lib/firebase';
import { getApiEndpoint } from './env';

/** Resolve only app-owned API paths, including the legacy file: bundle base. */
export function resolveAuthorizedApiEndpoint(path: string): string {
  if (!path.startsWith('/api/')) throw new Error('INVALID_AUTHENTICATED_API_PATH');
  const origin = 'https://firekeeper.site';
  const parsed = new URL(path, origin);
  if (parsed.origin !== origin || !parsed.pathname.startsWith('/api/')) {
    throw new Error('INVALID_AUTHENTICATED_API_PATH');
  }
  return getApiEndpoint(`${parsed.pathname}${parsed.search}`);
}

/** Send the active account token only to the app's own API. */
export async function fetchWithAuthorization(url: string, options: RequestInit = {}): Promise<Response> {
  const target = resolveAuthorizedApiEndpoint(url);
  const headers = new Headers(options.headers);
  const forceRefresh = headers.get('X-Refresh-Token') === 'true';
  headers.delete('X-Refresh-Token');
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken(forceRefresh);
    if (auth.currentUser?.uid !== user.uid) throw new Error('SESSION_CHANGED');
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(target, { ...options, headers, credentials: 'include', redirect: 'error' });
}
