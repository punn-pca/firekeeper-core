export interface Env {
  /**
   * Public HTTPS origin of the existing Node/Express backend.
   * Configure this in Cloudflare Workers > Settings > Variables.
   * Example: https://<existing-service-host>
   */
  BACKEND_ORIGIN?: string;
}

function resolveBackendOrigin(rawOrigin: string | undefined): URL | null {
  if (!rawOrigin) return null;

  try {
    const parsed = new URL(rawOrigin);
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function jsonError(status: number, error: string): Response {
  return Response.json(
    { error },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );
}

/**
 * Temporary API bridge:
 * - Browser requests remain same-origin at /api/*.
 * - The existing Express service remains responsible for auth, sessions,
 *   Firestore, governance, provider calls and streaming responses.
 * - Static frontend assets are served directly by Cloudflare Assets.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incomingUrl = new URL(request.url);

    if (incomingUrl.pathname !== '/api' && !incomingUrl.pathname.startsWith('/api/')) {
      return jsonError(404, 'NOT_FOUND');
    }

    const backendOrigin = resolveBackendOrigin(env.BACKEND_ORIGIN);
    if (!backendOrigin) {
      return jsonError(503, 'BACKEND_ORIGIN_NOT_CONFIGURED');
    }

    const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, backendOrigin);
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', incomingUrl.host);
    headers.set('x-forwarded-proto', 'https');

    const upstreamRequest = new Request(upstreamUrl, {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });

    try {
      const upstreamResponse = await fetch(upstreamRequest);
      const responseHeaders = new Headers(upstreamResponse.headers);
      responseHeaders.set('Cache-Control', 'no-store');
      responseHeaders.set('X-Content-Type-Options', 'nosniff');
      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: responseHeaders,
      });
    } catch {
      return jsonError(502, 'BACKEND_UNAVAILABLE');
    }
  },
};
