const CACHE_VERSION = 'locus-v2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const API_CACHE = `${CACHE_VERSION}-api`;
const TILE_CACHE = `${CACHE_VERSION}-tiles`;
const ALLOWED_CACHES = new Set([STATIC_CACHE, API_CACHE, TILE_CACHE]);

const PRECACHE_URLS = [
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !ALLOWED_CACHES.has(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName, timeoutMs = 3500) {
  const cache = await caches.open(cacheName);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw new Error('Network unavailable and no cache entry');
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  return cached || (await fetchPromise) || new Response('', { status: 504 });
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isLocalDev =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '[::1]';

  // 1. Never cache auth or AI research endpoints
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/auth/') || url.pathname.startsWith('/api/locus/ai'))
  ) {
    return;
  }

  // 2. Locus data APIs: NetworkFirst (fresh DB data, offline fallback)
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/locus/schools') ||
      url.pathname.startsWith('/api/locus/classrooms') ||
      url.pathname.startsWith('/api/locus/competitors'))
  ) {
    event.respondWith(networkFirst(request, API_CACHE, 3500));
    return;
  }

  // 3. GSI pale map tiles: StaleWhileRevalidate
  if (url.hostname === 'cyberjapandata.gsi.go.jp') {
    event.respondWith(staleWhileRevalidate(request, TILE_CACHE));
    return;
  }

  // 4. Next.js static assets & PWA icons (skip static JS/CSS caching on localhost dev servers)
  if (url.origin === self.location.origin) {
    if (
      !isLocalDev &&
      url.pathname.startsWith('/_next/static/') &&
      !url.pathname.startsWith('/_next/static/development/')
    ) {
      event.respondWith(cacheFirst(request, STATIC_CACHE));
      return;
    }
    if (
      url.pathname === '/manifest.json' ||
      url.pathname.startsWith('/icon') ||
      url.pathname === '/apple-touch-icon.png'
    ) {
      event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
    }
  }
});
