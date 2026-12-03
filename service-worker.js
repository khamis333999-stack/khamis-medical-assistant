const CACHE = "khamis-medical-v9";
const ASSETS = [
  "./",
  "./index.html",
  "./admin.html",
  "./reports.html",
  "./reports.js",
  "./advice.html",
  "./advice.js",
  "./advice-i18n.js",
  "./styles.css",
  "./i18n.js",
  "./i18n-extra.js",
  "./app.js",
  "./login-boot.js",
  "./german.js",
  "./screenings.js",
  "./extras.js",
  "./billing.js",
  "./manifest.json",
  "./robots.txt",
  "./sitemap.xml",
  "./reference.js",
  "./reference/bone-normal.svg",
  "./reference/chest-normal.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./cover-banner.jpg",
];

function isStaticAsset(url) {
  return /\.(?:js|css|png|svg|jpg|jpeg|webp|json|ico)$/i.test(url.pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async (url) => {
      try {
        await cache.add(url);
      } catch (error) {
        console.error(error);
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("khamis-medical-") && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/")) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        return (await caches.match(request)) || (await caches.match("./index.html"));
      }
    })());
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith((async () => {
      const network = fetch(request).then(async (response) => {
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      }).catch(() => null);
      if (/\.js$/i.test(url.pathname)) {
        return (await network) || (await caches.match(request)) || (await caches.match("./index.html"));
      }
      const cached = await caches.match(request);
      return cached || (await network) || (await caches.match("./index.html"));
    })());
  }
});
