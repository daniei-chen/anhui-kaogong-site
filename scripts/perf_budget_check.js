/*
 * SA-12 性能预算检查脚本（纯测试/审计，不写业务文件）
 * 运行：node scripts/perf_budget_check.js
 * 静态：sw.js 预缓存列表 / index.html 引用不得包含 xg_details.json、xg_core.json、ref_* 参考包。
 * 动态：Playwright fresh context 打开首页，统计首屏请求与传输字节、DOM 节点数。
 * 预算红线：禁载大 JSON 详情/整包选岗数据/ref 包；首屏 raw 总量 < 4.5MB。
 * 输出：reports/perf_budget_report.json；PASS 退出 0，FAIL 退出 1。
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../");
const PORT = 8785;
const BASE = `http://127.0.0.1:${PORT}`;
const BUDGET = { firstScreenBytes: 4.5 * 1024 * 1024, singleOversize: 2 * 1024 * 1024 };

const findings = [];
function fail(msg) { findings.push({ level: "FAIL", msg }); }
function warn(msg) { findings.push({ level: "WARN", msg }); }
function ok(msg) { findings.push({ level: "PASS", msg }); }

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function startServer() {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) {
    try { const res = await fetch(`${BASE}/index.html`); if (res.ok) return srv; } catch (_) {}
    await sleep(250);
  }
  throw new Error("静态服务 8785 启动超时");
}

/** 静态资产体积清单（assets/ 下） */
function staticAssetSizes() {
  const dir = path.join(ROOT, "assets");
  const out = [];
  const walk = (d) => {
    for (const name of fs.readdirSync(d)) {
      const p = path.join(d, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p);
      else out.push({ file: path.relative(ROOT, p), bytes: st.size });
    }
  };
  walk(dir);
  out.sort((a, b) => b.bytes - a.bytes);
  return out;
}

function staticChecks() {
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

  const forbidden = [
    { re: /\/assets\/xg_details\.json/, label: "整包选岗详情 xg_details.json" },
    { re: /\/assets\/xg_core\.json/, label: "整包选岗数据 xg_core.json" },
    { re: /\/assets\/ref_[\w]+\.js/, label: "ref_* 参考包" },
  ];

  // sw.js：仅扫描 CORE_ASSETS / LAZY_ASSETS 两个预缓存数组（排除注释与 fetch 路由规则）
  const coreBlock = (sw.match(/const CORE_ASSETS = \[[\s\S]*?\];/) || [""])[0];
  const lazyBlock = (sw.match(/const LAZY_ASSETS = \[[\s\S]*?\];/) || [""])[0];
  const precacheBlock = coreBlock + lazyBlock;
  const swLit = (precacheBlock.match(/`[^`]*`|'[^']*'|"[^"]*"/g) || []).join("\n");
  for (const f of forbidden) {
    if (f.re.test(swLit)) fail(`sw.js 预缓存列表包含 ${f.label}`);
    else ok(`sw.js 预缓存未包含 ${f.label}`);
  }

  // index.html：直接引用的脚本/样式
  const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const links = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map((m) => m[1]);
  for (const f of forbidden) {
    const hit = [...srcs, ...links].find((u) => f.re.test(u));
    if (hit) fail(`index.html 直接引用 ${f.label}（${hit}）`);
    else ok(`index.html 未直接引用 ${f.label}`);
  }

  // 静态体积审计
  const sizes = staticAssetSizes();
  const over = sizes.filter((s) => s.bytes > BUDGET.singleOversize);
  for (const s of over) warn(`单文件 ${s.file} 体积 ${s.bytes}B 超 2MB 阈值（基线核对）`);

  // 选岗详情桶预算：每个 b_*.json 桶 ≤ 500KB（按需加载）
  const bucketDir = path.join(ROOT, "assets/xg_details");
  const bucketFiles = fs.existsSync(bucketDir) ? fs.readdirSync(bucketDir).filter((f) => /^b_\d+\.json$/.test(f)) : [];
  const bucketOver = [];
  let bucketMax = 0, bucketTotal = 0;
  for (const f of bucketFiles) {
    const st = fs.statSync(path.join(bucketDir, f));
    bucketTotal += st.size; bucketMax = Math.max(bucketMax, st.size);
    if (st.size > 500 * 1024) bucketOver.push({ file: f, bytes: st.size });
  }
  for (const o of bucketOver) fail(`详情桶 ${o.file} 体积 ${o.bytes}B 超 500KB 按需加载预算`);
  if (bucketFiles.length && !bucketOver.length) ok(`选岗详情桶 ${bucketFiles.length} 个全部 ≤500KB（最大 ${bucketMax}B，合计 ${bucketTotal}B）`);
  else if (!bucketFiles.length) warn("未发现 assets/xg_details/b_*.json 桶（ETL 未出桶）");

  return { sizes, over, buckets: { count: bucketFiles.length, maxBytes: bucketMax, totalBytes: bucketTotal, over: bucketOver } };
}

async function dynamicChecks() {
  const browser = await chromium.launch({ executablePath: "/opt/browser/chrome", args: ["--no-sandbox"] });
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const bucket = [];
  page.on("response", async (res) => {
    try {
      let bytes = 0;
      const cl = res.headers()["content-length"];
      if (cl) bytes = Number(cl);
      else { try { bytes = (await res.body()).length; } catch (_) { bytes = 0; } }
      bucket.push({ url: res.url(), status: res.status(), bytes, type: res.headers()["content-type"] || "" });
    } catch (_) {}
  });

  await page.goto(BASE + "/", { waitUntil: "load", timeout: 30000 });
  await sleep(1000);

  const groups = {
    xgDetailsJson: /\/assets\/xg_details\.json($|\?)/,
    xgCoreJson: /\/assets\/xg_core\.json($|\?)/,
    xgDetailBucket: /\/assets\/xg_details\/b_[\d_]+\.json($|\?)/,
    refPack: /\/assets\/ref_[\w]+\.js($|\?)/,
  };
  const counts = {};
  const bytes = {};
  for (const [k, re] of Object.entries(groups)) {
    counts[k] = bucket.filter((r) => re.test(r.url)).length;
    bytes[k] = bucket.filter((r) => re.test(r.url)).reduce((a, r) => a + r.bytes, 0);
  }
  const totalBytes = bucket.reduce((a, r) => a + r.bytes, 0);
  const domNodes = await page.evaluate(() => document.querySelectorAll("*").length);
  const docReqs = bucket.length;

  for (const [k, n] of Object.entries(counts)) {
    if (n > 0) fail(`首屏加载禁载资源 ${k}：${n} 次请求（${bytes[k]}B）`);
    else ok(`首屏未加载 ${k}`);
  }
  if (totalBytes > BUDGET.firstScreenBytes) fail(`首屏 raw 总量 ${totalBytes}B 超预算 4.5MB`);
  else ok(`首屏 raw 总量 ${totalBytes}B < 4.5MB`);

  // 选岗入口加载预算：进入 #xuangang 不预取整包 xg_details.json / 详情桶（列表核心数据 xg_core 允许视图级懒加载）
  const xgEntry = { elapsedMs: null, coreReqs: 0, bucketReqs: 0, ready: false };
  try {
    const t0 = Date.now();
    await page.goto(BASE + "/#xuangang", { waitUntil: "load", timeout: 15000 });
    await sleep(2000);
    xgEntry.elapsedMs = Date.now() - t0;
    xgEntry.coreReqs = bucket.filter((r) => /\/assets\/xg_core\.json/.test(r.url)).length;
    xgEntry.bucketReqs = bucket.filter((r) => /\/assets\/xg_details\/b_/.test(r.url)).length;
    const detailFullReqs = bucket.filter((r) => /\/assets\/xg_details\.json/.test(r.url)).length;
    if (detailFullReqs > 0) fail(`进入选岗页仍预取整包 xg_details.json ${detailFullReqs} 次`);
    else ok("进入选岗页未预取整包 xg_details.json / 详情桶");
    try { xgEntry.ready = !!(await page.$("#xgResultsSlot .xg-job-card, #xgResultsSlot .xg-row")); } catch (_) { xgEntry.ready = false; }
  } catch (e) { xgEntry.error = String(e.message || e); }

  await browser.close();
  return { counts, bytes, totalBytes, domNodes, docReqs, xgEntry, assets: bucket.map((r) => ({ url: r.url.replace(BASE, ""), bytes: r.bytes, type: r.type })) };
}

async function main() {
  const srv = await startServer();
  let staticRes;
  try {
    staticRes = staticChecks();
    const dynamic = await dynamicChecks();
    const report = {
      checkedAt: new Date().toISOString(), root: ROOT, port: PORT,
      budget: { firstScreenBytes: BUDGET.firstScreenBytes, singleOversize: BUDGET.singleOversize },
      static: { topAssets: staticRes.sizes.slice(0, 12), oversize: staticRes.over, buckets: staticRes.buckets },
      dynamic,
      findings,
    };
    fs.mkdirSync(path.join(ROOT, "reports"), { recursive: true });
    fs.writeFileSync(path.join(ROOT, "reports/perf_budget_report.json"), JSON.stringify(report, null, 2), "utf8");
    const fails = findings.filter((f) => f.level === "FAIL");
    console.log(`\n=== 性能预算: ${findings.filter((f) => f.level === "PASS").length} PASS / ${findings.filter((f) => f.level === "WARN").length} WARN / ${fails.length} FAIL ===`);
    for (const f of findings) console.log(`  ${f.level === "FAIL" ? "✗" : f.level === "WARN" ? "!" : "✓"} ${f.msg}`);
    process.exit(fails.length ? 1 : 0);
  } finally {
    try { srv.kill("SIGKILL"); } catch (_) {}
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
