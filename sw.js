/* =========================================================
   NOVEX STREAM — SERVICE WORKER
   Cache-first for app assets; network-first for navigation.
   ========================================================= */

const CACHE_NAME = "novex-cache-v6";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith("novex-cache-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Do not intercept TMDB, streaming providers, or other third-party services.
  if (url.origin !== self.location.origin) return;

  // Keep navigation fresh. Only cache the homepage as the offline fallback.
  // Account/admin/creator pages must never overwrite the homepage cache entry.
  if (request.mode === "navigate") {
    const isHome = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
    event.respondWith(
      fetch(request)
        .then(response => {
          if (isHome && response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() => {
          if (!isHome) return new Response(
            "You are offline. Reconnect to use Novex accounts and creator tools.",
            { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
          );
          return caches.match("./index.html");
        })
    );
    return;
  }

  // App assets are served from cache when available.
  const isAppAsset =
    request.destination === "script" ||
    request.destination === "style" ||
    request.destination === "font" ||
    /\.(json|png|jpe?g|webp|svg|ico)$/i.test(url.pathname);

  if (isAppAsset) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
    return;
  }

  // Other same-origin requests use network-first with a cache fallback.
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
