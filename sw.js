/* Anhui Kaogong v25.3 — versioned Service Worker
 * 缓存策略（与 docs/deploy_notes.md、deploy/DEPLOYMENT.md 一致）：
 *  - CORE_ASSETS：install 原子预缓存的核心壳层与首屏脚本/样式/图标
 *  - DETAIL_CACHE：选岗详情分桶（/assets/xg_details/b_*.json）cache-first，容量上限 80 条
 *  - xg_core.json：network-first（岗位数据新鲜度优先，网络失败才回退缓存）
 *  - xg_details.json（8.6MB 整包）：透传网络，绝不拦截、绝不写入 Cache Storage
 *  - 其它 /assets/ 带版本指纹的 JS/CSS：cache-first，仅在响应 ok 且类型为 js/css 时落缓存
 *  - 懒加载包（ref_*.js、shizheng/changshi_extra/shenlun_docs_data.js 等）：不预拉，按需缓存
 */
const CACHE_PREFIX = "anhui-kaogong-";
const VER = "25.3.1";
const CACHE_NAME = `${CACHE_PREFIX}v2531`;
const DETAIL_CACHE = `${CACHE_PREFIX}xg-details-v2531`;
const DETAIL_CACHE_LIMIT = 80;

const CORE_ASSETS = [
  "/",
  "/manifest.json",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/apple-touch-icon.png",
  `/assets/redesign.css?v=${VER}`,
  `/assets/state_core.js?v=${VER}`,
  `/assets/ui_layer.js?v=${VER}`,
  `/assets/content_loader.js?v=${VER}`,
  `/assets/knowledge_data.js?v=${VER}`,
  `/assets/legacy_core.js?v=${VER}`,
  `/assets/platform_bundle.js?v=${VER}`,
  `/assets/app.js?v=${VER}`,
];

// 旧版多页站路径 → 新版 hash（离线 navigate 兜底跳转；线上由 Nginx 301 优先）
const LEGACY_PAGE_MAP = {
  "/academy.html": "/#lectures",
  "/kaoqing.html": "/#situation",
  "/drill.html": "/#lectures",
  "/lab.html": "/#xuangang",
  "/plan.html": "/#plan",
};

function isHtml(res) {
  const ct = (res && res.headers && res.headers.get("content-type")) || "";
  return ct.includes("text/html");
}
function isJsOrCss(res) {
  const ct = (res && res.headers && res.headers.get("content-type")) || "";
  return ct.includes("javascript") || ct.includes("text/css");
}

// install：原子预缓存，任一核心资源失败即中止，保留旧缓存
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

// activate：只清理本应用旧版本缓存 + claim；不再后台批量预拉懒加载包
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== DETAIL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .catch(() => {})
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

async function cachePutDetail(req, res) {
  const cache = await caches.open(DETAIL_CACHE);
  await cache.put(req, res);
  // 简单容量保护：超出上限时删除最旧条目（按 Response Date / 插入顺序）
  const keys = await cache.keys();
  if (keys.length > DETAIL_CACHE_LIMIT) {
    for (let i = 0; i < keys.length - DETAIL_CACHE_LIMIT; i++) {
      await cache.delete(keys[i]).catch(() => {});
    }
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // 接口响应绝不缓存

  // 旧版 .html 路径：离线兜底 302 到新版 hash（线上优先走 Nginx 精确 301）
  if (LEGACY_PAGE_MAP[url.pathname]) {
    e.respondWith(Promise.resolve(self.Response.redirect(LEGACY_PAGE_MAP[url.pathname], 302)));
    return;
  }

  // navigate：network-first，仅成功且为首页 HTML 时回写壳层缓存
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
        .catch(() =>
          caches.match("/").then((hit) => hit || caches.match(req))
        )
    );
    return;
  }

  // 选岗详情分桶：cache-first，只缓存 JSON
  if (/^\/assets\/xg_details\/b_[0-9]+\.json$/.test(url.pathname)) {
    e.respondWith(
      caches.open(DETAIL_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.ok && (res.headers.get("content-type") || "").includes("json")) {
              const copy = res.clone();
              cachePutDetail(req, copy).catch(() => {});
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // 岗位核心库：network-first，网络失败才回缓存（新鲜度优先）
  if (url.pathname === "/assets/xg_core.json") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // 8.6MB 整包详情：透传网络，绝不缓存
  if (url.pathname === "/assets/xg_details.json") {
    return;
  }

  // 其它 /assets/ 版本指纹资源：cache-first，404 HTML 绝不落缓存
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok && isJsOrCss(res)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});

self.addEventListener("message", (e) => {
  const data = e.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (data.type === "CLEAR_DATA_CACHE") {
    // 可选：清空本应用全部缓存，供排障/版本回退使用
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k))))
      .catch(() => {});
  }
});
