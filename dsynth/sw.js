// Lets the installed app open without the internet. It always tries for the newest files first,
// and only uses the saved copies when there's no connection.
const SAVED = 'dsynth-6';   // raise this and VERSION in install.js together, so open copies of the app ask to update
const FILES = ['./', 'dsynth.css', 'style.css', 'dsynth.js', 'sounds.js', 'sampler.js', 'studio.js', 'library.js', 'guide.js', 'instruments.js', 'files.js',
  'players.js', 'effects.js', 'plugins/echo.js', 'plugins/reverb.js', 'plugins/robot.js', 'plugins/crunch.js', 'plugins/squash.js', 'board.js', 'engine.js', 'engine.wasm', 'grow.js', 'capture.js', 'install.js', 'help.js', 'settings.js', 'manifest.webmanifest', 'app/icon-192.png',
  'app/qr.svg', '../assets/style.css', '../assets/theme.js'];
const plain = (url) => url.split(/[?#]/)[0];   // versions like ?v=3 don't matter for the saved copy

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SAVED).then((c) => c.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('dsynth-') && name !== SAVED) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url), ours = url.origin === location.origin;
  if (request.method !== 'GET' || (!ours && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname))) return;
  e.respondWith((async () => {
    const cache = await caches.open(SAVED), key = ours ? plain(request.url) : request.url;
    try {
      const fresh = await (ours && request.mode !== 'navigate' ? fetch(request, { cache: 'no-cache' }) : fetch(request));   // no-cache: check for a newer file every time
      if (fresh.ok) e.waitUntil(cache.put(key, fresh.clone()));
      return fresh;
    } catch (error) {
      const old = await cache.match(key);
      if (old) return old;
      throw error;
    }
  })());
});
