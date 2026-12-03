/// <reference lib="webworker" />
// Kakitori's service worker. It keeps the whole app on the device and answers from there, so the app opens
// with no connection at all, and it takes over cleanly from the 1.x worker that lived at this address.
//
// Rules:
// - Everything the app can ask for is precached at install (only the fonts for rare kanji come later).
// - The page is answered from the precache, never from the network, and nothing fetched is ever stored as
//   the page. (1.x stored whatever a navigation returned as index.html.)
// - The page that is stored is the page of this build and no other; a page of another build has scripts
//   that this cache does not hold.
// - A new version waits until the user says so; the one exception is the first Kakitori 2 worker, which
//   replaces the 1.x worker at once so that the old cache and the new files never mix.
import { setCacheNameDetails } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

/** Caches of Kakitori 1.x were named kakitori-v<version>. Ours start with kk2-, so 1.x never deletes them. */
const LEGACY_CACHE = /^kakitori-v/;

/** True for the first Kakitori 2 worker on this device, also when it replaces the 1.x worker. */
let fresh = false;

// Registered before Workbox's own install listener, so the questions are asked of the state as it was.
self.addEventListener('install', (event) => {
  const first = !self.registration.active;
  event.waitUntil(
    caches.keys().then((names) => {
      const legacy = names.some((name) => LEGACY_CACHE.test(name));
      fresh = first || legacy;
      // Takes effect once the install, precache included, has succeeded.
      if (legacy) return self.skipWaiting();
      return undefined;
    }),
  );
});

setCacheNameDetails({ prefix: 'kk2' });
addPlugins([
  {
    // While a release spreads through the host's servers, the page of the previous release can still be
    // served next to this worker. Storing it would break the app until the release after. Refusing it fails
    // the install instead, and the browser tries again at the next start. (Every page names its build in
    // <html data-build>.)
    cacheWillUpdate: async ({ request, response }) => {
      if (response.status >= 400) return null;
      if (!new URL(request.url).pathname.endsWith('/index.html')) return response;
      const html = await response.clone().text();
      return html.includes(`data-build="${__BUILD_ID__}"`) ? response : null;
    },
  },
]);
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// The app's own address, with or without index.html and whatever the query: always the precached page.
const root = new URL(self.registration.scope).pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    allowlist: [new RegExp(`^${root}(?:index\\.html)?(?:\\?.*)?$`)],
  }),
);

// Glyphs for kanji outside the JLPT lists: fetched when one is first shown, then kept.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && /\/sm-x-[^/]+\.woff2$/.test(url.pathname),
  new CacheFirst({ cacheName: 'kk2-fonts', plugins: [new ExpirationPlugin({ maxEntries: 120 })] }),
);

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => LEGACY_CACHE.test(name)).map((name) => caches.delete(name)));
      await self.clients.claim();
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const page of pages) page.postMessage({ type: 'ACTIVE', build: __BUILD_ID__, fresh });
    })(),
  );
});

self.addEventListener('message', (event) => {
  const type = (event.data as { type?: string } | null)?.type;
  if (type === 'SKIP_WAITING') void self.skipWaiting();
  else if (type === 'STATE') event.source?.postMessage({ type: 'STATE', build: __BUILD_ID__ });
});
