// Offline support. Page: network first, so a deploy shows at once; the saved copy is used when the network fails or is very slow.
// Pictures and fonts: saved copy first, refreshed in the background. data/*.json is cached by the page itself ('yx-data').
// Audio: network first; lessons the learner saved ('yx-audio') play offline, with byte ranges so that seeking works.
const SHELL = 'yx-shell';
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.add(new Request('./', {cache: 'reload'}))).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const keep = (req, res) => { if (res.ok || res.type === 'opaque') { const c = res.clone(); return caches.open(SHELL).then(x => x.put(req, c)).catch(() => {}); } };
async function page(e){
  const net = fetch(e.request).then(r => { if (r.ok) e.waitUntil(keep('./', r)); return r; });
  const slow = new Promise(ok => setTimeout(ok, 5000));
  try { const r = await Promise.race([net, slow]); if (r) return r; } catch (x) {}
  return (await caches.match('./', {cacheName: SHELL})) || net;
}
async function asset(e){
  const hit = await caches.match(e.request, {cacheName: SHELL});
  const net = fetch(e.request).then(r => { e.waitUntil(Promise.resolve(keep(e.request, r))); return r; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}
async function audio(req){
  try { return await fetch(req); } catch (x) {
    const hit = await caches.match(req.url, {cacheName: 'yx-audio'}); if (!hit) throw x;
    const m = /^bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || ''); if (!m) return hit;
    const b = await hit.blob(), a = +m[1], z = Math.min(m[2] ? +m[2] : b.size - 1, b.size - 1);
    if (a >= b.size) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${b.size}`}});
    return new Response(b.slice(a, z + 1), {status: 206, headers: {'Content-Type': 'audio/mpeg', 'Content-Length': String(z - a + 1), 'Content-Range': `bytes ${a}-${z}/${b.size}`, 'Accept-Ranges': 'bytes'}});
  }
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (r.mode === 'navigate') { if (u.pathname === new URL(self.registration.scope).pathname || u.pathname.endsWith('/index.html')) e.respondWith(page(e)); return; }
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(asset(e));
  if (u.origin !== location.origin) return;
  if (u.pathname.includes('/audio/')) return e.respondWith(audio(r));
  if (u.pathname.includes('/img/') || u.pathname.endsWith('.webmanifest')) e.respondWith(asset(e));
});
