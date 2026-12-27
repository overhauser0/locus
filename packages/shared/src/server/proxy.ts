import {
  type LocusAppName,
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  createSessionToken,
  getSessionSecret,
  getSessionTtlSeconds,
  isHttpsRequest,
  verifyRequestSession,
  verifySameOrigin,
} from './session';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const jsonResponse = (
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });

export const getInternalApiUrl = (): string =>
  (process.env.LOCUS_INTERNAL_API_URL || 'http://locus-server:5685')
    .trim()
    .replace(/\/+$/, '');

const getServerApiKey = (): string => process.env.LOCUS_API_KEY?.trim() || '';

const getForwardedClientIp = (request: Request): string | null => {
  const forwardedFor = request.headers.get('x-forwarded-for')?.trim();
  if (forwardedFor) return forwardedFor;
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || null;
};

export const isSafeProxyPath = (segments: string[]): boolean => {
  if (!Array.isArray(segments) || segments.length === 0) return false;

  for (const raw of segments) {
    if (!raw || raw === '.' || raw === '..') return false;
    if (raw.includes('/') || raw.includes('\\') || raw.includes('\0')) {
      return false;
    }
    try {
      const decoded = decodeURIComponent(raw);
      if (
        decoded === '.' ||
        decoded === '..' ||
        decoded.includes('/') ||
        decoded.includes('\\') ||
        decoded.includes('\0')
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
};

export const handleLogin = async (
  request: Request,
  app: LocusAppName = 'locus',
): Promise<Response> => {
  if (!verifySameOrigin(request)) {
    return jsonResponse({ success: false, error: 'Forbidden origin' }, 403);
  }

  const secret = getSessionSecret();
  if (!secret) {
    console.error('[Auth BFF] SESSION_SECRET is not configured');
    return jsonResponse(
      { success: false, error: 'Server authentication is not configured' },
      500,
    );
  }

  let body: { password?: unknown };
  try {
    body = (await request.json()) as { password?: unknown };
  } catch {
    return jsonResponse({ success: false, error: 'Invalid JSON payload' }, 400);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const clientIp = getForwardedClientIp(request);
  if (clientIp) {
    headers['X-Forwarded-For'] = clientIp;
  }

  const upstream = await fetch(`${getInternalApiUrl()}/auth/verify`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ password: body?.password }),
  });

  if (!upstream.ok) {
    const errorBody = await upstream.text();
    const extraHeaders: Record<string, string> = {};
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) extraHeaders['Retry-After'] = retryAfter;

    return new Response(
      errorBody || JSON.stringify({ success: false, error: 'Unauthorized' }),
      {
        status: upstream.status,
        headers: {
          'Content-Type':
            upstream.headers.get('content-type') || 'application/json',
          'Cache-Control': 'no-store',
          ...extraHeaders,
        },
      },
    );
  }

  const ttlSec = getSessionTtlSeconds();
  const token = createSessionToken(app, secret, ttlSec);
  const setCookie = buildSessionSetCookieHeader(
    token,
    ttlSec,
    isHttpsRequest(request),
  );

  return jsonResponse({ success: true }, 200, { 'Set-Cookie': setCookie });
};

export const handleLogout = async (request: Request): Promise<Response> => {
  if (!verifySameOrigin(request)) {
    return jsonResponse({ success: false, error: 'Forbidden origin' }, 403);
  }

  const clearCookie = buildClearSessionCookieHeader(isHttpsRequest(request));
  return jsonResponse({ success: true }, 200, { 'Set-Cookie': clearCookie });
};

export const handleSessionCheck = async (
  request: Request,
  app: LocusAppName = 'locus',
): Promise<Response> => {
  const session = verifyRequestSession(request, app);
  return jsonResponse({ authenticated: Boolean(session) }, 200);
};

export const handleLocusProxy = async (
  request: Request,
  pathSegments: string[],
  app: LocusAppName = 'locus',
): Promise<Response> => {
  const method = request.method.toUpperCase();
  if (STATE_CHANGING_METHODS.has(method) && !verifySameOrigin(request)) {
    return jsonResponse({ success: false, error: 'Forbidden origin' }, 403);
  }

  const session = verifyRequestSession(request, app);
  if (!session) {
    return jsonResponse({ success: false, error: 'Unauthorized' }, 401);
  }

  if (!isSafeProxyPath(pathSegments)) {
    return jsonResponse({ success: false, error: 'Invalid API path' }, 400);
  }

  const apiKey = getServerApiKey();
  if (!apiKey) {
    console.error('[API BFF] LOCUS_API_KEY is not configured');
    return jsonResponse(
      { success: false, error: 'Server API key is not configured' },
      500,
    );
  }

  const incomingUrl = new URL(request.url);
  const encodedPath = pathSegments.map(encodeURIComponent).join('/');
  const targetUrl = `${getInternalApiUrl()}/api/v1/${encodedPath}${incomingUrl.search}`;

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('X-API-KEY', apiKey);

  const contentType = request.headers.get('content-type');
  if (contentType) upstreamHeaders.set('Content-Type', contentType);
  const accept = request.headers.get('accept');
  if (accept) upstreamHeaders.set('Accept', accept);

  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers: upstreamHeaders,
  };

  if (method !== 'GET' && method !== 'HEAD' && request.body) {
    init.body = request.body;
    init.duplex = 'half';
  }

  const upstream = await fetch(targetUrl, init);

  const responseHeaders = new Headers();
  for (const name of [
    'content-type',
    'content-disposition',
    'content-length',
    'x-content-type-options',
    'cache-control',
  ]) {
    const val = upstream.headers.get(name);
    if (val) responseHeaders.set(name, val);
  }
  if (!responseHeaders.has('cache-control')) {
    responseHeaders.set('cache-control', 'no-store');
  }

  if (upstream.status === 204 || upstream.status === 304) {
    return new Response(null, {
      status: upstream.status,
      headers: responseHeaders,
    });
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
};
