/**
 * build_seo_pages.js — 静态 SEO 预渲染页生成脚本（SA-10 / SEO-02）
 *
 * 幂等：重复运行会重建 seo-pages/ 目录、根目录 sitemap.xml 与 robots.txt。
 * 数据来源（只读）：assets/knowledge_data.js、assets/platform_bundle.js、assets/legacy_core.js。
 * 运行：node scripts/build_seo_pages.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const ASSETS = path.join(ROOT, "assets");
const SEO_DIR = path.join(ROOT, "seo-pages");
const SITE = "https://anhui.kaogong.art";
const LASTMOD = "2026-12-24";

// ---------- 读取数据 ----------
const sandbox = { window: {}, console };
vm.createContext(sandbox);
for (const f of ["knowledge_data.js", "legacy_core.js", "platform_bundle.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ASSETS, f), "utf8"), sandbox);
}
const DATA = sandbox.window.KAOGONG_DATA || { modules: [] };
const PLATFORM = sandbox.window.KAOGONG_PLATFORM || {};
const SHENLUN = (PLATFORM.shenlun) || { papers: [], abcStats: [] };

// ---------- 清洗工具 ----------
const ALLOWED_TAGS = new Set([
  "p", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "b", "i", "u",
  "table", "thead", "tbody", "tr", "th", "td", "div", "span", "br", "blockquote", "code", "del",
]);

function stripTags(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeHtml(html) {
  let s = String(html || "");
  // 整块移除 script/style/iframe/svg/object
  s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, "");
  s = s.replace(/<iframe[\s\S]*?<\/iframe>/gi, "");
  s = s.replace(/<svg[\s\S]*?<\/svg>/gi, "");
  s = s.replace(/<object[\s\S]*?<\/object>/gi, "");
  // 移除内联事件与危险 URL
  s = s.replace(/\son\w+="[^"]*"/gi, "").replace(/\son\w+='[^']*'/gi, "");
  s = s.replace(/javascript:/gi, "");
  // 白名单标签保留，其余标签去壳留文本；链接去内网锚点
  s = s.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (m, tag, attr) => {
    const t = tag.toLowerCase();
    if (t === "a") return '<a href="#">';
    if (ALLOWED_TAGS.has(t)) return m;
    return "";
  });
  return s.trim();
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function slugify(id) {
  return String(id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function truncate(s, n) {
  s = stripTags(s);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// ---------- 页面模板 ----------
function pageTemplate({ title, description, canonical, body, breadcrumb, deepLink }) {
  const ogTitle = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${ogTitle}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="zh_CN" />
  <meta property="og:title" content="${ogTitle}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <style>
    body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:860px;margin:0 auto;padding:24px 18px;color:#18181B;line-height:1.75}
    nav.breadcrumb{font-size:13px;color:#6b7280;margin-bottom:16px}
    nav.breadcrumb a{color:#2563EB;text-decoration:none}
    h1{font-size:24px;line-height:1.4;margin:8px 0 16px}
    h2{font-size:18px;margin:24px 0 10px}
    table{border-collapse:collapse;width:100%;font-size:14px}
    th,td{border:1px solid #e5e7eb;padding:8px;text-align:left}
    .meta{color:#6b7280;font-size:13px}
    .deep{margin:28px 0;padding:14px 16px;background:#f3f4f6;border-radius:10px}
    .deep a{color:#2563EB;text-decoration:none;font-weight:600}
    article ul,article ol{padding-left:22px}
  </style>
</head>
<body>
  <nav class="breadcrumb">${breadcrumb}</nav>
  <article>
${body}
  </article>
  <div class="deep">
    <a href="${escapeHtml(deepLink)}">前往交互版精读 / 练习此内容 →</a>
  </div>
</body>
</html>
`;
}

// ---------- 生成收集 ----------
// 幂等：清空旧 seo-pages 目录，避免重生成后残留过期页面
fs.rmSync(SEO_DIR, { recursive: true, force: true });
fs.mkdirSync(SEO_DIR, { recursive: true });
const urls = [`${SITE}/`];
const pageFiles = []; // { file, title }

function writePage(relPath, html) {
  const abs = path.join(SEO_DIR, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, html, "utf8");
  urls.push(`${SITE}/seo-pages/${relPath}`);
  pageFiles.push({ file: relPath, title: stripTags(html.match(/<title>([^<]*)<\/title>/)?.[1] || relPath) });
}

// 1) 行测章节页
for (const mod of DATA.modules) {
  mod.chapters.forEach((ch, idx) => {
    const file = `chapter-${mod.id}-${String(idx).padStart(2, "0")}.html`;
    const firstText = truncate((ch.sections && ch.sections[0] && ch.sections[0].html) || ch.title, 140);
    const description = `${mod.name}·${ch.title}：${firstText}`;
    const body = `
    <h1>${escapeHtml(ch.title)}</h1>
    <p class="meta">${escapeHtml(mod.name)} ｜ ${escapeHtml(mod.anhuiRange || "")} ｜ 目标用时 ${escapeHtml(mod.targetTime || "")} ｜ 目标正确率 ${escapeHtml(mod.targetAcc || "")}</p>
    <p>${escapeHtml(mod.summary || "")}</p>
${(ch.sections || []).map((sec) => `
    <section>
      <h2>${escapeHtml(sec.title)}</h2>
      ${sanitizeHtml(sec.html)}
    </section>`).join("\n")}
`;
    const canonical = `${SITE}/seo-pages/${file}`;
    const breadcrumb = `<a href="${SITE}/">首页</a> / <a href="${SITE}/seo-pages/index.html">静态教材索引</a> / ${escapeHtml(mod.name)}`;
    const deepLink = `${SITE}/#lectures?mod=${mod.id}&ch=${idx}`;
    writePage(file, pageTemplate({
      title: `${ch.title} - ${mod.name}｜安徽公考备考`,
      description, canonical, body, breadcrumb, deepLink,
    }));
  });
}

// 2) 申论真题卷页
(SHENLUN.papers || []).forEach((paper, paperIdx) => {
  const file = `shenlun-${String(paperIdx).padStart(2, "0")}-${slugify(paper.id)}.html`;
  const themes = (paper.themes || []).join("、");
  const description = `${paper.title}，主题：${themes}。${(paper.qs || []).length} 道真题，含题干与参考要点。`;
  const body = `
    <h1>${escapeHtml(paper.title)}</h1>
    <p class="meta">${paper.yr} 年 ｜ ${escapeHtml(paper.pt)} ｜ 主题：${escapeHtml(themes)}</p>
${(paper.qs || []).map((q) => `
    <section>
      <h2>第 ${escapeHtml(q.qno)} 题（${escapeHtml(q.score)} 分${q.wlim ? " · " + escapeHtml(q.wlim) : ""}${q.kaodian ? " · " + escapeHtml(q.kaodian) : ""}）</h2>
      <p><strong>题干：</strong>${escapeHtml(q.stem)}</p>
      ${q.ans ? `<div><strong>参考要点：</strong>${sanitizeHtml(q.ans)}</div>` : ""}
    </section>`).join("\n")}
`;
  const canonical = `${SITE}/seo-pages/${file}`;
  const breadcrumb = `<a href="${SITE}/">首页</a> / <a href="${SITE}/seo-pages/index.html">静态教材索引</a> / 申论真题卷`;
  const deepLink = `${SITE}/#lectures?subject=shenlun`;
  writePage(file, pageTemplate({
    title: `${paper.title}｜安徽公考备考申论真题`,
    description, canonical, body, breadcrumb, deepLink,
  }));
});

// 3) 各模块避坑专题页
for (const mod of DATA.modules) {
  const pits = mod.pitfalls || [];
  if (!pits.length) continue;
  const file = `pitfalls-${mod.id}.html`;
  const description = `${mod.name}高频避坑专题，共 ${pits.length} 条：命题偷换点、常见误判与纠错要点。`;
  const body = `
    <h1>${escapeHtml(mod.name)} · 高频避坑专题（${pits.length} 条）</h1>
${pits.map((p) => `
    <section>
      <h2>${escapeHtml(p.name)}</h2>
      ${p.trapHtml ? `<div><strong>陷阱：</strong>${sanitizeHtml(p.trapHtml)}</div>` : ""}
      ${p.fixHtml ? `<div><strong>纠错：</strong>${sanitizeHtml(p.fixHtml)}</div>` : ""}
      ${p.plainText && !p.trapHtml && !p.fixHtml ? `<p>${escapeHtml(p.plainText)}</p>` : ""}
    </section>`).join("\n")}
`;
  const canonical = `${SITE}/seo-pages/${file}`;
  const breadcrumb = `<a href="${SITE}/">首页</a> / <a href="${SITE}/seo-pages/index.html">静态教材索引</a> / 避坑专题`;
  const deepLink = `${SITE}/#pitfalls`;
  writePage(file, pageTemplate({
    title: `${mod.name}高频避坑专题（${pits.length} 条）｜安徽公考备考`,
    description, canonical, body, breadcrumb, deepLink,
  }));
}

// 4) 目录页
const indexBody = `
  <h1>安徽公考备考 · 静态教材索引</h1>
  <p>本目录为搜索引擎可直接收录的静态页面；交互版精读、打卡练习请从首页进入对应模块。</p>
  <h2>行测模块讲义</h2>
${DATA.modules.map((mod) => `
  <h3>${escapeHtml(mod.name)}</h3>
  <ul>
    ${mod.chapters.map((ch, idx) => `<li><a href="${SITE}/seo-pages/chapter-${mod.id}-${String(idx).padStart(2, "0")}.html">${escapeHtml(ch.title)}</a></li>`).join("\n    ")}
    <li><a href="${SITE}/seo-pages/pitfalls-${mod.id}.html">${escapeHtml(mod.name)}避坑专题（${(mod.pitfalls || []).length} 条）</a></li>
  </ul>`).join("\n")}
  <h2>申论真题卷</h2>
  <ul>
    ${(SHENLUN.papers || []).map((p) => `<li><a href="${SITE}/seo-pages/shenlun-${slugify(p.id)}.html">${escapeHtml(p.title)}</a></li>`).join("\n    ")}
  </ul>
`;
const indexCanonical = `${SITE}/seo-pages/index.html`;
fs.mkdirSync(SEO_DIR, { recursive: true });
fs.writeFileSync(path.join(SEO_DIR, "index.html"), pageTemplate({
  title: "静态教材索引｜安徽公考备考",
  description: "安徽公考备考行测讲义、申论真题卷与避坑专题静态页面目录。",
  canonical: indexCanonical,
  body: indexBody,
  breadcrumb: `<a href="${SITE}/">首页</a> / 静态教材索引`,
  deepLink: `${SITE}/`,
}), "utf8");
pageFiles.unshift({ file: "index.html", title: "静态教材索引" });

// 5) sitemap.xml
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u)}</loc><lastmod>${LASTMOD}</lastmod><changefreq>weekly</changefreq></url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap, "utf8");

// 6) robots.txt
const robots = `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`;
fs.writeFileSync(path.join(ROOT, "robots.txt"), robots, "utf8");

// 7) 清单报告（供测试与汇报核对）
const report = {
  generatedAt: new Date().toISOString(),
  site: SITE,
  chapterPages: DATA.modules.reduce((n, m) => n + m.chapters.length, 0),
  shenlunPages: (SHENLUN.papers || []).length,
  pitfallsPages: DATA.modules.filter((m) => (m.pitfalls || []).length).length,
  totalPages: pageFiles.length,
  files: pageFiles,
};
fs.mkdirSync(path.join(ROOT, "reports"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "reports", "seo_pages.json"), JSON.stringify(report, null, 2), "utf8");

console.log(`[build_seo_pages] 生成 ${report.totalPages} 个静态页（讲义 ${report.chapterPages} · 申论 ${report.shenlunPages} · 避坑 ${report.pitfallsPages}）`);
console.log(`[build_seo_pages] sitemap.xml / robots.txt 已写入站点根目录`);
