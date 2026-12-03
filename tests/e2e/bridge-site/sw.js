/* Kakitori service worker: makes the app work offline.

   This is the last worker of the single-file app (1.8.3), the bridge to Kakitori 2. It differs from the
   worker of 1.8.3 in two places, both marked BRIDGE:
   - it serves the saved copy of the app and never replaces it with whatever the network returns;
   - it reuses the cache 1.8.3 already filled, so nobody downloads the app again.
   With it in place, an installed app stays the complete 1.8.3 until the worker of Kakitori 2 has saved all
   of the new app, and then changes over in one step. (Without it, the worker of 1.8.3 would store the new
   start page before the new files, and a start without a connection in between would find half an app.) */
const VER = '1.8.3';   // BRIDGE: unchanged on purpose, so the cache name stays the same
const CACHE = 'kakitori-v' + VER;
const abs = (p) => new URL(p, self.registration.scope).href;
const INDEX = abs('index.html');
const CORE = [INDEX, abs('manifest.webmanifest')];   // must exist, or install fails
const OPTIONAL = ['icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'].map(abs);   // skipped if missing
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
// Must match the stylesheet link in index.html exactly.
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@600&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap';
const FONT_SUBSETS = ['latin', 'latin-ext'];   // saved at install; Japanese glyph files are saved as they are used

// Saves the Google Fonts stylesheet and its Latin font files so the first offline launch looks right.
async function saveFonts(c) {
  const res = await fetch(FONT_CSS);
  if (!res.ok) return;
  const css = await res.clone().text();
  await c.put(FONT_CSS, res);
  const re = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{[^}]*?src:\s*url\(([^)]+)\)/g;
  const files = [];
  for (let m; (m = re.exec(css));) if (FONT_SUBSETS.includes(m[1])) files.push(m[2].replace(/['"]/g, ''));
  await Promise.all(files.map((u) => fetch(u).then((r) => { if (r.ok) return c.put(u, r); }).catch(() => {})));
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async (c) => {
        if (await c.match(INDEX)) return;   // BRIDGE: 1.8.3 saved everything already
        await c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
        await Promise.all(OPTIONAL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
        await saveFonts(c).catch(() => {});   // fonts are a bonus: never fail the install
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('kakitori') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Page loads: the saved copy of the app. BRIDGE: 1.8.3 asked the network first and kept what came back.
async function page(e) {
  const c = await caches.open(CACHE);
  return (await c.match(INDEX)) || fetch(e.request);
}

// Everything else: cached copy first, filled from the network on a miss.
async function cacheFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}

// Google Fonts: show the cached copy, refresh it in the background.
async function fonts(e) {
  const c = await caches.open(CACHE);
  const hit = await c.match(e.request);
  const net = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (req.mode === 'navigate') { e.respondWith(page(e)); return; }
  if (u.origin === self.location.origin) { e.respondWith(cacheFirst(req)); return; }
  if (FONT_HOSTS.includes(u.hostname)) e.respondWith(fonts(e));
});
