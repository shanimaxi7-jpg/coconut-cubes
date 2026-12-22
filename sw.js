// Asks the server about every file of the site before using a saved copy, so a new version is
// never mixed with an old one. Without a connection the saved copy is used. Other addresses
// (Supabase and the AI function) do not pass through here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.cache === 'no-store' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request.url, { cache: 'no-cache' }).catch(() => fetch(request.url, { cache: 'force-cache' })));
});
