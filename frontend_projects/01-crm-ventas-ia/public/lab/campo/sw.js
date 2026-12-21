const prefix = "dl-" + self.registration.scope + "-";
const cacheKey = prefix + "2";
const urls = [
  "index.html",
  "app.mjs",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "../offline.mjs",
  "../shared.mjs",
  "../common.css",
  "../csv.mjs",
].map((x) => new URL(x, self.registration.scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(cacheKey)
      .then((c) => c.addAll(urls))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith(prefix) && k !== cacheKey) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  url.search = "";
  if (e.request.method !== "GET" || !urls.includes(url.href)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheKey);
      try {
        const response = await fetch(e.request);
        if (response.ok) await cache.put(url.href, response.clone());
        return response;
      } catch {
        return (await cache.match(url.href)) || Response.error();
      }
    })(),
  );
});
