/*
 * Assetta's service worker: keeps the app usable on a weak or lost signal.
 *
 * - App pages: network first, so every deploy shows at once when online; the
 *   last copy is used offline. They hold no personal data: the app fetches that
 *   in the browser, and Firestore keeps its own on-device cache.
 * - Built files (/_next/static): cached on first use. Their names change with
 *   every build, so a cached copy is never stale.
 * - Never cached: API routes, server actions, React Server Component requests,
 *   public QR and tracking pages (their links are secrets, and revoking one
 *   must work at once), tenant documents, and anything on another site.
 *
 * Bump VERSION when this file's strategy changes; old caches are deleted.
 */
const VERSION = 'v3';
const STATIC_CACHE = `assetta-static-${VERSION}`;
const PAGE_CACHE = `assetta-pages-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/manifest.json', '/icons/icon-192x192.png', '/icons/icon-512x512.png'];
const MAX_STATIC_ENTRIES = 300;

/** Signed-in app pages worth keeping for offline use. */
const APP_PAGES = [
  '/dashboard',
  '/properties',
  '/tenants',
  '/requests',
  '/communication',
  '/utilities',
  '/automations',
  '/reports',
  '/tax',
  '/settings',
  '/billing',
];

const NEVER_CACHE = [/^\/api\//, /^\/q\//, /^\/track\//, /^\/documents\//, /^\/__\//];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('assetta-') && !key.endsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isAppPage(pathname) {
  return APP_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirstPage(request, pathname) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    // Only a full, successful page is worth keeping; never a redirect or an error page.
    if (response.ok && response.type === 'basic' && !response.redirected) {
      await cache.put(pathname, response.clone());
    }
    return response;
  } catch {
    return (await cache.match(pathname)) || (await cache.match('/dashboard')) || (await caches.match(OFFLINE_URL));
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
    trim(STATIC_CACHE, MAX_STATIC_ENTRIES);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((pattern) => pattern.test(url.pathname))) return;
  // React Server Component requests change with every navigation; offline, Next falls back to a full page load.
  if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode === 'navigate') {
    if (isAppPage(url.pathname)) {
      event.respondWith(networkFirstPage(request, url.pathname));
    } else {
      event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    }
  }
});
