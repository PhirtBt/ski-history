// Hors ligne, et réception des textes partagés depuis Ski Tracker.
// Changer VERSION à chaque publication pour que les téléphones prennent la nouvelle.
const VERSION = 'v1';
const APP_CACHE = `ski-history-app-${VERSION}`;
const SHARE_CACHE = 'ski-history-partage';
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'src/app.js', 'src/chart.js', 'src/model.js', 'src/parser.js',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ski-history-app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function receive(request) {
  const form = await request.formData();
  const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join('\n');
  const cache = await caches.open(SHARE_CACHE);
  await cache.put(`partage-${Date.now()}`, new Response(text));
  return Response.redirect('./?partage=1', 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // Traité ici : le texte partagé ne part jamais vers le serveur.
  if (e.request.method === 'POST' && url.pathname.endsWith('/partage')) { e.respondWith(receive(e.request)); return; }
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(APP_CACHE)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
