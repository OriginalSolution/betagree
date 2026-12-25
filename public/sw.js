const SHELL_CACHE = 'betagree-shell-v3';
const DATA_CACHE = 'betagree-data-v3';
const MAX_DATA_CACHE_BYTES = 5 * 1024 * 1024;
const BOOT_FEED_PATH = '/data/consensus-boot.json';
const SHELL = [
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  if (url.pathname === BOOT_FEED_PATH) {
    event.respondWith(staleWhileRevalidate(event, request, DATA_CACHE));
    return;
  }

  if (url.pathname.startsWith('/data/') && url.pathname.endsWith('.json')) {
    event.respondWith(networkFirst(request, DATA_CACHE, { cacheJson: true }));
    return;
  }

  event.respondWith(cacheFirst(request));
});

async function networkFirst(request, cacheName, { cacheJson = false } = {}) {
  const cache = await caches.open(cacheName);
  try {
    const fresh = await fetch(request, { cache: 'default' });
    if (fresh.ok) maybeCache(cache, request, fresh, cacheJson);
    return fresh;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetching = fetch(request, { cache: 'default' })
    .then((fresh) => {
      if (fresh.ok) maybeCache(cache, request, fresh, true);
      return fresh;
    })
    .catch((error) => {
      if (cached) return cached;
      throw error;
    });
  if (cached) {
    event.waitUntil(fetching.catch(() => cached));
    return cached;
  }
  return fetching;
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh.ok && request.url.startsWith(self.location.origin)) maybeCache(cache, request, fresh, false);
  return fresh;
}

function maybeCache(cache, request, response, cacheJson) {
  try {
    if (cacheJson && !shouldCacheDataResponse(response)) return;
    const copy = response.clone();
    cache.put(request, copy).catch(() => {
      /* quota or oversized responses must never block the page */
    });
  } catch {
    /* cloning/caching is best-effort */
  }
}

function shouldCacheDataResponse(response) {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_DATA_CACHE_BYTES) return false;
  return true;
}
