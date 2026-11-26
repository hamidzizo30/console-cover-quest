/* Game Shelf service worker: offline app shell + static game libraries only.
 * Paths are resolved against the registration scope so the same file works at
 * a domain root or under a GitHub Pages project subpath.
 * Auth, server functions, QR share payloads and request submissions always use the network.
 */
const CACHE_NAME = "game-shelf-v4";
const SCOPE_URL = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE_URL.pathname;
const scopeUrl = (path) => new URL(path, SCOPE_URL).toString();
const OFFLINE_URL = scopeUrl("offline.html");
const PRECACHE = [
  "",
  "offline.html",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "data/ps5.json",
  "data/ps4.json",
  "data/ps3.json",
  "data/ps2.json",
  "data/xbox360.json",
].map(scopeUrl);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function localPath(url) {
  return url.pathname.startsWith(SCOPE_PATH) ? url.pathname.slice(SCOPE_PATH.length) : "";
}

function shouldBypass(url) {
  const path = localPath(url);
  return (
    path.startsWith("_") ||
    path.startsWith("api/") ||
    path.startsWith("auth/") ||
    path.startsWith("rest/") ||
    path.startsWith("realtime/") ||
    path.startsWith("storage/") ||
    path.includes("serverFn") ||
    url.searchParams.has("share") ||
    url.searchParams.has("_serverFn") ||
    url.searchParams.has("data") ||
    url.hash.includes("share=") ||
    url.hash.includes("_serverFn")
  );
}

function isStaticAsset(url) {
  const path = localPath(url);
  return (
    path.startsWith("assets/") ||
    path.startsWith("icons/") ||
    path.startsWith("build/") ||
    path.endsWith(".js") ||
    path.endsWith(".css") ||
    path.endsWith(".png") ||
    path.endsWith(".jpg") ||
    path.endsWith(".jpeg") ||
    path.endsWith(".svg") ||
    path.endsWith(".webp") ||
    path.endsWith(".woff2") ||
    path.endsWith(".ico") ||
    path.endsWith(".webmanifest")
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

function staleWhileRevalidate(event) {
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
}

function networkFirst(event) {
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(event.request);
        if (response.ok && event.request.method === "GET")
          cache.put(event.request, response.clone());
        return response;
      } catch {
        return (
          (await cache.match(event.request)) ??
          (await cache.match(OFFLINE_URL)) ??
          new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
        );
      }
    })(),
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_PATH) || shouldBypass(url))
    return;

  if (localPath(url).startsWith("data/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (isStaticAsset(url)) {
    staleWhileRevalidate(event);
    return;
  }
  if (request.mode === "navigate") networkFirst(event);
});
