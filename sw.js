// Service worker: caches the whole app for offline use.
// Bump VERSION on every deploy (and in js/version.js) so clients pick up the new files.

const VERSION = '1.0.0';
const CACHE = `stored-up-${VERSION}`;

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/app.js',
  './js/storage.js',
  './js/version.js',
  './js/core/backup.js',
  './js/core/books.js',
  './js/core/bulk.js',
  './js/core/dates.js',
  './js/core/distractors.js',
  './js/core/exercises.js',
  './js/core/matcher.js',
  './js/core/model.js',
  './js/core/numbers.js',
  './js/core/random.js',
  './js/core/reference.js',
  './js/core/scheduler.js',
  './js/core/session.js',
  './js/core/streak.js',
  './js/core/text.js',
  './js/core/words.js',
  './js/ui/add.js',
  './js/ui/backup-ui.js',
  './js/ui/celebrate.js',
  './js/ui/dom.js',
  './js/ui/exercises.js',
  './js/ui/home.js',
  './js/ui/keywords.js',
  './js/ui/library.js',
  './js/ui/nav.js',
  './js/ui/recite.js',
  './js/ui/session.js',
  './js/ui/settings.js',
  './js/ui/state.js',
  './js/ui/sw-register.js',
  './js/ui/verse.js',
  './js/ui/voice.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'reload' bypasses the HTTP cache so a new version never stores stale files
      cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('stored-up-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // App shell: always serve the cached index.html (hash routing handles the rest).
    event.respondWith(
      caches.open(CACHE).then(async (cache) => (await cache.match('./index.html')) || fetch(req)),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      return hit || fetch(req);
    }),
  );
});
