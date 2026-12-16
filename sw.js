/* Fa funzionare l'agenda anche senza rete: conserva una copia dei file dell'app. */
const CACHE = 'agenda-v0.7.1';
const FILE = ['./', 'index.html', 'style.css', 'app.js', 'santi.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))));
  self.clients.claim();
});
/* Prima prova la rete, chiedendo sempre a GitHub se il file è cambiato (così un aggiornamento
   si vede subito, senza aspettare i 10 minuti di memoria del browser); se manca la rete usa la copia. */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const nostro = new URL(e.request.url).origin === location.origin;
  e.respondWith(
    (nostro ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request)).then(r => {
      if (r.ok && nostro) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
