const CACHE_VERSION = "hsk3-lexicon-v7";
const DATA_CACHE_VERSION = "hsk3-data-v2026-11-7";
const PIPER_ASSET_CACHE = "hsk3-piper-assets-v1";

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
  "./icons/favicon-32.png",
  "./tts/base-engine.js",
  "./tts/browser-tts.js",
  "./tts/piper-tts.js",
  "./tts/tts-manager.js",
  "./tts/vendor/onnxruntime/ort-wasm-esm.js",
  "./tts/vendor/onnxruntime/ort.wasm.min.js",
  "./tts/vendor/piper/piper-tts-web.js",
  "./tts/vendor/piper/piper-o91UDS6e.js",
  "./tts/vendor/piper/voices_static-D_OtJDHM.js"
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
  const validCaches = new Set([CACHE_VERSION, DATA_CACHE_VERSION, PIPER_ASSET_CACHE]);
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

  // Serve opted-in Piper WASM/runtime assets offline from PIPER_ASSET_CACHE (cross-origin)
  if (url.origin !== self.location.origin) {
    if (
      url.href.includes("onnxruntime-web") ||
      url.href.includes("piper-wasm") ||
      url.href.includes("piper_phonemize")
    ) {
      event.respondWith(
        (async () => {
          const piperCache = await caches.open(PIPER_ASSET_CACHE);
          const cached = await piperCache.match(request);
          if (cached) return cached;
          return fetch(request);
        })()
      );
    }
    return;
  }

  const isDataRequest = url.pathname.includes("/data/hsk3_level_");
  const isNavRequest = request.mode === "navigate";

  event.respondWith(
    (async () => {
      const targetCacheName = isDataRequest ? DATA_CACHE_VERSION : CACHE_VERSION;
      const cache = await caches.open(targetCacheName);

      const cached = await cache.match(request, { ignoreSearch: isNavRequest });
      if (cached) {
        return cached;
      }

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
