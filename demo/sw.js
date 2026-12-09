/* Service worker do app do hóspede.
   Network-first para não servir uma demonstração velha; cache como reserva offline. */

const CACHE = "consagrado-app-v2";
const SHELL = [
  "./app.html",
  "./assets/css/noir.css",
  "./assets/css/noir-guest.css",
  "./assets/js/shell.js",
  "./assets/js/demo-store.js",
  "./assets/js/guest.js",
  "./assets/js/fullscreen.js",
  "./assets/js/vendor/qrcode.js",
  "./assets/img/consagrado-deluxe.jpg",
  "./assets/img/icon-192.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

const hasSensitiveQuery = (url) =>
  ["payload", "reservation", "code", "guest", "role", "staff", "group", "supplier", "ticket"].some(
    (key) => url.searchParams.has(key)
  );

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes("/assets/data/") || hasSensitiveQuery(url)) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        return response;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === "navigate") return caches.match("./app.html");
          return new Response("", { status: 503, statusText: "Offline" });
        })
      )
  );
});
