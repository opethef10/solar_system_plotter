// Bump this on every deploy that changes a cached file: the fetch handler below is cache-first.
const cacheName = "solar-v4";
const assetsToCache = [
  "/",
  "/styles.css",
  "/script.js",
  "/solar.js",
  "/sky.js",
  "/chart.js",
  "/vendor/astronomy.browser.min.js",
  "/manifest.json",
  "/favicon.ico",
  "/icons/icon.svg",
  "/icons/logo-saturn.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
];

// Install event
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(cacheName).then(cache => {
      // cache: "reload" skips the browser's HTTP cache so we never store stale copies
      return cache.addAll(assetsToCache.map(url => new Request(url, { cache: "reload" })));
    }).then(() => self.skipWaiting())
  );
});

// Activate event: drop caches from older versions, then take control of open pages
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== cacheName).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Fetch event
self.addEventListener("fetch", event => {
  let lookup = event.request;
  // Answer the page from the cached "/" whatever its query (links carry the date and options,
  // e.g. /?date=2027-02-19). Also for /index.html: the static host redirects it to /, and a
  // redirected response can't be served for a navigation (it was the start_url of old installs).
  const path = new URL(event.request.url).pathname;
  if (event.request.mode === "navigate" && (path === "/" || path === "/index.html")) {
    lookup = "/";
  }
  event.respondWith(
    caches.match(lookup).then(response => {
      return response || fetch(event.request);
    })
  );
});
