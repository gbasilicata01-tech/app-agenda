/* Fa funzionare l'agenda anche senza rete: conserva una copia dei file dell'app. */
const CACHE = 'agenda-v0.17';
const FILE = ['./', 'index.html', 'style.css', 'app.js', 'nio.js', 'santi.json', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => {
 e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE && n !== 'condivise').map(n => caches.delete(n)))));
 self.clients.claim();
});
/* Prima prova la rete, chiedendo sempre a GitHub se il file è cambiato (così un aggiornamento
 si vede subito, senza aspettare i 10 minuti di memoria del browser); se manca la rete usa la copia. */
/* 0.16: foto ricevute con «Condividi» (WhatsApp, Galleria…): le tiene da parte e apre l'agenda */
self.addEventListener('fetch', e => {
 const u = new URL(e.request.url);
 if (e.request.method !== 'POST' || u.origin !== location.origin || !u.pathname.endsWith('/condividi')) return;
 e.respondWith((async () => {
 try {
 const fd = await e.request.formData(), c = await caches.open('condivise'), t = Date.now();
 let i = 0;
 for (const f of fd.getAll('foto')) if (f && f.size) {
 await c.put(new Request(`condivise/${t}-${String(i++).padStart(3, '0')}`), new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg', 'X-Nome': encodeURIComponent(f.name || 'foto.jpg') } }));
 }
 const testo = [fd.get('testo'), fd.get('titolo')].filter(x => typeof x === 'string' && x.trim()).join(' ');
 if (testo) await c.put(new Request('condivise/testo'), new Response(testo));
 } catch (err) { /* se qualcosa va storto si apre comunque l'agenda */ }
 return Response.redirect(new URL('index.html?condivise=1', self.registration.scope).href, 303);
 })());
});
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
