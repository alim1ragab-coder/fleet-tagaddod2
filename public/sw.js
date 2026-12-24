const CACHE_PREFIX = "tagaddod-cache-";
const CACHE_NAME = "tagaddod-cache-v70";
// Images live in their own cache: app updates delete every cache whose name
// starts with CACHE_PREFIX, and photos the phone already has must survive that.
const IMAGE_CACHE = "tagaddod-images-v1";
const IMAGE_CACHE_LIMIT = 60;
// A cached photo paints straight away and is refreshed in the background, but
// not more than once per image per 5 minutes: closing and reopening the app
// should not download the same pictures again.
const IMAGE_REFRESH_INTERVAL = 5 * 60 * 1000;
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json"
];

const IMAGE_EXTENSION = /\.(?:webp|png|jpe?g|gif|svg|ico|avif)$/i;
const imageRefreshes = new Map();

function isImageRequest(request, url) {
  if (request.destination === "image") return true;
  return IMAGE_EXTENSION.test(url.pathname);
}

function refreshImage(cache, request) {
  const key = request.url;
  const now = Date.now();
  const running = imageRefreshes.get(key);
  if (running && (running.pending || now - running.startedAt < IMAGE_REFRESH_INTERVAL)) {
    return running.promise;
  }
  const entry = { pending: true, startedAt: now, promise: null };
  entry.promise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === "opaque")) {
        const copy = response.clone();
        cache.put(request, copy).catch(() => {});
      }
      return response;
    })
    .catch(() => null)
    .then((response) => {
      entry.pending = false;
      entry.startedAt = Date.now();
      return response;
    });
  imageRefreshes.set(key, entry);
  return entry.promise;
}

// Cache-first with a background refresh: the copy already on the phone paints
// immediately, and a fresh copy replaces it for the next open.
function cachedImage(event) {
  const request = event.request;
  const cacheReady = caches.open(IMAGE_CACHE);
  const refresh = cacheReady
    .then((cache) => refreshImage(cache, request))
    .catch(() => null);
  // The refresh must run to completion even though the page already has its
  // cached copy: without this the browser can stop the worker mid-fetch and a
  // replaced image would never reach phones that already hold the old one.
  event.waitUntil(refresh);
  return cacheReady
    .then((cache) => cache.match(request).then((hit) => {
      if (hit) return hit;
      return refresh.then((fresh) => {
        if (fresh) return fresh;
        throw new Error("image unavailable offline");
      });
    }))
    .catch(() => fetch(request));
}

function trimImageCache() {
  return caches.open(IMAGE_CACHE).then((cache) =>
    cache.keys().then((keys) => {
      const extra = keys.length - IMAGE_CACHE_LIMIT;
      if (extra <= 0) return;
      return Promise.all(keys.slice(0, extra).map((key) => cache.delete(key)));
    })
  ).catch(() => {});
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => trimImageCache())
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (
    url.pathname.includes("/exec") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.endsWith("/version.json") ||
    url.pathname.endsWith("/app-update.json") ||
    url.pathname.endsWith("/build-id.json") ||
    url.pathname.includes("/@")
  ) {
    return;
  }
  // Images first: the hero photos are served from /src/, which is skipped below.
  if (isImageRequest(request, url)) {
    event.respondWith(cachedImage(event));
    return;
  }
  if (url.pathname.startsWith("/src/")) {
    return;
  }
  event.respondWith(
    fetch(request, { cache: "no-store" })
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async (error) => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const shell = await caches.match("./index.html");
          if (shell) return shell;
        }
        throw error;
      })
  );
});
