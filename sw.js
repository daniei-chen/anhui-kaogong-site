/* Anhui Kaogong V24.2 Full-Offline Versioned Service Worker */
const CACHE_NAME = "anhui-kaogong-v242";
const CORE_ASSETS = [
  "/",
  "/manifest.json",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png",
  "/assets/redesign.css?v=24.2",
  "/assets/knowledge_data.js?v=24.2",
  "/assets/legacy_core.js?v=24.2",
  "/assets/platform_bundle.js?v=24.2",
  "/assets/app.js?v=24.2",
];
const LAZY_ASSETS = [
  "/assets/shenlun_docs_data.js?v=24.2",
  "/assets/shizheng_data.js?v=24.2",
  "/assets/changshi_extra_data.js?v=24.2",
  "/assets/xg_map.js?v=24.2",
  "/assets/xuangang.js?v=24.2",
  "/assets/ref_zhengzhi.js?v=24.2",
  "/assets/ref_changshi.js?v=24.2",
  "/assets/ref_shuliang.js?v=24.2",
  "/assets/ref_yanyu.js?v=24.2",
  "/assets/ref_panduan.js?v=24.2",
  "/assets/ref_ziliao.js?v=24.2",
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u)))
    )
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => {
        // Gently warm lazy packs into cache in the background without blocking first paint
        caches.open(CACHE_NAME).then((cache) => {
          LAZY_ASSETS.forEach((u) => {
            cache.match(u).then((hit) => { if (!hit) cache.add(u).catch(() => {}); });
          });
        }).catch(() => {});
      })
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API calls
  if (url.pathname.startsWith("/api/")) return;

  // Navigation requests: network-first with offline cache fallback
  if (req.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith(".html")) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put("/", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("/") || caches.match(req))
    );
    return;
  }

  // Versioned static JS/CSS/SVG assets: cache-first, populate cache for offline reading
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
