const CACHE_VERSION = "hsk3-lexicon-v5";
const DATA_CACHE_VERSION = "hsk3-data-v2026-11-7";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-maskable.svg",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/favicon-32.png"
];

const DATA_FILES = [
  "./data/hsk3_level_1.json",
  "./data/hsk3_level_2.json",
  "./data/hsk3_level_3.json",
  "./data/hsk3_level_4.json",
  "./data/hsk3_level_5.json",
  "./data/hsk3_level_6.json",
  "./data/hsk3_level_7-9.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(CACHE_VERSION);
      await shellCache.addAll(APP_SHELL);

      const dataCache = await caches.open(DATA_CACHE_VERSION);
      // Pre-cache all HSK JSON files statically for full offline usage
      await Promise.all(
        DATA_FILES.map(async (url) => {
          const existing = await dataCache.match(url);
          if (!existing) {
            const response = await fetch(url);
            if (response.ok) {
              await dataCache.put(url, response.clone());
            }
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([CACHE_VERSION, DATA_CACHE_VERSION]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !validCaches.has(key))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isDataRequest = url.pathname.includes("/data/hsk3_level_");
  const isNavRequest = request.mode === "navigate";

  event.respondWith(
    (async () => {
      const targetCacheName = isDataRequest ? DATA_CACHE_VERSION : CACHE_VERSION;
      const cache = await caches.open(targetCacheName);

      // Cache-first strategy for static app shell & HSK JSON datasets
      const cached = await cache.match(request, { ignoreSearch: isNavRequest });
      if (cached) {
        return cached;
      }

      // Fallback to network, and store valid responses in cache
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (err) {
        if (isNavRequest) {
          const shellCache = await caches.open(CACHE_VERSION);
          const fallback = await shellCache.match("./index.html");
          if (fallback) return fallback;
        }
        throw err;
      }
    })()
  );
});

self.addEventListener("message", (event) => {
  if (!event.data) return;

  if (event.data.type === "GET_CACHE_STATUS") {
    event.waitUntil(
      (async () => {
        const dataCache = await caches.open(DATA_CACHE_VERSION);
        const cachedFiles = [];
        for (const file of DATA_FILES) {
          if (await dataCache.match(file)) {
            cachedFiles.push(file);
          }
        }
        const port = event.ports && event.ports[0];
        if (port) {
          port.postMessage({
            type: "CACHE_STATUS",
            cachedCount: cachedFiles.length,
            totalCount: DATA_FILES.length,
            version: DATA_CACHE_VERSION,
            files: cachedFiles
          });
        }
      })()
    );
  } else if (event.data.type === "REFRESH_DATA_CACHE") {
    event.waitUntil(
      (async () => {
        const dataCache = await caches.open(DATA_CACHE_VERSION);
        let refreshed = 0;
        for (const file of DATA_FILES) {
          const response = await fetch(file, { cache: "no-store" });
          if (response.ok) {
            await dataCache.put(file, response.clone());
            refreshed++;
          }
        }
        const port = event.ports && event.ports[0];
        if (port) {
          port.postMessage({
            type: "REFRESH_COMPLETE",
            refreshed,
            totalCount: DATA_FILES.length
          });
        }
      })()
    );
  }
});
