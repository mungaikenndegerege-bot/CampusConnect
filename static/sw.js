// Campusly Service Worker — shell cache + network-first for content
const CACHE = 'campusly-v1';
const SHELL = [
  '/',
  '/static/css/style.css?v=trending-1',
  '/static/js/app.js?v=trending-1',
  '/static/js/feed.js?v=trending-1',
  '/static/js/community.js?v=high-impact-1',
  '/static/js/marketplace.js?v=high-impact-1',
  '/static/js/lostandfound.js?v=high-impact-1',
  '/static/js/announcements.js?v=high-impact-1',
  '/static/js/account.js?v=high-impact-1',
  '/static/js/institutions.js?v=high-impact-1',
  '/static/js/features.js?v=home-feature-grid-1',
  '/static/icons/icon-192.png',
  '/static/icons/icon-512.png',
  '/static/manifest.json',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = e.request.url;

  // Never intercept API calls, supabase, or POST requests
  if (e.request.method !== 'GET') return;
  if (url.includes('/api/') || url.includes('supabase')) return;

  // Static assets — cache-first
  if (url.includes('/static/')) {
    e.respondWith(
      caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      }))
    );
    return;
  }

  // HTML shell — network-first, fall back to cache
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      })
      .catch(() => caches.match('/').then(r => r || caches.match(e.request)))
  );
});
