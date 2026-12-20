const CACHE_NAME = "fc27-pro-club-v66";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./development.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./media/award-scenes.jpg",
  "./media/monthly-award-scenes.webp.b64.0",
  "./media/monthly-award-scenes.webp.b64.1",
  "./media/monthly-award-scenes.webp.b64.2",
  "./media/monthly-award-scenes.webp.b64.3",
  "./media/monthly-award-scenes.webp.b64.4",
  "./media/monthly-award-scenes.webp.b64.5"
];

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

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
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // API ve CDN isteklerini Service Worker önbelleğine alma.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Uygulama kabuğu her zaman önce sunucudan kontrol edilir.
  // Böylece yeni app.js / styles.css sürümleri eski cache nedeniyle takılı kalmaz.
  const isAppAsset = request.mode === "navigate" ||
    request.destination === "script" ||
    request.destination === "style" ||
    /\.(html|js|css|webmanifest)$/.test(url.pathname);

  if (isAppAsset) {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            const key = request.mode === "navigate" ? "./index.html" : request;
            caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request) || await caches.match("./index.html");
          if (cached) return cached;
          return Response.error();
        })
    );
    return;
  }

  // Görseller gibi diğer statik dosyalar çevrimdışı kullanım için cache-first.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
