// Tiene l'app sul telefono: si apre subito e anche senza rete.
// Quando cambi un file dell'app aumenta VERSIONE, altrimenti il telefono continua a usare quello vecchio.
const VERSIONE = 'salute-13';
const FILE = ['./', 'app.css', 'd3.js', 'dati.js', 'schermo.js', 'palestra.js', 'cannule.js', 'avvio.js', 'numeri-600.woff2', 'numeri-700.woff2', 'manifest.webmanifest', 'icone/192.png', 'icone/512.png'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(FILE.map((f) => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('salute-') && n !== VERSIONE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return; // i dati di Google passano sempre dalla rete
  e.respondWith(caches.open(VERSIONE).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, {ignoreSearch: true})).then((r) => r || fetch(e.request)));
});
