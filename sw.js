// Pracownik w tle: odszyfrowuje pliki podglądu kluczem zapisanym po wpisaniu hasła. Bez klucza oddaje stronę wejściową.
const BAZA = '/podglad-sklepu/', WERSJA = 'podglad-f6d8af08b6ec';
let klucz = null, spis = null;
const odczyt = () => new Promise((ok) => { const o = indexedDB.open('podglad', 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onerror = () => ok(null); o.onsuccess = () => { const r = o.result.transaction('k').objectStore('k').get('klucz'); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => ok(null); }; });
const otworz = async (d) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, klucz, d.slice(12));
async function wczytaj(odnow) {
  if (spis && !odnow) return spis;
  klucz ??= await odczyt(); if (!klucz) return null;
  try { const r = await fetch(BAZA + 'd/spis', { cache: 'no-cache' }); if (!r.ok) return spis; const s = JSON.parse(new TextDecoder().decode(await otworz(await r.arrayBuffer()))); return (spis = s); }
  catch (e) { if (e?.name === 'OperationError') klucz = spis = null; return spis; }
}
async function plik(nazwa) {
  const c = await caches.open(WERSJA), adres = BAZA + 'd/' + nazwa; let r = await c.match(adres);
  if (!r) { r = await fetch(adres); if (!r.ok) throw new Error('brak ' + nazwa); await c.put(adres, r.clone()).catch(() => {}); }
  return otworz(await r.arrayBuffer());
}
const tresc = async ([nazwa, , pak]) => { const d = await plik(nazwa); return pak ? new Response(d).body.pipeThrough(new DecompressionStream('gzip')) : d; };
async function podaj(req, u) {
  const strona = req.mode === 'navigate', s = await wczytaj(strona).catch(() => null);
  if (!s) return fetch(req);
  let p = decodeURIComponent(u.pathname); if (p + '/' === BAZA) p = BAZA;
  if (p.startsWith(BAZA)) p = p.slice(BAZA.length - 1); else if (strona) return Response.redirect(BAZA + p.slice(1) + u.search, 302);
  const goly = p.length > 1 ? p.replace(/\/$/, '') : p;
  if (req.headers.get('rsc')) return new Response('', { status: 404 }); // bez serwera każde przejście wczytuje całą stronę
  const z = s[p + u.search] ?? s[p] ?? (p === '/' ? s['/index.html'] : null) ?? s[goly + '.html'] ?? s[goly + '/index.html'];
  if (z) return new Response(req.method === 'HEAD' ? null : await tresc(z), { headers: { 'content-type': z[1], 'cache-control': 'no-cache' } });
  if (strona && s['/404.html']) return new Response(await tresc(s['/404.html']), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('', { status: 404 });
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('podglad-') && k !== WERSJA) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', (e) => { if (e.data === 'nowy-klucz') klucz = spis = null; });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (!['GET', 'HEAD'].includes(e.request.method) || u.origin !== location.origin || u.pathname.startsWith(BAZA + 'd/') || u.pathname === BAZA + 'sw.js') return;
  e.respondWith(podaj(e.request, u).catch(() => fetch(e.request)));
});
