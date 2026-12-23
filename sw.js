/* Anhui Kaogong V25.0 — Atomic Versioned Service Worker */
const CACHE_PREFIX = "anhui-kaogong-";
const CACHE_NAME = `${CACHE_PREFIX}v250`;
const VER = "25.0";
const CORE_ASSETS = [
  "/",
  "/manifest.json",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png",
  `/assets/redesign.css?v=${VER}`,
  `/assets/knowledge_data.js?v=${VER}`,
  `/assets/legacy_core.js?v=${VER}`,
  `/assets/platform_bundle.js?v=${VER}`,
  `/assets/app.js?v=${VER}`,
];
const LAZY_ASSETS = [
  `/assets/shenlun_docs_data.js?v=${VER}`,
  `/assets/shizheng_data.js?v=${VER}`,
  `/assets/changshi_extra_data.js?v=${VER}`,
  `/assets/xg_map.js?v=${VER}`,
  `/assets/xuangang.js?v=${VER}`,
  `/assets/ref_zhengzhi.js?v=${VER}`,
  `/assets/ref_changshi.js?v=${VER}`,
  `/assets/ref_shuliang.js?v=${VER}`,
  `/assets/ref_yanyu.js?v=${VER}`,
  `/assets/ref_panduan.js?v=${VER}`,
  `/assets/ref_ziliao.js?v=${VER}`,
];

// Audit #12: atomic install — if ANY core asset fails, abort install and keep previous cache intact!
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        CORE_ASSETS.map((u) =>
          fetch(u, { cache: "reload" }).then((res) => {
            if (!res || !res.ok) throw new Error(`Core precache failed: ${u} (${res ? res.status : "no-res"})`);
            return cache.put(u, res);
          })
        )
      )
    ).then(() => self.skipWaiting())
  );
});

// Only delete obsolete caches belonging to THIS app (CACHE_PREFIX)
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
      .then(() => {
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
  if (url.pathname.startsWith("/api/")) return;

  // Audit #29: only cache "/" when response is HTML from actual home/index route!
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const ct = (res && res.headers && res.headers.get("content-type")) || "";
          if (res && res.ok && (url.pathname === "/" || url.pathname === "/index.html") && ct.includes("text/html")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put("/", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("/").then((hit) => hit || caches.match(req)))
    );
    return;
  }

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
