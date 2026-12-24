(function () {
  const DATA = window.KAOGONG_DATA;
  const LEGACY = window.KAOGONG_LEGACY_CORE || window.KAOGONG_LEGACY || {
    meta: { source: "", cardCount: 0, svgCount: 0 },
    modules: {},
    svgs: {},
    cardIndex: [],
  };
  const PLATFORM = window.KAOGONG_PLATFORM || {
    meta: {},
    examRefMap: {},
    quantBarsData: { "2025": [], "2026": [] },
    legacyPitfalls: [],
    corpus7yr: { summary: {}, corpusStats: {}, politicalTrend: [] },
    shenlun: { papers: [], normDict: [], docBlueprints: [], sucai: [], anhuiCases: [], guifanColloc: {}, lectures: {} },
  };
  let SHIZHENG = window.KAOGONG_SHIZHENG || {
    meta: { title: "权威时政专题讲义", rangeLabel: "2025.10 – 2026.12", updatedAt: "2026-12-24", partCount: 17, topicCount: 92, totalKeyMarks: 2229 },
    parts: [],
  };
  let CHANGSHI_EXTRA = window.KAOGONG_CHANGSHI_EXTRA || {
    meta: { title: "公基与法规增补精编", rangeLabel: "2024–2026 现行有效法规 · 行政法核心 · 高频跨科", updatedAt: "2026-12-24", partCount: 3, topicCount: 26, totalKeyMarks: 578, totalTraps: 145 },
    parts: [],
  };
  let SHENLUN_DOCS = window.KAOGONG_SHENLUN_DOCS || {
    meta: { title: "申论全量公文/应用文蓝图（含全部小分支）", count: 62, cats: [] },
    docs: [],
  };
  const V_TAG = "25.3.1";
  // 共享模块（SA-04/05/06 并行生产）：按契约冻结签名调用；未就绪时走本地兜底，绝不替其它代理改文件。
  const KG_STATE_CORE = window.KG_STATE_CORE || null;
  const KG_UI = window.KG_UI || null;
  const KG_CONTENT_LOADER = window.KG_CONTENT_LOADER || null;
  const _scriptCache = {};
  function loadScriptOnce(src) {
    if (_scriptCache[src]) return _scriptCache[src];
    _scriptCache[src] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => { delete _scriptCache[src]; reject(new Error(`load failed: ${src}`)); };
      document.head.appendChild(s);
    });
    return _scriptCache[src];
  }
  function ensureShizhengLoaded() {
    if (SHIZHENG.parts && SHIZHENG.parts.length) return Promise.resolve(true);
    return loadScriptOnce(`./assets/shizheng_data.js?v=${V_TAG}`).then(() => {
      if (window.KAOGONG_SHIZHENG) SHIZHENG = window.KAOGONG_SHIZHENG;
      return true;
    });
  }
  function ensureChangshiExtraLoaded() {
    if (CHANGSHI_EXTRA.parts && CHANGSHI_EXTRA.parts.length) return Promise.resolve(true);
    return loadScriptOnce(`./assets/changshi_extra_data.js?v=${V_TAG}`).then(() => {
      if (window.KAOGONG_CHANGSHI_EXTRA) CHANGSHI_EXTRA = window.KAOGONG_CHANGSHI_EXTRA;
      return true;
    });
  }
  function ensureShenlunDocsLoaded() {
    if (SHENLUN_DOCS.docs && SHENLUN_DOCS.docs.length) return Promise.resolve(true);
    return loadScriptOnce(`./assets/shenlun_docs_data.js?v=${V_TAG}`).then(() => {
      if (window.KAOGONG_SHENLUN_DOCS) SHENLUN_DOCS = window.KAOGONG_SHENLUN_DOCS;
      return true;
    });
  }
  function ensureXuangangLoaded() {
    return loadScriptOnce(`./assets/xg_score_utils.js?v=${V_TAG}`)
      .then(() => loadScriptOnce(`./assets/major_dict.js?v=${V_TAG}`))
      .then(() => loadScriptOnce(`./assets/major_matcher.js?v=${V_TAG}`))
      .then(() => loadScriptOnce(`./assets/xg_map.js?v=${V_TAG}`))
      .then(() => loadScriptOnce(`./assets/xuangang.js?v=${V_TAG}`));
  }
  function ensureRefPackLoaded(modId) {
    window.KAOGONG_REF_PACKS = window.KAOGONG_REF_PACKS || {};
    if (window.KAOGONG_REF_PACKS[modId]) return Promise.resolve(window.KAOGONG_REF_PACKS[modId]);
    return loadScriptOnce(`./assets/ref_${modId}.js?v=${V_TAG}`).then(() => window.KAOGONG_REF_PACKS[modId] || { cards: [] });
  }
  if (!DATA) return;

  const LS_KEY = "kaogong_handbook_v4";
  const READ_KEY = "kaogong_read_pos_v1";
  const ACTIVE_USER_KEY = "kaogong_active_uid_v1";
  function getActiveLsKey() {
    try {
      const uid = localStorage.getItem(ACTIVE_USER_KEY);
      if (uid && /^[a-zA-Z0-9_-]+$/.test(uid)) return `kaogong_handbook_u_${uid}`;
    } catch (_) {}
    return LS_KEY;
  }
  function beijingDateKey(tsMs) {
    const d = new Date((typeof tsMs === "number" ? tsMs : Date.now()) + 8 * 3600000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }
  function daysUntilBeijing(dateStr) {
    const m = String(dateStr || "2027-03-14").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return 0;
    const tKey = beijingDateKey(Date.now()).split("-").map(Number);
    const utcNow = Date.UTC(tKey[0], tKey[1] - 1, tKey[2]);
    const utcTar = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Math.max(0, Math.round((utcTar - utcNow) / 86400000));
  }
  function isPlanActiveOnDate(p, dateKey) {
    if (!p) return false;
    const freq = p.freq === "单次" ? "仅今日" : (p.freq || "每日");
    if (freq === "仅今日") return !p.taskDate || p.taskDate === dateKey;
    if (freq === "工作日") {
      const parts = dateKey.split("-").map(Number);
      const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
      return dow >= 1 && dow <= 5;
    }
    return true;
  }
  const VALID_VIEWS = new Set(["situation", "lectures", "pitfalls", "xuangang", "plan"]);
  const VALID_LENSES = new Set(["cards", "read", "gallery", "shizheng", "gongji"]);
  const VALID_MOD_IDS = new Set(["zhengzhi", "changshi", "shuliang", "yanyu", "panduan", "ziliao"]);
  const MASTERY_LABELS = { 0: "○ 未读", 1: "◐ 巩固中", 2: "✓ 已掌握" };
  const PLAN_CATS = [
    { id: "ziliao", label: "资料分析", color: "#EA580C", soft: "#FFF7ED", text: "#9A3412" },
    { id: "panduan", label: "判断推理", color: "#7C3AED", soft: "#F5F3FF", text: "#5B21B6" },
    { id: "yanyu", label: "言语理解", color: "#059669", soft: "#ECFDF5", text: "#065F46" },
    { id: "shuliang", label: "数量关系", color: "#2563EB", soft: "#EFF6FF", text: "#1E40AF" },
    { id: "zhengzhi", label: "政治理论", color: "#DC2626", soft: "#FEF2F2", text: "#991B1B" },
    { id: "changshi", label: "常识判断", color: "#0891B2", soft: "#ECFEFF", text: "#155E75" },
    { id: "shenlun", label: "申论综合", color: "#D97706", soft: "#FFFBEB", text: "#92400E" },
    { id: "custom", label: "自由安排", color: "#3F3F46", soft: "#F4F4F5", text: "#27272A" },
  ];
  const PLAN_BANDS = [
    { key: "morning", label: "晨间", range: "05:00 – 08:59", color: "#0EA5E9", min: 0, max: 539 },
    { key: "forenoon", label: "上午", range: "09:00 – 11:59", color: "#10B981", min: 540, max: 719 },
    { key: "afternoon", label: "下午", range: "12:00 – 17:59", color: "#F59E0B", min: 720, max: 1079 },
    { key: "evening", label: "晚间", range: "18:00 – 23:59", color: "#6366F1", min: 1080, max: 1440 },
  ];
  const MOD_EDITORIAL_COLORS = {
    zhengzhi: "#B91C1C",
    changshi: "#0F766E",
    shuliang: "#1D4ED8",
    yanyu: "#047857",
    panduan: "#6D28D9",
    ziliao: "#C2410C",
  };
  const ROUTE_PRESETS = {
    routeB: {
      key: "routeB",
      label: "动线 B · 稳态热身推荐",
      badge: "推荐",
      pace: { zhengzhi: 10, changshi: 8, shuliang: 15, yanyu: 25, panduan: 34, ziliao: 24 },
      timeline: "09:00–09:10 政治(10m) → 09:10–09:35 言语(25m) → 09:35–10:09 判断(34m) → 10:09–10:33 资料(24m) → 10:33–10:41 常识(8m) → 10:41–10:56 数量挑题(15m) → 10:56–11:00 涂卡(4m)",
      desc: "开场用政治 10 分钟快速唤醒状态，立即切入后 80 题富矿区（64 分），最后剩余精力专啃数量前 2 题与尾 5 题几何。",
    },
    routeA: {
      key: "routeA",
      label: "动线 A · 高产直击",
      badge: "强算力",
      pace: { zhengzhi: 10, changshi: 8, shuliang: 16, yanyu: 24, panduan: 33, ziliao: 25 },
      timeline: "09:00–09:25 资料(25m) → 09:25–09:58 判断(33m) → 09:58–10:22 言语(24m) → 10:22–10:32 政治(10m) → 10:32–10:40 常识(8m) → 10:40–10:56 数量(16m) → 10:56–11:00 涂卡(4m)",
      desc: "头脑最清醒的 82 分钟全部投入占卷面 64% 的三大高原模块；缺点是开局即进高强度计算，需平时适应冷启动。",
    },
    routeC: {
      key: "routeC",
      label: "动线 C · 顺序硬止损",
      badge: "保底稳序",
      pace: { zhengzhi: 9, changshi: 7, shuliang: 14, yanyu: 25, panduan: 35, ziliao: 26 },
      timeline: "09:00–09:09 政治(9m) → 09:09–09:16 常识(7m) → 09:16–09:30 数量止损(14m) → 09:30–09:55 言语(25m) → 09:55–10:30 判断(35m) → 10:30–10:56 资料(26m) → 10:56–11:00 涂卡(4m)",
      desc: "必须给前 45 题设 09:30 硬止损闹钟；一旦超时未进言语，后面资料 16 分将遭遇严重压缩风险。",
    },
  };
  const EXTRA_SCORE_PRESETS = {
    avg26: [60, 52, 41, 69, 71, 72],
  };

  function formatNow() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${y}-${m}-${day} ${hh}:${mm}`;
  }

  const defaultState = {
    view: "situation", // situation | lectures | pitfalls | xuangang | plan
    subject: "xingce", // xingce | shenlun
    modId: "ziliao",
    chapterIdx: 2, // default to Chapter 2 of 资料分析 (rich speed-calc + SVG Showcase)
    lens: "read", // read (V3 42章) | cards (原站84节) | gallery (图解库)
    sitModId: "overview", // overview | zhengzhi | changshi | shuliang | yanyu | panduan | ziliao
    targetAcc: { zhengzhi: 67, changshi: 53, shuliang: 60, yanyu: 80, panduan: 83, ziliao: 90 },
    targetPreset: "main",
    kpIdByMod: {},
    kpMastery: {},
    kpFilter: "all",
    kpExpandAll: false,
    szTopicId: "sz-01",
    csExtraId: "cs-nf-01",
    szSearch: "",
    szOnlyKeys: false,
    szCloze: false,
    szKeysExpanded: false,
    gwTab: "types", // types | format | rules
    gwTypeId: "jueyi",
    pitMod: "all", // all | zhengzhi | changshi | shuliang | yanyu | panduan | ziliao
    pitFilter: "all", // all | todo | forget | done
    pitSev: "all", // all | high | mid | low
    pitHighOnly: false,
    pitSearch: "",
    pitCompact: false,
    pitMastery: {}, // uid -> 0 (未排雷) | 1 (易忘) | 2 (已吃透)
    customPits: [], // [{id, modId, name, trap, fix, sev, createdAt}]
    deletedCustomPitIds: {},
    bookmarks: {}, // key -> {key, modId, lens, refId, title, addedAt}
    deletedBookmarks: {}, // key -> timestamp ms (cloud sync tombstone)
    chapRead: {}, // `${modId}_${chapIdx}` -> true | timestamp ms
    deletedChapRead: {}, // key -> timestamp ms (cloud sync tombstone)
    xgFavs: [],
    xgFavTs: {}, // jobId -> addedAt ms
    deletedXgFavs: {}, // jobId -> deletedAt ms
    xgProfile: null,
    xgUpdatedAt: 0,
    lastRead: null, // {modId, lens, chapterIdx, kpId, szTopicId, label, updatedAt}
    galleryFilter: "all", // all | v2 | study | exam
    clearedPits: {},
    wideMode: false,
    focusMode: false,
    fontScale: "md", // sm | md | lg
    theme: "light", // light (Pure White) | dark
    tintMode: "pastel", // pastel (柔和七彩) | plain (极简纯白)
    pace: { zhengzhi: 10, changshi: 8, shuliang: 15, yanyu: 25, panduan: 34, ziliao: 24 },
    examDate: "2027-03-14",
    plans: [],
    planLogs: {},
    planSnapshots: {}, // dateKey -> { total, done } (immutable heatmap history)
    planResetTs: {},   // dateKey -> timestamp ms (prevents sync resurrecting undone check-ins)
    focusLogs: {}, // dateKey -> minutes
    focusSessions: {}, // sessionId -> { dateKey, mins } (idempotent cross-device sum)
    deletedPlanIds: {}, // id -> timestamp ms (cloud sync tombstone)
    pitTargetUid: "",
    planFilter: "all",
    planBandFilter: "all",
    planDraftCat: "ziliao",
    slTab: "exam", // exam | dict | blueprints | sucai | tips
    slPaperId: "2026-B类",
    slNormSearch: "",
    slNormCat: "all",
    slBpCat: "all",
    slBpId: "fayan_tigang",
    slSitPt: "A类", // A类 | B类 | C类
    slSitPreset: "main", // safe | main | elite
    slSitPcts: { single: 79, analysis: 71, policy: 75, gongwen: 75, essay: 73 },
    slPace: { read: 30, q1: 18, q2: 22, q3: 25, q4: 50, check: 5 },
    slSitFilter: "all", // all | A类 | B类 | C类 | 选调生 | 乡镇卷
    slPitCat: "all", // all | 审题概括 | 分析对策 | 公文格式 | 大作文 | 卷面配速
    slPitSev: "all", // all | high | mid | low
    slPitFilter: "all", // all | todo | forget | done
    slPitSearch: "",
    slPitCompact: false,
    planDoneMeta: {}, // `${dateKey}::${planId}` -> { done: boolean, ts: number }
    pitMasteryTs: {}, // uid -> ts（避坑掌握度变更时间戳，供跨端解冲突）
    kpMasteryTs: {}, // kpId -> ts（知识点掌握度变更时间戳）
  };

  let state = loadState();
  let scrollspyObserver = null;
  let lastDeletedPlan = null;
  let pendingImportBackup = null; // 导入备份预览：{ incoming, meta }
  let pendingMerge = null; // 登录三选一合并：{ remote, localSnapshot, choice }
  let editingPlanId = null;
  let toastTimer = null;
  let searchFocusIdx = -1;
  let pitSearchTimer = null;
  let slPitSearchTimer = null;
  let lbList = [];
  let lbIdx = -1;
  let lbZoom = 100;
  let focusTickTimer = null;
  const focusTimer = { planId: "", title: "", cat: "ziliao", totalSec: 0, remainingSec: 0, endAt: 0, running: false, sessionId: "", taskVer: 0 };

  function fmtSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function stopFocusTimer() {
    if (focusTickTimer) { clearInterval(focusTickTimer); focusTickTimer = null; }
    focusTimer.planId = ""; focusTimer.running = false; focusTimer.remainingSec = 0; focusTimer.endAt = 0; focusTimer.sessionId = ""; focusTimer.taskVer = 0;
  }

  function startFocusTicker() {
    if (focusTickTimer) clearInterval(focusTickTimer);
    focusTickTimer = setInterval(() => {
      if (!focusTimer.planId || !focusTimer.running) return;
      const rem = Math.max(0, Math.round((focusTimer.endAt - Date.now()) / 1000));
      focusTimer.remainingSec = rem;
      const tEl = document.getElementById("focusCapTime");
      if (tEl) tEl.textContent = fmtSec(rem);
      if (rem <= 0) KG.finishFocusTimer();
    }, 500);
  }

  function renderFocusCapsule() {
    let el = document.getElementById("focusCapsule");
    if (!focusTimer.planId) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "focusCapsule";
      el.className = "focus-capsule";
      document.body.appendChild(el);
    }
    const cat = getPlanCat(focusTimer.cat);
    el.style.setProperty("--fc-c", cat.color);
    el.innerHTML = `
      <span class="focus-cap-dot"></span>
      <span class="focus-cap-time" id="focusCapTime">${fmtSec(focusTimer.remainingSec)}</span>
      <span class="focus-cap-title">${escHtml(focusTimer.title)}</span>
      <button type="button" class="focus-cap-btn" onclick="KG.toggleFocusTimer()">${focusTimer.running ? "暂停" : "继续"}</button>
      <button type="button" class="focus-cap-btn is-done" onclick="KG.finishFocusTimer()">完成打卡</button>
      <button type="button" class="focus-cap-x" onclick="KG.cancelFocusTimer()" aria-label="结束计时">×</button>`;
  }

  function decodeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function stripHtml(str) {
    return String(str == null ? "" : str)
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  }

  function estimateReadMins(htmlOrText) {
    const chars = stripHtml(htmlOrText).replace(/\s+/g, "").length;
    return Math.max(1, Math.round(chars / 420));
  }

  function highlightMatch(text, rawQuery) {
    const clean = String(text == null ? "" : text);
    const q = String(rawQuery || "").trim();
    if (!q) return escHtml(clean);
    const idx = clean.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return escHtml(clean);
    return `${escHtml(clean.slice(0, idx))}<mark>${escHtml(clean.slice(idx, idx + q.length))}</mark>${escHtml(clean.slice(idx + q.length))}`;
  }

  function showToast(msg, opts = {}) {
    const bar = document.getElementById("toastBar");
    if (!bar) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const { undoLabel, onUndo, durationMs = 4200, type } = opts;
    if (type) bar.dataset.toastType = type; else bar.removeAttribute("data-toast-type");
    bar.innerHTML = `<span>${escHtml(msg)}</span>${undoLabel ? `<button type="button" class="toast-undo-btn" id="toastUndoBtn">${escHtml(undoLabel)}</button>` : ""}`;
    bar.hidden = false;
    if (undoLabel && typeof onUndo === "function") {
      const btn = document.getElementById("toastUndoBtn");
      if (btn) {
        btn.addEventListener("click", () => {
          onUndo();
          bar.hidden = true;
          if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
          }
        }, { once: true });
      }
    }
    if (Number(durationMs) > 0) {
      toastTimer = setTimeout(() => {
        bar.hidden = true;
        toastTimer = null;
      }, durationMs);
    }
  }

  function getActiveRouteKey() {
    const keys = Object.keys(ROUTE_PRESETS);
    for (const k of keys) {
      const rp = ROUTE_PRESETS[k].pace;
      if (Object.keys(rp).every((m) => Number(state.pace[m]) === rp[m])) return k;
    }
    return "";
  }

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // 内联 onclick 单引号 JS 串内只允许正则安全 id：HTML 解析会把 &#39; 解码回 '，
  // 故 escHtml 无法阻止 JS 串逃逸；进入 onclick 的 id 必须先经此归一化（剥离引号/空格/标点）。
  function jsSafeId(str) {
    return String(str == null ? "" : str).replace(/[^A-Za-z0-9_-]/g, "");
  }

  // ---- 共享模块兜底工具（依赖未就绪时保证本文件可独立运行；集成后优先走 KG_STATE_CORE） ----
  function cloneDeep(v) {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(cloneDeep);
    const out = {};
    Object.keys(v).forEach((k) => { out[k] = cloneDeep(v[k]); });
    return out;
  }

  const DANGER_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function sanitizeDictSafe(raw) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    Object.keys(raw).forEach((k) => {
      if (typeof k !== "string" || k.length > 160 || DANGER_KEYS.has(k)) return;
      if (/[\u0000-\u001f]/.test(k)) return;
      out[k] = raw[k];
    });
    return out;
  }

  // 状态清洗：优先委托 SA-04 KG_STATE_CORE；未就绪时本地轻量兜底（防白屏/防注入）。
  function sanitizeStateSafe(raw) {
    if (KG_STATE_CORE && typeof KG_STATE_CORE.sanitizeState === "function") {
      return KG_STATE_CORE.sanitizeState(raw, {});
    }
    const base = cloneDeep(defaultState);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
    const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
    const out = { ...base };
    [
      "subject", "modId", "sitModId", "kpFilter", "szTopicId", "csExtraId", "gwTab", "gwTypeId",
      "pitMod", "pitFilter", "pitSev", "pitSearch", "slTab", "slPaperId", "slNormSearch",
      "slNormCat", "slBpCat", "slBpId", "slSitPt", "slSitPreset", "slSitFilter", "slPitCat",
      "slPitSev", "slPitFilter", "slPitSearch", "pitTargetUid", "planFilter", "planBandFilter",
      "planDraftCat", "fontScale", "theme", "tintMode", "examDate", "targetPreset", "galleryFilter",
    ].forEach((k) => { if (typeof raw[k] === "string") out[k] = raw[k]; });
    ["kpIdByMod", "kpMastery", "clearedPits", "pitMastery", "deletedCustomPitIds", "bookmarks",
      "deletedBookmarks", "chapRead", "deletedChapRead", "focusLogs", "focusSessions", "planSnapshots",
      "planResetTs", "deletedPlanIds", "xgFavTs", "deletedXgFavs", "planDoneMeta", "pitMasteryTs",
      "kpMasteryTs", "slSitPcts", "slPace", "pace", "targetAcc"].forEach((k) => {
      out[k] = Array.isArray(raw[k]) ? cloneDeep(raw[k]) : sanitizeDictSafe(obj(raw[k]));
    });
    out.customPits = Array.isArray(raw.customPits) ? raw.customPits.filter((x) => x && typeof x === "object" && x.id) : [];
    out.plans = Array.isArray(raw.plans) ? raw.plans.filter((x) => x && typeof x === "object" && x.id) : [];
    out.xgFavs = Array.isArray(raw.xgFavs) ? raw.xgFavs.filter((x) => typeof x === "string").slice(0, 64) : [];
    out.xgProfile = raw.xgProfile && typeof raw.xgProfile === "object" ? raw.xgProfile : null;
    out.chapterIdx = Math.max(0, Math.min(200, Number(raw.chapterIdx) || 2));
    out.pitCompact = !!raw.pitCompact; out.wideMode = !!raw.wideMode; out.focusMode = !!raw.focusMode;
    out.slPitCompact = !!raw.slPitCompact; out.szOnlyKeys = !!raw.szOnlyKeys; out.szCloze = !!raw.szCloze;
    out.szKeysExpanded = !!raw.szKeysExpanded; out.kpExpandAll = !!raw.kpExpandAll;
    out.planLogs = sanitizeDictSafe(obj(raw.planLogs));
    out.view = VALID_VIEWS.has(raw.view) ? raw.view : "situation";
    out.lens = VALID_LENSES.has(raw.lens) ? raw.lens : "read";
    return out;
  }

  function mergeStatesSafe(base, incoming, opts) {
    if (KG_STATE_CORE && typeof KG_STATE_CORE.mergeStates === "function") {
      return KG_STATE_CORE.mergeStates(base || {}, incoming || {}, opts || {});
    }
    // 兜底：以 incoming 为准的浅合并（字段级并集交由集成阶段复测）
    const a = sanitizeStateSafe(base);
    const b = sanitizeStateSafe(incoming);
    return { ...a, ...b };
  }

  function makeUserUidSafe(user) {
    if (KG_STATE_CORE && typeof KG_STATE_CORE.makeUserUid === "function") return KG_STATE_CORE.makeUserUid(user);
    const raw = String((user && (user.id || user.username)) || "");
    const cleaned = raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
    return /^[A-Za-z0-9_-]{1,64}$/.test(cleaned) && cleaned.replace(/_/g, "").length ? cleaned : `u_${raw.length}`;
  }

  function countStateItems(s) {
    s = s || {};
    const pitMastery = Object.values(s.pitMastery || {}).filter((v) => Number(v) > 0).length;
    const customPits = Array.isArray(s.customPits) ? s.customPits.length : 0;
    const plans = Array.isArray(s.plans) ? s.plans.length : 0;
    const kp = Object.keys(s.kpMastery || {}).length;
    const bookmarks = Object.keys(s.bookmarks || {}).length;
    const planLogs = Object.keys(s.planLogs || {}).filter((k) => Array.isArray(s.planLogs[k]) && s.planLogs[k].length).length;
    return { pitMastery, customPits, plans, kp, bookmarks, planLogs, total: pitMastery + customPits + plans + kp + bookmarks + planLogs };
  }

  // 本机是否含“学习产物”类进度（计划 / 自定义避坑 / 收藏 / 知识点 / 打卡）。
  // 仅有避坑掌握勾选记录时视为新设备空本机：走云端合并兜底，不打扰用户做三选一。
  function hasLocalArtifact(s) {
    const m = countStateItems(s);
    return m.plans > 0 || m.customPits > 0 || m.bookmarks > 0 || m.kp > 0 || m.planLogs > 0;
  }

  function parseRouteHash() {
    const rawH = window.location.hash.replace(/^#/, "");
    const [view, query = ""] = rawH.split("?");
    let params = {};
    try { params = new URLSearchParams(query); } catch (_) { params = new URLSearchParams(""); }
    return { view: view || "", params };
  }

  function getMod(id) {
    return DATA.modules.find((m) => m.id === id) || DATA.modules[0];
  }

  function getModLabel(modId) {
    if (modId === "all" || modId === "general") return "综合备考";
    if (modId === "shenlun") return "申论专项";
    return getMod(modId).shortName;
  }

  function getLegacyMod(id) {
    const base = LEGACY.modules[id] || { chapters: [], svgIds: [], examSvgIds: [], examHtml: "", cardCount: 0 };
    const loadedPack = window.KAOGONG_REF_PACKS && window.KAOGONG_REF_PACKS[id];
    return {
      ...base,
      cards: (loadedPack && Array.isArray(loadedPack.cards)) ? loadedPack.cards : (Array.isArray(base.cards) ? base.cards : []),
      cardCount: base.cardCount || ((loadedPack && loadedPack.cards && loadedPack.cards.length) || 0),
    };
  }

  function getActiveCard(modId) {
    const lm = getLegacyMod(modId);
    if (!lm.cards.length) return null;
    const savedId = state.kpIdByMod[modId];
    return lm.cards.find((c) => c.id === savedId) || lm.cards[0];
  }

  function getCardRefsForChapter(modId, chapIdx) {
    const map = PLATFORM.kpToV2Chapter || {};
    return (LEGACY.cardIndex || []).filter((c) => c.modId === modId && Number(map[c.id]) === Number(chapIdx));
  }

  function getCardMastery(kpId) {
    return Number(state.kpMastery[kpId] || 0);
  }

  function clampChapterIdx(modId, idx) {
    const mod = getMod(modId);
    const maxIdx = Math.max(0, mod.chapters.length - 1);
    const num = Number.isFinite(Number(idx)) ? Number(idx) : 0;
    return Math.max(0, Math.min(num, maxIdx));
  }

  function loadState() {
    const cleanDefault = sanitizeStateSafe(defaultState);
    let loaded = cloneDeep(cleanDefault);
    const activeKey = getActiveLsKey();
    let raw = null;
    try { raw = localStorage.getItem(activeKey); } catch (_) { raw = null; }

    if (raw) {
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        // BUG-02：坏 JSON 先备份原始串，再立即把槽位修复成合法默认状态，避免后续保存永久静默失效。
        try {
          const corruptKey = `kaogong_corrupt_backup_${activeKey.replace(/^kaogong_handbook_/, "")}_v1`;
          const prev = JSON.parse(localStorage.getItem(corruptKey) || "null");
          localStorage.setItem(corruptKey, JSON.stringify({
            ts: Date.now(),
            reason: String(e && e.message || e),
            raw: String(raw).slice(0, 3000000),
            previous: prev ? { ts: prev.ts, reason: prev.reason } : null,
          }));
        } catch (_) {}
        try { localStorage.setItem(activeKey, JSON.stringify(cleanDefault)); } catch (_) {}
        return cloneDeep(cleanDefault);
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        loaded = sanitizeStateSafe(parsed);
      } else {
        // 合法 JSON 但非状态对象（如 null / 数组）：同样回写干净默认值。
        try { localStorage.setItem(activeKey, JSON.stringify(cleanDefault)); } catch (_) {}
        return cloneDeep(cleanDefault);
      }
    }

    // Backfill pitMastery from legacy clearedPits
    Object.entries(loaded.clearedPits || {}).forEach(([uid, v]) => {
      if (v && loaded.pitMastery[uid] == null) loaded.pitMastery[uid] = 2;
    });
    // Prune tombstones older than 30 days
    const cutoff = Date.now() - 30 * 86400000;
    Object.keys(loaded.deletedPlanIds || {}).forEach((k) => { if (Number(loaded.deletedPlanIds[k] || 0) < cutoff) delete loaded.deletedPlanIds[k]; });
    Object.keys(loaded.deletedCustomPitIds || {}).forEach((k) => { if (Number(loaded.deletedCustomPitIds[k] || 0) < cutoff) delete loaded.deletedCustomPitIds[k]; });
    Object.keys(loaded.deletedBookmarks || {}).forEach((k) => { if (Number(loaded.deletedBookmarks[k] || 0) < cutoff) delete loaded.deletedBookmarks[k]; });
    Object.keys(loaded.deletedChapRead || {}).forEach((k) => { if (Number(loaded.deletedChapRead[k] || 0) < cutoff) delete loaded.deletedChapRead[k]; });
    Object.keys(loaded.deletedXgFavs || {}).forEach((k) => { if (Number(loaded.deletedXgFavs[k] || 0) < cutoff) delete loaded.deletedXgFavs[k]; });
    if (!loaded.examDate || loaded.examDate === "2027-03-20") loaded.examDate = "2027-03-14";
    if (!["pastel", "plain"].includes(loaded.tintMode)) loaded.tintMode = "pastel";
    if (!["all", "todo", "forget", "done"].includes(loaded.planFilter) && !["all", "todo", "done"].includes(loaded.planFilter)) loaded.planFilter = "all";
    if (!["all", "todo", "forget", "done"].includes(loaded.pitFilter)) loaded.pitFilter = "all";
    if (!["all", "morning", "forenoon", "afternoon", "evening"].includes(loaded.planBandFilter)) loaded.planBandFilter = "all";

    // 深链：解析 `#view?k=v`（参数部分不参与视图名判定）
    const { view: hv, params } = parseRouteHash();
    if (VALID_VIEWS.has(hv)) loaded.view = hv;
    else if (!VALID_VIEWS.has(loaded.view)) loaded.view = "situation";

    // #lectures?mod=<modId>&ch=<chapterIdx> 深链精确落章（SEO 深链回跳）
    if (loaded.view === "lectures") {
      const modParam = params.get("mod");
      const chParam = params.get("ch");
      if (modParam && VALID_MOD_IDS.has(modParam)) loaded.modId = modParam;
      if (chParam != null && /^\d{1,3}$/.test(String(chParam))) {
        const chNum = Number(chParam);
        if (Number.isFinite(chNum) && chNum >= 0 && chNum <= 200) loaded.chapterIdx = chNum;
      }
      if (loaded.lens === "shizheng" && loaded.modId !== "zhengzhi") loaded.lens = "read";
      if (loaded.lens === "gongji" && loaded.modId !== "changshi") loaded.lens = "read";
    }
    // 保留 cards 透镜（不再强转 read）；仅收敛非法 lens 值
    if (!VALID_LENSES.has(loaded.lens)) loaded.lens = "read";
    if (!["sm", "md", "lg"].includes(loaded.fontScale)) loaded.fontScale = "md";
    return loaded;
  }

  // Audit #01: Transactional read-merge-write prevents two open tabs clobbering bookmarks/check-ins!
  // 字段级时间戳/墓碑合并：委托 SA-04 KG_STATE_CORE.mergeStates（未就绪时走兜底浅合并）。
  function mergeIntoDisk(disk, mem) {
    if (!disk || typeof disk !== "object") return mem || cloneDeep(defaultState);
    return mergeStatesSafe(disk, mem, { prefer: "b", now: Date.now() });
  }

  let saveDebounceTimer = null;
  let persistTimer = null;

  // 仅写本机槽位，不把磁盘旧值 merge 回内存（BUG-02/CODE-01）。成功返回 true。
  function persistLocal() {
    try {
      const k = getActiveLsKey();
      localStorage.setItem(k, JSON.stringify(state));
      return true;
    } catch (e) {
      const msg = "本地存储空间不足或写入失败，更改尚未保存，请导出备份或清理空间";
      if (KG_UI && typeof KG_UI.toast === "function") KG_UI.toast(msg, { type: "error", duration: 0 });
      else showToast(msg, { type: "error", durationMs: 0 });
      return false;
    }
  }

  function persistNow() {
    if (saveDebounceTimer) { clearTimeout(saveDebounceTimer); saveDebounceTimer = null; }
    if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
    return persistLocal();
  }

  // opts: boolean 视为 skipCloud（兼容旧签名 saveState(true)）；对象 { debounce, skipCloud }。
  // 非防抖路径透传 persistLocal 的 boolean：false 表示写盘失败，调用方不得再弹成功提示。
  function saveState(opts) {
    let skipCloud = false;
    let debounce = false;
    if (typeof opts === "boolean") skipCloud = opts;
    else if (opts && typeof opts === "object") {
      skipCloud = !!opts.skipCloud;
      debounce = !!opts.debounce;
    }
    let ok = true;
    if (debounce) {
      if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
      saveDebounceTimer = setTimeout(() => { saveDebounceTimer = null; persistLocal(); }, 180);
    } else {
      if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
      ok = persistLocal();
    }
    if (!skipCloud && ok && typeof scheduleCloudPush === "function") scheduleCloudPush();
    return ok;
  }

  function syncHash() {
    try {
      const { view: curView, params } = parseRouteHash();
      // 保留 `#xuangang?...` / `#lectures?mod=&ch=` 的查询参数；仅当视图名变化时才重写。
      if (state.view === "xuangang" && curView === "xuangang") return;
      if (state.view === "lectures" && curView === "lectures") return;
      if (window.location.hash !== `#${state.view}`) {
        window.history.replaceState(null, "", `#${state.view}`);
      }
    } catch (e) {}
  }

  // 弹窗统一走 KG_UI 栈（SA-05）；未就绪时本地 hidden 兜底。
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (KG_UI && typeof KG_UI.open === "function") KG_UI.open(el);
    else el.hidden = false;
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (KG_UI && typeof KG_UI.close === "function") KG_UI.close(el);
    else el.hidden = true;
  }

  function topModalId() {
    if (KG_UI && typeof KG_UI.getStack === "function") {
      const stack = KG_UI.getStack();
      return stack.length ? stack[stack.length - 1].id : null;
    }
    const open = Array.from(document.querySelectorAll(".modal-overlay:not([hidden])"));
    return open.length ? open[open.length - 1].id : null;
  }

  function applyThemeAndComfort() {
    const t = state.theme === "dark" ? "dark" : "light";
    const tint = state.tintMode === "plain" ? "plain" : "pastel";
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.setAttribute("data-tint", tint);
    document.documentElement.setAttribute("data-font", state.fontScale || "md");
    if (state.view === "lectures" && state.subject === "xingce" && state.modId) {
      document.documentElement.setAttribute("data-mod", state.modId);
    } else {
      document.documentElement.removeAttribute("data-mod");
    }
    document.body.classList.toggle("focus-reading", Boolean(state.focusMode && state.view === "lectures" && state.subject === "xingce"));
    const icon = document.getElementById("themeIcon");
    if (icon) icon.textContent = t === "dark" ? "☀" : "◐";
    const tintBtn = document.getElementById("btnTintToggle");
    if (tintBtn) tintBtn.title = tint === "pastel" ? "当前：柔和七彩底色（点击切纯白）" : "当前：极简纯白底色（点击切七彩）";
  }

  /* ====== UI Effects: Progress Bar, Scrollspy, Drawer, Collapsible Optional Checks ====== */
  let progressTicking = false;
  function updateReadingProgress() {
    progressTicking = false;
    const fill = document.getElementById("readingProgressFill");
    if (fill) {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    const topBtn = document.getElementById("btnBackTop");
    if (topBtn) topBtn.classList.toggle("is-visible", window.scrollY > 480);
    const tb = document.querySelector(".topbar");
    if (tb) tb.classList.toggle("is-scrolled", window.scrollY > 18);
  }
  window.addEventListener("scroll", () => {
    if (!progressTicking) {
      progressTicking = true;
      requestAnimationFrame(updateReadingProgress);
    }
  }, { passive: true });

  function initScrollspy() {
    if (scrollspyObserver) {
      scrollspyObserver.disconnect();
      scrollspyObserver = null;
    }
    if (state.view !== "lectures" || state.subject !== "xingce") return;
    const targets = document.querySelectorAll("#academyContent .kp-dl-sec[id], #academyContent .sec-card[id]");
    const links = Array.from(document.querySelectorAll("#chapTree .ed-toc-sublink, #chapTree .toc-link"));
    if (!targets.length || !links.length) return;

    const setActive = (id) => {
      links.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === `#${id}`));
    };
    setActive(targets[0].id);

    if (typeof IntersectionObserver === "undefined") return;
    scrollspyObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) setActive(visible[0].target.id);
      },
      { rootMargin: "-108px 0px -65% 0px", threshold: 0.05 }
    );
    targets.forEach((t) => scrollspyObserver.observe(t));
  }

  function triggerEnter(el) {
    if (!el) return;
    el.classList.remove("panel-enter");
    void el.offsetWidth;
    el.classList.add("panel-enter");
  }

  function closeDrawer() {
    const rail = document.getElementById("academyLeftRail");
    const bd = document.getElementById("drawerBackdrop");
    const wasOpen = rail && rail.classList.contains("open");
    if (rail) rail.classList.remove("open");
    if (bd) bd.classList.remove("open");
    if (wasOpen && window.__drawerTrigger && typeof window.__drawerTrigger.focus === "function") {
      try { window.__drawerTrigger.focus(); } catch (_) {}
      window.__drawerTrigger = null;
    }
  }

  function toggleDrawer() {
    if (state.view !== "lectures" || state.subject !== "xingce") {
      setView("lectures", { subject: "xingce" });
      requestAnimationFrame(() => {
        const rail = document.getElementById("academyLeftRail");
        const bd = document.getElementById("drawerBackdrop");
        if (rail) { rail.classList.add("open"); const f = rail.querySelector("button, a, input"); if (f) f.focus(); }
        if (bd) bd.classList.add("open");
      });
      return;
    }
    const rail = document.getElementById("academyLeftRail");
    const bd = document.getElementById("drawerBackdrop");
    if (rail && rail.classList.contains("open")) closeDrawer();
    else {
      window.__drawerTrigger = document.activeElement;
      if (rail) { rail.classList.add("open"); const f = rail.querySelector("button, a, input"); if (f) f.focus(); }
      if (bd) bd.classList.add("open");
    }
  }

  function syncNavGlassPill() {
    const nav = document.getElementById("primaryNav");
    const pill = document.getElementById("navGlassPill");
    if (!nav || !pill) return;
    const active = nav.querySelector(".nav-tab.active");
    if (!active || active.offsetWidth === 0) { pill.style.opacity = "0"; return; }
    pill.style.opacity = "1";
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.transform = `translate3d(${active.offsetLeft - 4}px, 0, 0)`;
  }

  function syncDockGlassPill() {
    const dock = document.getElementById("mobileDock");
    const pill = document.getElementById("dockGlassPill");
    if (!dock || !pill) return;
    const active = dock.querySelector(".dock-btn.active");
    if (!active || active.offsetWidth === 0) { pill.style.opacity = "0"; return; }
    pill.style.opacity = "1";
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.transform = `translate3d(${active.offsetLeft - 5}px, 0, 0)`;
  }

  function syncNavChrome() {
    document.querySelectorAll(".nav-tab, .dock-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === state.view);
    });
    document.querySelectorAll(".seg-btn[data-subject]").forEach((b) => {
      b.classList.toggle("active", b.dataset.subject === state.subject);
    });
    const subSw = document.querySelector(".subject-switch");
    if (subSw) subSw.style.display = state.view === "xuangang" ? "none" : "";
    applyThemeAndComfort();
    requestAnimationFrame(() => {
      syncNavGlassPill();
      syncDockGlassPill();
    });
  }

  /* ====== Legacy Card Enhancer: Tuck quizzes inside collapsed optional details so reading stays quiet ====== */
  const BHF_STATIC_SUMMARY = [
    { frac: "1/2", pct: "50.0%" }, { frac: "1/3", pct: "33.3%" }, { frac: "1/4", pct: "25.0%" },
    { frac: "1/5", pct: "20.0%" }, { frac: "1/6", pct: "16.7%" }, { frac: "1/7", pct: "14.3%" },
    { frac: "1/8", pct: "12.5%" }, { frac: "1/9", pct: "11.1%" }, { frac: "1/10", pct: "10.0%" }, { frac: "1/11", pct: "9.1%" },
    { frac: "1/12", pct: "8.3%" }, { frac: "1/13", pct: "7.7%" }, { frac: "1/14", pct: "7.1%" },
    { frac: "1/15", pct: "6.7%" }, { frac: "1/16", pct: "6.25%" }, { frac: "1/17", pct: "5.9%" },
    { frac: "1/18", pct: "5.6%" }, { frac: "1/19", pct: "5.3%" }, { frac: "1/20", pct: "5.0%" }
  ];

  function enhanceHandbookContent() {
    const content = document.getElementById("academyContent") || document.getElementById("sitModulePane");
    if (!content) return;

    // 1. Wrap legacy .kp-dl-check sections cleanly in collapsible <details> so reading isn't interrupted by quiz prompts
    content.querySelectorAll(".kp-dl-check").forEach((chk) => {
      if (chk.closest("details.kp-check-collapse")) return;
      const det = document.createElement("details");
      det.className = "kp-check-collapse";
      det.innerHTML = `<summary><span>附：随堂例题对照（可选展开参考，不强迫做题）</span><span>展开查看 ▾</span></summary>`;
      chk.parentNode.insertBefore(det, chk);
      det.appendChild(chk);
    });

    // 2. Replace heavy interactive BHF quiz in ZL-09 with a clean reference speed-lookup strip
    const bhfQ = document.getElementById("bhf-question");
    if (bhfQ) {
      const box = bhfQ.closest(".glass-well") || bhfQ.parentElement.parentElement;
      if (box) {
        box.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
            <strong style="color:var(--text);">百化分 1/2 ~ 1/20 考场速查对照表（正增 ÷(n+1) / 负减 ÷(n−1)）</strong>
            <span class="pill pill-accent">讲义记忆口诀表</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px;">
            ${BHF_STATIC_SUMMARY.map((r) => `
              <div style="padding:5px 8px;border-radius:7px;background:var(--surface-elevated);border:1px solid var(--border);font-size:12px;display:flex;justify-content:space-between;">
                <strong style="color:var(--accent-text);">${r.frac}</strong><span>${r.pct}</span>
              </div>`).join("")}
          </div>`;
      }
    }

    // 3. Open all walkthrough steps sequentially or step 1 cleanly
    content.querySelectorAll(".walkthrough").forEach((wt) => {
      wt.classList.add("wt-ready");
      const steps = wt.querySelectorAll(".wt-step");
      if (steps.length && !wt.querySelector(".wt-step.wt-open")) steps[0].classList.add("wt-open");
    });

    // 4. Decode any escaped HTML entities in inline SVG card headers (fixes literal &amp;)
    content.querySelectorAll(".web-svg-head span:first-child").forEach((sp) => {
      const txt = sp.textContent || "";
      if (txt.includes("&amp;") || txt.includes("&lt;") || txt.includes("&gt;") || txt.includes("&quot;")) {
        sp.textContent = decodeHtml(txt);
      }
    });

    // 4b. Assign rotating soft 7-color pastel hues to .fold-card and .callout blocks
    content.querySelectorAll(".fold-card").forEach((el, idx) => {
      el.setAttribute("data-hue", String((idx % 7) + 1));
    });
    content.querySelectorAll(".callout:not(.caution)").forEach((el, idx) => {
      el.setAttribute("data-hue", String(((idx + 2) % 7) + 1));
    });

    // 5. Refresh Quant bars if on 考情分析 -> 数量关系
    if (document.getElementById("quant-bars") || document.querySelector('[id$="quant-bars"]')) {
      window.setQuantYear("2026");
    }

    initScrollspy();
    requestAnimationFrame(updateReadingProgress);
  }

  /* ====== Read-Only Exam Chart Reference Shims (for mod*-exam SVG clicks) ====== */
  window.setBhfMode = function () {};
  window.nextBhfQuestion = function () {};
  window.pickBhf = function () {};

  window.jumpToQ = function (yr, qno) {
    const key = `${yr}_${qno}`;
    const q = PLATFORM.examRefMap && PLATFORM.examRefMap[key];
    if (!q) return;
    const m = getMod(q.modId);
    document.getElementById("refModalMeta").innerHTML = `
      <span class="pill pill-accent">${m.name} · ${escHtml(q.year)} 年第 ${q.qno} 题</span>
      <span class="pill">全站实测正确率 ${q.acc}%</span>
      <span class="pill">考情例证参考（只看不做）</span>`;
    document.getElementById("refModalBody").innerHTML = `
      ${q.kaodian ? `<div style="margin-bottom:10px;"><span class="pill pill-accent">考点定位：${escHtml(q.kaodian)}</span></div>` : ""}
      <p style="font-size:15px;font-weight:700;line-height:1.72;margin:0 0 14px;white-space:pre-line;">${escHtml(q.stem)}</p>
      <div style="padding:14px;border-radius:10px;background:var(--surface-subtle);border:1px solid var(--border);">
        <div style="font-weight:800;color:var(--accent-text);margin-bottom:6px;">参考答案：${escHtml(q.ans)}</div>
        <div style="font-size:13.8px;line-height:1.72;color:var(--text-secondary);white-space:pre-line;">${escHtml(q.exp)}</div>
      </div>`;
    openModal("refModal");
  };

  window.setPolCompare = function (mode) {
    const b1 = document.getElementById("pol-mode-trap");
    const b2 = document.getElementById("pol-mode-spot");
    if (b1) b1.setAttribute("aria-selected", mode === "both" ? "true" : "false");
    if (b2) b2.setAttribute("aria-selected", mode === "spot" ? "true" : "false");
    document.querySelectorAll(".pol-hl").forEach((el) => {
      if (mode === "spot") {
        el.style.padding = "2px 6px";
        el.style.borderRadius = "6px";
        el.style.background = "var(--accent-soft)";
      } else {
        el.style.padding = "";
        el.style.borderRadius = "";
        el.style.background = "";
      }
    });
  };

  window.switchTab = function (tabId) {
    if (tabId === "heatmap") { KG.setView("pitfalls"); return; }
    const map = { mod0: "zhengzhi", mod1: "changshi", mod2: "shuliang", mod3: "yanyu", mod4: "panduan", mod5: "ziliao" };
    if (map[tabId]) {
      KG.setSitMod(map[tabId]);
      const bar = document.getElementById("sitModBar");
      if (bar) bar.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  window.inspectTerrain = function (idx) {
    const meta = (PLATFORM.modMeta || [])[idx];
    if (!meta) return;
    const t = document.getElementById("terrain-hud-title");
    const b = document.getElementById("terrain-hud-btn");
    if (t) t.innerHTML = `<span class="jewel j-blue" style="margin-right:8px;">${escHtml(meta.name)} ${escHtml(meta.range)}（满分 ${meta.fullScore} 分）</span> ${escHtml(meta.hud)}`;
    if (b) {
      b.textContent = `查看「${meta.name}」7年考情 →`;
      b.setAttribute("onclick", `KG.setSitMod('${meta.modId}')`);
    }
  };

  let show25Terrain = false;
  window.toggleTerrain25 = function () {
    show25Terrain = !show25Terrain;
    const ln = document.getElementById("terrain-2025-line") || document.querySelector('[id$="terrain-2025-line"]');
    const btn = document.getElementById("terrain-25-btn");
    if (ln) ln.style.opacity = show25Terrain ? "0.95" : "0";
    if (btn) btn.textContent = show25Terrain ? "✓ 已叠加 2025 紫线轨迹" : "叠加 2025 虚线轨迹";
  };

  window.setTrendMod = function (m) {
    const grp = document.getElementById("trend-mod-pills");
    if (grp) grp.querySelectorAll(".seg-btn").forEach((b) => b.setAttribute("aria-selected", b.getAttribute("data-tm") === m ? "true" : "false"));
    document.querySelectorAll(".trend-series").forEach((g) => {
      g.style.opacity = (m === "all" || g.getAttribute("data-tmod") === m) ? "1" : "0.14";
    });
  };

  window.jumpCrossSearch = function (modIdx, kw) {
    openModal("searchModal");
    const inp = document.getElementById("globalSearchInput");
    if (inp) inp.value = kw || "";
    runGlobalSearch(kw || "");
  };

  window.jumpYearOverview = function (yr) {
    const yrStr = String(yr || "2026");
    const byYr = ((PLATFORM.corpus7yr && PLATFORM.corpus7yr.summary && PLATFORM.corpus7yr.summary.by_year) || []).find((x) => String(x.yr) === yrStr);
    document.getElementById("refModalMeta").innerHTML = `<span class="pill pill-accent">${escHtml(yrStr)} 年安徽省考《行测》真题参考总览</span>`;
    document.getElementById("refModalBody").innerHTML = `
      <p style="font-size:14.5px;line-height:1.7;margin:0 0 12px;">
        <strong>${escHtml(yrStr)} 年考情说明：</strong>${Number(yrStr) >= 2025 ? "125 题新制（每题 0.80 分，满分 100 分，单独拆出 15 题政治理论，资料扩为 4 篇 20 题）" : "110 题旧制（尚未单列政治理论，资料 15 题）"}。
        ${byYr ? `全库当年共收录 ${byYr.papers} 份联考/国省考卷、${byYr.qs} 道真题样本对照。` : ""}
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-sm btn-primary" onclick="document.getElementById('refModal').hidden=true;KG.setView('lectures',{lens:'read'})">去精读对应模块讲义 →</button>
        <button class="btn btn-sm" onclick="document.getElementById('refModal').hidden=true;KG.setView('pitfalls')">去查 305 条避坑指南</button>
      </div>`;
    openModal("refModal");
  };

  window.setQuantYear = function (yr) {
    const b26 = document.getElementById("q-yr-2026");
    const b25 = document.getElementById("q-yr-2025");
    if (b26) b26.setAttribute("aria-selected", String(yr) === "2026" ? "true" : "false");
    if (b25) b25.setAttribute("aria-selected", String(yr) === "2025" ? "true" : "false");
    const container = document.getElementById("quant-bars") || document.querySelector('[id$="quant-bars"]');
    if (!container) return;
    const slots = [
      { q: 31, x: 56, w: 34 }, { q: 32, x: 114, w: 34 },
      { q: 33, x: 192, w: 32 }, { q: 34, x: 250, w: 32 }, { q: 35, x: 308, w: 32 }, { q: 36, x: 366, w: 32 },
      { q: 37, x: 424, w: 32 }, { q: 38, x: 482, w: 32 }, { q: 39, x: 540, w: 32 }, { q: 40, x: 598, w: 32 },
      { q: 41, x: 688, w: 32 }, { q: 42, x: 744, w: 32 }, { q: 43, x: 800, w: 32 }, { q: 44, x: 856, w: 32 }, { q: 45, x: 912, w: 32 }
    ];
    const rows = (PLATFORM.quantBarsData && PLATFORM.quantBarsData[String(yr)]) || [];
    const map = {};
    rows.forEach((r) => { map[r.qno] = r; });
    let html = "";
    slots.forEach((s) => {
      const r = map[s.q];
      const acc = r ? r.acc : 45;
      const h = Math.max(10, Math.round((acc / 76.6) * 111));
      const y = 184 - h;
      const fill = acc >= 60 ? "#10b981" : acc >= 45 ? "#2563EB" : acc >= 30 ? "#f59e0b" : "#ef4444";
      const cx = s.x + s.w / 2;
      html += `<g style="cursor:pointer" onclick="jumpToQ('${yr}', ${s.q})">
        <rect x="${s.x}" y="${y}" width="${s.w}" height="${h}" rx="5" fill="${fill}" opacity="0.88" />
        <text x="${cx}" y="${y - 4}" font-size="10.5" font-weight="700" class="svg-val-lbl" text-anchor="middle">${Math.round(acc)}%</text>
        <text x="${cx}" y="200" font-size="11" font-weight="700" class="svg-axis-lbl" text-anchor="middle">Q${s.q}</text>
      </g>`;
    });
    container.innerHTML = html;
  };

  /* ====== VIEW 1: 考情分析 (7年安徽考情 + 120分钟策略 + 6大模块深度考情 + 2027杀手预警) ====== */
  function render7YrBarChartSvg(byYear) {
    if (!byYear || !byYear.length) return "";
    const maxQ = Math.max(1, ...byYear.map((x) => Number(x.qs || 0)));
    const w = 520, h = 185, padL = 36, padB = 28, barW = 36, gap = 22;
    const bars = byYear.map((it, idx) => {
      const val = Number(it.qs || 0);
      const bh = Math.max(10, Math.round((val / maxQ) * 118));
      const x = padL + idx * (barW + gap);
      const y = h - padB - bh;
      const isRecent = Number(it.yr) >= 2025;
      return `<g>
        <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="6" fill="${isRecent ? "#2563EB" : "#94A3B8"}" />
        <text x="${x + barW / 2}" y="${y - 6}" font-size="10.5" font-weight="700" class="${isRecent ? "" : "svg-val-lbl"}" ${isRecent ? 'fill="#3B82F6"' : ""} text-anchor="middle">${val}</text>
        <text x="${x + barW / 2}" y="${h - 9}" font-size="11" font-weight="700" class="svg-axis-lbl" text-anchor="middle">${it.yr}</text>
      </g>`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="2020至2027题库历年样本量">${bars}</svg>`;
  }

  function getPaceSummary() {
    const p = state.pace;
    const sum = p.zhengzhi + p.changshi + p.shuliang + p.yanyu + p.panduan + p.ziliao + 4;
    const ok = sum <= 120;
    const advice = ok
      ? "✓ 节奏安全：严格守住“政治/常识 32秒、图推 45秒、数量 90秒”单题止损红线即可稳妥完卷。"
      : "⚠ 已超出 120 分钟！建议压减数量关系至 12–15 分钟（专挑前两题+几何稳定得分）或压缩常识犹豫时间。";
    return { sum, ok, advice };
  }

  function patchPaceDisplay(changedKey) {
    const { sum, ok, advice } = getPaceSummary();
    if (changedKey) {
      const valSpan = document.getElementById(`paceVal-${changedKey}`);
      if (valSpan) valSpan.textContent = `${state.pace[changedKey]} 分`;
    } else {
      DATA.modules.forEach((m) => {
        const slider = document.getElementById(`paceSlider-${m.id}`);
        if (slider) slider.value = state.pace[m.id];
        const valSpan = document.getElementById(`paceVal-${m.id}`);
        if (valSpan) valSpan.textContent = `${state.pace[m.id]} 分`;
      });
    }
    const pill = document.getElementById("paceTotalPill");
    if (pill) {
      pill.textContent = `总耗时 ${sum} / 120 分钟（含4m涂卡）`;
      pill.className = `pill ${ok ? "pill-accent" : ""}`;
      pill.style.cssText = ok ? "" : "color:#B91C1C;border-color:#FECACA;background:#FEF2F2;";
    }
    const adv = document.getElementById("paceAdvice");
    if (adv) adv.textContent = advice;
    const activeRoute = getActiveRouteKey();
    document.querySelectorAll(".route-card[data-route-key]").forEach((card) => {
      const isAct = card.dataset.routeKey === activeRoute;
      card.classList.toggle("is-applied", isAct);
      const btn = card.querySelector(".route-apply-btn");
      if (btn) {
        btn.classList.toggle("btn-primary", isAct);
        btn.textContent = isAct ? "✓ 当前配速" : "套用此动线";
      }
    });
    patchScoreProjection();
  }

  function renderTierBarHtml(emp) {
    if (!emp || !emp.total26) return "";
    const n = Math.max(1, emp.total26);
    const w80 = ((emp.t80 / n) * 100).toFixed(1);
    const w60 = ((emp.t60 / n) * 100).toFixed(1);
    const w40 = ((emp.t40 / n) * 100).toFixed(1);
    const w0  = ((emp.t0  / n) * 100).toFixed(1);
    return `<div class="tier-bar-mini" title="2026实考难度分布：≥80%送分${emp.t80}题 / 60-79%稳拿${emp.t60}题 / 40-59%拉分${emp.t40}题 / <40%深坑${emp.t0}题">
      <div class="tier-seg-80" style="width:${w80}%"></div>
      <div class="tier-seg-60" style="width:${w60}%"></div>
      <div class="tier-seg-40" style="width:${w40}%"></div>
      <div class="tier-seg-0"  style="width:${w0}%"></div>
    </div>
    <div class="tier-legend">送${emp.t80} · 稳${emp.t60} · 拉${emp.t40} · 坑${emp.t0} ｜ σ=${emp.sd26}% ｜ 均${emp.avgScore26}分</div>`;
  }

  function computeScoreProjection() {
    const meta = (PLATFORM.modMeta && PLATFORM.modMeta.length)
      ? PLATFORM.modMeta
      : DATA.modules.map((m, idx) => ({
          modId: m.id,
          name: m.name,
          range: m.anhuiRange.split("（")[0],
          count: [15, 15, 15, 25, 35, 20][idx],
          weight: 0.8,
          fullScore: [12, 12, 12, 20, 28, 16][idx],
          mins: [8, 6, 16, 21, 31, 26][idx],
          hud: m.avg2027,
          emp: {},
        }));
    let totalScore = 0;
    let totalCorrect = 0;
    let frontScore = 0;
    let backScore = 0;
    const rows = meta.map((m, idx) => {
      const pct = Number(state.targetAcc[m.modId] ?? 65);
      const exactCorrect = (m.count * pct) / 100;
      const pts = exactCorrect * m.weight;
      const mins = Math.max(1, Number(state.pace[m.modId] || m.mins || 10));
      const roi = pts / mins;
      const avgScore26 = Number(m.emp?.avgScore26 ?? (m.fullScore * 0.636));
      const deltaVsAvg = pts - avgScore26;
      totalScore += pts;
      totalCorrect += exactCorrect;
      if (idx < 3) frontScore += pts;
      else backScore += pts;
      return { ...m, targetPct: pct, estCorrect: exactCorrect, estScore: pts, paceMins: mins, roi, avgScore26, deltaVsAvg };
    });
    // Audit #11: uniform accuracy must yield equal bounds (no phantom +1.4 offset)
    const rawShift = (((backScore / 64) - (frontScore / 36)) * 2.4);
    const weightedShift = Math.max(-1.2, Math.min(2.0, rawShift));
    const weightedLow = Math.max(0, Math.min(100, totalScore + weightedShift));
    const weightedHigh = weightedLow;
    return { rows, totalScore, totalCorrect, frontScore, backScore, weightedLow, weightedHigh };
  }

  function renderScoreCompareSvg(rows) {
    if (!rows || !rows.length) return "";
    const w = 720, rowH = 30, padTop = 10, padL = 78, padR = 112, barMaxW = w - padL - padR;
    const h = padTop + rows.length * rowH + 6;
    const maxFull = Math.max(28, ...rows.map((r) => Number(r.fullScore || 0)));
    const items = rows.map((r, i) => {
      const y = padTop + i * rowH;
      const fullW = Math.round((r.fullScore / maxFull) * barMaxW);
      const targetW = Math.max(2, Math.min(fullW, Math.round((r.estScore / maxFull) * barMaxW)));
      const avgX = padL + Math.min(fullW, Math.round((r.avgScore26 / maxFull) * barMaxW));
      const delta = r.deltaVsAvg;
      const dStr = `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`;
      const dColor = delta > 0.15 ? "#059669" : delta < -0.15 ? "#DC2626" : "#64748B";
      return `<g>
        <text x="${padL - 10}" y="${y + 15}" font-size="11.5" font-weight="700" class="svg-axis-lbl" text-anchor="end">${escHtml(r.name)}</text>
        <rect x="${padL}" y="${y + 5}" width="${fullW}" height="12" rx="6" fill="var(--surface-muted)" stroke="var(--border)" stroke-width="0.8" />
        <rect x="${padL}" y="${y + 5}" width="${targetW}" height="12" rx="6" fill="var(--accent)" opacity="0.88" />
        <line x1="${avgX}" y1="${y + 1}" x2="${avgX}" y2="${y + 21}" stroke="#F59E0B" stroke-width="2.4" stroke-linecap="round" />
        <text x="${padL + barMaxW + 10}" y="${y + 15}" font-size="11.2" font-weight="700" class="svg-val-lbl">${r.estScore.toFixed(1)}/${r.fullScore}</text>
        <text x="${w - 8}" y="${y + 15}" font-size="11" font-weight="700" fill="${dColor}" text-anchor="end">${dStr}</text>
      </g>`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" class="score-compare-svg" role="img" aria-label="各模块目标得分与2026实考均值对比">${items}</svg>`;
  }

  function formatDeltaInfo(delta) {
    if (delta > 0.15) return { cls: "is-pos", text: `+${delta.toFixed(1)} vs 均` };
    if (delta < -0.15) return { cls: "is-neg", text: `${delta.toFixed(1)} vs 均` };
    return { cls: "is-flat", text: `持平均值` };
  }

  function getExamPhaseLabel(daysLeft) {
    if (daysLeft <= 21) return "冲刺背时政期";
    if (daysLeft <= 56) return "强化避坑期";
    return "基础精读期";
  }

  function buildRoiDiagnosisHtml(rows) {
    if (!rows || !rows.length) return "";
    // Rank by realistic practical gain per minute (常识/数量 marginal difficulty discounted sharply)
    const diffWeight = { ziliao: 1.4, panduan: 1.2, yanyu: 1.15, zhengzhi: 1.0, shuliang: 0.45, changshi: 0.12 };
    const ranked = rows
      .filter((r) => r.targetPct < 96)
      .map((r) => {
        const roomScore = Math.max(0, r.fullScore - r.estScore);
        const effScore = (roomScore * (diffWeight[r.modId] || 0.7)) / Math.max(8, r.paceMins);
        return { ...r, roomScore, effScore };
      })
      .sort((a, b) => b.effScore - a.effScore)
      .slice(0, 2);
    if (!ranked.length) return "";
    return `
      <div class="roi-diag-strip" id="roiDiagStrip">
        <span class="roi-diag-lbl">优先抢分建议</span>
        <span class="roi-diag-items">
          ${ranked.map((r, i) => `${i > 0 ? `<span class="roi-diag-sep">·</span>` : ""}<button type="button" class="roi-diag-link" onclick="KG.setView('pitfalls',{pitMod:'${r.modId}'})">${escHtml(r.name)}（可挖 ${r.roomScore.toFixed(1)} 分）→</button>`).join("")}
          <span class="roi-diag-sep" style="margin-left:6px;font-size:11.5px;color:var(--text-muted);">（常识属固定快答，提分主阵地仍在言语/判断/资料）</span>
        </span>
      </div>`;
  }

  function patchScoreProjection() {
    const { rows, totalScore, totalCorrect, frontScore, backScore, weightedLow, weightedHigh } = computeScoreProjection();
    document.querySelectorAll("#scorePresetBar button[data-preset]").forEach((b) => {
      b.classList.toggle("btn-primary", b.dataset.preset === state.targetPreset);
    });
    rows.forEach((r) => {
      const sl = document.getElementById(`accSlider-${r.modId}`);
      if (sl && Number(sl.value) !== r.targetPct) sl.value = r.targetPct;
      const ptEl = document.getElementById(`accPct-${r.modId}`);
      if (ptEl) ptEl.textContent = `${r.targetPct}%`;
      const crEl = document.getElementById(`estCorrect-${r.modId}`);
      if (crEl) crEl.textContent = `${r.estCorrect.toFixed(1)} / ${r.count} 题`;
      const scEl = document.getElementById(`estScore-${r.modId}`);
      if (scEl) scEl.textContent = `${r.estScore.toFixed(1)} 分`;
      const dtEl = document.getElementById(`estDelta-${r.modId}`);
      if (dtEl) {
        const di = formatDeltaInfo(r.deltaVsAvg);
        dtEl.className = `score-delta ${di.cls}`;
        dtEl.textContent = di.text;
      }
      const roiEl = document.getElementById(`estRoi-${r.modId}`);
      if (roiEl) {
        roiEl.textContent = `${r.roi.toFixed(2)} 分/分`;
        roiEl.className = `roi-pill ${r.roi >= 0.85 ? "is-high" : r.roi < 0.55 ? "is-low" : ""}`;
      }
      const pmEl = document.getElementById(`paceCellMins-${r.modId}`);
      if (pmEl) pmEl.textContent = `${r.paceMins} 分钟`;
    });
    const cmpSlot = document.getElementById("scoreCompareSlot");
    if (cmpSlot) cmpSlot.innerHTML = renderScoreCompareSvg(rows);
    const totEl = document.getElementById("scoreTotalVal");
    if (totEl) totEl.textContent = `${totalScore.toFixed(1)} 分`;
    const totSub = document.getElementById("scoreTotalSub");
    if (totSub) totSub.textContent = `等权估算：答对 ${totalCorrect.toFixed(1)} / 125 题（满分 100 分）`;
    const wSub = document.getElementById("scoreWeightedSub");
    if (wSub) wSub.textContent = weightedLow === totalScore
      ? `模块均衡 · 加权敏感值：${weightedLow.toFixed(1)} 分（官方不公布单题权重）`
      : `难度倾斜参考：${Math.min(totalScore, weightedLow).toFixed(1)}–${Math.max(totalScore, weightedLow).toFixed(1)} 分（官方不公布单题权重）`;
    const frEl = document.getElementById("scoreFrontVal");
    if (frEl) frEl.textContent = `${frontScore.toFixed(1)} / 36.0 分`;
    const bkEl = document.getElementById("scoreBackVal");
    if (bkEl) bkEl.textContent = `${backScore.toFixed(1)} / 64.0 分`;
    const diagSlot = document.getElementById("roiDiagSlot");
    if (diagSlot) diagSlot.innerHTML = buildRoiDiagnosisHtml(rows);
  }

  function buildSitModulePaneHtml(modId) {
    if (modId === "overview") {
      return LEGACY.overviewHtml || `<div class="sec-card">暂无全卷考情总览数据。</div>`;
    }
    const mod = getMod(modId);
    const lm = getLegacyMod(modId);
    const meta = (PLATFORM.modMeta || []).find((x) => x.modId === modId);
    const hol = (PLATFORM.holisticMeta && PLATFORM.holisticMeta[modId]) || null;
    const polTrend = (modId === "zhengzhi" && PLATFORM.corpus7yr && PLATFORM.corpus7yr.politicalTrend) || [];
    const maxPol = polTrend.length ? Math.max(1, ...polTrend.map((t) => Number(t.y2025 || 0) + Number(t.y2026 || 0) + Number(t.y2027 || 0))) : 1;
    const polTrendHtml = polTrend.length ? `
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <h2 style="margin:0;font-size:16.5px;">2025 → 2027 政治理论六大热点演进实证表</h2>
          <span class="pill pill-accent">全国联考/新卷趋势</span>
        </div>
        <div class="glass-table-wrap">
          <table class="glass-table">
            <thead>
              <tr><th>核心热点专题</th><th>2025 题量</th><th>2026 题量</th><th>2027 新卷</th><th>三年热度分布</th></tr>
            </thead>
            <tbody>
              ${polTrend.map((t) => {
                const total = Number(t.y2025 || 0) + Number(t.y2026 || 0) + Number(t.y2027 || 0);
                const wPct = Math.max(4, Math.round((total / maxPol) * 100));
                return `
                  <tr>
                    <td><strong>${escHtml(t.topic)}</strong></td>
                    <td>${t.y2025}</td>
                    <td><strong style="color:var(--accent-text);">${t.y2026}</strong></td>
                    <td><strong>${t.y2027}</strong></td>
                    <td style="min-width:160px;">
                      <div class="pol-trend-bar"><div class="pol-trend-fill" style="width:${wPct}%"></div></div>
                      <span style="font-size:11px;color:var(--text-muted);">合计 ${total} 题</span>
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>` : "";
    return `
      ${hol ? `
        <div class="card" style="margin-bottom:16px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
            <h2 style="margin:0;font-size:17px;">${mod.name} · 7 年全网实证总纲与三阶学习路径</h2>
            <span class="pill pill-accent">HOLISTIC 实证模型</span>
          </div>
          <p class="view-sub" style="margin:0 0 12px;color:var(--text-secondary);line-height:1.7;">${escHtml(hol.mindset)}</p>
          ${hol.svg || ""}
        </div>` : ""}
      ${polTrendHtml}
      <div class="card" style="margin-bottom:16px;background:var(--surface);">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2 style="margin:0;font-size:18px;">${mod.name} · 7 年安徽实考风向${meta ? `（满分 ${meta.fullScore} 分）` : ""}</h2>
            <p class="view-sub">${mod.anhuiRange} ｜ 建议配速：<strong>${mod.targetTime}</strong> ｜ 2027 实测：<strong>${mod.avg2027}</strong></p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" onclick="KG.setView('lectures',{modId:'${mod.id}',lens:'read',subject:'xingce'})">去读本模块讲义 →</button>
            <button class="btn btn-sm" onclick="KG.setView('pitfalls',{pitMod:'${mod.id}'})">看本模块避坑</button>
          </div>
        </div>
        ${mod.killers.length ? `
          <div class="grid-auto" style="margin-top:12px;">
            ${mod.killers.map((k) => `
              <div class="pit-card">
                <div class="pit-card-top">
                  <span style="font-weight:800;font-size:13.2px;color:var(--accent-text);">${k.q}</span>
                  <span class="pit-pill pit-v1">${escHtml(k.acc)}${k.tag ? ` · ${escHtml(k.tag)}` : ""}</span>
                </div>
                <div class="pit-card-title">${k.title}</div>
                <div class="pit-card-desc">${k.tip}</div>
              </div>`).join("")}
          </div>` : ""}
      </div>
      ${lm.examHtml || ""}`;
  }

  function renderSituation() {
    if (state.subject === "shenlun") return renderShenlunSituation();

    const corpus = PLATFORM.corpus7yr || {};
    const summary = corpus.summary || {};
    const { sum, ok, advice } = getPaceSummary();
    const p = state.pace;
    const daysLeft = Math.max(0, Math.ceil((new Date(state.examDate).getTime() - Date.now()) / 86400000));
    const { rows, totalScore, totalCorrect, frontScore, backScore, weightedLow, weightedHigh } = computeScoreProjection();

    return `<div class="page-pad panel-enter" id="situationShell">
      <div class="view-header">
        <div>
          <h1 class="view-title">安徽省考 100 分分值构成 · 整体得分测算 &amp; 7 年全卷考情</h1>
          <p class="view-sub">基于 2021–2026 安徽 690 道真题实测正答率与 25,553 题联考/国考语料，量化“各模块值几分、每分钟拿几分、整体能考几分”。</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <label style="font-size:12.5px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
            目标考期：<input type="date" value="${escHtml(state.examDate)}" onchange="KG.setExamDate(this.value)" style="padding:4px 8px;border-radius:7px;border:1px solid var(--border-strong);background:var(--surface-elevated);color:var(--text);" />
          </label>
          <span class="pill pill-accent" id="examCountdownPill">距开考 ${daysLeft} 天 · ${getExamPhaseLabel(daysLeft)}</span>
          <button class="btn btn-sm" onclick="window.print()">打印考情</button>
        </div>
      </div>

      <!-- 1. 各模块考多少分 & 整体能考多少分 -->
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2 style="margin:0;font-size:17.5px;">各模块分值构成（125 题 × 0.80 分 = 100 分）与边际得分效率（ROI）</h2>
            <p class="view-sub">切换三档备考目标或微调正确率/配速，实时测算等权总分、难度加权参考区间与每分钟产出分值。</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;" id="scorePresetBar">
            <button class="btn btn-sm ${state.targetPreset === "avg26" ? "btn-primary" : ""}" data-preset="avg26" onclick="KG.applyScorePreset('avg26')">2026实考均值 (63.6分)</button>
            <button class="btn btn-sm ${state.targetPreset === "safe" ? "btn-primary" : ""}" data-preset="safe" onclick="KG.applyScorePreset('safe')">保底进面 (70.3分)</button>
            <button class="btn btn-sm ${state.targetPreset === "main" ? "btn-primary" : ""}" data-preset="main" onclick="KG.applyScorePreset('main')">主力稳胜 (75.2分)</button>
            <button class="btn btn-sm ${state.targetPreset === "elite" ? "btn-primary" : ""}" data-preset="elite" onclick="KG.applyScorePreset('elite')">高分夺魁 (80.1分)</button>
          </div>
        </div>

        <div class="score-summary-strip">
          <div class="score-stat-box is-highlight">
            <div class="score-stat-lbl">按当前目标 · 整体预计能考</div>
            <div class="score-stat-val" id="scoreTotalVal">${totalScore.toFixed(1)} 分</div>
            <div class="score-stat-sub" id="scoreTotalSub">等权估算：答对 ${totalCorrect.toFixed(1)} / 125 题（满分 100 分）</div>
            <div class="score-stat-sub" id="scoreWeightedSub" style="color:var(--accent-text);font-weight:600;">${weightedLow === totalScore ? `模块均衡 · 加权敏感值：${weightedLow.toFixed(1)} 分` : `难度倾斜参考：${Math.min(totalScore, weightedLow).toFixed(1)}–${Math.max(totalScore, weightedLow).toFixed(1)} 分`}（官方不公布单题权重）</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">后 80 题富矿区（言语+判断+资料）</div>
            <div class="score-stat-val" id="scoreBackVal" style="color:var(--accent-text);">${backScore.toFixed(1)} / 64.0 分</div>
            <div class="score-stat-sub">占整卷 64% 分值 · 稳住就能 75+</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">前 45 题险峰区（政治+常识+数量）</div>
            <div class="score-stat-val" id="scoreFrontVal">${frontScore.toFixed(1)} / 36.0 分</div>
            <div class="score-stat-sub">30 分钟内快收基础分，严禁恋战</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">2025/2026 全站实考均值</div>
            <div class="score-stat-val">63.6 分</div>
            <div class="score-stat-sub">连续两年锁定 63.6%（约 79.5 题）</div>
          </div>
        </div>
        <div id="roiDiagSlot">${buildRoiDiagnosisHtml(rows)}</div>

        <div class="glass-table-wrap">
          <table class="glass-table">
            <thead>
              <tr>
                <th>模块与题号</th>
                <th>题量与满分占比</th>
                <th>2026 难度分布条 / 标准差 σ</th>
                <th>我的目标正确率</th>
                <th>预计答对 / 预计拿分</th>
                <th>动态 ROI（分/分钟）</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => {
                const hudParts = String(r.hud || "").split("|").map((s) => s.trim());
                const roiCls = r.roi >= 0.85 ? "is-high" : r.roi < 0.55 ? "is-low" : "";
                const modObj = getMod(r.modId);
                const chapTot = (modObj.chapters || []).length;
                const chapDone = (modObj.chapters || []).filter((_, ci) => !!(state.chapRead && state.chapRead[`${r.modId}_${ci}`])).length;
                const pitDone = (modObj.pitfalls || []).filter((pf) => getPitMastery(pf.uid) === 2).length;
                const pitTot = (modObj.pitfalls || []).length;
                return `
                  <tr>
                    <td>
                      <div style="white-space:nowrap;"><strong>${escHtml(r.name)}</strong> <span class="pill" style="margin-left:4px;">${escHtml(r.range)}</span></div>
                      <button type="button" class="mod-mastery-mini" onclick="KG.setView('lectures',{subject:'xingce',modId:'${r.modId}',lens:'read',chapterIdx:0})">已读 ${chapDone}/${chapTot} 章 · 避坑 ${pitDone}/${pitTot} →</button>
                    </td>
                    <td><strong>${r.count} 题</strong> · <span style="white-space:nowrap;">满分 <strong style="color:var(--accent-text);">${r.fullScore.toFixed(1)} 分</strong></span></td>
                    <td style="font-size:12.2px;min-width:190px;">
                      <strong>${escHtml(hudParts[0] || "")}</strong>
                      ${renderTierBarHtml(r.emp)}
                    </td>
                    <td>
                      <input type="range" class="score-target-range" id="accSlider-${r.modId}" min="35" max="98" value="${r.targetPct}" oninput="KG.setTargetAcc('${r.modId}', this.value)" />
                      <strong id="accPct-${r.modId}" style="margin-left:6px;font-family:var(--font-mono);">${r.targetPct}%</strong>
                    </td>
                    <td>
                      <span id="estCorrect-${r.modId}" style="color:var(--text-muted);font-size:12.2px;white-space:nowrap;">${r.estCorrect.toFixed(1)} / ${r.count} 题</span><br/>
                      <strong id="estScore-${r.modId}" style="color:var(--accent-text);font-size:14.2px;white-space:nowrap;">${r.estScore.toFixed(1)} 分</strong><br/>
                      <span id="estDelta-${r.modId}" class="score-delta ${formatDeltaInfo(r.deltaVsAvg).cls}" style="margin-left:0;margin-top:2px;">${formatDeltaInfo(r.deltaVsAvg).text}</span>
                    </td>
                    <td>
                      <span class="roi-pill ${roiCls}" id="estRoi-${r.modId}">${r.roi.toFixed(2)} 分/分</span><br/>
                      <span id="paceCellMins-${r.modId}" style="font-size:11.6px;color:var(--text-muted);">${r.paceMins} 分钟</span>
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>

        <div class="score-compare-wrap">
          <div class="score-compare-head">
            <strong>目标分 vs 2026 实考均值对照图（直观识别提分主阵地）</strong>
            <span class="score-compare-legend">
              <span><i style="width:12px;height:7px;border-radius:4px;background:var(--accent);"></i>我的目标分</span>
              <span><i style="width:3px;height:11px;border-radius:2px;background:#F59E0B;"></i>2026 实考均值</span>
              <span><i style="width:12px;height:7px;border-radius:4px;background:var(--surface-muted);border:1px solid var(--border);"></i>满分上限</span>
            </span>
          </div>
          <div id="scoreCompareSlot">${renderScoreCompareSvg(rows)}</div>
        </div>

        <div class="provenance-box">
          <strong>统计口径与数据边界声明：</strong>① 全卷分值按安徽省考通行 <strong>125 题 × 0.80 分 = 100 分</strong>等权估算；② 因官方不公布各模块真实单题权重（业内普遍认为资料/判断/言语略高于常识），上表同时提供<strong>难度加权敏感区间</strong>供理性参考；③ <strong>σ（标准差）</strong>反映 2026 年该模块单题正答率离散程度（资料 σ=13.0% 最稳健，言语/判断 σ&gt;18% 呈两极分化）；④ 样本底座为 2021–2026 安徽省考 <strong>690</strong> 题全量实测正答率及 2020–2027 联考/国考 <strong>${(summary.total_parsed_qs || 25553).toLocaleString()}</strong> 题（${summary.total_papers || 233} 卷）。
        </div>
      </div>

      <!-- 2. 三大科学做题动线对比 -->
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <h2 style="margin:0;font-size:16.5px;">安徽省考 125 题 · 三大科学做题动线对比<span style="white-space:nowrap;">（09:00–11:00）</span></h2>
            <p class="view-sub">高分选手与普通考生的核心差异在于“先吃高 ROI 稳分区，严守低 ROI 止损线”。</p>
          </div>
          <span class="pill pill-accent">推荐 120 分钟含 4 分钟涂卡</span>
        </div>
        <div class="route-grid">
          ${["routeB", "routeA", "routeC"].map((rk) => {
            const rt = ROUTE_PRESETS[rk];
            const isApplied = getActiveRouteKey() === rk;
            return `
              <div class="route-card ${rk === "routeB" ? "is-rec" : ""} ${isApplied ? "is-applied" : ""}" data-route-key="${rk}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:14.2px;color:${rk === "routeB" ? "var(--accent-text)" : "var(--text)"};">${escHtml(rt.label)}</strong>
                  <span class="pill ${rk === "routeB" ? "pill-accent" : ""}">${escHtml(rt.badge)}</span>
                </div>
                <div class="route-timeline">${escHtml(rt.timeline)}</div>
                <div style="font-size:12.6px;color:var(--text-secondary);">${escHtml(rt.desc)}</div>
                <div class="route-card-foot">
                  <span style="font-size:11.6px;color:var(--text-muted);">合计 116m 作答 + 4m 涂卡</span>
                  <button type="button" class="btn btn-sm route-apply-btn ${isApplied ? "btn-primary" : ""}" onclick="KG.applyRoutePreset('${rk}')">${isApplied ? "✓ 当前配速" : "套用此动线"}</button>
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>

      <div class="grid-2-fluid" style="margin-bottom:18px;">
        <div class="card bar-chart-svg">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
            <h2 style="margin:0;font-size:16.5px;">2020–2027 实证考情样本底座 (${(summary.total_parsed_qs || 25553).toLocaleString()} 题 / ${summary.total_papers || 233} 卷)</h2>
            <span class="pill">六大模块 7 年沉淀</span>
          </div>
          ${render7YrBarChartSvg(summary.by_year || [])}
          ${Array.isArray(corpus.annualOverview) && corpus.annualOverview.length ? `
            <div class="annual-strip">
              ${corpus.annualOverview.map((a) => `
                <div class="annual-chip ${Number(a.yr) >= 2025 ? "is-new" : ""}">
                  <strong>${escHtml(a.yr)}</strong>
                  <span>${a.count}题</span>
                  <span class="annual-mean">${a.mean}%</span>
                </div>`).join("")}
            </div>` : ""}
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <h2 style="margin:0;font-size:16.5px;">120 分钟实战配速沙盘（联动上方 ROI）</h2>
            <div style="display:flex;gap:6px;align-items:center;">
              <span id="paceTotalPill" class="pill ${ok ? "pill-accent" : ""}" style="${ok ? "" : "color:#B91C1C;border-color:#FECACA;background:#FEF2F2;"}">总耗时 ${sum} / 120 分钟（含4m涂卡）</span>
              <button class="btn btn-sm" onclick="KG.resetPace()">黄金默认</button>
            </div>
          </div>
          ${DATA.modules.map((m) => `
            <div class="slider-row">
              <strong style="font-size:13.2px;color:var(--text);">${m.name}</strong>
              <input type="range" id="paceSlider-${m.id}" min="5" max="45" value="${p[m.id]}" oninput="KG.updatePace('${m.id}', this.value)" />
              <span id="paceVal-${m.id}" style="font-family:var(--font-mono);font-weight:700;text-align:right;">${p[m.id]} 分</span>
            </div>`).join("")}
          <p class="view-sub" id="paceAdvice" style="margin-top:10px;">${advice}</p>
        </div>
      </div>

      <!-- 3. 全卷全景考情 (原 kaoqing.html) + 6 大模块深度剖面切换 -->
      <div class="sit-mod-bar" id="sitModBar">
        <button class="btn btn-sm ${state.sitModId === "overview" ? "btn-primary" : ""}" data-sit-mod="overview" onclick="KG.setSitMod('overview')">全卷 125 题全景考情</button>
        ${DATA.modules.map((m) => `
          <button class="btn btn-sm ${state.sitModId === m.id ? "btn-primary" : ""}" data-sit-mod="${m.id}" onclick="KG.setSitMod('${m.id}')">${m.name} · 7年考情</button>
        `).join("")}
      </div>

      <div id="sitModulePane" class="panel-enter">
        ${buildSitModulePaneHtml(state.sitModId)}
      </div>
    </div>`;
  }

  /* ====== SHENLUN SITUATION DASHBOARD (V14.5: Full Parity with Xingce) ====== */
  const SL_SCORE_PRESETS = {
    safe: { key: "safe", label: "保底进面 (70分)", pcts: { single: 74, analysis: 66, policy: 70, gongwen: 70, essay: 68 } },
    main: { key: "main", label: "主力稳胜 (75分)", pcts: { single: 79, analysis: 71, policy: 75, gongwen: 75, essay: 73 } },
    elite: { key: "elite", label: "高分夺魁 (80分)", pcts: { single: 84, analysis: 76, policy: 80, gongwen: 80, essay: 78 } },
  };
  const SL_ROUTE_PRESETS = {
    "A类": {
      key: "A类", label: "A类 · 省市级综合管理岗", badge: "大作文 100% 必考",
      roleDesc: "省市级综合管理岗（大作文 100% 必考，议论文 + 概括 + 公文三足鼎立）",
      timeline: "读材30m → Q1(18m) → Q2(22m) → Q3公文(25m) → Q4作文(50m) → 检查5m",
      desc: "省市级综合管理岗，大作文成篇权重高，必须死守 50 分钟完成立意与“五段三分”成篇时间。",
      pace: { read: 30, q1: 18, q2: 22, q3: 25, q4: 50, check: 5 },
    },
    "B类": {
      key: "B类", label: "B类 · 县乡机关岗", badge: "公文权重反超",
      roleDesc: "县乡级机关（不含行政执法类）：公文/应用文分值权重反超，近年多以长篇应用文替代大作文",
      timeline: "读材28m → Q1(18m) → Q2(24m) → Q3公文(30m) → Q4(45m) → 检查5m",
      desc: "县乡级机关（不含行政执法类），公文/应用文权重反超大作文，给 Q3 应用文留足格式与逻辑打磨时间。",
      pace: { read: 28, q1: 18, q2: 24, q3: 30, q4: 45, check: 5 },
    },
    "C类": {
      key: "C类", label: "C类 · 行政执法岗", badge: "实务应用文为主",
      roleDesc: "行政执法类：聚焦基层概括、群众工作对策与基层实务应用文，大作文频次低",
      timeline: "读材26m → Q1(18m) → Q2(26m) → Q3公文(32m) → Q4长应用文/作文(43m) → 检查5m",
      desc: "行政执法类，聚焦基层概括、群众工作对策与实务应用文，按概括 + 对策 + 公文的实务结构准备。",
      pace: { read: 26, q1: 18, q2: 26, q3: 32, q4: 43, check: 5 },
    },
  };
  // 真实满分：Q1 概括 15、Q2 综合分析/对策 20、Q3 公文 25、Q4 大作文 40（合计 100）。
  const SL_TYPE_META = [
    { key: "single", field: "avgSingle", name: "单一概括", color: "#3B82F6", fullMark: 15, tip: "采分点密度最高，先读懂“做法/变化/成效”词干", actionLabel: "规范词速查 →", slTab: "dict" },
    { key: "analysis", field: "avgAnalysis", name: "综合分析", color: "#8B5CF6", fullMark: 20, tip: "黄金三段论：释义本质 → 多维拆解 → 结论落实", actionLabel: "审题精讲 →", slTab: "exam" },
    { key: "policy", field: "avgPolicy", name: "提出对策", color: "#10B981", fullMark: 20, tip: "25–26 年 Q2 全线锁定“问题 + 建议”一题两问", actionLabel: "书面化改写 →", slTab: "tips" },
    { key: "gongwen", field: "avgGongwen", name: "公文 / 应用文", color: "#F59E0B", fullMark: 25, tip: "独立拆全 62 类文种与小分支，守住格式四要素不丢白分", actionLabel: "公文范文 (62) →", slTab: "blueprints" },
    { key: "essay", field: "avgEssay", name: "压轴大作文", color: "#EF4444", fullMark: 40, tip: "A 类 100% 必考，杜绝套话模板，融入本土案例", actionLabel: "金句与安徽案例 →", slTab: "sucai" },
  ];
  const SL_PACE_LABELS = [
    { key: "read", label: "通读与标注材料", min: 15, max: 45 },
    { key: "q1", label: "Q1 概括 / 词句理解", min: 10, max: 35 },
    { key: "q2", label: "Q2 对策 / 综合分析", min: 10, max: 40 },
    { key: "q3", label: "Q3 公文 / 应用文", min: 15, max: 45 },
    { key: "q4", label: "Q4 大作文 / 长应用文", min: 25, max: 65 },
    { key: "check", label: "检查字数与错别字", min: 0, max: 15 },
  ];
  const SL_2027_WARNINGS = [
    { title: "① 长篇应用文分流/替代大作文", desc: "安徽 B 卷（2022–2023）与 C 卷多次以 30–35 分案例介绍/参评材料/宣传报道替代议论文；近年仍稳守 25 分重磅公文，切忌只练大作文而冷落公文实务。" },
    { title: "② 基层实务“一题两问”高频出现", desc: "站内 6 套 2025–2026 安徽主卷中 5 套 Q2 考“梳理问题 + 提出建议”（菜市场调研、农用地膜、停车场、乡村新职业、外来入侵物种）；2025 A 卷 Q2 为词句解释例外，备考不可死押单一题型。" },
    { title: "③ 政策书面化与限定视角转化", desc: "高分愈发依赖规范政务表达（做法成效配比、新变化状态词、法治营商限定视角），照搬群众大白话与材料流水账会被系统压档。" },
    { title: "④ 反套话 · 反模板 · 本土化加分", desc: "阅卷显著加大对万能排比开头与空洞口号的压分力度，能自然融入安徽 D 县产业转型、六尺巷、小岗村、皖南古村落等治理逻辑的答卷更具优势。" },
  ];

  function computeShenlunProjection() {
    let abcStats = [];
    if (KG_CONTENT_LOADER && typeof KG_CONTENT_LOADER.getSlAbcView === "function") {
      try {
        const view = KG_CONTENT_LOADER.getSlAbcView();
        if (view && Array.isArray(view.abcStats)) abcStats = view.abcStats;
      } catch (_) {}
    }
    if (!abcStats.length) abcStats = (PLATFORM.shenlun || {}).abcStats || [];
    const active = abcStats.find((r) => r.pt === state.slSitPt) || abcStats[0] || {
      pt: "A类", paperCount: 16, avgSingle: 28.3, avgAnalysis: 5.2, avgPolicy: 1.3, avgGongwen: 23.9, avgEssay: 41.6, essayRate: 100, gongwenRate: 88,
      roleDesc: "省市级综合管理岗（大作文 100% 必考，议论文 + 概括 + 公文三足鼎立）",
    };
    let totalScore = 0, totalFull = 0, smallScore = 0, smallFull = 0;
    const rows = SL_TYPE_META.map((m) => {
      const meanAvg = Number(active[m.field] || 0); // 历史实证均值，仅作参考，不再作满分分母
      const pct = Math.max(40, Math.min(92, Number((state.slSitPcts && state.slSitPcts[m.key]) ?? 70)));
      const fullMark = Number(m.fullMark || 20);
      const est = fullMark * pct / 100;
      totalScore += est; totalFull += fullMark;
      if (m.key !== "essay") { smallScore += est; smallFull += fullMark; }
      return { ...m, meanAvg, pct, estScore: est, fullMark };
    });
    return { active, rows, totalScore, totalFull, smallScore, smallFull };
  }

  function renderShenlunAbcCompareSvg(abcStats) {
    if (!abcStats || !abcStats.length) return "";
    const w = 740, rowH = 38, padTop = 10, padL = 74, padR = 64, barMaxW = w - padL - padR;
    const h = padTop + abcStats.length * rowH + 34;
    const bars = abcStats.map((r, i) => {
      const y = padTop + i * rowH;
      const sum = SL_TYPE_META.reduce((a, m) => a + Number(r[m.field] || 0), 0) || 100;
      let cx = padL;
      const segs = SL_TYPE_META.map((m) => {
        const val = Number(r[m.field] || 0);
        const sw = (val / sum) * barMaxW;
        const x = cx;
        cx += sw;
        const lbl = sw >= 42 ? `<text x="${x + sw / 2}" y="${y + 18}" font-size="10.8" font-weight="700" fill="#FFFFFF" text-anchor="middle">${val.toFixed(1)}</text>` : "";
        return `<g><rect x="${x}" y="${y + 3}" width="${Math.max(1, sw - 1.5)}" height="22" rx="4" fill="${m.color}" opacity="0.9"><title>${escHtml(r.pt)} · ${escHtml(m.name)}：均值 ${val.toFixed(1)} 分</title></rect>${lbl}</g>`;
      }).join("");
      return `<g>
        <text x="${padL - 10}" y="${y + 18}" font-size="12.2" font-weight="800" class="svg-axis-lbl" text-anchor="end">${escHtml(r.pt)}</text>
        ${segs}
        <text x="${padL + barMaxW + 8}" y="${y + 18}" font-size="11" font-weight="700" class="svg-val-lbl">${r.paperCount} 卷</text>
      </g>`;
    }).join("");
    const legendY = padTop + abcStats.length * rowH + 16;
    let lx = padL;
    const legend = SL_TYPE_META.map((m) => {
      const segW = m.name.length > 4 ? 124 : 96;
      const curX = lx;
      lx += segW;
      return `<g><rect x="${curX}" y="${legendY - 9}" width="11" height="11" rx="3" fill="${m.color}"/><text x="${curX + 16}" y="${legendY}" font-size="11.2" font-weight="600" class="svg-axis-lbl">${escHtml(m.name)}</text></g>`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" class="sl-abc-svg" role="img" aria-label="安徽申论 A B C 三卷 100 分题型结构均值对比">${bars}${legend}</svg>`;
  }

  function renderShenlunYrSvg(papers) {
    const counts = {};
    (papers || []).forEach((p) => { const y = String(p.yr || ""); if (y) counts[y] = (counts[y] || 0) + 1; });
    const yrs = Object.keys(counts).sort();
    if (!yrs.length) return "";
    const maxV = Math.max(1, ...yrs.map((y) => counts[y]));
    const w = 440, h = 152, padB = 26, padT = 22, barGap = 24;
    const usableW = w - 40;
    const barW = Math.min(54, Math.floor((usableW - barGap * (yrs.length - 1)) / yrs.length));
    const startX = Math.round((w - (barW * yrs.length + barGap * (yrs.length - 1))) / 2);
    const bars = yrs.map((y, idx) => {
      const v = counts[y];
      const bh = Math.max(10, Math.round((v / maxV) * (h - padB - padT)));
      const x = startX + idx * (barW + barGap);
      const by = h - padB - bh;
      const isNew = Number(y) >= 2025;
      return `<g>
        <rect x="${x}" y="${by}" width="${barW}" height="${bh}" rx="6" fill="${isNew ? "#007AFF" : "var(--accent-soft-strong, #93C5FD)"}" />
        <text x="${x + barW / 2}" y="${by - 6}" font-size="11.5" font-weight="800" class="svg-val-lbl" text-anchor="middle">${v} 卷</text>
        <text x="${x + barW / 2}" y="${h - 8}" font-size="11.5" font-weight="700" class="svg-axis-lbl" text-anchor="middle">${escHtml(y)}</text>
      </g>`;
    }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:440px;height:auto;display:block;margin:4px auto 0;" role="img" aria-label="2022 至 2026 安徽申论精析真题卷数分布">${bars}</svg>`;
  }

  function getSlPaceSummary() {
    const p = state.slPace || defaultState.slPace;
    const sum = Object.values(p).reduce((a, b) => a + Number(b || 0), 0);
    const ok = sum === 150;
    let advice = "分配精准：刚好满 150 分钟，兼顾通读审题、公文格式与压轴成篇。";
    if (sum > 150) advice = `已超时 ${sum - 150} 分钟，考场写不完的风险高，建议优先压缩读材料或 Q1 耗时。`;
    else if (sum < 150) advice = `尚余 ${150 - sum} 分钟机动时间，建议拨给压轴 Q4 作文润色或 Q3 公文格式核查。`;
    return { sum, ok, advice };
  }

  function getActiveSlRouteKey() {
    const p = state.slPace || {};
    return Object.keys(SL_ROUTE_PRESETS).find((rk) => {
      const rp = SL_ROUTE_PRESETS[rk].pace;
      return Object.keys(rp).every((k) => Number(p[k]) === Number(rp[k]));
    }) || "";
  }

  function buildSlIndexRowsHtml(papers) {
    const f = state.slSitFilter || "all";
    const list = f === "all" ? papers : papers.filter((p) => p.pt === f);
    return list.map((p) => `
      <tr>
        <td><strong>${escHtml(String(p.yr || ""))}</strong></td>
        <td><span class="pill ${/^[ABC]类$/.test(p.pt) ? "pill-accent" : ""}">${escHtml(p.pt || "")}</span></td>
        <td style="font-weight:700;color:var(--text);">${escHtml(p.title || p.id)}</td>
        <td>${(p.themes || []).map((t) => `<span class="pill" style="margin:1px 3px 1px 0;">${escHtml(t)}</span>`).join("")}</td>
        <td style="font-size:12px;color:var(--text-secondary);line-height:1.55;">${(p.qs || []).map((q) => `Q${q.qno}(${q.score}分·${escHtml(q.kaodian || "真题")})`).join(" ｜ ")}</td>
        <td><button type="button" class="btn btn-sm" data-sl-pid="${escHtml(p.id)}" onclick="KG.jumpToSlPaper(this.dataset.slPid)">审题精讲 →</button></td>
      </tr>`).join("");
  }

  function patchShenlunProjection() {
    const { active, rows, totalScore, totalFull, smallScore, smallFull } = computeShenlunProjection();
    document.querySelectorAll("#slScorePresetBar button[data-sl-preset]").forEach((b) => {
      b.classList.toggle("btn-primary", b.dataset.slPreset === state.slSitPreset);
    });
    rows.forEach((r) => {
      const sl = document.getElementById(`slPctSlider-${r.key}`);
      if (sl && Number(sl.value) !== r.pct) sl.value = r.pct;
      const pctEl = document.getElementById(`slPctVal-${r.key}`);
      if (pctEl) pctEl.textContent = `${r.pct}%`;
      const estEl = document.getElementById(`slEstScore-${r.key}`);
      if (estEl) estEl.textContent = `${r.estScore.toFixed(1)} / ${r.fullMark} 分`;
      const delta = r.estScore - r.meanAvg * 0.62;
      const dEl = document.getElementById(`slEstDelta-${r.key}`);
      if (dEl) {
        const di = formatDeltaInfo(delta);
        dEl.className = `score-delta ${di.cls}`;
        dEl.textContent = di.text;
      }
    });
    const totEl = document.getElementById("slScoreTotalVal");
    if (totEl) totEl.textContent = `${totalScore.toFixed(1)} / ${totalFull} 分`;
    const smallEl = document.getElementById("slSmallScoreVal");
    if (smallEl) smallEl.textContent = `${smallScore.toFixed(1)} / ${smallFull} 分`;
    const gwRow = rows.find((r) => r.key === "gongwen");
    const gwEl = document.getElementById("slGwStatVal");
    if (gwEl && gwRow) gwEl.textContent = `${gwRow.estScore.toFixed(1)} / ${gwRow.fullMark} 分`;
    const esRow = rows.find((r) => r.key === "essay");
    const esEl = document.getElementById("slEssayStatVal");
    if (esEl && esRow) esEl.textContent = `${esRow.estScore.toFixed(1)} / ${esRow.fullMark} 分`;
  }

  function renderShenlunSituation() {
    const sl = PLATFORM.shenlun || {};
    const abcStats = sl.abcStats || [];
    const papers = sl.papers || [];
    const daysLeft = Math.max(0, Math.ceil((new Date(state.examDate).getTime() - Date.now()) / 86400000));
    const { active, rows, totalScore, totalFull, smallScore, smallFull } = computeShenlunProjection();
    const { sum, ok, advice } = getSlPaceSummary();
    const activeRouteKey = getActiveSlRouteKey();
    const gwRow = rows.find((r) => r.key === "gongwen") || { estScore: 0, fullMark: 25 };
    const esRow = rows.find((r) => r.key === "essay") || { estScore: 0, fullMark: 40 };

    const topTwo = [...rows].sort((a, b) => b.meanAvg - a.meanAvg).slice(0, 2);
    const recentSix = papers.filter((p) => /^202[56]-[ABC]类$/.test(p.id));
    const themeMap = {};
    papers.forEach((p) => (p.themes || []).forEach((t) => { themeMap[t] = (themeMap[t] || 0) + 1; }));
    const themeList = Object.entries(themeMap).sort((a, b) => b[1] - a[1]);
    const maxTheme = themeList.length ? themeList[0][1] : 1;
    const filterTabs = [
      { id: "all", label: `全部真题 (${papers.length})` },
      { id: "A类", label: `A类 (${papers.filter((p) => p.pt === "A类").length})` },
      { id: "B类", label: `B类 (${papers.filter((p) => p.pt === "B类").length})` },
      { id: "C类", label: `C类 (${papers.filter((p) => p.pt === "C类").length})` },
      { id: "选调生", label: `选调生 (${papers.filter((p) => p.pt === "选调生").length})` },
      { id: "乡镇卷", label: `乡镇卷 (${papers.filter((p) => p.pt === "乡镇卷").length})` },
    ];

    return `<div class="page-pad panel-enter" id="slSituationShell">
      <div class="view-header">
        <div>
          <h1 class="view-title">安徽省考《申论》100 分分值构成 · 三卷测算 &amp; 2022–2026 真题考情</h1>
          <p class="view-sub">基于 46 套安徽申论真题 A / B / C 实证均值与平台 ${papers.length} 卷完整精析真题，量化不同卷别“重哪题、值几分、150 分钟怎么分”。</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <label style="font-size:12.5px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
            目标考期：<input type="date" value="${escHtml(state.examDate)}" onchange="KG.setExamDate(this.value)" style="padding:4px 8px;border-radius:7px;border:1px solid var(--border-strong);background:var(--surface-elevated);color:var(--text);" />
          </label>
          <span class="pill pill-accent" id="examCountdownPill">距开考 ${daysLeft} 天 · ${getExamPhaseLabel(daysLeft)}</span>
          <button class="btn btn-sm" onclick="window.print()">打印考情</button>
        </div>
      </div>

      <!-- 1. A / B / C 三卷分值构成与目标得分测算 -->
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2 style="margin:0;font-size:17.5px;">A / B / C 三卷实证分值构成与目标得分测算（满分 100 分）</h2>
            <p class="view-sub">${escHtml(active.roleDesc || "切换卷别与目标得分档位，动态测算小题、公文与大作文目标得分。")}</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <div class="sl-sit-tracks" role="tablist" aria-label="切换申论卷别">
              ${abcStats.map((r) => `<button type="button" class="sl-track-btn ${active.pt === r.pt ? "active" : ""}" data-sl-pt="${escHtml(r.pt)}" onclick="KG.setSlSitPt(this.dataset.slPt)">${escHtml(r.pt)} (${r.paperCount}卷)</button>`).join("")}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;" id="slScorePresetBar">
              ${Object.values(SL_SCORE_PRESETS).map((pr) => `<button type="button" class="btn btn-sm ${state.slSitPreset === pr.key ? "btn-primary" : ""}" data-sl-preset="${pr.key}" onclick="KG.applySlScorePreset('${pr.key}')">${escHtml(pr.label)}</button>`).join("")}
            </div>
          </div>
        </div>

        <div class="score-summary-strip">
          <div class="score-stat-box is-highlight">
            <div class="score-stat-lbl">${escHtml(active.pt)} · 预计申论总分</div>
            <div class="score-stat-val" id="slScoreTotalVal">${totalScore.toFixed(1)} / ${totalFull} 分</div>
            <div class="score-stat-sub">按真实满分 100 分测算 · 样本 ${active.paperCount} 卷实证均值仅作参考</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">小题核心盘（概括 + 分析 + 对策）</div>
            <div class="score-stat-val" id="slSmallScoreVal" style="color:var(--accent-text);">${smallScore.toFixed(1)} / ${smallFull} 分</div>
            <div class="score-stat-sub">客观采分最稳 · 决定基本盘下限</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">公文 / 应用文目标（出现率 ${active.gongwenRate}%）</div>
            <div class="score-stat-val" id="slGwStatVal">${gwRow.estScore.toFixed(1)} / ${gwRow.fullMark} 分</div>
            <div class="score-stat-sub">独立拆全 62 类文种 · 格式四要素零白丢</div>
          </div>
          <div class="score-stat-box">
            <div class="score-stat-lbl">压轴大作文目标（出现率 ${active.essayRate}%）</div>
            <div class="score-stat-val" id="slEssayStatVal">${esRow.estScore.toFixed(1)} / ${esRow.fullMark} 分</div>
            <div class="score-stat-sub">${active.essayRate === 100 ? "本卷必考 · 五段三分死守一类下" : "部分年份以长篇应用文替代"}</div>
          </div>
        </div>

        <div class="roi-diag-strip">
          <span class="roi-diag-lbl">${escHtml(active.pt)} 优先抢分</span>
          <span class="roi-diag-items">
            ${topTwo.map((r, i) => `${i > 0 ? `<span class="roi-diag-sep">·</span>` : ""}<button type="button" class="roi-diag-link" onclick="KG.setSlTab('${r.slTab}');KG.setView('lectures',{subject:'shenlun'})">${escHtml(r.name)}（均值 ${r.meanAvg.toFixed(1)} 分）→</button>`).join("")}
          </span>
        </div>

        <div class="glass-table-wrap">
          <table class="glass-table">
            <thead>
              <tr>
                <th>题型板块</th>
                <th>${escHtml(active.pt)} 历史均值</th>
                <th>目标得分率（可拖滑块）</th>
                <th>预计拿分</th>
                <th>备考重心与直达入口</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => {
                const di = formatDeltaInfo(r.estScore - r.meanAvg * 0.62);
                return `
                  <tr>
                    <td><span style="display:inline-flex;align-items:center;gap:7px;white-space:nowrap;"><i style="width:9px;height:9px;border-radius:3px;background:${r.color};display:inline-block;"></i><strong>${escHtml(r.name)}</strong></span></td>
                    <td><strong style="color:var(--accent-text);">${r.meanAvg.toFixed(1)} 分</strong>${r.key === "gongwen" ? ` <span class="pill" style="margin-left:4px;">${active.gongwenRate}% 出现</span>` : r.key === "essay" ? ` <span class="pill" style="margin-left:4px;">${active.essayRate}% 出现</span>` : ""}</td>
                    <td style="white-space:nowrap;">
                      <input type="range" class="score-target-range" id="slPctSlider-${r.key}" min="40" max="92" value="${r.pct}" oninput="KG.setSlTargetPct('${r.key}', this.value)" />
                      <strong id="slPctVal-${r.key}" style="margin-left:6px;font-family:var(--font-mono);">${r.pct}%</strong>
                    </td>
                    <td style="white-space:nowrap;">
                      <strong id="slEstScore-${r.key}" style="color:var(--accent-text);font-size:14px;">${r.estScore.toFixed(1)} / ${r.fullMark} 分</strong><br/>
                      <span id="slEstDelta-${r.key}" class="score-delta ${di.cls}" style="margin-left:0;margin-top:2px;">${di.text}</span>
                    </td>
                    <td style="font-size:12.4px;color:var(--text-secondary);">
                      ${escHtml(r.tip)}
                      <button type="button" class="mod-mastery-mini" style="margin-left:6px;" onclick="KG.setSlTab('${r.slTab}');KG.setView('lectures',{subject:'shenlun'})">${escHtml(r.actionLabel)}</button>
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>

        <div class="score-compare-wrap">
          <div class="score-compare-head">
            <strong>A / B / C 三卷 100 分题型结构对比图（一眼看清卷别差异）</strong>
            <span class="pill">悬浮色块可查看均值分</span>
          </div>
          ${renderShenlunAbcCompareSvg(abcStats)}
        </div>

        <div class="provenance-box">
          <strong>统计口径与数据边界声明：</strong>① 样本底座为安徽省考 <strong>${PLATFORM.meta.shenlunTotalAnalyzed || 46} 套真题实证统计</strong>（A 类 16 卷 · B 类 16 卷 · C 类 7 卷共 39 卷主卷，外加定向选调生及乡镇专项等 7 卷补充样本）；② 预计得分按真实满分测算：概括 15 分、综合分析/对策 20 分、公文/应用文 25 分、大作文 40 分（合计 100 分），历史实证均值仅作参考、不作满分分母；③ 基准对比线（` + "`vs 均`" + `）按常规进面参考线 62% 测算，用于直观衡量各板块盈亏。
        </div>
      </div>

      <!-- 2. 150 分钟三卷专属做题动线对比 -->
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <h2 style="margin:0;font-size:16.5px;">安徽省考《申论》150 分钟 · 三卷专属做题动线对比<span style="white-space:nowrap;">（14:00–16:30）</span></h2>
            <p class="view-sub">绝不能用同一套时间分配通吃 A/B/C：公文与大作文的时长必须随卷别权重联动。</p>
          </div>
          <span class="pill pill-accent">建议保留 5 分钟检查字数与标题</span>
        </div>
        <div class="route-grid">
          ${["A类", "B类", "C类"].map((rk) => {
            const rt = SL_ROUTE_PRESETS[rk];
            const isApplied = activeRouteKey === rk;
            return `
              <div class="route-card ${rk === "B类" ? "is-rec" : ""} ${isApplied ? "is-applied" : ""}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:14.2px;color:${rk === "B类" ? "var(--accent-text)" : "var(--text)"};">${escHtml(rt.label)}</strong>
                  <span class="pill ${rk === "B类" ? "pill-accent" : ""}">${escHtml(rt.badge)}</span>
                </div>
                <div class="route-timeline">${escHtml(rt.timeline)}</div>
                <div style="font-size:12.6px;color:var(--text-secondary);">${escHtml(rt.desc)}</div>
                <div class="route-card-foot">
                  <span style="font-size:11.6px;color:var(--text-muted);">合计 150 分钟满编</span>
                  <button type="button" class="btn btn-sm route-apply-btn ${isApplied ? "btn-primary" : ""}" onclick="KG.applySlRoute('${rk}')">${isApplied ? "✓ 当前配速" : "套用此动线"}</button>
                </div>
              </div>`;
          }).join("")}
        </div>
      </div>

      <!-- 3. 真题年份/高频主题分布 + 150 分钟配速沙盘 -->
      <div class="grid-2-fluid" style="margin-bottom:16px;">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
            <h2 style="margin:0;font-size:16.5px;">精析真题年份与 8 大高频主题分布（${papers.length} 卷）</h2>
            <span class="pill">2022–2026 安徽真题</span>
          </div>
          ${renderShenlunYrSvg(papers)}
          <div class="sl-theme-list">
            ${themeList.map(([name, cnt]) => `
              <div class="sl-theme-row">
                <strong style="color:var(--text);">${escHtml(name)}</strong>
                <div class="sl-theme-track"><div class="sl-theme-fill" style="width:${Math.round((cnt / maxTheme) * 100)}%;"></div></div>
                <span style="font-family:var(--font-mono);color:var(--text-muted);text-align:right;">${cnt} 卷</span>
              </div>`).join("")}
          </div>
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <h2 style="margin:0;font-size:16.5px;">150 分钟实战配速沙盘</h2>
            <div style="display:flex;gap:6px;align-items:center;">
              <span id="slPaceTotalPill" class="pill ${ok ? "pill-accent" : ""}" style="${ok ? "" : "color:#B91C1C;border-color:#FECACA;background:#FEF2F2;"}">总耗时 ${sum} / 150 分钟</span>
              <button type="button" class="btn btn-sm" onclick="KG.resetSlPace()">重置</button>
            </div>
          </div>
          ${SL_PACE_LABELS.map((item) => `
            <div class="slider-row">
              <strong style="font-size:13.2px;color:var(--text);">${escHtml(item.label)}</strong>
              <input type="range" id="slPaceSlider-${item.key}" min="${item.min}" max="${item.max}" value="${state.slPace[item.key]}" oninput="KG.updateSlPace('${item.key}', this.value)" />
              <span id="slPaceVal-${item.key}" style="font-family:var(--font-mono);font-weight:700;text-align:right;">${state.slPace[item.key]} 分</span>
            </div>`).join("")}
          <p class="view-sub" id="slPaceAdvice" style="margin-top:10px;">${escHtml(advice)}</p>
        </div>
      </div>

      <!-- 4. 2025–2026 安徽三卷命题全景 & 2027 备考预警 -->
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <div>
            <h2 style="margin:0;font-size:16.5px;">2025–2026 安徽 A / B / C 最新命题全景 &amp; 2027 前沿风向预警</h2>
            <p class="view-sub">近两年六套主力真题逐题拆解，点“审题精讲”可直达完整题干与采分要点。</p>
          </div>
          <span class="pill pill-accent">安徽优先 · 2027 预警</span>
        </div>
        <div class="glass-table-wrap">
          <table class="glass-table sl-wide-table">
            <thead>
              <tr>
                <th>卷别</th>
                <th>核心主题</th>
                <th>Q1</th>
                <th>Q2</th>
                <th>Q3（公文/评论）</th>
                <th>Q4（大作文）</th>
              </tr>
            </thead>
            <tbody>
              ${recentSix.map((p) => {
                const qCell = (q) => q ? `<strong>${q.score}分</strong> · ${escHtml(q.kaodian || "")}<br/><span style="font-size:11.6px;color:var(--text-muted);">${escHtml(String(q.stem || "").slice(0, 26))}${String(q.stem || "").length > 26 ? "…" : ""}</span>` : "—";
                return `<tr>
                  <td style="white-space:nowrap;"><button type="button" class="roi-diag-link" data-sl-pid="${escHtml(p.id)}" onclick="KG.jumpToSlPaper(this.dataset.slPid)">${escHtml(p.id)} →</button></td>
                  <td style="font-size:12px;">${(p.themes || []).map((t) => escHtml(t)).join(" · ")}</td>
                  <td style="font-size:12px;">${qCell(p.qs[0])}</td>
                  <td style="font-size:12px;">${qCell(p.qs[1])}</td>
                  <td style="font-size:12px;">${qCell(p.qs[2])}</td>
                  <td style="font-size:12px;">${qCell(p.qs[3])}</td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
        <div class="sl-warn-grid">
          ${SL_2027_WARNINGS.map((w) => `<div class="sl-warn-card"><strong>${escHtml(w.title)}</strong><p>${escHtml(w.desc)}</p></div>`).join("")}
        </div>
      </div>

      <!-- 5. 18 卷安徽真题完整索引 -->
      <div class="card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <h2 style="margin:0;font-size:16.5px;">平台 ${papers.length} 卷安徽申论真题全景索引（2022–2026）</h2>
          <div style="display:flex;flex-wrap:wrap;gap:5px;" id="slSitFilterBar">
            ${filterTabs.map((ft) => `<button type="button" class="btn btn-sm ${state.slSitFilter === ft.id ? "btn-primary" : ""}" data-sl-f="${escHtml(ft.id)}" onclick="KG.setSlSitFilter('${jsSafeId(ft.id)}')">${escHtml(ft.label)}</button>`).join("")}
          </div>
        </div>
        <div class="glass-table-wrap">
          <table class="glass-table sl-wide-table">
            <thead>
              <tr><th>年份</th><th>卷别</th><th>试卷名称</th><th>核心主题</th><th>题型分值结构</th><th>直达</th></tr>
            </thead>
            <tbody id="slIndexTbody">${buildSlIndexRowsHtml(papers)}</tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  /* ====== SHENLUN PURE HANDBOOK / LECTURES VIEW (Zero practice clutter) ====== */
  function buildNormDictHtml() {
    const normDict = (PLATFORM.shenlun && PLATFORM.shenlun.normDict) || [];
    const kw = (state.slNormSearch || "").trim().toLowerCase();
    const filtered = normDict.filter((item) => {
      if (state.slNormCat !== "all" && item.c !== state.slNormCat) return false;
      if (kw && !`${item.c} ${item.o} ${item.f}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    return `
      <div class="${state.slNormCloze ? "norm-cloze-mode" : ""}" style="border:1px solid var(--border);border-radius:10px;overflow:hidden;">
        <div class="norm-dict-row" style="background:var(--surface);font-weight:800;color:var(--text);">
          <span>分类</span><span>材料口语原词（避免照抄）</span><span>申论规范得分词（${state.slNormCloze ? "点击蓝色遮罩揭晓" : "讲义直接背记"}）</span>
        </div>
        ${filtered.map((it) => `
          <div class="norm-dict-row">
            <span class="pill">${escHtml(it.c)}</span>
            <span style="color:var(--text-muted);">${escHtml(it.o)}</span>
            <span><strong class="norm-cloze-val" style="color:var(--accent-text);">${escHtml(it.f)}</strong></span>
          </div>`).join("") || `<div style="padding:20px;text-align:center;color:var(--text-muted);">未找到匹配词条</div>`}
      </div>
      ${filtered.length ? `<p class="view-sub" style="margin-top:8px;">已完整展示当前筛选全部 <strong>${filtered.length}</strong> 条规范词${state.slNormCat !== "all" ? `（当前仅看「${escHtml(state.slNormCat)}」· <button type="button" class="ed-text-link" onclick="KG.setSlNormCat('all')">查看全部 ${normDict.length} 条</button>）` : ""}。</p>` : ""}`;
  }

  function getSlLectureHtml(sl, qid) {
    if (!sl || !qid) return "";
    if (KG_CONTENT_LOADER && typeof KG_CONTENT_LOADER.getSlLectureHtml === "function") {
      try { return KG_CONTENT_LOADER.getSlLectureHtml(sl, qid) || ""; } catch (_) {}
    }
    // 本地兜底：严格只取 sl.lectures[qid]，不做猜测式回退。
    return (sl && sl.lectures && sl.lectures[qid]) || "";
  }

  function getExternalLecturesHtml(sl) {
    if (KG_CONTENT_LOADER && typeof KG_CONTENT_LOADER.getExternalLecturesHtml === "function") {
      try { return KG_CONTENT_LOADER.getExternalLecturesHtml(sl) || ""; } catch (_) {}
    }
    return "";
  }

  function fmtFlagChip(label, val, yesTxt, noTxt) {
    if (val === "yes") return `<span class="fmt-chip is-yes">${label} ${yesTxt}</span>`;
    if (val === "opt") return `<span class="fmt-chip is-opt">${label} ◐ 可省</span>`;
    return `<span class="fmt-chip is-no">${label} ${noTxt}</span>`;
  }

  function buildSlBlueprintsHtml() {
    const docs = (SHENLUN_DOCS && SHENLUN_DOCS.docs) || [];
    if (!docs.length) {
      ensureShenlunDocsLoaded().then(() => {
        const wb = document.getElementById("slBpWorkbench");
        if (wb && state.subject === "shenlun" && state.slTab === "blueprints") {
          wb.innerHTML = buildSlBlueprintsHtml();
        }
      }).catch(() => {
        const wb = document.getElementById("slBpWorkbench");
        if (wb) wb.innerHTML = `<div class="gw-detail-card"><div style="color:var(--crimson);font-size:13.5px;">申论公文范文库加载失败，请刷新页面重试。</div></div>`;
      });
      return `<div class="gw-detail-card"><div style="color:var(--text-muted);font-size:13.5px;">正在加载 62 类申论公文/应用文与完整范文…</div></div>`;
    }
    const cats = (SHENLUN_DOCS.meta && Array.isArray(SHENLUN_DOCS.meta.cats) && SHENLUN_DOCS.meta.cats.length)
      ? SHENLUN_DOCS.meta.cats
      : Array.from(new Set(docs.map((d) => d.cat).filter(Boolean)));
    const catTabs = ["all", ...cats];
    const activeCat = catTabs.includes(state.slBpCat) ? state.slBpCat : "all";
    const filtered = activeCat === "all" ? docs : docs.filter((d) => d.cat === activeCat);
    const active = filtered.find((d) => d.id === state.slBpId) || filtered[0];
    const sp = active && active.sample;
    const sampleHtml = sp ? `
      <div class="gw-block">
        <span class="gw-block-lbl">完整高分范文示范（按考试/文书规范格式排版）</span>
        <div class="gw-paper">
          ${sp.title ? `<div class="gw-paper-title">${escHtml(sp.title).replace(/\n/g, "<br/>")}</div>` : ""}
          ${sp.sal ? `<div class="gw-paper-sal">${escHtml(sp.sal)}</div>` : ""}
          <div class="gw-paper-body">
            ${(sp.body || []).map((p) => `<p>${escHtml(p)}</p>`).join("")}
          </div>
          ${(sp.sig || sp.date) ? `
            <div class="gw-paper-sign">
              ${sp.sig ? `<div>${escHtml(sp.sig)}</div>` : ""}
              ${sp.date ? `<div>${escHtml(sp.date)}</div>` : ""}
            </div>` : ""}
        </div>
        ${sp.tip ? `<div class="gw-paper-tip">${escHtml(sp.tip)}</div>` : ""}
      </div>` : "";
    return `
      <div class="gw-wb">
        <details class="mk-prose-collapse" style="margin-bottom:12px;">
          <summary><span>易混“双胞胎公文” 5 组一表分家（高频考场排雷）</span><span style="font-size:12px;color:var(--text-muted);">点击展开 / 收起 ▾</span></summary>
          <div class="mk-prose-collapse-body">
            <div class="mk-cmp-wrap"><table class="mk-cmp-table">
              <thead><tr><th>易混组合</th><th>行文方向 / 性质差异</th><th>关键格式与写作用语分水岭</th><th>高频失分坑</th></tr></thead>
              <tbody>
                <tr><td><mark class="sz-key">请示 vs 报告</mark></td><td>均为<strong>上行文</strong>；请示=请求批准，报告=汇报情况</td><td>请示<strong>一文一事</strong>、须回复（结尾“妥否，请批示”）；报告<strong>事前/事后</strong>可多事、不夹带请示</td><td>绝不能写成“请示报告”，报告结尾别写“请审批”</td></tr>
                <tr><td><mark class="sz-key">通知 vs 通告 vs 公告</mark></td><td>均为<strong>下行/泛行</strong>；知晓范围依次扩大</td><td><strong>通知</strong>=内部办理/执行事项；<strong>通告</strong>=一定范围内须遵守/周知；<strong>公告</strong>=国内外重大事项/法定事项</td><td>小区/街道施工停水用<strong>通告</strong>，勿滥用“公告”</td></tr>
                <tr><td><mark class="sz-key">议案 vs 政协提案</mark></td><td><strong>议案</strong>=人大代表/法机关法定程序；<strong>提案</strong>=政协委员民主监督</td><td>议案经人大审议通过具有<strong>法律约束力</strong>（行文写“请审议”）；提案重建议、<strong>无强制约束力</strong></td><td>不可写“人大提案”或“政协代表提交议案”</td></tr>
                <tr><td><mark class="sz-key">会议纪要 vs 会议记录</mark></td><td><strong>纪要</strong>=正式法定公文；<strong>记录</strong>=内部原始档案</td><td>纪要经整理提炼、<strong>摘要写共识与决定</strong>（须签发盖章）；记录<strong>原话实录</strong>、供备查</td><td>申论改写纪要切忌逐字照抄发言流水账</td></tr>
                <tr><td><mark class="sz-key">感谢信 vs 表扬信</mark></td><td>均为<strong>专用书信</strong>；指向对象与目的不同</td><td><strong>感谢信</strong>=致谢曾经帮过<strong>自己/本单位</strong>的人（可写给自己受益）；<strong>表扬信</strong>=赞扬<strong>他人好人好事</strong>并呼吁学习</td><td>感谢信多写受助情谊，表扬信侧重树典型、倡新风</td></tr>
              </tbody>
            </table></div>
          </div>
        </details>
        <div class="gw-tabs" id="slBpCatBar" role="tablist" aria-label="按公文类别筛选">
          ${catTabs.map((c) => {
            const cnt = c === "all" ? docs.length : docs.filter((d) => d.cat === c).length;
            return `<button type="button" class="gw-tab ${activeCat === c ? "active" : ""}" data-bp-cat="${escHtml(c)}" onclick="KG.setSlBpCat(this.dataset.bpCat)">${c === "all" ? `全部 (${cnt})` : `${escHtml(c)} (${cnt})`}</button>`;
          }).join("")}
        </div>
        <div class="gw-type-pills" role="tablist" aria-label="选择申论公文或小分支文种">
          ${filtered.map((d) => `<button type="button" class="gw-pill ${active && d.id === active.id ? "active" : ""}" data-sl-bp-id="${escHtml(d.id)}" onclick="KG.setSlBpId('${jsSafeId(d.id)}')">${escHtml(d.name)}</button>`).join("")}
        </div>
        ${active ? `
          <section class="gw-detail-card" id="slBpDetailCard">
            <div class="gw-detail-head">
              <h2 class="gw-detail-title">${escHtml(active.name)}</h2>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <span class="gw-dir-tag">${escHtml(active.cat || "公文应用文")}</span>
                <span class="pill">${escHtml(active.freq || "")}</span>
              </div>
            </div>
            <div class="fmt-chip-row">
              ${fmtFlagChip("标题", active.t, "✓ 必写", "✗ 不写")}
              ${fmtFlagChip("称呼", active.s, "✓ 需写", "✗ 免写")}
              ${fmtFlagChip("落款", active.g, "✓ 必写", "✗ 不写")}
              ${fmtFlagChip("日期", active.d, "✓ 必写", "✗ 不写")}
            </div>
            ${sampleHtml}
            <div class="gw-block"><span class="gw-block-lbl">格式口诀</span><mark class="sz-key">${escHtml(active.fmt || "")}</mark></div>
            <div class="gw-block">
              <span class="gw-block-lbl">标准写作三段拆解</span>
              <ul class="gw-list">
                ${active.opening ? `<li><strong>开头引入：</strong>${escHtml(active.opening)}</li>` : ""}
                ${active.body ? `<li><strong>主体结构：</strong>${escHtml(active.body)}</li>` : ""}
                ${active.ending ? `<li><strong>结尾收束：</strong>${escHtml(active.ending)}</li>` : ""}
              </ul>
            </div>
            ${active.refTip ? `<div class="gw-ex-item"><strong>真题锚点与辨析：</strong>${escHtml(active.refTip)}</div>` : ""}
            ${Array.isArray(active.pitfalls) && active.pitfalls.length ? `
              <div class="mk-trap-box" style="margin:2px 0 0;">
                <div class="mk-trap-head">⚠ 高频扣分红线</div>
                <ul class="mk-trap-list">${active.pitfalls.map((pt) => `<li>${escHtml(pt)}</li>`).join("")}</ul>
              </div>` : ""}
          </section>` : ""}
      </div>`;
  }

  function renderShenlunHandbook(mode) {
    const sl = PLATFORM.shenlun || {};
    const papers = sl.papers || [];
    const activePaper = papers.find((p) => p.id === state.slPaperId) || papers[0];
    const normDict = sl.normDict || [];
    const cats = ["all", ...Array.from(new Set(normDict.map((x) => x.c).filter(Boolean)))];

    let body = "";
    if (state.slTab === "exam" && activePaper) {
      const lecCount = activePaper.qs.filter((q) => Boolean(getSlLectureHtml(sl, q.id))).length;
      const quickPapers = papers.filter((p) => /^202[4-6]-[ABC]类$/.test(p.id));
      body = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <select onchange="KG.setSlPaper(this.value)" style="padding:6px 12px;border-radius:8px;border:1px solid var(--border-strong);background:var(--surface-elevated);color:var(--text);font-weight:700;">
              ${papers.map((p) => `<option value="${escHtml(p.id)}" ${p.id === activePaper.id ? "selected" : ""}>${escHtml(p.title)}</option>`).join("")}
            </select>
            ${(activePaper.themes || []).map((t) => `<span class="pill pill-accent">${escHtml(t)}</span>`).join("")}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${lecCount > 0 ? `<span class="pill pill-accent">含 ${lecCount} 篇审题精讲</span>` : `<span class="pill">含参考答案对照</span>`}
            <span class="pill">纯读考情版</span>
          </div>
        </div>
        ${quickPapers.length ? `
          <div class="sit-mod-bar" style="margin-bottom:12px;">
            ${quickPapers.map((p) => {
              const hasLec = p.qs.some((q) => Boolean(getSlLectureHtml(sl, q.id)));
              return `<button type="button" class="btn btn-sm ${p.id === activePaper.id ? "btn-primary" : ""}" data-sl-pid="${escHtml(p.id)}" onclick="KG.setSlPaper(this.dataset.slPid)">${escHtml(p.id)}${hasLec ? " ·精讲" : ""}</button>`;
            }).join("")}
          </div>` : ""}
        <div style="display:flex;flex-direction:column;gap:14px;">
          ${activePaper.qs.map((q) => {
            const lecHtml = getSlLectureHtml(sl, q.id);
            return `
              <div class="sec-card">
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;">
                  <span class="jewel j-blue">第 ${q.qno} 题 · ${escHtml(q.kaodian || "真题精讲")}</span>
                  <span class="pill">${q.score} 分</span>
                  <span class="pill">${escHtml(q.wlim || "按要求作答")}</span>
                  ${lecHtml ? `<span class="pill pill-accent">含名师审题拆解</span>` : ""}
                </div>
                <p style="font-weight:700;color:var(--text);">${escHtml(q.stem)}</p>
                ${lecHtml ? `<div style="margin-top:8px;padding:12px 14px;border-radius:10px;background:var(--accent-soft);border:1px solid rgba(37,99,235,0.22);font-size:13.6px;line-height:1.74;">${lecHtml}</div>` : ""}
                <details style="margin-top:8px;">
                  <summary style="cursor:pointer;font-weight:700;color:var(--accent-text);font-size:13.2px;">展开参考答案要点对照</summary>
                  <div style="margin-top:8px;padding:12px;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:13.5px;line-height:1.72;white-space:pre-line;">${escHtml(q.ans || "暂无")}</div>
                </details>
              </div>`;
          }).join("")}
        </div>
        ${getExternalLecturesHtml(sl)}`;
    } else if (state.slTab === "dict") {
      body = `
        <div class="card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div style="display:flex;flex-wrap:wrap;gap:5px;" id="slNormCatBar">
              ${cats.map((c) => `<button class="btn btn-sm ${state.slNormCat === c ? "btn-primary" : ""}" data-sl-cat="${escHtml(c)}" onclick="KG.setSlNormCat(this.dataset.slCat)">${c === "all" ? `全部分类 (${normDict.length})` : escHtml(c)}</button>`).join("")}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <input type="search" id="slNormInput" value="${escHtml(state.slNormSearch)}" oninput="KG.setSlNormSearch(this.value)" placeholder="搜索口语原词或规范得分词…" style="padding:6px 12px;border-radius:8px;border:1px solid var(--border-strong);background:var(--surface-elevated);color:var(--text);min-width:200px;" />
              <button type="button" class="btn btn-sm ${state.slNormCloze ? "btn-primary" : ""}" id="btnSlNormCloze" onclick="KG.toggleSlNormCloze()" title="遮盖右侧规范得分词，点击单个词条揭示">${state.slNormCloze ? "退出挖空" : "挖空背诵"}</button>
            </div>
          </div>
          <div id="normDictTableWrap">${buildNormDictHtml()}</div>
        </div>`;
    } else if (state.slTab === "blueprints") {
      body = `<div id="slBpWorkbench">${buildSlBlueprintsHtml()}</div>`;
    } else if (state.slTab === "sucai") {
      body = `
        <details class="mk-prose-collapse" style="margin-bottom:16px;" open>
          <summary><span>大作文三大结构骨架 + 12 组对仗拟题公式 + 开头/结尾反套话思路</span><span style="font-size:12px;color:var(--text-muted);">点击收起 / 展开 ▾</span></summary>
          <div class="mk-prose-collapse-body">
            <div class="mk-cmp-wrap" style="margin-bottom:12px;"><table class="mk-cmp-table">
              <thead><tr><th>结构骨架（五段三分）</th><th>适用题干信号</th><th>三个分论点排布逻辑</th><th>核心加分诀窍</th></tr></thead>
              <tbody>
                <tr><td><mark class="sz-key">辩证关系类</mark></td><td>题干含<strong>两个核心词</strong>（如：快与慢、破与立、守正与创新、有为与有效）</td><td>① A 是前提/基石 → ② B 是保障/升华 → ③ 统筹 A 与 B、双向奔赴（或先分述再融通）</td><td>严禁只写一边！每段都要<strong>回扣另一极</strong>防偏题</td></tr>
                <tr><td><mark class="sz-key">递进三元类</mark></td><td>抽象主题词（如：文化自信、基层治理、青春担当、新质生产力）</td><td>① <strong>理念/思想</strong>破局（认知层面） → ② <strong>制度/科技</strong>赋能（机制层面） → ③ <strong>人才/实干</strong>落脚（行动层面）</td><td>按“知→法→行”或“点→线→面”递进，逻辑不重样</td></tr>
                <tr><td><mark class="sz-key">策论对策类</mark></td><td>问题突出型材料（如：营商卡点、乡村振兴短板、民生服务痛点）</td><td>① 精准把脉（<strong>从材料提取真问题</strong>） → ② 三维对策段（“精准施策 + 案例支撑 + 长效结果”）</td><td>拒绝“加大宣传/加强监管”空话，每段必带<strong>具体抓手</strong></td></tr>
              </tbody>
            </table></div>
            <div style="margin-bottom:12px;">
              <div style="font-weight:700;font-size:13.2px;margin-bottom:6px;color:var(--text);">12 组考场高分对仗拟题公式（直接填入材料主题词）</div>
              <div class="grid-2-balanced" style="gap:6px;font-size:12.8px;line-height:1.6;">
                <div class="callout" style="margin:0;padding:7px 11px;">1. <strong>以〔A〕为笔，绘就〔B〕新画卷</strong>（如：以实干为笔，绘就江淮振兴新画卷）</div>
                <div class="callout" style="margin:0;padding:7px 11px;">2. <strong>锚定〔目标〕，下好〔抓手〕先手棋</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">3. <strong>融〔A〕于〔B〕，激荡发展新动能</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">4. <strong>既要〔A〕“力度”，更要有〔B〕“温度”</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">5. <strong>厚植〔底色〕，锻造〔优势〕硬脊梁</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">6. <strong>破解〔痛点〕，打通〔堵点〕最后一公里</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">7. <strong>从〔旧态〕走向〔新态〕：〔主题〕的破题之道</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">8. <strong>守正创新〔A〕，久久为功〔B〕</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">9. <strong>筑牢〔根基〕，澎湃〔动能〕</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">10. <strong>让〔A〕成为〔B〕最鲜明的底色</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">11. <strong>以〔小切口〕撬动〔大民生/大治理〕</strong></div>
                <div class="callout" style="margin:0;padding:7px 11px;">12. <strong>双向奔赴：在〔A〕与〔B〕的统一中行稳致远</strong></div>
              </div>
            </div>
            <div class="grid-2-balanced" style="gap:10px;">
              <div class="pit-card" style="padding:11px 13px;">
                <div class="pit-card-title" style="font-size:13.3px;">开头反套话四步（150–180 字 · 禁“随着社会发展”）</div>
                <div class="pit-card-desc" style="font-size:12.6px;line-height:1.68;"><strong>① 锚点引入</strong>（一句话概括材料典型场景或政策金句）→ <strong>② 辩证转折</strong>（指出机遇背后的堵点/深层矛盾）→ <strong>③ 过渡桥梁</strong>（“越是……越要……”）→ <strong>④ 亮出总论点</strong>（直接嵌入题干原词，考官一眼给锚分）。</div>
              </div>
              <div class="pit-card" style="padding:11px 13px;">
                <div class="pit-card-title" style="font-size:13.3px;">结尾升华三步（120–150 字 · 禁“让我们携手共进”）</div>
                <div class="pit-card-desc" style="font-size:12.6px;line-height:1.68;"><strong>① 凝练回扣</strong>（用 1 句把三个分论点压缩串起，呼应开头）→ <strong>② 省情/时代拓维</strong>（从基层一事跃升至现代化安徽/中国式现代化）→ <strong>③ 有力收尾</strong>（短句排比或实景愿景收束，留余韵）。</div>
              </div>
            </div>
          </div>
        </details>
        <details class="mk-prose-collapse" style="margin-bottom:16px;">
          <summary><span>大作文标杆范文示范（A / B / C 类各 1 篇 · 带段落批注）</span><span style="font-size:12px;color:var(--text-muted);">点击展开 / 收起 ▾</span></summary>
          <div class="mk-prose-collapse-body">
            <div class="sl-essay-grid">
              <details class="sl-essay-card">
                <summary><span>A 类省市卷｜《以科产融合之笔，绘就江淮跃升新图景》（约 1020 字 · 辩证递进式）</span><span>展开精读 ▾</span></summary>
                <div class="sl-essay-body">
                  <div class="sl-essay-title">以科产融合之笔，绘就江淮跃升新图景</div>
                  <p class="sl-essay-para">实验室里的量子纠缠与聚变弧光，终究要在生产线的轰鸣与市场的检验中兑现价值。近年来，从合肥综合性国家科学中心的原始突破，到新能源整车产量的节节攀升，安徽生动诠释了“科技打头阵”的时代担当。然而，成果转化“最后一公里”不畅、创新链与产业链贴合度不足、部分中小企业“不敢转、不会转”等梗阻依然存在。越是爬坡过坎的关键期，越要坚持科技创新和产业创新深度融合，让创新“关键变量”真正转化为高质量发展的“最大增量”。</p>
                  <div class="sl-essay-note">【批注 · 开头四步】① 场景锚点（量子/聚变→生产线）→ ② 肯定成绩 → ③ 辩证指出转化梗阻 → ④ 亮明总论点（科产深度融合），直接切中 A 类省市卷高频题眼，告别“随着经济飞速发展”空话。</div>
                  <p class="sl-essay-para">深化科产融合，首在筑牢原始创新策源根基，下好前沿攻关“先手棋”。高新技术讨不来、要不来，唯有以“十年磨一剑”的定力厚植基础研究土壤，方能赢得产业竞争主动权。从量子信息、聚变能源到深空探测，江淮大地正聚焦三大科创引领高地，依托国家实验室与滨湖科学城，加快突破一批“卡脖子”核心技术。同时，更须坚持“产业出题、科技答题”导向，推动研发选题从论文导向转向应用导向，让高水平科技供给精准匹配产业迭代所需，源源不断为现代化产业体系注入源头活水。</p>
                  <div class="sl-essay-note">【批注 · 分论点一（源头供给）】用“首在……”立句，嵌入总书记 2024 考察安徽“三大科创引领高地”“滨湖科学城”与政治局学习“产业出题、科技答题”，论证紧贴安徽本省实际。</div>
                  <p class="sl-essay-para">深化科产融合，贵在打通成果转化堵点，建强要素协同“生态圈”。一项技术从实验室走向生产线，往往横亘着中试熟化、资金接力与权属激励三道坎。破题之举，在于把“政产学研金服用”七大要素拧成一股绳。一方面，深化职务科技成果赋权改革，给科研人员松绑赋权，破解“不想转”的心结；另一方面，壮大耐心资本、概念验证中心与中试基地，分担早期试错风险，推动形成“乔木参天、灌木茁壮、苗木葱郁”的创新雨林，让企业真正成为技术创新决策、研发投入与成果转化的主力军。</p>
                  <div class="sl-essay-note">【批注 · 分论点二（机制打通）】精准回应开头三道堵点，调用 2026 安徽省政府工作报告高频规范词“政产学研金服用”“职务科技成果赋权改革”“耐心资本”及“乔木/灌木/苗木”生态比喻。</div>
                  <p class="sl-essay-para">深化科产融合，重在统筹新旧动能协同，走稳因地制宜“特色路”。发展新质生产力绝不是忽视、放弃传统产业，更不能脱离实际一哄而上。于安徽而言，既要做强做大新能源汽车、新型显示、集成电路等战新产业集群，前瞻布局具身智能、低空经济等未来产业；也要运用人工智能与数智技术赋能传统钢铁、建材、家电制造，“老树发新芽”，实现高端化、智能化、绿色化跃升。唯有坚持先立后破、分类施策，让新兴产业“挑大梁”、传统产业“焕新颜”，方能筑牢实体经济的坚实底盘。</p>
                  <div class="sl-essay-note">【批注 · 分论点三（产业落点）】亮出辩证思维——既讲战新/未来，又紧扣“不放弃传统产业”的中央定调与安徽“芯屏汽合”实绩，避免单向度论述失分。</div>
                  <p class="sl-essay-para">科技是第一生产力，产业是经济硬脊梁。站在“十五五”全面发力的新起点，唯有以原创突破拓宽边界、以机制改革畅通血脉、以因地制宜塑强集群，把“人生能有几回搏”的劲头转化为久久为功的实干，才能让科技创新之花结出更加丰硕的产业之果，在打造“三地一区”的新征程上奋力谱写中国式现代化安徽篇章。</p>
                  <div class="sl-essay-note">【批注 · 结尾三步】① 排比回扣三段分论点（原创/机制/集群）→ ② 升华至“十五五”与“三地一区”安徽蓝图 → ③ 引用“人生能有几回搏”收尾，简练有力。</div>
                </div>
              </details>
              <details class="sl-essay-card">
                <summary><span>B 类市县执法卷｜《刚柔并济执好法，既有“力度”又有“温度”》（约 990 字 · 辩证关系式）</span><span>展开精读 ▾</span></summary>
                <div class="sl-essay-body">
                  <div class="sl-essay-title">刚柔并济执好法，既有“力度”又有“温度”</div>
                  <p class="sl-essay-para">一纸罚单，既量出法治的威严底线，也照见城市的治理温度。现实中，有的执法部门陷入“一罚了之”的机械僵化，激化了群众对立；有的则因担心舆情而“和稀泥”式宽松软，放任违法行为滋生。基层行政执法身处面对群众的最前沿，直接关系营商环境优化与政府公信力。唯有坚持严格规范公正文明执法，做到刚性约束不打折、柔性服务有温度，才能实现法律效果、政治效果与社会效果的有机统一。</p>
                  <div class="sl-essay-note">【批注 · 开头破题】B 类经典“双向纠偏”开篇：指出“过刚（机械一罚）”与“过柔（不敢执法）”两极端，精准亮出“刚柔并济、三效统一”核心论点。</div>
                  <p class="sl-essay-para">执法“力度”是底线，守的是公平正义与规则权威。没有刚性的法治，柔情就会滑向纵容。面对食品安全、安全生产、生态环境等触及公共安全与群众切身利益的红线领域，执法部门必须亮剑发声、一视同仁，坚决摒弃“选择性执法”“人情执法”。通过推行行政执法公示、全过程记录和重大决定法制审核“三项制度”，规范自由裁量权基准，让每一起案件都经得起程序检验与历史复核，真正做到法立于上而民信于下。</p>
                  <div class="sl-essay-note">【批注 · 分论点一（刚性底线）】调用执法高频制度词“三项制度”“自由裁量权基准”，清晰界定哪些领域绝不能退让（食品/安全/生态），逻辑严密不偏颇。</div>
                  <p class="sl-essay-para">执法“温度”是境界，暖的是经营主体与百姓人心。刚性执法划定红线，柔性指引指明出路。针对小微企业、流动摊贩等群体初次且轻微的违法行为，不妨多一些说理引导、少一些简单粗暴：推广“首违不罚”“轻微免罚”清单，深化“综合查一次”减少多头重复打扰；把普法提醒做在监管之前，以“事前合规辅导+事中包容审慎+事后信用修复”的闭环服务，让群众在每一次执法接触中感受到理性与善意，推动“被动受罚”转向“主动守法”。</p>
                  <div class="sl-essay-note">【批注 · 分论点二（柔性服务）】紧贴安徽优化营商环境真实做法——“综合查一次”“首违不罚”“轻微免罚”与“事前事中事后闭环”，既有政策高度又有操作细节。</div>
                  <p class="sl-essay-para">刚柔相济的落脚点，在于协同共治与素质提升。执法不是唱“独角戏”，桐城“六尺巷工作法”启示我们，人民内部矛盾要用调解的办法解决，善用礼让文化、社区网格与行业协会多元力量，把大量纠纷化解在萌芽。同时，要持续锤炼基层执法队伍的专业素养与群众工作本领，既熟稔法条准绳，又懂得换位思考，让严格规范与温情释法内化为职业自觉。</p>
                  <div class="sl-essay-note">【批注 · 分论点三（融通共治）】用桐城“六尺巷工作法”将执法与基层调解打通，完成辩证关系类“A→B→A+B 融通”的闭环，避免两张皮。</div>
                  <p class="sl-essay-para">法治是最好的营商环境，公信是基层治理的宝贵财富。刚性不失，规则才有敬畏；温情常在，城市才有活力。面向未来，唯有把法治“准星”校得更准、把为民“底色”擦得更亮，以刚柔并济的现代化执法护航一方安宁、激发万家活力，方能筑牢平安安徽、法治安徽的坚实基石。</p>
                  <div class="sl-essay-note">【批注 · 结尾收束】短句对仗“刚性不失…温情常在…”凝练有力，直接锚定法治安徽与平安安徽，字数工整恰到好处。</div>
                </div>
              </details>
              <details class="sl-essay-card">
                <summary><span>C 类乡镇基层卷｜《以实干兴乡土，绘就宜居宜业和美乡村新画卷》（约 980 字 · 策论对策式）</span><span>展开精读 ▾</span></summary>
                <div class="sl-essay-body">
                  <div class="sl-essay-title">以实干兴乡土，绘就宜居宜业和美乡村新画卷</div>
                  <p class="sl-essay-para">青瓦白墙掩映于皖南山水之间，返乡青年在直播间里推介着刚采摘的鲜茶与山货，村头的议事亭内干群围坐共商道路硬化方案……一幅鲜活的江淮乡村图景，正在广袤田野徐徐铺展。但也要清醒看到，不少乡镇仍面临特色产业同质化、青壮年人才外流、人居环境长效管护难等现实瓶颈。乡村振兴不是喊出来的，而是干出来的。唯有立足乡土实际，做强富民产业、留住乡土人才、激活治理效能，才能把“规划图”一步步变为群众看得见、摸得着的“幸福景”。</p>
                  <div class="sl-essay-note">【批注 · 开头（接地气实景）】C 类最忌空喊宏大口号！开头用皖南村景+直播助农+议事亭切入，再直面“同质化/人才缺/管护难”三大真问题，自然引出三段对策。</div>
                  <p class="sl-essay-para">产业振兴是根基，要打好“土特产”特色牌，破解增收瓶颈。千村一面卖原粮，终究难逃低价困局。乡镇干部要善于算好资源账、市场账，立足本地禀赋走差异化发展之路：依托亳州中药材、六安茶果、皖北绿色食品等优势，做好精深加工与地理标志品牌培育，推动“农业+文旅+电商”深度融合；同时健全联农带农利益联结机制，推广“龙头企业+合作社+农户”模式，让产业链延伸的增值收益更多留在农村、装进农民腰包。</p>
                  <div class="sl-essay-note">【批注 · 对策段一（产业富民）】从“原粮低价”切入，精准给出“精深加工+地标品牌+农文旅电商+联农带农”实操路径，随手嵌入亳州/六安/皖北安徽元素。</div>
                  <p class="sl-essay-para">人才振兴是关键，要打通“引育留”全链条，打破空心困境。乡村发展急需既懂田间管理又通现代营销的“新农人”。一方面，用好阜阳、宿州等地返乡创业示范载体，落实场地补贴、创业担保贷款与技能培训，让在外游子愿回乡、能立业；另一方面，深挖本土“土专家”“田秀才”“非遗工匠”，通过定向培养与职称评审倾斜，让扎根乡土的能人有奔头、受尊重，为乡村持久振兴源源不断注入青春活水。</p>
                  <div class="sl-essay-note">【批注 · 对策段二（人才回流）】精准回应“人才外流”，提出“外部返乡创业（引）+ 本土土专家（育）+ 补贴/职称保障（留）”，措施具体不空泛。</div>
                  <p class="sl-essay-para">乡村治理是保障，要奏响“干群齐心”协奏曲，巩固和美成色。乡村建设既要靠政府“输血”，更要靠群众“造血”。基层工作者要放下架子、沉到一线，推广“板凳会”“村民议事厅”与村规民约积分制，把路怎么修、垃圾怎么管、卫生谁来评交由村民商量着办，激发群众“主人翁”意识；同时坚持建管并重，完善农村垃圾污水长效管护机制，既留住绿水青山的“高颜值”，也守护乡风文明的“精气神”。</p>
                  <div class="sl-essay-note">【批注 · 对策段三（基层治理）】直击“重建设轻管护、干群两张皮”痛点，调用 C 类最加分的实务词“板凳会”“积分制”“建管并重”“主人翁意识”。</div>
                  <p class="sl-essay-para">民族要复兴，乡村必振兴。农村的每一寸变化，都写满基层干部的脚印与乡亲们的期盼。只要我们多到田埂上听真话、多在院落里解难题，以产业发展托起共富底气，以人才回归激荡乡土活力，以共建共治守护美好家园，就一定能让江淮乡村成为安居乐业、诗意栖居的和美沃土。</p>
                  <div class="sl-essay-note">【批注 · 结尾（温情有力）】延续乡镇卷朴实真诚文风（“田埂上听真话、院落里解难题”），收束回产业/人才/治理三大支点，极具考场感染力。</div>
                </div>
              </details>
            </div>
          </div>
        </details>
        <div class="grid-2-balanced" style="margin-bottom:18px;">
          ${(sl.sucai || []).map((s) => `
            <div class="card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
                <h3 style="margin:0;font-size:15.5px;">${escHtml(s.title)}</h3>
                <div style="display:flex;gap:5px;align-items:center;flex-shrink:0;">
                  <span class="pill pill-accent">${escHtml(s.cat)}</span>
                </div>
              </div>
              <ul style="margin:0 0 8px;padding-left:18px;font-size:13.2px;color:var(--text-secondary);line-height:1.65;">
                ${(s.quotes || []).map((q) => `<li>${escHtml(q)}</li>`).join("")}
              </ul>
              ${Array.isArray(s.args) && s.args.length ? `
                <div class="callout" style="margin:8px 0;padding:8px 12px;font-size:12.6px;">
                  <strong>高频分论点：</strong>
                  <ul style="margin:4px 0 0;padding-left:16px;">${s.args.map((a) => `<li>${escHtml(a)}</li>`).join("")}</ul>
                </div>` : ""}
              ${s.cases ? `<div class="pit-card-fix"><strong>典型案例：</strong>${escHtml(s.cases)}</div>` : ""}
            </div>`).join("")}
        </div>
        <div class="card">
          <h3 style="margin:0 0 12px;font-size:16.5px;">安徽本土 ${(sl.anhuiCases || []).length} 大高分策论案例库（覆盖全省 16 地市）</h3>
          <div class="grid-2-balanced">
            ${(sl.anhuiCases || []).map((c) => `
              <div class="pit-card">
                <div class="pit-card-top" style="align-items:flex-start;">
                  <div class="pit-card-title">${escHtml(c.title || "安徽案例")}</div>
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  ${c.track ? `<span class="pill">${escHtml(c.track)}</span>` : ""}
                  ${c.theme ? `<span class="pill pill-accent">${escHtml(c.theme)}</span>` : ""}
                </div>
                ${c.quote ? `<div class="callout" style="margin:2px 0;padding:7px 11px;font-size:12.6px;">${escHtml(c.quote)}</div>` : ""}
                ${c.fact ? `<div class="pit-card-desc"><strong>实证事实：</strong>${escHtml(c.fact)}</div>` : ""}
                ${c.use ? `<div class="pit-card-fix">${escHtml(c.use)}</div>` : ""}
              </div>`).join("")}
          </div>
        </div>`;
    } else {
      const gc = sl.guifanColloc || {};
      const principles = gc.principles || [];
      const verbs = gc.verbs || [];
      const collocs = gc.collocs || [];
      const fixes = gc.fixes || [];
      body = `
        <div class="grid-5-balanced" style="margin-bottom:16px;">
          ${principles.map((p) => `
            <div class="pit-card">
              <div class="pit-card-top"><span class="pit-card-title">${escHtml(p.p)}</span><span class="pill pill-accent">规范铁律</span></div>
              <div class="pit-card-desc">${escHtml(p.desc)}</div>
              <div class="pit-card-fix">${escHtml(p.ex)}</div>
            </div>`).join("")}
        </div>
        ${(verbs.length || collocs.length || fixes.length) ? `
          <div class="grid-2-fluid" style="margin-bottom:16px;">
            <div class="card">
              <h3 style="margin:0 0 10px;font-size:15.5px;">精准动词库与口语 → 规范改写对照</h3>
              ${verbs.map((v) => `
                <div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
                  <span class="pill pill-accent" style="margin-right:6px;">${escHtml(v.cat)}</span>
                  <span style="color:var(--text-secondary);">${escHtml(v.words)}</span>
                </div>`).join("")}
              ${fixes.length ? `
                <div class="glass-table-wrap" style="margin-top:12px;">
                  <table class="glass-table">
                    <thead><tr><th>口语病句（避用）</th><th>规范书面表达（加分）</th></tr></thead>
                    <tbody>
                      ${fixes.map((fx) => `<tr><td style="color:var(--text-muted);">${escHtml(fx.bad)}</td><td><strong style="color:var(--accent-text);">${escHtml(fx.good)}</strong></td></tr>`).join("")}
                    </tbody>
                  </table>
                </div>` : ""}
            </div>
            <div class="card">
              <h3 style="margin:0 0 10px;font-size:15.5px;">黄金动宾搭配速查（${collocs.length} 组）</h3>
              <div class="glass-table-wrap">
                <table class="glass-table">
                  <thead><tr><th>核心动词</th><th>高频规范宾语</th></tr></thead>
                  <tbody>
                    ${collocs.map((co) => `<tr><td><strong style="color:var(--accent-text);">${escHtml(co.v)}</strong></td><td>${escHtml(co.o)}</td></tr>`).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          </div>` : ""}
        <div class="grid-3x2">
          ${DATA.shenlunModules.map((s) => `
            <div class="pit-card">
              <div class="pit-card-top"><span class="pit-card-title">${s.title}</span><span class="pill">${s.scope}</span></div>
              <div class="pit-card-desc">${s.pit}</div>
              <div class="pit-card-fix">${s.tip}</div>
            </div>`).join("")}
        </div>`;
    }

    const slTopStrip = `
      <div class="sl-hand-link-strip">
        <span>想看 <strong>A / B / C 三卷测算与 2027 预警</strong> 或 <strong>30 大扣分坑点排雷清单</strong>？</span>
        <span style="display:inline-flex;gap:12px;flex-wrap:wrap;">
          <button type="button" class="roi-diag-link" onclick="KG.setView('situation',{subject:'shenlun'})">考情分析 →</button>
          <button type="button" class="roi-diag-link" onclick="KG.setView('pitfalls',{subject:'shenlun'})">申论避坑 (30) →</button>
        </span>
      </div>`;

    return `<div class="page-pad panel-enter">
      <div class="view-header">
        <div>
          <h1 class="view-title">安徽省考《申论》讲义 · 公文范文与规范词手册</h1>
          <p class="view-sub">纯讲义查阅形态（无刷题干扰）：覆盖 ${papers.length} 套安徽联考审题精讲、${normDict.length} 条规范词、${(SHENLUN_DOCS.meta && SHENLUN_DOCS.meta.count) || 62} 类公文与完整范文、${(sl.sucai || []).length} 大主题金句素材与 ${(sl.anhuiCases || []).length} 个安徽案例。</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" onclick="window.print()">打印手册</button>
          <button class="btn btn-primary btn-sm" onclick="KG.switchSubject('xingce')">切回行测手册</button>
        </div>
      </div>
      ${slTopStrip}
      <div class="sl-tabs">
        <button class="btn btn-sm ${state.slTab === "exam" ? "btn-primary" : ""}" onclick="KG.setSlTab('exam')">真题考情与审题讲义 (${papers.length}卷)</button>
        <button class="btn btn-sm ${state.slTab === "dict" ? "btn-primary" : ""}" onclick="KG.setSlTab('dict')">规范词速查 (${normDict.length}条)</button>
        <button class="btn btn-sm ${state.slTab === "blueprints" ? "btn-primary" : ""}" onclick="KG.setSlTab('blueprints')">公文写作与范文 (${(SHENLUN_DOCS.meta && SHENLUN_DOCS.meta.count) || 62})</button>
        <button class="btn btn-sm ${state.slTab === "sucai" ? "btn-primary" : ""}" onclick="KG.setSlTab('sucai')">金句与安徽案例</button>
        <button class="btn btn-sm ${state.slTab === "tips" ? "btn-primary" : ""}" onclick="KG.setSlTab('tips')">书面化规范与改写</button>
      </div>
      <div style="margin-bottom:16px;">${body}</div>
    </div>`;
  }

  /* ====== VIEW 2: 模块讲义 (V6.0 Warm Editorial Textbook — Clean 2-Col + Top Module Strip) ====== */
  function formatChapNum(rawTitle, idx) {
    const t = String(rawTitle || "");
    if (/^卷首/.test(t)) return "00";
    if (/^附录/.test(t)) return "附";
    const m = t.match(/^第([一二三四五六七八九十\d]+)章/);
    if (m) {
      const map = { "一": "01", "二": "02", "三": "03", "四": "04", "五": "05", "六": "06", "七": "07", "八": "08", "九": "09", "十": "10" };
      if (map[m[1]]) return map[m[1]];
      if (/^\d+$/.test(m[1])) return String(m[1]).padStart(2, "0");
    }
    return String(idx).padStart(2, "0");
  }

  function formatShortChapTitle(rawTitle) {
    return String(rawTitle || "")
      .replace(/^卷首实证[：:]\s*/, "")
      .replace(/^附录[：:]\s*/, "")
      .replace(/^第[一二三四五六七八九十\d]+章\s*/, "")
      .trim();
  }

  function getAllShizhengTopics() {
    const out = [];
    (SHIZHENG.parts || []).forEach((pt) => {
      (pt.topics || []).forEach((tp) => {
        out.push({ ...tp, partId: pt.id, partNum: pt.num, partTitle: pt.title });
      });
    });
    return out;
  }

  function getActiveShizhengTopic() {
    const all = getAllShizhengTopics();
    if (!all.length) return null;
    return all.find((t) => t.id === state.szTopicId) || all[0];
  }

  function getAllChangshiExtraTopics() {
    const out = [];
    (CHANGSHI_EXTRA.parts || []).forEach((pt) => {
      (pt.topics || []).forEach((tp) => {
        out.push({ ...tp, partId: pt.id, partNum: pt.num, partTitle: pt.title });
      });
    });
    return out;
  }

  function getActiveChangshiExtraTopic() {
    const all = getAllChangshiExtraTopics();
    if (!all.length) return null;
    return all.find((t) => t.id === state.csExtraId) || all[0];
  }

  function isSpecialTopicLens(modId, lens) {
    return (lens === "shizheng" && modId === "zhengzhi") || (lens === "gongji" && modId === "changshi");
  }

  function getSpecialPack(lens) {
    if (lens === "gongji") {
      return {
        lens: "gongji",
        modId: "changshi",
        eyebrow: "常识判断 · 公基与法规增补",
        data: CHANGSHI_EXTRA,
        all: getAllChangshiExtraTopics(),
        active: getActiveChangshiExtraTopic(),
        bmPrefix: "cs_",
        searchPh: "筛选法规 / 坑点（如：保密、慈善、复议、公文）",
        emptyMsg: "未匹配到相关公基增补专题。",
        stripTxt: `2024–2026 现行法规与跨科精编 · 含设题坑点标注`,
        footLeft: `已突出蓝字考点与琥珀色「易设题」坑点`,
      };
    }
    return {
      lens: "shizheng",
      modId: "zhengzhi",
      eyebrow: "政治理论 · 时政专题",
      data: SHIZHENG,
      all: getAllShizhengTopics(),
      active: getActiveShizhengTopic(),
      bmPrefix: "sz_",
      searchPh: "筛选专题 / 政策关键词（如：十五五、定语、法典）",
      emptyMsg: "未匹配到相关时政专题。",
      stripTxt: `持续更新 · 当前收录 ${SHIZHENG.meta.rangeLabel || "2025.10 – 2026.11"} · 含考前聚焦与 18 组定语速背`,
      footLeft: `已精简随堂题块，专注权威原文、蓝字考点与易混坑点`,
    };
  }

  let resumeDismissed = false;
  let lastScrollSaveTs = 0;

  function buildResumePillHtml() {
    if (resumeDismissed || !state.lastRead || !state.lastRead.modId) return "";
    const lr = state.lastRead;
    const sameNow = lr.modId === state.modId && lr.lens === state.lens && (
      (lr.lens === "read" && Number(lr.chapterIdx) === Number(state.chapterIdx)) ||
      (lr.lens === "shizheng" && lr.szTopicId === state.szTopicId) ||
      (lr.lens === "gongji" && lr.csExtraId === state.csExtraId)
    );
    if (sameNow) return "";
    const pctTxt = lr.pct >= 5 ? ` · 已读 ${Math.round(lr.pct)}%` : "";
    return `
      <div class="resume-pill" id="resumePill">
        <button type="button" class="resume-pill-btn" onclick="KG.resumeLastRead()">继续阅读：${escHtml(lr.title || "上次章节")}${pctTxt} →</button>
        <button type="button" class="resume-pill-x" onclick="KG.dismissResumePill()" aria-label="忽略">×</button>
      </div>`;
  }

  function buildModuleStripHtml(mod) {
    const lm = getLegacyMod(mod.id);
    const totalSvgs = mod.svgIds.length + (lm.svgIds || []).length + (lm.examSvgIds || []).length;
    const szCount = (SHIZHENG.meta && SHIZHENG.meta.topicCount) || 91;
    const csExtraCount = (CHANGSHI_EXTRA.meta && CHANGSHI_EXTRA.meta.topicCount) || 25;
    const readLabel = mod.id === "changshi" ? `精编讲义 (${mod.chapters.length}+${csExtraCount})` : `精编讲义 (${mod.chapters.length})`;
    const szTabHtml = mod.id === "zhengzhi" && szCount
      ? `<button type="button" class="lens-tab ${state.lens === "shizheng" ? "active" : ""}" data-lens="shizheng" onclick="KG.setLens('shizheng')">时政与定语 (${szCount})</button>`
      : "";
    return `
      <div class="module-strip-bar" id="moduleStripBar">
        <div class="mod-strip-tabs" role="tablist" aria-label="切换行测模块">
          ${DATA.modules.map((m) => `
            <button type="button" class="mod-strip-tab ${m.id === mod.id ? "active" : ""}" data-mod-id="${m.id}" style="--dot-c:${MOD_EDITORIAL_COLORS[m.id] || m.color}" onclick="KG.switchModule('${m.id}')">
              <span class="mod-strip-dot"></span>
              <span>${escHtml(m.name === "言语理解与表达" ? "言语理解" : m.name)}</span>
            </button>`).join("")}
        </div>
        <div class="lens-pills" role="tablist" aria-label="切换讲义视角">
          <button type="button" class="lens-tab ${(state.lens === "read" || state.lens === "gongji") ? "active" : ""}" data-lens="read" onclick="KG.setLens('read')">${readLabel}</button>
          ${szTabHtml}
          <button type="button" class="lens-tab ${state.lens === "gallery" ? "active" : ""}" data-lens="gallery" onclick="KG.setLens('gallery')">图解库 (${totalSvgs})</button>
        </div>
      </div>`;
  }

  function buildTocBookHeadHtml(mod) {
    const lm = getLegacyMod(mod.id);
    const totalSvgs = mod.svgIds.length + (lm.svgIds || []).length + (lm.examSvgIds || []).length;
    const szCount = (SHIZHENG.meta && SHIZHENG.meta.topicCount) || 91;
    const csCount = (CHANGSHI_EXTRA.meta && CHANGSHI_EXTRA.meta.topicCount) || 25;
    const extraMeta = mod.id === "zhengzhi" && szCount ? ` · 时政 ${szCount}` : (mod.id === "changshi" && csCount ? ` · 法规与公基 ${csCount}` : "");
    return `
      <div class="toc-book-eyebrow">${escHtml(mod.anhuiRange)}</div>
      <div class="toc-book-title">${escHtml(mod.name)}</div>
      <div class="toc-book-meta">精编 ${mod.chapters.length} 章${extraMeta} · 图解 ${totalSvgs} 幅</div>`;
  }

  function buildBookmarkBtnHtml(key, modId, lens, refId, title) {
    const saved = !!(state.bookmarks && state.bookmarks[key]);
    return `<button type="button" class="ed-tool-link bm-toggle-btn ${saved ? "is-bookmarked" : ""}" data-bm-key="${escHtml(key)}" data-bm-mod="${escHtml(modId)}" data-bm-lens="${escHtml(lens)}" data-bm-ref="${escHtml(refId)}" data-bm-title="${escHtml(String(title || ""))}" title="${saved ? "取消收藏" : "收藏本篇"}">${saved ? "★ 已收藏" : "☆ 收藏"}</button>`;
  }

  function recordLastRead(info) {
    if (!info || !info.modId) return;
    state.lastRead = { ...info, updatedAt: Date.now() };
  }

  function extractAllSzKeysFromHtml(htmlStr) {
    const out = [];
    const seen = new Set();
    const re = /<mark class="sz-key">([\s\S]*?)<\/mark>/g;
    let m;
    while ((m = re.exec(htmlStr || ""))) {
      const txt = stripHtml(m[1]).replace(/^[，。；：、！？“”"'（）()《》\s]+|[，。；：、！？“”"'（）()《》\s]+$/g, "").trim();
      if (txt.length >= 2 && !seen.has(txt)) { seen.add(txt); out.push(txt); }
    }
    return out;
  }

  function buildMobileLensBarHtml(mod) {
    const lm = getLegacyMod(mod.id);
    const totalSvgs = mod.svgIds.length + (lm.svgIds || []).length + (lm.examSvgIds || []).length;
    const szCount = (SHIZHENG.meta && SHIZHENG.meta.topicCount) || 91;
    const csCount = (CHANGSHI_EXTRA.meta && CHANGSHI_EXTRA.meta.topicCount) || 25;
    const szBtn = mod.id === "zhengzhi" && szCount
      ? `<button type="button" class="btn btn-sm ${state.lens === "shizheng" ? "btn-primary" : ""}" onclick="KG.setLens('shizheng')">时政与定语 (${szCount})</button>`
      : "";
    const readLbl = mod.id === "changshi" ? `精编讲义 (${mod.chapters.length}+${csCount})` : `精编讲义 (${mod.chapters.length})`;
    return `
      <div class="mobile-lens-bar" role="tablist" aria-label="切换讲义视角">
        <button type="button" class="btn btn-sm ${(state.lens === "read" || state.lens === "gongji") ? "btn-primary" : ""}" onclick="KG.setLens('read')">${readLbl}</button>
        ${szBtn}
        <button type="button" class="btn btn-sm ${state.lens === "gallery" ? "btn-primary" : ""}" onclick="KG.setLens('gallery')">图解库 (${totalSvgs})</button>
      </div>`;
  }

  function buildEdToolsHtml(mod) {
    return `
      <div class="ed-tools">
        <button class="ed-tool-link" id="btnFontStep" type="button" onclick="KG.cycleFontScale()" title="切换阅读字号">A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}</button>
        <button class="ed-tool-link" type="button" onclick="window.print()" title="打印当前讲义">打印</button>
        <button class="ed-tool-link" id="btnFocusToggle" type="button" onclick="KG.toggleFocusMode()" title="专注阅读 (快捷键 [)">${state.focusMode ? "退出专注" : "专注"}</button>
        <button class="ed-tool-link is-accent" type="button" onclick="KG.setView('pitfalls',{pitMod:'${mod.id}'})">避坑 (${mod.pitfalls.length})</button>
      </div>`;
  }

  function renderLegacyArticleCard(mod, card, idx, total) {
    const st = getCardMastery(card.id);
    const label = MASTERY_LABELS[st] || MASTERY_LABELS[0];
    const v3ChapIdx = (PLATFORM.kpToV2Chapter && PLATFORM.kpToV2Chapter[card.id]) || 1;
    return `
      <article class="kp-article-card" data-kp-id="${card.id}" id="card-${card.id}">
        <header class="ed-hero">
          <div class="ed-hero-meta">
            <div class="ed-eyebrow">
              <strong>${escHtml(mod.name)}</strong>
              <span>${escHtml(card.code)} · 第 ${idx + 1} / ${total} 节</span>
              <span>约 ${estimateReadMins(card.bodyHtml)} 分钟精读</span>
            </div>
            <div class="ed-tools">
              ${buildBookmarkBtnHtml(`kp_${card.id}`, mod.id, "cards", card.id, `${card.code} ${stripHtml(card.title)}`)}
              <button type="button" class="mastery-btn" data-state="${st}" data-kp-id="${card.id}" onclick="KG.cycleCardMastery('${card.id}', this)">${label}</button>
              <button class="ed-tool-link" id="btnFontStep" type="button" onclick="KG.cycleFontScale()" title="切换阅读字号">A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}</button>
              <button class="ed-tool-link" type="button" onclick="window.print()">打印</button>
            </div>
          </div>
          <h1 class="ed-title">${card.title}</h1>
          <div class="ed-inline-links">
            <span>延伸阅读：</span>
            <button type="button" class="ed-text-link" onclick="KG.setChapter(${v3ChapIdx})">看对应教材第 ${String(v3ChapIdx).padStart(2, "0")} 章</button>
            <span>·</span>
            <button type="button" class="ed-text-link" onclick="KG.setView('pitfalls',{pitMod:'${mod.id}'})">本模块避坑 (${mod.pitfalls.length})</button>
            <span>·</span>
            <button type="button" class="ed-text-link" onclick="KG.setView('situation',{sitModId:'${mod.id}'})">7 年考情</button>
          </div>
        </header>

        ${card.bodyHtml}
      </article>`;
  }

  function getCardsForV2Chapter(modId, chapIdx) {
    const lm = getLegacyMod(modId);
    const map = PLATFORM.kpToV2Chapter || {};
    return (lm.cards || []).filter((c) => Number(map[c.id]) === Number(chapIdx));
  }

  function buildGongwenWorkbenchHtml(gw) {
    if (!gw || !Array.isArray(gw.types)) return "";
    const tab = state.gwTab || "types";
    const active = gw.types.find((t) => t.id === state.gwTypeId) || gw.types[0];
    let panel = "";
    if (tab === "types") {
      const sp = active.sample;
      const sampleHtml = sp ? `
        <div class="gw-block">
          <span class="gw-block-lbl">完整范文示范（按国标红头/白头格式排版）</span>
          <div class="gw-paper">
            ${sp.redhead ? `<div class="gw-paper-redhead">${escHtml(sp.redhead)}</div>` : ""}
            ${sp.num ? `<div class="gw-paper-num">${escHtml(sp.num)}</div>` : ""}
            ${sp.redhead ? `<div class="gw-paper-redline"></div>` : ""}
            ${sp.title ? `<div class="gw-paper-title">${escHtml(sp.title).replace(/\n/g, "<br/>")}</div>` : ""}
            ${sp.dateUnder ? `<div class="gw-paper-date-under">${escHtml(sp.dateUnder)}</div>` : ""}
            ${sp.sal ? `<div class="gw-paper-sal">${escHtml(sp.sal)}</div>` : ""}
            <div class="gw-paper-body">
              ${sp.body.map((p) => `<p>${escHtml(p)}</p>`).join("")}
            </div>
            ${sp.note ? `<div class="gw-paper-note">${escHtml(sp.note).replace(/\n/g, "<br/>")}</div>` : ""}
            ${(sp.sig || sp.date) ? `
              <div class="gw-paper-sign">
                ${sp.sig ? `<div>${escHtml(sp.sig)}</div>` : ""}
                ${sp.date ? `<div>${escHtml(sp.date)}</div>` : ""}
              </div>` : ""}
          </div>
          ${sp.tip ? `<div class="gw-paper-tip">${escHtml(sp.tip)}</div>` : ""}
        </div>` : "";
      panel = `
        <div class="gw-type-pills" role="tablist" aria-label="选择法定公文文种">
          ${gw.types.map((t) => `<button type="button" class="gw-pill ${t.id === active.id ? "active" : ""}" onclick="KG.setGwType('${t.id}')">${escHtml(t.name)}</button>`).join("")}
        </div>
        <section class="gw-detail-card" id="gwDetailCard">
          <div class="gw-detail-head">
            <h2 class="gw-detail-title">${escHtml(active.name)}</h2>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <span class="gw-dir-tag">${escHtml(active.dir)}</span>
              <span class="pill">${escHtml(active.compare)}</span>
            </div>
          </div>
          <div class="gw-block"><span class="gw-block-lbl">法定定义</span><mark class="sz-key">${escHtml(active.def)}</mark></div>
          ${sampleHtml}
          <div class="gw-block">
            <span class="gw-block-lbl">细分类型与常见标题示例</span>
            <ul class="gw-list">${active.subtypes.map((s) => `<li>${escHtml(s)}</li>`).join("")}</ul>
            <div class="gw-ex-list" style="margin-top:8px;">${active.examples.map((ex) => `<div class="gw-ex-item">${escHtml(ex)}</div>`).join("")}</div>
          </div>
          <div class="gw-block"><span class="gw-block-lbl">专属格式考点</span>${escHtml(active.fmt)}</div>
          <div class="mk-trap-box" style="margin:2px 0 0;">
            <div class="mk-trap-head">⚠ 易混辨析与命题设题坑</div>
            <div style="font-size:13px;line-height:1.68;color:var(--text);">${escHtml(active.trap)}</div>
          </div>
        </section>`;
    } else if (tab === "format") {
      panel = `
        <section class="gw-detail-card">
          <div class="gw-block-lbl" style="font-size:13px;color:var(--text);">党政机关公文 A4 红头文件版式结构图解（版心 156×225mm）</div>
          ${gw.formatSvg}
        </section>
        <section class="mk-cmp-section">
          <div class="mk-cmp-title">10 大格式硬数字 &amp; 高频改错示范</div>
          <div class="mk-cmp-wrap">
            <table class="mk-cmp-table">
              <thead><tr><th>格式要素</th><th>标准规范</th><th>高频设错点（必背）</th></tr></thead>
              <tbody>
                ${gw.formatSpecs.map(([k, std, err]) => `<tr><td><mark class="sz-key">${escHtml(k)}</mark></td><td><strong>${escHtml(std)}</strong></td><td>${escHtml(err)}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </section>`;
    } else {
      const r = gw.rules;
      panel = `
        <div class="gw-rule-grid">
          <section class="gw-detail-card">
            <h3 style="margin:0;font-size:15px;">上行文 6 条铁律</h3>
            <ul class="gw-list">${r.up.map((x) => `<li>${escHtml(x)}</li>`).join("")}</ul>
          </section>
          <section class="gw-detail-card">
            <h3 style="margin:0;font-size:15px;">6 种允许越级行文情形（多选高频）</h3>
            <ul class="gw-list">${r.skip.map((x) => `<li>${escHtml(x)}</li>`).join("")}</ul>
          </section>
        </div>
        <section class="mk-trap-box" style="margin:0;">
          <div class="mk-trap-head">⚠ 联合行文与内设机构红线</div>
          <ul class="mk-trap-list">${r.joint.map((x) => `<li>${escHtml(x)}</li>`).join("")}</ul>
        </section>
        <section class="mk-cmp-section">
          <div class="mk-cmp-title">公文处理必背批准/决定主体对照表</div>
          <div class="mk-cmp-wrap">
            <table class="mk-cmp-table">
              <thead><tr><th>公文处理事项</th><th>法定主体 / 核心效力</th></tr></thead>
              <tbody>
                ${r.handling.map(([k, v]) => `<tr><td><mark class="sz-key">${escHtml(k)}</mark></td><td>${escHtml(v)}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>
        </section>`;
    }
    return `
      <div class="gw-wb" id="gwWorkbench">
        <div class="gw-tabs" role="tablist" aria-label="公文知识模块">
          <button type="button" class="gw-tab ${tab === "types" ? "active" : ""}" onclick="KG.setGwTab('types')">15 种法定公文精讲</button>
          <button type="button" class="gw-tab ${tab === "format" ? "active" : ""}" onclick="KG.setGwTab('format')">红头文件格式与图解</button>
          <button type="button" class="gw-tab ${tab === "rules" ? "active" : ""}" onclick="KG.setGwTab('rules')">行文规则与处理红线</button>
        </div>
        ${panel}
      </div>`;
  }

  function buildAcademyMainContent(mod, chap) {
    const lm = getLegacyMod(mod.id);
    const mobileBar = buildMobileLensBarHtml(mod);

    if (isSpecialTopicLens(mod.id, state.lens)) {
      const pk = getSpecialPack(state.lens);
      if (!pk.data.parts || !pk.data.parts.length) {
        const loader = pk.lens === "gongji" ? ensureChangshiExtraLoaded() : ensureShizhengLoaded();
        loader.then(() => {
          if (state.view === "lectures" && isSpecialTopicLens(state.modId, state.lens)) {
            patchAcademyShell({ lensChanged: true });
          }
        }).catch(() => {
          const ce = document.getElementById("academyContent");
          if (ce) ce.innerHTML = `${mobileBar}<div class="sec-card">专题数据加载失败，请刷新重试。</div>`;
        });
        return `${mobileBar}<div class="sec-card" style="text-align:center;color:var(--text-muted);padding:36px 16px;">正在按需加载「${escHtml(pk.eyebrow)}」…</div>`;
      }
      const all = pk.all;
      const active = pk.active;
      if (!active) return `${mobileBar}<div class="sec-card">暂无专题内容。</div>`;
      const idx = Math.max(0, all.findIndex((t) => t.id === active.id));
      const prev = idx > 0 ? all[idx - 1] : null;
      const next = idx < all.length - 1 ? all[idx + 1] : null;
      if (active.gongwenWorkbench) {
        const bmBtnGw = buildBookmarkBtnHtml(`${pk.bmPrefix}${active.id}`, pk.modId, pk.lens, active.id, `${active.code} ${active.title}`);
        return `
          ${mobileBar}
          ${buildResumePillHtml()}
          <article class="sz-article ${state.szOnlyKeys ? "sz-only-keys" : ""} ${state.szCloze ? "sz-cloze-mode" : ""}" data-sz-id="${active.id}">
            <header class="ed-hero">
              <div class="ed-hero-meta">
                <div class="ed-eyebrow">
                  <strong>${escHtml(pk.eyebrow)}</strong>
                  <span>${escHtml(active.partNum)} ${escHtml(active.partTitle)}</span>
                  <span>15 文种可点选精讲 · 含红头文件图解</span>
                </div>
                <div class="ed-tools">
                  ${bmBtnGw}
                  <button class="ed-tool-link ${state.szCloze ? "is-sz-active" : ""}" type="button" onclick="KG.toggleSzCloze()">${state.szCloze ? "退出挖空" : "挖空背诵"}</button>
                  <button class="ed-tool-link" id="btnFontStep" type="button" onclick="KG.cycleFontScale()">A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}</button>
                  <button class="ed-tool-link" type="button" onclick="window.print()">打印</button>
                </div>
              </div>
              <h1 class="ed-title">${escHtml(active.code)} · ${escHtml(active.title)}</h1>
              <div class="sz-meta-strip">
                <span class="sz-meta-dot" aria-hidden="true"></span>
                <span>点选任意文种查看定义、细分类型、官方示例标题、专属格式与易混坑点</span>
              </div>
              ${state.szCloze ? `<div class="sz-cloze-hint">已开启挖空背诵：点击任意蓝色遮罩逐个揭晓答案 <button type="button" class="ed-text-link" onclick="KG.revealAllSzCloze()">全部揭晓</button></div>` : ""}
            </header>
            ${buildGongwenWorkbenchHtml(active.gongwenWorkbench)}
          </article>
          <nav class="ed-chapter-pager" aria-label="专题翻页">
            <button type="button" class="ed-pager-btn" ${prev ? "" : "disabled"} onclick="KG.stepSzTopic(-1)">
              <span class="ed-pager-lbl">← 上一专题</span>
              <span class="ed-pager-title">${prev ? `${escHtml(prev.code)} ${escHtml(prev.title)}` : "已是第一专题"}</span>
            </button>
            <button type="button" class="ed-pager-btn is-next" ${next ? "" : "disabled"} onclick="KG.stepSzTopic(1)">
              <span class="ed-pager-lbl">下一专题 →</span>
              <span class="ed-pager-title">${next ? `${escHtml(next.code)} ${escHtml(next.title)}` : "已是最新专题"}</span>
            </button>
          </nav>`;
      }
      const mins = Math.max(1, Math.round((active.charCount || 300) / 420));
      const fullKeys = extractAllSzKeysFromHtml(active.html);
      const dispKeys = state.szKeysExpanded ? fullKeys : (active.keyPoints && active.keyPoints.length ? active.keyPoints : fullKeys.slice(0, 28));
      const hasMoreKeys = fullKeys.length > (active.keyPoints ? active.keyPoints.length : 28);
      const trapsHtml = (active.trapPoints && active.trapPoints.length) ? `
        <section class="mk-trap-box" aria-label="本篇高频设题坑点速览">
          <div class="mk-trap-head">⚠ 本篇高频设题坑点速览（${active.trapPoints.length} 条）</div>
          <ul class="mk-trap-list">
            ${active.trapPoints.map((tp) => `<li>${escHtml(tp)}</li>`).join("")}
          </ul>
        </section>` : "";
      const cmpHtml = active.quickTableHtml ? `
        <section class="mk-cmp-section">
          <div class="mk-cmp-title">${escHtml(active.quickTableTitle || "一页易混对比速查表")}</div>
          ${active.quickTableHtml}
        </section>` : "";
      const keysHtml = dispKeys.length ? `
        <section class="sz-keys-box" aria-label="本专题核心考点词速览">
          <div class="sz-keys-head">
            <span>核心蓝字考点词（${fullKeys.length || dispKeys.length} 处）</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${hasMoreKeys ? `<button type="button" class="ed-tool-link" onclick="KG.toggleSzKeysExpand()">${state.szKeysExpanded ? "收起 ▴" : `展开全部 ${fullKeys.length} 处 ▾`}</button>` : ""}
              <button type="button" class="ed-tool-link ${state.szCloze ? "is-sz-active" : ""}" onclick="KG.toggleSzCloze()">${state.szCloze ? "退出挖空" : "挖空背诵"}</button>
            </div>
          </div>
          <div class="sz-keys-list">
            ${dispKeys.map((k) => `<span class="sz-key-chip">${escHtml(k)}</span>`).join("")}
          </div>
        </section>` : "";
      const proseBlock = active.collapseBodyByDefault
        ? `<details class="mk-prose-collapse"><summary><span>展开完整精讲原文（约 ${mins} 分钟）</span><span>展开 ▾</span></summary><div class="mk-prose-collapse-body sz-prose">${active.html}</div></details>`
        : `<div class="sz-prose">${active.html}</div>`;
      const bmBtn = buildBookmarkBtnHtml(`${pk.bmPrefix}${active.id}`, pk.modId, pk.lens, active.id, `${active.code} ${active.title}`);
      return `
        ${mobileBar}
        ${buildResumePillHtml()}
        <article class="sz-article ${state.szOnlyKeys ? "sz-only-keys" : ""} ${state.szCloze ? "sz-cloze-mode" : ""}" data-sz-id="${active.id}">
          <header class="ed-hero">
            <div class="ed-hero-meta">
              <div class="ed-eyebrow">
                <strong>${escHtml(pk.eyebrow)}</strong>
                <span>${escHtml(active.partNum)} ${escHtml(active.partTitle)}</span>
                <span>约 ${mins} 分钟精读</span>
              </div>
              <div class="ed-tools">
                ${bmBtn}
                <button class="ed-tool-link ${state.szCloze ? "is-sz-active" : ""}" type="button" onclick="KG.toggleSzCloze()" title="遮住蓝字考点词，点击逐个揭晓">${state.szCloze ? "退出挖空" : "挖空背诵"}</button>
                <button class="ed-tool-link ${state.szOnlyKeys ? "is-sz-active" : ""}" type="button" onclick="KG.toggleSzOnlyKeys()" title="弱化一般表述，突出蓝字考点与琥珀陷阱">${state.szOnlyKeys ? "恢复全文" : "只看重点"}</button>
                <button class="ed-tool-link" id="btnFontStep" type="button" onclick="KG.cycleFontScale()" title="切换阅读字号">A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}</button>
                <button class="ed-tool-link" type="button" onclick="window.print()" title="打印当前专题">打印</button>
              </div>
            </div>
            <h1 class="ed-title">${escHtml(active.code)} · ${escHtml(active.title)}</h1>
            <div class="sz-meta-strip">
              <span class="sz-meta-dot" aria-hidden="true"></span>
              <span>${escHtml(pk.stripTxt)}</span>
            </div>
            ${state.szCloze ? `<div class="sz-cloze-hint">已开启挖空背诵：点击任意蓝色遮罩逐个揭晓答案 <button type="button" class="ed-text-link" onclick="KG.revealAllSzCloze()">全部揭晓</button></div>` : ""}
          </header>
          ${cmpHtml}
          ${trapsHtml}
          ${keysHtml}
          ${proseBlock}
          <div class="sz-footer-note">
            <span>${escHtml(pk.footLeft)} · 第 ${idx + 1} / ${all.length} 专题</span>
            <span>${escHtml((pk.data.meta && pk.data.meta.rangeLabel) || "")}</span>
          </div>
        </article>
        <nav class="ed-chapter-pager" aria-label="专题翻页">
          <button type="button" class="ed-pager-btn" ${prev ? "" : "disabled"} onclick="KG.stepSzTopic(-1)">
            <span class="ed-pager-lbl">← 上一专题</span>
            <span class="ed-pager-title">${prev ? `${escHtml(prev.code)} ${escHtml(prev.title)}` : "已是第一专题"}</span>
          </button>
          <button type="button" class="ed-pager-btn is-next" ${next ? "" : "disabled"} onclick="KG.stepSzTopic(1)">
            <span class="ed-pager-lbl">下一专题 →</span>
            <span class="ed-pager-title">${next ? `${escHtml(next.code)} ${escHtml(next.title)}` : "已是最新专题"}</span>
          </button>
        </nav>`;
    }

    if (state.lens === "cards") {
      const cards = lm.cards || [];
      if (!cards.length) return `${mobileBar}<div class="sec-card">本模块暂无考点精讲。</div>`;
      if (state.kpExpandAll) {
        const filtered = cards.filter((c) => (state.kpFilter === "all" ? true : String(getCardMastery(c.id)) === String(state.kpFilter)));
        const shown = filtered.length ? filtered : cards;
        return `
          ${mobileBar}
          <header class="ed-hero">
            <div class="ed-hero-meta">
              <div class="ed-eyebrow"><strong>${escHtml(mod.name)}</strong><span>全部 ${shown.length} 节考点精讲</span></div>
              <button class="ed-tool-link is-accent" type="button" onclick="KG.toggleKpExpand()">切回单节精读</button>
            </div>
            <h1 class="ed-title">${escHtml(mod.name)} · 考点精讲合集</h1>
          </header>
          ${shown.map((c) => renderLegacyArticleCard(mod, c, cards.findIndex((x) => x.id === c.id), cards.length)).join("")}`;
      }
      const activeCard = getActiveCard(mod.id) || cards[0];
      const activeIdx = Math.max(0, cards.findIndex((c) => c.id === activeCard.id));
      const prevCard = activeIdx > 0 ? cards[activeIdx - 1] : null;
      const nextCard = activeIdx < cards.length - 1 ? cards[activeIdx + 1] : null;
      return `
        ${mobileBar}
        ${renderLegacyArticleCard(mod, activeCard, activeIdx, cards.length)}
        <nav class="ed-chapter-pager" aria-label="章节翻页">
          <button type="button" class="ed-pager-btn" ${prevCard ? "" : "disabled"} onclick="KG.stepCard(-1)">
            <span class="ed-pager-lbl">← 上一节</span>
            <span class="ed-pager-title">${prevCard ? `${escHtml(prevCard.code)} ${escHtml(stripHtml(prevCard.title))}` : "已是第一节"}</span>
          </button>
          <button type="button" class="ed-pager-btn is-next" ${nextCard ? "" : "disabled"} onclick="KG.stepCard(1)">
            <span class="ed-pager-lbl">下一节 →</span>
            <span class="ed-pager-title">${nextCard ? `${escHtml(nextCard.code)} ${escHtml(stripHtml(nextCard.title))}` : "已是最后一节"}</span>
          </button>
        </nav>`;
    }

    if (state.lens === "read") {
      const chapMins = estimateReadMins(chap.sections.map((s) => s.html).join(" "));
      const chapRefs = getCardRefsForChapter(mod.id, state.chapterIdx);
      const chapNum = formatChapNum(chap.title, state.chapterIdx);
      const chapLabel = chapNum === "00" ? "卷首实证" : chapNum === "附" ? "附录速背" : `第 ${chapNum} 章`;
      const prevChap = state.chapterIdx > 0 ? mod.chapters[state.chapterIdx - 1] : null;
      const nextChap = state.chapterIdx < mod.chapters.length - 1 ? mod.chapters[state.chapterIdx + 1] : null;
      const crossLink = (mod.id === "zhengzhi" && state.chapterIdx === 1)
        ? `<div class="ed-cross-link-strip"><span>需要 2025.10–2026.12 完整时政原文、中央经济工作会议与 18 组定语挖空背诵？</span><button type="button" onclick="KG.setLens('shizheng')">前往「时政与定语 (${(SHIZHENG.meta && SHIZHENG.meta.topicCount) || 88})」→</button></div>`
        : "";
      const refDrawer = chapRefs.length ? `
        <details class="chap-ref-drawer" id="chapRefDrawer" data-mod-id="${mod.id}" data-chap-idx="${state.chapterIdx}">
          <summary><span>附：本章配套速查卡与随堂图解（${chapRefs.length} 节 · 含精编对照表与矢量图）</span><span>展开查看 ▾</span></summary>
          <div class="chap-ref-body" id="chapRefBody"><div class="chap-ref-loading">展开时自动按需加载速查表与图解…</div></div>
        </details>` : "";
      return `
        ${mobileBar}
        ${buildResumePillHtml()}
        <header class="ed-hero">
          <div class="ed-hero-meta">
            <div class="ed-eyebrow">
              <strong>${escHtml(mod.name)}</strong>
              <span>${chapLabel}</span>
              <span>共 ${chap.sections.length} 节 · 约 ${chapMins} 分钟精读</span>
            </div>
            <div class="ed-tools">
              ${buildBookmarkBtnHtml(`ch_${mod.id}_${state.chapterIdx}`, mod.id, "read", String(state.chapterIdx), `${mod.shortName} · ${formatShortChapTitle(chap.title)}`)}
              <button type="button" class="ed-tool-link ${state.chapRead && state.chapRead[`${mod.id}_${state.chapterIdx}`] ? "is-sz-active" : ""}" id="btnChapReadToggle" onclick="KG.toggleChapRead('${mod.id}', ${state.chapterIdx})" title="标记本章已读，同步计入行测考情进度">${state.chapRead && state.chapRead[`${mod.id}_${state.chapterIdx}`] ? "✓ 已读" : "○ 标记已读"}</button>
              <button class="ed-tool-link" id="btnFontStep" type="button" onclick="KG.cycleFontScale()" title="切换阅读字号">A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}</button>
              <button class="ed-tool-link" type="button" onclick="window.print()" title="打印当前讲义">打印</button>
              <button class="ed-tool-link" id="btnFocusToggle" type="button" onclick="KG.toggleFocusMode()" title="专注阅读 (快捷键 [)">${state.focusMode ? "退出专注" : "专注"}</button>
              <button class="ed-tool-link is-accent" type="button" onclick="KG.setView('pitfalls',{pitMod:'${mod.id}'})">避坑 (${mod.pitfalls.length})</button>
            </div>
          </div>
          <h1 class="ed-title">${escHtml(formatShortChapTitle(chap.title))}</h1>
          ${crossLink}
        </header>
        ${chap.sections.map((sec) => `
          <section class="sec-card" id="sec-${sec.id}">
            <h2 class="sec-heading">${sec.title}</h2>
            ${sec.html}
          </section>`).join("")}
        ${refDrawer}
        <nav class="ed-chapter-pager" aria-label="章节翻页">
          <button type="button" class="ed-pager-btn" ${prevChap ? "" : "disabled"} onclick="KG.stepChapter(-1)">
            <span class="ed-pager-lbl">← 上一章</span>
            <span class="ed-pager-title">${prevChap ? escHtml(formatShortChapTitle(prevChap.title)) : "已是卷首"}</span>
          </button>
          <button type="button" class="ed-pager-btn is-next" ${nextChap ? "" : "disabled"} onclick="KG.stepChapter(1)">
            <span class="ed-pager-lbl">下一章 →</span>
            <span class="ed-pager-title">${nextChap ? escHtml(formatShortChapTitle(nextChap.title)) : "已是附录"}</span>
          </button>
        </nav>`;
    }

    // lens === "gallery"
    const studySvgs = lm.svgIds || [];
    const examSvgs = lm.examSvgIds || [];
    const gf = state.galleryFilter || "all";
    const totalAll = mod.svgIds.length + studySvgs.length + examSvgs.length;
    return `
      ${mobileBar}
      <header class="ed-hero">
        <div class="ed-hero-meta">
          <div class="ed-eyebrow">
            <strong>${escHtml(mod.name)}</strong>
            <span>高清矢量图解库 · 共 ${totalAll} 幅</span>
          </div>
          ${buildEdToolsHtml(mod)}
        </div>
        <h1 class="ed-title">${escHtml(mod.name)} · 矢量图解与考情图谱</h1>
        <div class="ed-inline-links">
          <span>点击任意图解可全屏放大、无级缩放与左右翻图。</span>
        </div>
      </header>
      <div class="gallery-filter-bar" id="galleryFilterBar">
        <button type="button" class="btn btn-sm ${gf === "all" ? "btn-primary" : ""}" onclick="KG.setGalleryFilter('all')">全部图解 (${totalAll})</button>
        <button type="button" class="btn btn-sm ${gf === "v2" ? "btn-primary" : ""}" onclick="KG.setGalleryFilter('v2')">核心图谱 (${mod.svgIds.length})</button>
        ${studySvgs.length ? `<button type="button" class="btn btn-sm ${gf === "study" ? "btn-primary" : ""}" onclick="KG.setGalleryFilter('study')">随堂图解 (${studySvgs.length})</button>` : ""}
        ${examSvgs.length ? `<button type="button" class="btn btn-sm ${gf === "exam" ? "btn-primary" : ""}" onclick="KG.setGalleryFilter('exam')">7年考情图解 (${examSvgs.length})</button>` : ""}
      </div>
      ${(gf === "all" || gf === "v2") ? `
      <section class="sec-card" id="gal-sec-v2">
        <div class="svg-gallery-heading">
          <h2 class="sec-heading" style="margin:0;">核心知识图谱（${mod.svgIds.length} 幅）</h2>
          <span class="pill pill-accent">核心图谱</span>
        </div>
        <div class="grid-auto">
          ${mod.svgIds.map((sid) => {
            const info = DATA.svgs[sid];
            return `<div class="web-svg-card" style="margin:0;" data-svg-id="${sid}"><div class="web-svg-head"><span>${escHtml(decodeHtml(info.title))}</span><span class="svg-zoom-hint">放大 ↗</span></div><div class="web-svg-body">${info.svg}</div></div>`;
          }).join("")}
        </div>
      </section>` : ""}
      ${studySvgs.length && (gf === "all" || gf === "study") ? `
        <section class="sec-card" id="gal-sec-study">
          <div class="svg-gallery-heading"><h2 class="sec-heading" style="margin:0;">考点随堂图解（${studySvgs.length} 幅）</h2><span class="pill">随堂图解</span></div>
          <div class="grid-auto">
            ${studySvgs.map((sid) => {
              const info = LEGACY.svgs[sid];
              return `<div class="web-svg-card" style="margin:0;" data-svg-id="${sid}"><div class="web-svg-head"><span>${escHtml(decodeHtml(info.title))}</span><span class="svg-zoom-hint">放大 ↗</span></div><div class="web-svg-body">${info.svg}</div></div>`;
            }).join("")}
          </div>
        </section>` : ""}
      ${examSvgs.length && (gf === "all" || gf === "exam") ? `
        <section class="sec-card" id="gal-sec-exam">
          <div class="svg-gallery-heading"><h2 class="sec-heading" style="margin:0;">安徽 7 年考情图解（${examSvgs.length} 幅）</h2><span class="pill">考情图解</span></div>
          <div class="grid-auto">
            ${examSvgs.map((sid) => {
              const info = LEGACY.svgs[sid];
              return `<div class="web-svg-card" style="margin:0;" data-svg-id="${sid}"><div class="web-svg-head"><span>${escHtml(decodeHtml(info.title))}</span><span class="svg-zoom-hint">放大 ↗</span></div><div class="web-svg-body">${info.svg}</div></div>`;
            }).join("")}
          </div>
        </section>` : ""}`;
  }

  function buildChapTreeHtml(mod) {
    const lm = getLegacyMod(mod.id);
    if (state.lens === "shizheng" && mod.id === "zhengzhi") {
      const pk = getSpecialPack("shizheng");
      if (!pk.data.parts || !pk.data.parts.length) {
        return `<div style="padding:12px;font-size:12.5px;color:var(--text-muted);">正在加载时政目录…</div>`;
      }
      const kw = (state.szSearch || "").trim().toLowerCase();
      const active = pk.active;
      const searchBox = `
        <div class="sz-search-wrap">
          <input type="search" class="sz-search-input" id="szTocSearch" value="${escHtml(state.szSearch || "")}" placeholder="${escHtml(pk.searchPh)}" oninput="KG.setSzSearch(this.value)" autocomplete="off" />
        </div>`;
      const groups = (pk.data.parts || []).map((pt, pIdx) => {
        const items = (pt.topics || []).filter((tp) => {
          if (!kw) return true;
          const hay = `${pt.num} ${pt.title} ${tp.code} ${tp.title} ${(tp.keyPoints || []).join(" ")} ${(tp.trapPoints || []).join(" ")}`.toLowerCase();
          return hay.includes(kw);
        });
        if (!items.length) return "";
        const hasAct = active && items.some((t) => t.id === active.id);
        return `
          <details class="ed-toc-group" ${kw || hasAct || (!active && pIdx === 0) ? "open" : ""}>
            <summary><span>${escHtml(pt.num)} ${escHtml(pt.title)}</span><span style="font-size:11px;color:var(--text-muted);">${items.length}</span></summary>
            <div class="ed-toc-group-body">
              ${items.map((tp) => {
                const isAct = active && active.id === tp.id;
                return `
                  <button type="button" class="kp-tree-btn ${isAct ? "active" : ""}" data-sz-id="${tp.id}" onclick="KG.setSzTopic('${tp.id}')" title="${escHtml(tp.code + ' ' + tp.title)}">
                    <span class="kp-tree-label"><span class="sz-toc-code">${escHtml(tp.code)}</span>${escHtml(tp.title)}${tp.isNew ? `<span class="mk-new-dot">新</span>` : ""}</span>
                  </button>`;
              }).join("")}
            </div>
          </details>`;
      }).filter(Boolean).join("");
      const bmItems = Object.values(state.bookmarks || {}).filter((b) => b && b.modId === pk.modId && b.lens === "shizheng");
      const bmBlock = bmItems.length ? `
        <details class="ed-toc-group" open>
          <summary><span>★ 已收藏专题</span><span style="font-size:11px;color:var(--text-muted);">${bmItems.length}</span></summary>
          <div class="ed-toc-group-body">
            ${bmItems.map((b) => `<button type="button" class="kp-tree-btn ${active && active.id === b.refId ? "active" : ""}" onclick="KG.setSzTopic('${jsSafeId(b.refId)}')"><span class="kp-tree-label">★ ${escHtml(b.title)}</span></button>`).join("")}
          </div>
        </details>` : "";
      return `${searchBox}${bmBlock}${groups || `<div style="padding:10px;font-size:12px;color:var(--text-muted);">${escHtml(pk.emptyMsg)}</div>`}`;
    }

    if (state.lens === "cards" && lm.cards.length) {
      const cards = lm.cards;
      const activeCard = getActiveCard(mod.id) || cards[0];
      const filtered = cards.filter((c) => (state.kpFilter === "all" ? true : String(getCardMastery(c.id)) === String(state.kpFilter)));
      const groups = [];
      lm.chapters.forEach((ch) => {
        const items = filtered.filter((c) => c.chapterIdx === ch.idx);
        if (items.length) groups.push({ title: ch.title, items });
      });

      return `
        <div class="ed-kp-filter-row">
          <button type="button" class="ed-kp-filter ${state.kpFilter === "all" ? "active" : ""}" data-kp-filter="all" onclick="KG.setKpFilter('all')">全部 (${cards.length})</button>
          <button type="button" class="ed-kp-filter ${state.kpFilter === "0" ? "active" : ""}" data-kp-filter="0" onclick="KG.setKpFilter('0')">未读</button>
          <button type="button" class="ed-kp-filter ${state.kpFilter === "1" ? "active" : ""}" data-kp-filter="1" onclick="KG.setKpFilter('1')">巩固</button>
          <button type="button" class="ed-kp-filter ${state.kpFilter === "2" ? "active" : ""}" data-kp-filter="2" onclick="KG.setKpFilter('2')">掌握</button>
        </div>
        ${groups.length ? groups.map((g, gIdx) => {
          const hasActive = activeCard && g.items.some((c) => c.id === activeCard.id);
          return `
            <details class="ed-toc-group" ${hasActive || (!activeCard && gIdx === 0) ? "open" : ""}>
              <summary><span>${escHtml(g.title)}</span><span style="font-size:11px;color:var(--text-muted);">${g.items.length}</span></summary>
              <div class="ed-toc-group-body">
                ${g.items.map((c) => {
                  const st = getCardMastery(c.id);
                  const isAct = activeCard && activeCard.id === c.id;
                  return `
                    <button type="button" class="kp-tree-btn ${isAct ? "active" : ""}" data-kp-id="${c.id}" onclick="KG.setCard('${c.id}')" title="${escHtml(c.code + ' ' + c.title)}">
                      <span class="kp-tree-label"><span class="kp-code-plain">${escHtml(c.code)}</span>${escHtml(c.title)}</span>
                      <span class="kp-state-dot" data-state="${st}" data-kp-id="${c.id}"></span>
                    </button>`;
                }).join("")}
              </div>
            </details>`;
        }).join("") : `<div style="padding:10px;font-size:12px;color:var(--text-muted);">当前筛选下暂无考点。</div>`}`;
    }

    if (state.lens === "gallery") {
      const gf = state.galleryFilter || "all";
      const studyCnt = (lm.svgIds || []).length;
      const examCnt = (lm.examSvgIds || []).length;
      const totalCnt = mod.svgIds.length + studyCnt + examCnt;
      const items = [
        { key: "all", num: "01", label: `全部图解（${totalCnt}）` },
        { key: "v2", num: "02", label: `核心图谱（${mod.svgIds.length}）` },
      ];
      if (studyCnt) items.push({ key: "study", num: "03", label: `随堂图解（${studyCnt}）` });
      if (examCnt) items.push({ key: "exam", num: String(items.length + 1).padStart(2, "0"), label: `7 年考情图解（${examCnt}）` });
      return items.map((it) => `
        <button type="button" class="ed-chap-item ${gf === it.key ? "active" : ""}" onclick="KG.setGalleryFilter('${it.key}')">
          <span class="ed-chap-num">${it.num}</span>
          <span class="ed-chap-label">${escHtml(it.label)}</span>
        </button>`).join("");
    }

    const mainChaps = mod.chapters.map((c, idx) => {
      const isAct = idx === state.chapterIdx && state.lens === "read";
      const num = formatChapNum(c.title, idx);
      const shortTitle = formatShortChapTitle(c.title);
      return `
        <button type="button" class="ed-chap-item ${isAct ? "active" : ""}" data-chap-idx="${idx}" onclick="KG.setChapter(${idx})" title="${escHtml(c.title)}">
          <span class="ed-chap-num">${num}</span>
          <span class="ed-chap-label">${escHtml(shortTitle)}</span>
        </button>
        ${isAct && c.sections && c.sections.length ? `
          <div class="ed-toc-sublist" aria-label="本章小节">
            ${c.sections.map((sec) => `
              <a class="ed-toc-sublink" href="#sec-${sec.id}" onclick="KG.scrollToSec('sec-${sec.id}',event)">${escHtml(stripHtml(String(sec.title || "").replace(/<span\s+class="tag[^"]*"[^>]*>[\s\S]*?<\/span>/gi, "")))}</a>
            `).join("")}
          </div>` : ""}`;
    }).join("");

    // Unify 常识判断 → 15 公基法规与跨科增补 topics right inside the SAME left TOC tree!
    if (mod.id === "changshi") {
      if (!CHANGSHI_EXTRA.parts || !CHANGSHI_EXTRA.parts.length) {
        ensureChangshiExtraLoaded().then(() => {
          const ct = document.getElementById("chapTree");
          if (ct && state.modId === "changshi" && state.lens !== "gallery") ct.innerHTML = buildChapTreeHtml(getMod("changshi"));
        }).catch(() => {});
        return `${mainChaps}<div class="toc-section-divider">现行法规与公基增补（按需加载中…）</div>`;
      }
      const actId = state.lens === "gongji" ? state.csExtraId : "";
      const csGroups = CHANGSHI_EXTRA.parts.map((pt) => {
        const hasAct = actId && pt.topics.some((t) => t.id === actId);
        return `
          <details class="ed-toc-group" ${hasAct ? "open" : ""}>
            <summary><span>${escHtml(pt.title)}</span><span style="font-size:11px;color:var(--text-muted);">${pt.topics.length}</span></summary>
            <div class="ed-toc-group-body">
              ${pt.topics.map((tp) => `
                <button type="button" class="kp-tree-btn ${actId === tp.id ? "active" : ""}" data-sz-id="${tp.id}" onclick="KG.setCsExtraTopic('${tp.id}')" title="${escHtml(tp.code + ' ' + tp.title)}">
                  <span class="kp-tree-label"><span class="sz-toc-code">${escHtml(tp.code)}</span>${escHtml(tp.title)}</span>
                </button>`).join("")}
            </div>
          </details>`;
      }).join("");
      const csBmItems = Object.values(state.bookmarks || {}).filter((b) => b && b.modId === "changshi" && b.lens === "gongji");
      const csBmBlock = csBmItems.length ? `
        <details class="ed-toc-group" open>
          <summary><span>★ 已收藏法规/增补</span><span style="font-size:11px;color:var(--text-muted);">${csBmItems.length}</span></summary>
          <div class="ed-toc-group-body">
            ${csBmItems.map((b) => `<button type="button" class="kp-tree-btn ${actId === b.refId ? "active" : ""}" onclick="KG.setCsExtraTopic('${jsSafeId(b.refId)}')"><span class="kp-tree-label">★ ${escHtml(b.title)}</span></button>`).join("")}
          </div>
        </details>` : "";
      const csAllCnt = CHANGSHI_EXTRA.parts.reduce((a, pt) => a + (pt.topics || []).length, 0);
      return `${mainChaps}<div class="toc-section-divider">现行法规与公基增补（${csAllCnt}）</div>${csBmBlock}${csGroups}`;
    }
    return mainChaps;
  }

  function updateAcademyRightProgress() { /* V6.0 streamlined 2-col layout */ }

  function syncAcademyNavState() {
    const mod = getMod(state.modId);
    const activeCard = getActiveCard(mod.id);
    document.querySelectorAll("#moduleStripBar .mod-strip-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.modId === mod.id);
    });
    const actModTab = document.querySelector("#moduleStripBar .mod-strip-tab.active");
    if (actModTab && window.innerWidth <= 900) {
      actModTab.scrollIntoView({ inline: "center", block: "nearest" });
    }
    document.querySelectorAll("#moduleStripBar .lens-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.lens === state.lens);
    });
    document.querySelectorAll("#chapTree .kp-tree-btn").forEach((b) => {
      if (b.dataset.szId) {
        b.classList.toggle("active", state.lens === "shizheng" && b.dataset.szId === state.szTopicId);
      } else {
        b.classList.toggle("active", activeCard && b.dataset.kpId === activeCard.id);
      }
    });
  }

  function patchAcademyShell({ modChanged = false, chapChanged = false, cardChanged = false, lensChanged = false } = {}) {
    state.chapterIdx = clampChapterIdx(state.modId, state.chapterIdx);
    const mod = getMod(state.modId);
    const chap = mod.chapters[state.chapterIdx] || mod.chapters[0];
    const shell = document.getElementById("academyShell");
    if (shell) shell.setAttribute("data-mod", mod.id);
    document.documentElement.setAttribute("data-mod", mod.id);

    if (modChanged) {
      const strip = document.getElementById("moduleStripBar");
      if (strip) strip.outerHTML = buildModuleStripHtml(mod);
      const head = document.getElementById("tocBookHead");
      if (head) head.innerHTML = buildTocBookHeadHtml(mod);
    }

    if (modChanged || chapChanged || lensChanged || cardChanged) {
      const chapTree = document.getElementById("chapTree");
      if (chapTree) chapTree.innerHTML = buildChapTreeHtml(mod);
      syncAcademyNavState();
      const contentEl = document.getElementById("academyContent");
      if (contentEl) {
        contentEl.classList.toggle("is-wide", state.lens === "gallery");
        contentEl.innerHTML = buildAcademyMainContent(mod, chap);
        triggerEnter(contentEl);
        enhanceHandbookContent();
      }
    }
  }

  function renderLectures() {
    if (state.subject === "shenlun") return renderShenlunHandbook("lectures");

    state.chapterIdx = clampChapterIdx(state.modId, state.chapterIdx);
    const mod = getMod(state.modId);
    const chap = mod.chapters[state.chapterIdx] || mod.chapters[0];

    return `
      ${buildModuleStripHtml(mod)}
      <div class="academy-layout panel-enter" id="academyShell" data-mod="${mod.id}">
        <aside class="left-rail" id="academyLeftRail" aria-label="章节目录">
          <div class="toc-book-head" id="tocBookHead">
            ${buildTocBookHeadHtml(mod)}
          </div>
          <div class="chap-tree" id="chapTree">
            ${buildChapTreeHtml(mod)}
          </div>
        </aside>

        <div class="main-canvas">
          <article class="ed-article ${state.lens === "gallery" ? "is-wide" : ""}" id="academyContent">
            ${buildAcademyMainContent(mod, chap)}
          </article>
        </div>
      </div>`;
  }

  /* ====== VIEW 3: 避坑指南 (36 原站高频坑 + 269 V3 权威避坑 = 305 条) ====== */
  function classifyPitfallSeverity(item) {
    if (item.kind === "legacy") return { level: "high", label: "红线高危" };
    const txt = `${item.name || ""} ${item.plainText || ""}`;
    if (txt.includes("红线高危")) return { level: "high", label: "红线高危" };
    if (txt.includes("高频偷换")) return { level: "mid", label: "高频偷换" };
    if (txt.includes("精度提醒")) return { level: "low", label: "精度提醒" };
    if (/2027|深圳|红线|杀手|必错|反直觉|偷换|名义|年均|几何概型|绝对/.test(txt)) {
      return { level: "high", label: "红线高危" };
    }
    if (/混|反|倒|错|误|偏|漏|换算|边界|区间|并列/.test(item.name)) {
      return { level: "mid", label: "高频偷换" };
    }
    return { level: "low", label: "精度提醒" };
  }

  function getPitMastery(uid) {
    if (state.pitMastery && state.pitMastery[uid] != null) return Number(state.pitMastery[uid]) || 0;
    return state.clearedPits && state.clearedPits[uid] ? 2 : 0;
  }

  const PIT_STATE_LABELS = { 0: "未排雷", 1: "易忘", 2: "已吃透 ✓" };

  const LEGACY_PIT_CHAP_MAP = {
    "pf-0-1": 1, "pf-0-2": 1, "pf-0-3": 4, "pf-0-4": 2, "pf-0-5": 2, "pf-0-6": 3,
    "pf-1-1": 2, "pf-1-2": 2, "pf-1-3": 4, "pf-1-4": 3, "pf-1-5": 1, "pf-1-6": 1,
    "pf-2-1": 3, "pf-2-2": 3, "pf-2-3": 4, "pf-2-4": 4, "pf-2-5": 4, "pf-2-6": 2,
    "pf-3-1": 1, "pf-3-2": 1, "pf-3-3": 2, "pf-3-4": 3, "pf-3-5": 2, "pf-3-6": 3,
    "pf-4-1": 1, "pf-4-2": 1, "pf-4-3": 2, "pf-4-4": 4, "pf-4-5": 4, "pf-4-6": 3,
    "pf-5-1": 5, "pf-5-2": 4, "pf-5-3": 3, "pf-5-4": 3, "pf-5-5": 2, "pf-5-6": 3,
  };

  function getCombinedPitfallsForMod(modId) {
    const legList = (PLATFORM.legacyPitfalls || [])
      .filter((lp) => modId === "all" || lp.modId === modId)
      .map((lp) => ({
        kind: "legacy",
        uid: `lp_${lp.id}`,
        mod: getMod(lp.modId),
        chapterIdx: LEGACY_PIT_CHAP_MAP[lp.id] != null ? LEGACY_PIT_CHAP_MAP[lp.id] : null,
        badge: lp.badge || "高频深坑",
        tag: "高频深坑",
        name: lp.title,
        trapHtml: escHtml(lp.trapPattern),
        fixHtml: escHtml(lp.ironRule),
        plainText: `${lp.title} ${lp.trapPattern} ${lp.ironRule}`.toLowerCase(),
      }));

    const v2List = [];
    DATA.modules.forEach((m) => {
      if (modId !== "all" && m.id !== modId) return;
      m.pitfalls.forEach((p) => {
        const chIdx = m.chapters.findIndex((c) => c.id === p.chapterId);
        v2List.push({
          kind: "v2",
          uid: p.uid,
          mod: m,
          chapterIdx: chIdx >= 0 ? chIdx : null,
          badge: `${m.shortName} · 坑 ${p.num}`,
          tag: `坑 ${p.num}`,
          name: p.name,
          trapHtml: p.trapHtml,
          fixHtml: p.fixHtml,
          plainText: p.plainText.toLowerCase(),
        });
      });
    });

    const customList = (Array.isArray(state.customPits) ? state.customPits : [])
      .filter((cp) => cp && cp.id && cp.modId !== "shenlun" && (modId === "all" || cp.modId === modId))
      .map((cp) => ({
        kind: "custom",
        uid: cp.id,
        mod: getMod(cp.modId),
        badge: `${getMod(cp.modId).shortName} · 我的坑`,
        tag: "我的坑",
        name: escHtml(cp.name),
        trapHtml: escHtml(cp.trap || ""),
        fixHtml: escHtml(cp.fix || ""),
        customSev: cp.sev || "high",
        plainText: `${cp.name} ${cp.trap || ""} ${cp.fix || ""}`.toLowerCase(),
      }));

    return [...customList, ...legList, ...v2List].map((item) => ({
      ...item,
      sev: item.kind === "custom"
        ? (item.customSev === "mid" ? { level: "mid", label: "高频偷换" } : item.customSev === "low" ? { level: "low", label: "精度提醒" } : { level: "high", label: "红线高危" })
        : classifyPitfallSeverity(item),
    }));
  }

  function getActivePitSev() {
    if (state.pitSev && ["all", "high", "mid", "low"].includes(state.pitSev)) return state.pitSev;
    return state.pitHighOnly ? "high" : "all";
  }

  function getFilteredPitfalls() {
    if (state.pitTargetUid) {
      const target = getCombinedPitfallsForMod("all").filter((item) => item.uid === state.pitTargetUid);
      if (target.length) return target;
    }
    const kw = (state.pitSearch || "").trim().toLowerCase();
    const activeSev = getActivePitSev();
    return getCombinedPitfallsForMod(state.pitMod).filter((item) => {
      const st = getPitMastery(item.uid);
      if (activeSev !== "all" && item.sev.level !== activeSev) return false;
      if (state.pitFilter === "todo" && st === 2) return false;
      if (state.pitFilter === "forget" && st !== 1) return false;
      if (state.pitFilter === "done" && st !== 2) return false;
      if (kw && !item.plainText.includes(kw)) return false;
      return true;
    });
  }

  function buildPitSevBarInnerHtml() {
    const allInMod = getCombinedPitfallsForMod(state.pitMod);
    const cntHigh = allInMod.filter((x) => x.sev.level === "high").length;
    const cntMid = allInMod.filter((x) => x.sev.level === "mid").length;
    const cntLow = allInMod.filter((x) => x.sev.level === "low").length;
    const active = getActivePitSev();
    return `
      <button type="button" class="pit-sev-pill ${active === "all" ? "active" : ""}" data-sev="all" onclick="KG.setPitSev('all')">全部等级 (${allInMod.length})</button>
      <button type="button" class="pit-sev-pill is-high ${active === "high" ? "active" : ""}" data-sev="high" onclick="KG.setPitSev('high')">红线高危 (${cntHigh})</button>
      <button type="button" class="pit-sev-pill is-mid ${active === "mid" ? "active" : ""}" data-sev="mid" onclick="KG.setPitSev('mid')">高频偷换 (${cntMid})</button>
      <button type="button" class="pit-sev-pill ${active === "low" ? "active" : ""}" data-sev="low" onclick="KG.setPitSev('low')">精度提醒 (${cntLow})</button>`;
  }

  function buildPitMasteryMicroBarHtml() {
    return `
      <div class="pit-micro-bar" aria-label="各模块避坑掌握度">
        ${DATA.modules.map((m) => {
          const items = getCombinedPitfallsForMod(m.id);
          const done = items.filter((it) => getPitMastery(it.uid) === 2).length;
          const pct = items.length ? Math.round((done / items.length) * 100) : 0;
          return `
            <button type="button" class="pit-micro-seg ${state.pitMod === m.id ? "is-active" : ""}" onclick="KG.setPitMod('${m.id}')" title="${m.shortName}：已吃透 ${done}/${items.length} (${pct}%)">
              <span class="pit-micro-lbl">${escHtml(m.shortName)} <b>${done}/${items.length}</b></span>
              <span class="pit-micro-track"><i style="width:${pct}%;background:${MOD_EDITORIAL_COLORS[m.id] || "#007AFF"};"></i></span>
            </button>`;
        }).join("")}
      </div>`;
  }

  function buildPitfallsGridHtml() {
    const list = getFilteredPitfalls();
    if (!list.length) {
      return `<div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--text-muted);border:1px dashed var(--border-strong);border-radius:12px;">当前筛选下暂无避坑条目。</div>`;
    }
    if (state.pitCompact) {
      return `<div class="pit-compact-list">` + list.map((p) => {
        const st = getPitMastery(p.uid);
        return `
          <details class="pit-compact-row is-st-${st}" data-pit-uid="${p.uid}">
            <summary>
              <span class="pit-compact-dot" style="background:${MOD_EDITORIAL_COLORS[p.mod.id] || "#007AFF"};"></span>
              <span class="pit-compact-title">${p.name}</span>
              <span class="sev-tag sev-${p.sev.level}">${p.sev.label}</span>
              <button type="button" class="pit-st-btn is-st-${st}" onclick="event.preventDefault();event.stopPropagation();KG.cyclePitMastery('${jsSafeId(p.uid)}', this)">${PIT_STATE_LABELS[st]}</button>
            </summary>
            <div class="pit-compact-body">
              ${p.trapHtml ? `<div>${p.trapHtml}</div>` : ""}
              ${p.fixHtml ? `<div class="pit-card-fix" style="margin-top:8px;"><strong>铁律：</strong>${p.fixHtml}</div>` : ""}
              <div class="pit-compact-foot">
                <button type="button" class="ed-text-link" onclick="KG.setView('lectures',{subject:'xingce',modId:'${p.mod.id}',lens:'read'${typeof p.chapterIdx === "number" ? `,chapterIdx:${p.chapterIdx}` : ""}})">回看${escHtml(p.mod.shortName)}${typeof p.chapterIdx === "number" ? `本章` : `讲义`} →</button>
                ${p.kind === "custom" ? `<button type="button" class="ed-text-link" style="color:#DC2626;" onclick="KG.deleteCustomPit('${jsSafeId(p.uid)}')">删除此条</button>` : ""}
              </div>
            </div>
          </details>`;
      }).join("") + `</div>`;
    }
    return list.map((p) => {
      const st = getPitMastery(p.uid);
      return `
        <div class="pit-card ${st === 2 ? "cleared" : ""} ${st === 1 ? "is-forget" : ""}" data-pit-uid="${p.uid}">
          <div class="pit-card-top">
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
              <span class="pit-pill ${p.kind === "legacy" ? "pit-v1" : "pit-v2"}">${escHtml(p.mod.shortName)} · ${escHtml(p.tag)}</span>
              <span class="sev-tag sev-${p.sev.level}">${p.sev.label}</span>
            </div>
            <div style="display:flex;gap:5px;align-items:center;">
              ${p.kind === "custom" ? `<button class="ed-text-link" type="button" style="color:#DC2626;font-size:11.5px;" onclick="KG.deleteCustomPit('${jsSafeId(p.uid)}')">删</button>` : ""}
              <button class="pit-st-btn is-st-${st}" onclick="KG.cyclePitMastery('${jsSafeId(p.uid)}', this)">${PIT_STATE_LABELS[st]}</button>
            </div>
          </div>
          <div class="pit-card-title">${p.name}</div>
          ${p.fixHtml
            ? `<div class="pit-card-desc">${p.trapHtml}</div><div class="pit-card-fix"><strong>避坑铁律：</strong>${p.fixHtml}</div>`
            : `<div class="pit-card-fix"><strong>破坑铁律与正解：</strong>${p.trapHtml}</div>`}
          <div class="pit-card-foot">
            <button type="button" class="ed-text-link" onclick="KG.setView('lectures',{subject:'xingce',modId:'${p.mod.id}',lens:'read'${typeof p.chapterIdx === "number" ? `,chapterIdx:${p.chapterIdx}` : ""}})">${typeof p.chapterIdx === "number" ? "回看对应章节" : "回看讲义"} →</button>
          </div>
        </div>`;
    }).join("");
  }

  function getPitSevLabel(sev) {
    return sev === "high" ? " · 红线高危" : sev === "mid" ? " · 高频偷换" : sev === "low" ? " · 精度提醒" : "";
  }

  function patchPitfallsPartial() {
    document.querySelectorAll("#pitModBar button[data-pit-mod]").forEach((b) => {
      b.classList.toggle("btn-primary", b.dataset.pitMod === state.pitMod);
    });
    document.querySelectorAll("#pitFilterBar button[data-pit-filter]").forEach((b) => {
      b.classList.toggle("btn-primary", b.dataset.pitFilter === state.pitFilter);
    });
    const modeBtn = document.getElementById("btnPitCompact");
    if (modeBtn) {
      modeBtn.classList.toggle("btn-primary", !!state.pitCompact);
      modeBtn.textContent = state.pitCompact ? "切回卡片视图" : "切换急救清单";
    }
    const sevBar = document.getElementById("pitSevBar");
    if (sevBar) sevBar.innerHTML = buildPitSevBarInnerHtml();
    const mBar = document.getElementById("pitMicroBarSlot");
    if (mBar) mBar.innerHTML = buildPitMasteryMicroBarHtml();
    const list = getFilteredPitfalls();
    const head = document.getElementById("pitTotalHeading");
    if (head) head.textContent = `全模块避坑排雷手册（当前展示 ${list.length} 条${getPitSevLabel(getActivePitSev())}）`;
    const grid = document.getElementById("pitGridSlot");
    if (grid) {
      grid.classList.toggle("is-compact", !!state.pitCompact);
      grid.innerHTML = buildPitfallsGridHtml();
      triggerEnter(grid);
    }
  }

  /* ====== DEDICATED SHENLUN 30 PITFALLS VIEW (V15.0: Full Parity with Xingce) ====== */
  const SHENLUN_PITFALLS_30 = [{"uid":"sl_pit_01","num":1,"cat":"审题概括","sev":"high","sevLabel":"红线高危","title":"审题漏看“根据给定资料 X”范围限定","rule":"先圈出材料序号！凡跨材料瞎摘或全凭主观常识发挥，踩中无关要点零分且挤占字数。"},{"uid":"sl_pit_02","num":2,"cat":"审题概括","sev":"high","sevLabel":"红线高危","title":"一题两问漏答其一（如只提对策不梳理问题）","rule":"圈出设问中每一个动词（梳理并提出、概括并分析）；先答先分段，问题对策逐条呼应。"},{"uid":"sl_pit_03","num":3,"cat":"大作文","sev":"high","sevLabel":"红线高危","title":"大作文跑题偏题、丢掉题干核心词","rule":"总论点必须同时命中“题干核心金句”与“材料高频主题词”，绝不自起炉灶另立主题。"},{"uid":"sl_pit_04","num":4,"cat":"公文格式","sev":"high","sevLabel":"红线高危","title":"全格式公文漏写标题、称呼、落款或日期","rule":"公开信/倡议书/告知书/建议书四巨头必备四要素；落款在上日期在下右对齐，直白拿满格式分。"},{"uid":"sl_pit_05","num":5,"cat":"公文格式","sev":"high","sevLabel":"红线高危","title":"半格式/文章类公文画蛇添足乱加落款日期","rule":"发言提纲、发言稿、广播稿、宣传报道、短评、案例介绍一律不写落款日期，多写反显不专业。"},{"uid":"sl_pit_06","num":6,"cat":"卷面配速","sev":"high","sevLabel":"红线高危","title":"考场最后 15 分钟还在精雕小题，大作文烂尾","rule":"90 分钟硬止损！宁可小题少 20 字，必须留足 50–55 分钟完卷大作文，少写结尾段直接掉档。"},{"uid":"sl_pit_07","num":7,"cat":"大作文","sev":"high","sevLabel":"红线高危","title":"大作文无标题或标题未居中","rule":"无标题必扣 2 分！第一行空约 4 格起写居中标题（按实际字数计算留白），字数控制在 10–18 字。"},{"uid":"sl_pit_08","num":8,"cat":"卷面配速","sev":"high","sevLabel":"红线高危","title":"字数大幅超限或严重不足（超 ±10%）","rule":"小题“不超过 X 字”多写 1 字即可能扣分或裁切无效；大作文低于 800/1000 字阶梯重扣，写到锚定行停笔。"},{"uid":"sl_pit_09","num":9,"cat":"大作文","sev":"high","sevLabel":"红线高危","title":"大作文抄袭给定材料大段原文（超 30%）","rule":"案例只用 1–2 句高度浓缩的“主体+做法+成效”，严禁连续照抄材料超 2 行，防判抄袭降档。"},{"uid":"sl_pit_10","num":10,"cat":"卷面配速","sev":"high","sevLabel":"红线高危","title":"第一人称主观口吻或情绪化吐槽","rule":"禁用“我觉得、我认为、太离谱了、老百姓真惨”；一律替换为“据了解、分析表明、亟待优化”。"},{"uid":"sl_pit_11","num":11,"cat":"审题概括","sev":"mid","sevLabel":"高频偷换","title":"“做法及成效”写成纯做法或纯成效","rule":"问“做法的成效”重成效（1:9）；问“做法及成效”必须对半开（5:5），缺任一半白丢一半采分点。"},{"uid":"sl_pit_12","num":12,"cat":"审题概括","sev":"mid","sevLabel":"高频偷换","title":"归纳“新变化”却写成“工作举措”","rule":"变化必须写成“从 A 到 B”或“实现规模化/智能化/长效化”状态词，切忌只抄动作主语。"},{"uid":"sl_pit_13","num":13,"cat":"审题概括","sev":"mid","sevLabel":"高频偷换","title":"原话长句照抄，缺少前置规范总括词","rule":"按“动宾/核心总括词。+ 精炼关键词支撑”结构落笔，一个要点先亮牌再补肉，方便阅卷老师 0.5 秒踩点。"},{"uid":"sl_pit_14","num":14,"cat":"审题概括","sev":"mid","sevLabel":"高频偷换","title":"同类要点散落各条、逻辑层级混杂","rule":"同一层面并列排布，按“制度/产业/人才/设施/监管”或主体维度归并，禁止把小细节升格与大维度平齐。"},{"uid":"sl_pit_15","num":15,"cat":"分析对策","sev":"mid","sevLabel":"高频偷换","title":"对策空喊“加大宣传、完善制度”假大空","rule":"每条对策必须套用“主体 + 具体方式 + 对象 + 预期目标”，直接由材料痛点反推并落地动作。"},{"uid":"sl_pit_16","num":16,"cat":"分析对策","sev":"mid","sevLabel":"高频偷换","title":"词句解释题只释字面含义，漏深层引申与对策","rule":"黄金三段论：先释本质/双层含义 → 再析成绩/问题/原因 → 结尾落脚实践路径，无收束必扣分。"},{"uid":"sl_pit_17","num":17,"cat":"分析对策","sev":"mid","sevLabel":"高频偷换","title":"政策评价题强行“挑毛病”写负面不足","rule":"新政策/新模式本身是正向创新，评价重在“必要性、可行性、重要性”三性论证，别机械硬写正反各半。"},{"uid":"sl_pit_18","num":18,"cat":"分析对策","sev":"mid","sevLabel":"高频偷换","title":"递进关系金句误拆为等重并列","rule":"遇“不仅是 A，更是/也是 B”，重点在后半句 B；两段分配应 3:7 倾斜，切忌各写一半平均用力。"},{"uid":"sl_pit_19","num":19,"cat":"公文格式","sev":"mid","sevLabel":"高频偷换","title":"身份语境错位（如执法部门用口语劝导或越权表态）","rule":"先看“假如你是 XX”！政府对企业重服务与法治，村委对村民重亲和接地气，下对上汇报重谦逊条理。"},{"uid":"sl_pit_20","num":20,"cat":"大作文","sev":"mid","sevLabel":"高频偷换","title":"大作文三个分论点语义重叠、互相包含","rule":"分论点要像三条互不相交的平行轨道（如观念/制度/技术，或守正/创新/协同），严禁“提高认识+转变观念”同义重复。"},{"uid":"sl_pit_21","num":21,"cat":"公文格式","sev":"mid","sevLabel":"高频偷换","title":"公文主体混淆文种属性（说理型写成纯措施）","rule":"公开信、倡议书、请示类重在“劝说与阐释理由”；简报、展板、案例介绍重在“做法与亮点成效”。"},{"uid":"sl_pit_22","num":22,"cat":"大作文","sev":"mid","sevLabel":"高频偷换","title":"忽视安徽本土与基层治理语境（B/C 卷泛谈空话）","rule":"B 卷重营商环境/县域产业/执法效能，C 卷重乡村治理/群众急难愁盼；穿插 1–2 个贴题安徽案例顿显深度。"},{"uid":"sl_pit_23","num":23,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"段落不换行，通篇“一整坨”密不透风","rule":"阅卷按点快扫！小题每条分点独立或清晰序号（一、/1.），大作文严格五段，禁止三段大肥猪式结构。"},{"uid":"sl_pit_24","num":24,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"标点符号占格错误、每行首格放逗号句号","rule":"逗号、句号、顿号、问号各占 1 格且不得居行首（需挤在上一行尾格右侧）；破折号/省略号占 2 格。"},{"uid":"sl_pit_25","num":25,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"错别字与高频政务名词混用","rule":"高频易错字：部署（非布署）、统筹、遏制（非扼制）、举措、赋予动能、践行（非贱行）、长效（非成效）。"},{"uid":"sl_pit_26","num":26,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"把口语病句“进行了深入的研究讨论”写进卷面","rule":"去掉“进行了……的”虚壳动词，直接写“深入研究论证”；删除多余的“之、的、呢、吧”等口语助词。"},{"uid":"sl_pit_27","num":27,"cat":"大作文","sev":"low","sevLabel":"精度提醒","title":"案例论证“光叙事不扣题”，变身故事会","rule":"案例后必须紧跟 1 句因果扣题分析（“正因……才实现……，可见……之关键”），把例子焊死在分论点上。"},{"uid":"sl_pit_28","num":28,"cat":"大作文","sev":"low","sevLabel":"精度提醒","title":"大作文开篇绕远路，超过 200 字仍不见总论点","rule":"凤头控制在 120–160 字！第 1 段末尾必须清晰亮出总论点，让阅卷老师 3 秒锁定中心立意。"},{"uid":"sl_pit_29","num":29,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"涂改一片黑疙瘩、用修正液或超出答题边框","rule":"写错字只需轻划两道斜线，严禁涂黑团！答题边框外扫描识别直接丢字，考场务必把控字数稳落框内。"},{"uid":"sl_pit_30","num":30,"cat":"卷面配速","sev":"low","sevLabel":"精度提醒","title":"忽略交卷前 5 分钟“四项终检”","rule":"最后 5 分钟必查：①所有题号区域是否写串；②大作文标题是否居中补齐；③全格式公文落款日期；④有无漏答小问。"}];
  const SL_PIT_CATS = ["审题概括", "分析对策", "公文格式", "大作文", "卷面配速"];
  const SL_PIT_SEV_MAP = {
    high: { label: "红线高危", cls: "pit-v1" },
    mid: { label: "高频偷换", cls: "pit-v2" },
    low: { label: "精度提醒", cls: "pit-v3" },
  };

  function getSlCombinedPitfalls(cat) {
    const base = SHENLUN_PITFALLS_30
      .filter((it) => cat === "all" || it.cat === cat)
      .map((it) => ({
        kind: "sl",
        uid: it.uid,
        cat: it.cat,
        num: it.num,
        sev: it.sev,
        sevLabel: it.sevLabel,
        badge: `${it.cat} · 坑 ${it.num}`,
        name: it.title,
        rule: it.rule,
        plainText: `坑${it.num} ${it.cat} ${it.sevLabel} ${it.title} ${it.rule}`.toLowerCase(),
      }));
    const customs = (Array.isArray(state.customPits) ? state.customPits : [])
      .filter((cp) => cp && cp.id && cp.modId === "shenlun" && (cat === "all" || (cp.cat || "公文格式") === cat))
      .map((cp) => ({
        kind: "custom",
        uid: cp.id,
        cat: cp.cat || "个人复盘",
        num: 0,
        sev: cp.sev || "high",
        sevLabel: (SL_PIT_SEV_MAP[cp.sev || "high"] || SL_PIT_SEV_MAP.high).label,
        badge: `我的 · ${cp.cat || "个人复盘"}`,
        name: cp.name,
        rule: cp.fix || "考场逐项核查范围、格式与字数。",
        plainText: `${cp.name} ${cp.fix || ""} ${cp.cat || ""}`.toLowerCase(),
      }));
    return [...customs, ...base];
  }

  function getFilteredSlPitfalls() {
    const kw = (state.slPitSearch || "").trim().toLowerCase();
    const list = getSlCombinedPitfalls(state.slPitCat || "all");
    return list.filter((it) => {
      const st = getPitMastery(it.uid);
      if (state.slPitFilter === "todo" && st === 2) return false;
      if (state.slPitFilter === "forget" && st !== 1) return false;
      if (state.slPitFilter === "done" && st !== 2) return false;
      if (state.slPitSev && state.slPitSev !== "all" && it.sev !== state.slPitSev) return false;
      if (kw && !it.plainText.includes(kw)) return false;
      return true;
    });
  }

  const SL_PIT_COLORS = { "审题概括": "#007AFF", "分析对策": "#7C3AED", "公文格式": "#EA580C", "大作文": "#DC2626", "卷面配速": "#059669" };
  function buildSlPitMicroBarHtml() {
    const all = getSlCombinedPitfalls("all");
    return `<div class="pit-micro-bar is-cols-5">` + SL_PIT_CATS.map((c) => {
      const items = all.filter((x) => x.cat === c);
      const done = items.filter((x) => getPitMastery(x.uid) === 2).length;
      const pct = items.length ? Math.round((done / items.length) * 100) : 0;
      const active = (state.slPitCat || "all") === c;
      return `<button type="button" class="pit-micro-seg ${active ? "is-active" : ""}" onclick="KG.setSlPitCat('${c}')" title="筛选 ${c}">
        <span class="pit-micro-lbl"><span>${c}</span><b>${done}/${items.length}</b></span>
        <span class="pit-micro-track"><i style="width:${pct}%;background:${SL_PIT_COLORS[c] || "#007AFF"};"></i></span>
      </button>`;
    }).join("") + `</div>`;
  }

  function buildSlPitSevBarHtml() {
    const scoped = getSlCombinedPitfalls(state.slPitCat || "all");
    const cHigh = scoped.filter((x) => x.sev === "high").length;
    const cMid = scoped.filter((x) => x.sev === "mid").length;
    const cLow = scoped.filter((x) => x.sev === "low").length;
    const cur = state.slPitSev || "all";
    return `
      <span style="font-size:12.2px;color:var(--text-muted);font-weight:700;">风险分级：</span>
      <button type="button" class="btn btn-sm ${cur === "all" ? "btn-primary" : ""}" onclick="KG.setSlPitSev('all')">全部 (${scoped.length})</button>
      <button type="button" class="btn btn-sm ${cur === "high" ? "btn-primary" : ""}" onclick="KG.setSlPitSev('high')">红线高危 (${cHigh})</button>
      <button type="button" class="btn btn-sm ${cur === "mid" ? "btn-primary" : ""}" onclick="KG.setSlPitSev('mid')">高频偷换 (${cMid})</button>
      <button type="button" class="btn btn-sm ${cur === "low" ? "btn-primary" : ""}" onclick="KG.setSlPitSev('low')">精度提醒 (${cLow})</button>`;
  }

  function buildSlPitfallsGridHtml() {
    const list = getFilteredSlPitfalls();
    if (!list.length) return `<div class="card" style="grid-column:1/-1;text-align:center;color:var(--text-muted);">当前筛选下没有匹配的申论坑点。</div>`;
    if (state.slPitCompact) {
      return list.map((it) => {
        const st = getPitMastery(it.uid);
        const meta = SL_PIT_SEV_MAP[it.sev] || SL_PIT_SEV_MAP.mid;
        return `
          <details class="pit-row-compact is-st-${st}" data-sl-pit-uid="${escHtml(it.uid)}">
            <summary>
              <span class="pit-pill ${meta.cls}">${escHtml(it.sevLabel)}</span>
              <span class="pit-rc-title">${it.num ? `坑 ${it.num} · ` : ""}${escHtml(it.name)}</span>
              <button type="button" class="pit-st-btn is-st-${st}" onclick="event.preventDefault();event.stopPropagation();KG.cycleSlPitMastery('${jsSafeId(it.uid)}', this)">${PIT_STATE_LABELS[st]}</button>
            </summary>
            <div class="pit-rc-body">
              <div class="pit-card-fix"><strong>一秒破坑铁律：</strong>${escHtml(it.rule)}</div>
              ${it.kind === "custom" ? `<button type="button" class="btn btn-sm" style="margin-top:6px;color:var(--crimson);" onclick="KG.deleteCustomPit('${jsSafeId(it.uid)}')">删除此条</button>` : ""}
            </div>
          </details>`;
      }).join("");
    }
    return list.map((it) => {
      const st = getPitMastery(it.uid);
      const meta = SL_PIT_SEV_MAP[it.sev] || SL_PIT_SEV_MAP.mid;
      const jumpTab = it.cat === "公文格式" ? "blueprints" : (it.cat === "大作文" ? "sucai" : "tips");
      const jumpLbl = it.cat === "公文格式" ? "看公文范文 →" : (it.cat === "大作文" ? "看安徽案例 →" : "看书面化改写 →");
      return `
        <article class="pit-card ${st === 2 ? "cleared" : ""} ${st === 1 ? "is-forget" : ""}" data-sl-pit-uid="${escHtml(it.uid)}">
          <div class="pit-card-top">
            <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
              <span class="pit-pill ${meta.cls}">${escHtml(it.sevLabel)}</span>
              <span class="pill">${escHtml(it.badge)}</span>
            </div>
            <button type="button" class="pit-st-btn is-st-${st}" onclick="KG.cycleSlPitMastery('${jsSafeId(it.uid)}', this)">${PIT_STATE_LABELS[st]}</button>
          </div>
          <div class="pit-card-title">${escHtml(it.name)}</div>
          <div class="pit-card-fix"><strong>一秒破坑铁律：</strong>${escHtml(it.rule)}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">
            <button type="button" class="roi-diag-link" style="font-size:12px;" onclick="KG.setSlTab('${jumpTab}');KG.setView('lectures',{subject:'shenlun'})">${jumpLbl}</button>
            ${it.kind === "custom" ? `<button type="button" class="btn btn-sm" style="color:var(--crimson);" onclick="KG.deleteCustomPit('${jsSafeId(it.uid)}')">删除</button>` : ""}
          </div>
        </article>`;
    }).join("");
  }

  function patchSlPitfallsPartial() {
    const all = getSlCombinedPitfalls("all");
    const done = all.filter((x) => getPitMastery(x.uid) === 2).length;
    const forget = all.filter((x) => getPitMastery(x.uid) === 1).length;
    const list = getFilteredSlPitfalls();
    const h = document.getElementById("slPitTitleHeading");
    if (h) h.textContent = `申论 30 大高危扣分坑点排雷（共 ${all.length} 条 · 已吃透 ${done}${forget ? ` · 易忘 ${forget}` : ""}）`;
    const sub = document.getElementById("slPitTotalHeading");
    if (sub) sub.textContent = `申论避坑清单（当前展示 ${list.length} 条）`;
    const micro = document.getElementById("slPitMicroBarSlot");
    if (micro) micro.innerHTML = buildSlPitMicroBarHtml();
    const sev = document.getElementById("slPitSevBar");
    if (sev) sev.innerHTML = buildSlPitSevBarHtml();
    document.querySelectorAll("#slPitCatBar button[data-sl-pit-cat]").forEach((b) => b.classList.toggle("btn-primary", b.dataset.slPitCat === (state.slPitCat || "all")));
    document.querySelectorAll("#slPitFilterBar button[data-sl-pit-filter]").forEach((b) => b.classList.toggle("btn-primary", b.dataset.slPitFilter === (state.slPitFilter || "all")));
    const cBtn = document.getElementById("btnSlPitCompact");
    if (cBtn) { cBtn.classList.toggle("btn-primary", !!state.slPitCompact); cBtn.textContent = state.slPitCompact ? "切回卡片视图" : "切换急救清单"; }
    const grid = document.getElementById("slPitGridSlot");
    if (grid) { grid.className = state.slPitCompact ? "is-compact" : "grid-auto"; grid.innerHTML = buildSlPitfallsGridHtml(); }
  }

  function renderShenlunPitfalls() {
    const all = getSlCombinedPitfalls("all");
    const done = all.filter((x) => getPitMastery(x.uid) === 2).length;
    const forget = all.filter((x) => getPitMastery(x.uid) === 1).length;
    const list = getFilteredSlPitfalls();
    return `<div class="page-pad panel-enter" id="slPitfallsShell">
      <div class="view-header">
        <div>
          <h1 class="view-title" id="slPitTitleHeading">申论 30 大高危扣分坑点排雷（共 ${all.length} 条 · 已吃透 ${done}${forget ? ` · 易忘 ${forget}` : ""}）</h1>
          <p class="view-sub">点状态按钮在「未排雷 → 易忘 → 已吃透」间循环，进度自动同步云端。</p>
        </div>
        <div class="pit-search-bar">
          <input type="search" id="slPitSearchInput" value="${escHtml(state.slPitSearch || "")}" oninput="KG.setSlPitSearch(this.value)" placeholder="检索申论坑点（如：落款、字数、烂尾、居中）…" />
          <div style="display:flex;gap:5px;flex-wrap:wrap;" id="slPitFilterBar">
            <button class="btn btn-sm ${state.slPitFilter === "all" ? "btn-primary" : ""}" data-sl-pit-filter="all" onclick="KG.setSlPitFilter('all')">全部</button>
            <button class="btn btn-sm ${state.slPitFilter === "todo" ? "btn-primary" : ""}" data-sl-pit-filter="todo" onclick="KG.setSlPitFilter('todo')">待排查</button>
            <button class="btn btn-sm ${state.slPitFilter === "forget" ? "btn-primary" : ""}" data-sl-pit-filter="forget" onclick="KG.setSlPitFilter('forget')">易忘</button>
            <button class="btn btn-sm ${state.slPitFilter === "done" ? "btn-primary" : ""}" data-sl-pit-filter="done" onclick="KG.setSlPitFilter('done')">已吃透</button>
          </div>
          <button class="btn btn-sm ${state.slPitCompact ? "btn-primary" : ""}" id="btnSlPitCompact" type="button" onclick="KG.toggleSlPitCompact()">${state.slPitCompact ? "切回卡片视图" : "切换急救清单"}</button>
          <button class="btn btn-sm" type="button" onclick="KG.setSlTab('tips');KG.setView('lectures',{subject:'shenlun'})">书面化改写 →</button>
        </div>
      </div>

      <div id="slPitMicroBarSlot">${buildSlPitMicroBarHtml()}</div>

      <details class="pit-custom-add">
        <summary>＋ 记录我的专属申论易错坑（同步上云）</summary>
        <form class="pit-custom-form" onsubmit="KG.addCustomSlPit(event)">
          <select id="slCpCat">${SL_PIT_CATS.map((c) => `<option value="${c}">${c}</option>`).join("")}</select>
          <select id="slCpSev"><option value="high">红线高危</option><option value="mid">高频偷换</option><option value="low">精度提醒</option></select>
          <input id="slCpName" type="text" placeholder="坑点标题（如：告知书忘记写咨询电话）" required />
          <input id="slCpFix" type="text" placeholder="一秒破坑铁律（选填）" />
          <button type="submit" class="btn btn-sm btn-primary">添加</button>
        </form>
      </details>

      <div class="sit-mod-bar" id="slPitCatBar">
        <button class="btn btn-sm ${state.slPitCat === "all" ? "btn-primary" : ""}" data-sl-pit-cat="all" onclick="KG.setSlPitCat('all')">全部板块 (${all.length})</button>
        ${SL_PIT_CATS.map((c) => `<button class="btn btn-sm ${state.slPitCat === c ? "btn-primary" : ""}" data-sl-pit-cat="${c}" onclick="KG.setSlPitCat('${c}')">${c} (${getSlCombinedPitfalls(c).length})</button>`).join("")}
      </div>

      <div class="pit-sev-bar" id="slPitSevBar">${buildSlPitSevBarHtml()}</div>
      <h2 style="margin:0 0 12px;font-size:16.5px;" id="slPitTotalHeading">申论避坑清单（当前展示 ${list.length} 条）</h2>
      <div class="${state.slPitCompact ? "is-compact" : "grid-auto"}" id="slPitGridSlot">${buildSlPitfallsGridHtml()}</div>
    </div>`;
  }

  function renderPitfalls() {
    if (state.subject === "shenlun") return renderShenlunPitfalls();
    const allAll = getCombinedPitfallsForMod("all");
    const totalAll = allAll.length;
    const clearedAll = allAll.filter((it) => getPitMastery(it.uid) === 2).length;
    const forgetAll = allAll.filter((it) => getPitMastery(it.uid) === 1).length;
    const list = getFilteredPitfalls();

    return `<div class="page-pad panel-enter" id="pitfallsShell">
      <div class="view-header">
        <div>
          <h1 class="view-title" id="pitTitleHeading">全模块反直觉避坑指南（${totalAll} 条 · 已吃透 ${clearedAll}${forgetAll ? ` · 易忘 ${forgetAll}` : ""}）</h1>
          <p class="view-sub">点状态按钮在「未排雷 → 易忘 → 已吃透」间循环；考前可切换「急救清单」快速扫雷。</p>
        </div>
        <div class="pit-search-bar">
          <input type="search" id="pitSearchInput" value="${escHtml(state.pitSearch)}" oninput="KG.setPitSearch(this.value)" placeholder="检索避坑词（如：名义、单位、绝对）…" />
          <div style="display:flex;gap:5px;flex-wrap:wrap;" id="pitFilterBar">
            <button class="btn btn-sm ${state.pitFilter === "all" ? "btn-primary" : ""}" data-pit-filter="all" onclick="KG.setPitFilter('all')">全部</button>
            <button class="btn btn-sm ${state.pitFilter === "todo" ? "btn-primary" : ""}" data-pit-filter="todo" onclick="KG.setPitFilter('todo')">待排查</button>
            <button class="btn btn-sm ${state.pitFilter === "forget" ? "btn-primary" : ""}" data-pit-filter="forget" onclick="KG.setPitFilter('forget')">易忘</button>
            <button class="btn btn-sm ${state.pitFilter === "done" ? "btn-primary" : ""}" data-pit-filter="done" onclick="KG.setPitFilter('done')">已吃透</button>
          </div>
          <button class="btn btn-sm ${state.pitCompact ? "btn-primary" : ""}" id="btnPitCompact" type="button" onclick="KG.togglePitCompact()" title="切换紧凑急救清单 / 卡片视图">${state.pitCompact ? "切回卡片视图" : "切换急救清单"}</button>
          <button class="btn btn-sm" type="button" onclick="window.print()">打印</button>
        </div>
      </div>

      <div id="pitMicroBarSlot">${buildPitMasteryMicroBarHtml()}</div>

      <details class="pit-custom-add">
        <summary>＋ 记录我的专属易错坑（同步上云）</summary>
        <form class="pit-custom-form" onsubmit="KG.addCustomPit(event)">
          <select id="cpMod">${DATA.modules.map((m) => `<option value="${m.id}" ${state.pitMod === m.id ? "selected" : ""}>${m.shortName}</option>`).join("")}</select>
          <select id="cpSev"><option value="high">红线高危</option><option value="mid">高频偷换</option><option value="low">精度提醒</option></select>
          <input id="cpName" type="text" placeholder="坑点标题（如：漏看单位是亿美元还是亿元）" required />
          <input id="cpFix" type="text" placeholder="避坑铁律 / 解法（选填）" />
          <button type="submit" class="btn btn-sm btn-primary">添加</button>
        </form>
      </details>

      <div class="sit-mod-bar" id="pitModBar">
        <button class="btn btn-sm ${state.pitMod === "all" ? "btn-primary" : ""}" data-pit-mod="all" onclick="KG.setPitMod('all')">全部模块 (${totalAll})</button>
        ${DATA.modules.map((m) => {
          const mCnt = getCombinedPitfallsForMod(m.id).length;
          return `<button class="btn btn-sm ${state.pitMod === m.id ? "btn-primary" : ""}" data-pit-mod="${m.id}" onclick="KG.setPitMod('${m.id}')">${m.shortName} (${mCnt})</button>`;
        }).join("")}
      </div>

      <div class="pit-sev-bar" id="pitSevBar">${buildPitSevBarInnerHtml()}</div>

      <h2 style="margin:0 0 12px;font-size:16.5px;" id="pitTotalHeading">全模块避坑排雷手册（当前展示 ${list.length} 条${getPitSevLabel(getActivePitSev())}）</h2>
      <div class="${state.pitCompact ? "is-compact" : "grid-auto"}" id="pitGridSlot">${buildPitfallsGridHtml()}</div>
    </div>`;
  }

  /* ====== VIEW 4: Apple-Grade 计划打卡（100% Custom · Morning-to-Night Timeline） ====== */
  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseTimeMins(hhmm) {
    const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return 540; // fallback 09:00
    return Math.max(0, Math.min(1439, Number(m[1]) * 60 + Number(m[2])));
  }

  function calcDurationText(start, end) {
    if (!start || !end) return "";
    const s = parseTimeMins(start);
    const e = parseTimeMins(end);
    const diff = e - s;
    if (diff <= 0) return "";
    const h = Math.floor(diff / 60);
    const min = diff % 60;
    if (h > 0 && min > 0) return `${h}h ${min}m`;
    if (h > 0) return `${h} 小时`;
    return `${min} 分钟`;
  }

  function getBandForTime(start) {
    const mins = parseTimeMins(start || "09:00");
    return PLAN_BANDS.find((b) => mins >= b.min && mins <= b.max) || PLAN_BANDS[1];
  }

  function getPlanCat(catId) {
    return PLAN_CATS.find((c) => c.id === catId) || PLAN_CATS[0];
  }

  function getTodayDoneIds() {
    const today = toDateKey(new Date());
    return Array.isArray(state.planLogs[today]) ? state.planLogs[today] : [];
  }

  function computePlanStreak() {
    let streak = 0;
    const now = new Date();
    const todayKey = toDateKey(now);
    const hasToday = (state.planLogs[todayKey] || []).length > 0;
    const startOffset = hasToday ? 0 : 1;
    for (let i = startOffset; i < 365; i += 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const ids = state.planLogs[toDateKey(d)] || [];
      if (ids.length > 0) streak += 1;
      else break;
    }
    return streak;
  }

  function spawnConfetti(anchorEl, singleColor) {
    if (!anchorEl || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    const rect = anchorEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const col = singleColor || "#10B981";
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      const dot = document.createElement("span");
      dot.className = "confetti-dot";
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
      const dist = 24 + Math.random() * 28;
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
      dot.style.background = col;
      dot.style.opacity = String(0.65 + (i % 3) * 0.16);
      dot.style.setProperty("--dx", `${Math.round(Math.cos(angle) * dist)}px`);
      dot.style.setProperty("--dy", `${Math.round(Math.sin(angle) * dist - 6)}px`);
      document.body.appendChild(dot);
      setTimeout(() => dot.remove(), 660);
    }
  }

  function getSuggestedNextSlot() {
    const plans = (state.plans || []).filter((p) => p.startTime);
    if (!plans.length) return { start: "08:00", end: "09:00" };
    const sorted = [...plans].sort((a, b) => parseTimeMins(a.startTime) - parseTimeMins(b.startTime));
    const last = sorted[sorted.length - 1];
    const base = parseTimeMins(last.endTime || last.startTime) + (last.endTime ? 15 : 60);
    const cappedStart = Math.min(22 * 60, Math.max(6 * 60, base));
    const cappedEnd = Math.min(23 * 60 + 30, cappedStart + 60);
    const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return { start: fmt(cappedStart), end: fmt(cappedEnd) };
  }

  function buildPlanTaskCardHtml(p, doneSet, popId, overlapSet) {
    const cat = getPlanCat(p.cat);
    const done = doneSet.has(p.id);
    const start = p.startTime || "09:00";
    const end = p.endTime || "";
    const dur = calcDurationText(start, end);
    const isEditing = editingPlanId === p.id;
    const isOverlap = overlapSet && overlapSet.has(p.id);
    const todayKey = toDateKey(new Date());
    const isStaleOnce = (p.freq === "仅今日" || p.freq === "单次") && p.taskDate && p.taskDate < todayKey && !done;
    let totalDays = 0;
    Object.values(state.planLogs || {}).forEach((arr) => {
      if (Array.isArray(arr) && arr.includes(p.id)) totalDays += 1;
    });
    return `
      <div class="plan-row ${done ? "is-done" : ""}">
        <div class="plan-time-col">
          <span class="plan-time-start">${escHtml(start)}</span>
          ${end ? `<span class="plan-time-end">${escHtml(end)}</span>` : ""}
        </div>
        <div class="plan-task-card ${done ? "is-done" : ""} ${popId === p.id ? "is-pop" : ""}" data-plan-id="${escHtml(p.id)}" style="--p-accent:${cat.color};--p-soft:${cat.soft};--p-text:${cat.text};">
          ${isEditing ? `
            <div class="plan-edit-row">
              <input type="time" id="peStart-${escHtml(p.id)}" value="${escHtml(start)}" />
              <input type="time" id="peEnd-${escHtml(p.id)}" value="${escHtml(end)}" />
              <input type="text" id="peTitle-${escHtml(p.id)}" value="${escHtml(p.title)}" placeholder="计划名称" />
              <select id="peCat-${escHtml(p.id)}">${PLAN_CATS.map((c) => `<option value="${c.id}" ${c.id === p.cat ? "selected" : ""}>${c.label}</option>`).join("")}</select>
              <button type="button" class="plan-submit-btn" style="height:34px;padding:0 12px;font-size:12px;" onclick="KG.saveEditPlan('${jsSafeId(p.id)}')">保存</button>
              <button type="button" class="plan-del-btn" onclick="KG.cancelEditPlan()">取消</button>
            </div>
          ` : `
            <button type="button" class="plan-check-btn" onclick="KG.togglePlanDone('${jsSafeId(p.id)}', this)" aria-label="${done ? "取消打卡" : "完成打卡"}" title="${done ? "已打卡（点击取消）" : "点击打卡"}">
              <svg viewBox="0 0 24 24"><polyline points="5 12.5 10 17.5 19 7"/></svg>
            </button>
            <div style="min-width:0;">
              <div class="plan-task-title">${escHtml(p.title)}</div>
              <div class="plan-task-meta">
                <span class="plan-cat-tag">${escHtml(cat.label)}</span>
                ${dur ? `<span class="plan-dur-pill">${escHtml(dur)}</span>` : ""}
                <span>${escHtml(p.freq === "单次" ? "仅今日" : (p.freq || "每日"))}</span>
                ${isOverlap ? `<span class="plan-warn-tag">时段重叠</span>` : ""}
                ${isStaleOnce ? `<span class="plan-warn-tag">昨日未完成</span>` : ""}
                ${totalDays > 0 ? `<span style="color:${cat.color};font-weight:700;">累计 ${totalDays} 天</span>` : ""}
              </div>
            </div>
            <div class="plan-actions">
              ${!done ? `<button type="button" class="plan-del-btn" onclick="KG.startFocusTimer('${jsSafeId(p.id)}')" title="开启倒计时专注">计时</button>` : ""}
              ${isStaleOnce ? `<button type="button" class="plan-del-btn" onclick="KG.deferPlanToToday('${jsSafeId(p.id)}')" title="顺延到今日">顺延</button>` : ""}
              ${p.cat !== "custom" ? `<button type="button" class="plan-jump-link" onclick="KG.jumpToPlanModule('${jsSafeId(p.cat)}')" title="直达对应讲义">去读 →</button>` : ""}
              <button type="button" class="plan-del-btn" onclick="KG.startEditPlan('${jsSafeId(p.id)}')" title="编辑时间与内容">编辑</button>
              <button type="button" class="plan-del-btn is-danger" onclick="KG.deletePlan('${jsSafeId(p.id)}')" title="删除">删除</button>
            </div>
          `}
        </div>
      </div>`;
  }

  function renderPlan() {
    const allPlans = (Array.isArray(state.plans) ? [...state.plans] : []).sort((a, b) => parseTimeMins(a.startTime || "09:00") - parseTimeMins(b.startTime || "09:00"));
    const today = new Date();
    const todayKey = beijingDateKey(Date.now());
    const plans = allPlans.filter((p) => isPlanActiveOnDate(p, todayKey));
    const doneIds = Array.isArray(state.planLogs[todayKey]) ? state.planLogs[todayKey] : [];
    const validPlanIds = new Set(plans.map((p) => p.id));
    const doneValidIds = doneIds.filter((id) => validPlanIds.has(id));
    const doneSet = new Set(doneValidIds);
    const totalCount = plans.length;
    const doneCount = doneValidIds.length;
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    const circumference = 2 * Math.PI * 34;
    const dashOffset = circumference * (1 - pct / 100);
    const streak = computePlanStreak();
    const daysLeft = daysUntilBeijing(state.examDate || "2027-03-14");
    // Update today's immutable snapshot denominator without mutating past days
    if (!state.planSnapshots || typeof state.planSnapshots !== "object") state.planSnapshots = {};
    if (totalCount > 0 || doneCount > 0) state.planSnapshots[todayKey] = { total: totalCount, done: doneCount };

    // Calculate total scheduled minutes today
    const totalMins = plans.reduce((acc, p) => {
      if (p.startTime && p.endTime) {
        const d = parseTimeMins(p.endTime) - parseTimeMins(p.startTime);
        return acc + (d > 0 ? d : 0);
      }
      return acc;
    }, 0);
    const totalHrsTxt = totalMins > 0 ? `${(totalMins / 60).toFixed(totalMins % 60 === 0 ? 0 : 1)}h` : "—";

    // Build Day Time-Axis Bar (06:00 → 23:00)
    const axisMin = 6 * 60;
    const axisMax = 23 * 60;
    const axisSpan = axisMax - axisMin;
    const nowMins = today.getHours() * 60 + today.getMinutes();
    const nowPct = Math.max(0, Math.min(100, ((nowMins - axisMin) / axisSpan) * 100));
    const axisBlocksHtml = plans.map((p) => {
      const s = parseTimeMins(p.startTime || "09:00");
      const e = p.endTime ? parseTimeMins(p.endTime) : s + 45;
      const left = Math.max(0, Math.min(98, ((Math.max(axisMin, s) - axisMin) / axisSpan) * 100));
      const width = Math.max(2, Math.min(100 - left, ((Math.min(axisMax, Math.max(s + 20, e)) - Math.max(axisMin, s)) / axisSpan) * 100));
      const cat = getPlanCat(p.cat);
      return `<span class="plan-axis-block ${doneSet.has(p.id) ? "is-done" : ""}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;--b-c:${cat.color};" title="${escHtml((p.startTime || "09:00") + (p.endTime ? "–" + p.endTime : "") + " " + p.title)}"></span>`;
    }).join("");

    // Build 7-day Mon-Sun strip
    const dow = today.getDay() === 0 ? 7 : today.getDay();
    const monday = new Date(today);
    monday.setDate(today.getDate() - (dow - 1));
    const weekLabels = ["一", "二", "三", "四", "五", "六", "日"];
    let weekChecks = 0;
    const weekHtml = weekLabels.map((lbl, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const dk = toDateKey(d);
      const cnt = (state.planLogs[dk] || []).length;
      if (cnt > 0) weekChecks += 1;
      const isToday = dk === todayKey;
      const cls = `${isToday ? "is-today" : ""} ${cnt > 0 ? "is-done" : ""}`.trim();
      return `
        <div class="plan-day-pill ${cls}" title="${dk} · 打卡 ${cnt} 项">
          <span>周${lbl}</span>
          <span class="plan-day-dot">${cnt > 0 ? "✓" : d.getDate()}</span>
          <span style="font-size:10.5px;opacity:0.85;">${cnt > 0 ? `${cnt}项` : (isToday ? "今日" : "—")}</span>
        </div>`;
    }).join("");

    // Build 14-day single-hue emerald heatmap using immutable daily snapshots (adding tasks today never recolors yesterday!)
    const heatHtml = Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (13 - idx));
      const dk = beijingDateKey(d.getTime());
      const cnt = (state.planLogs[dk] || []).length;
      const snap = state.planSnapshots && state.planSnapshots[dk];
      const denom = (snap && snap.total > 0) ? snap.total : (dk === todayKey ? totalCount : 0);
      const ratio = denom > 0 ? cnt / denom : (cnt > 0 ? 1 : 0);
      const lv = cnt === 0 ? "" : ratio >= 1 ? "lv4" : ratio >= 0.6 ? "lv3" : ratio >= 0.3 ? "lv2" : "lv1";
      return `<div class="plan-heat-cell ${lv}" title="${dk}：完成 ${cnt}${denom > 0 ? ` / ${denom}` : ""} 项">${d.getDate()}</div>`;
    }).join("");

    const slot = getSuggestedNextSlot();
    const draftCat = state.planDraftCat || "ziliao";

    // Filter plans & group chronologically by time band
    const filteredPlans = plans.filter((p) => {
      if (state.planFilter === "todo" && doneSet.has(p.id)) return false;
      if (state.planFilter === "done" && !doneSet.has(p.id)) return false;
      if (state.planBandFilter !== "all" && getBandForTime(p.startTime).key !== state.planBandFilter) return false;
      return true;
    });

    // Detect overlapping time ranges cleanly
    const overlapSet = new Set();
    for (let i = 0; i < plans.length; i += 1) {
      const a = plans[i];
      const as = parseTimeMins(a.startTime || "09:00");
      const ae = a.endTime ? parseTimeMins(a.endTime) : as;
      if (ae <= as) continue;
      for (let j = i + 1; j < plans.length; j += 1) {
        const b = plans[j];
        const bs = parseTimeMins(b.startTime || "09:00");
        const be = b.endTime ? parseTimeMins(b.endTime) : bs;
        if (be <= bs) continue;
        if (bs < ae && be > as) { overlapSet.add(a.id); overlapSet.add(b.id); }
      }
    }

    // Module balance micro-bar
    const catTotals = {};
    plans.forEach((p) => {
      if (p.startTime && p.endTime) {
        const d = parseTimeMins(p.endTime) - parseTimeMins(p.startTime);
        if (d > 0) catTotals[p.cat] = (catTotals[p.cat] || 0) + d;
      }
    });
    const balanceBarHtml = totalMins > 0 ? `
      <div class="plan-balance-wrap">
        <div class="plan-balance-bar">
          ${Object.entries(catTotals).map(([cid, mins]) => {
            const cat = getPlanCat(cid);
            const pctW = (mins / totalMins) * 100;
            return `<span style="width:${pctW.toFixed(1)}%;background:${cat.color};" title="${cat.label}：${mins} 分钟 (${Math.round(pctW)}%)"></span>`;
          }).join("")}
        </div>
        <div class="plan-balance-legend">
          ${Object.entries(catTotals).map(([cid, mins]) => {
            const cat = getPlanCat(cid);
            return `<span><i style="background:${cat.color};"></i>${cat.label} ${mins}m</span>`;
          }).join("")}
        </div>
      </div>` : "";
    const todayFocusMins = Number((state.focusLogs && state.focusLogs[todayKey]) || 0);

    const bandsHtml = PLAN_BANDS.map((band) => {
      const items = filteredPlans.filter((p) => getBandForTime(p.startTime).key === band.key);
      if (!items.length) return "";
      const bDone = items.filter((p) => doneSet.has(p.id)).length;
      return `
        <section class="plan-band" style="--band-c:${band.color};">
          <div class="plan-band-head">
            <span class="plan-band-dot"></span>
            <span class="plan-band-title">${band.label}</span>
            <span class="plan-band-range">${band.range}</span>
            <span class="plan-band-cnt">${bDone} / ${items.length} 完成</span>
          </div>
          <div class="plan-timeline">
            ${items.map((p) => buildPlanTaskCardHtml(p, doneSet, "", overlapSet)).join("")}
          </div>
        </section>`;
    }).join("");

    return `<div class="page-pad plan-shell panel-enter" id="planShell">
      <div class="view-header">
        <div>
          <h1 class="view-title">日程与计划打卡</h1>
          <p class="view-sub">完全由你自行设定时间段与任务，从早到晚按时序排列，每块任务独立纯色、简洁专注。</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="pill pill-accent">距 ${(state.examDate || "2027-03-14").slice(5).replace("-", ".")} 省考 ${daysLeft} 天</span>
          ${totalCount > 0 ? `<button class="btn btn-sm" type="button" onclick="KG.resetTodayPlans()">重置今日</button>` : ""}
          <button class="btn btn-sm" type="button" onclick="window.print()">打印日程</button>
        </div>
      </div>

      <div class="plan-hero-grid">
        <div class="apple-card plan-ring-card">
          <div class="plan-ring-wrap">
            <svg class="plan-ring-svg" viewBox="0 0 84 84" aria-label="今日完成率">
              <circle class="plan-ring-bg" cx="42" cy="42" r="34"/>
              <circle class="plan-ring-fg ${pct === 100 && totalCount > 0 ? "is-full" : ""}" cx="42" cy="42" r="34" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>
            </svg>
            <div class="plan-ring-pct">${pct}%</div>
          </div>
          <div>
            <div style="font-size:12px;font-weight:600;color:var(--text-muted);">今日完成度</div>
            <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:var(--text);margin-top:2px;">${doneCount} / ${totalCount} 项</div>
            <div style="font-size:11.6px;color:var(--text-muted);margin-top:2px;">${totalCount === 0 ? "先添加今日第一段计划" : (pct === 100 ? "今日已全部完成" : "按时间轴逐项推进")}</div>
          </div>
        </div>

        <div class="plan-kpi-grid">
          <div class="apple-card plan-kpi-card">
            <span class="plan-kpi-lbl"><span class="plan-kpi-dot" style="background:#EA580C;"></span>连续打卡</span>
            <span class="plan-kpi-val">${streak} 天</span>
            <span class="plan-kpi-sub">${streak > 0 ? "保持稳定节奏" : "完成首项点亮连胜"}</span>
          </div>
          <div class="apple-card plan-kpi-card">
            <span class="plan-kpi-lbl"><span class="plan-kpi-dot" style="background:#10B981;"></span>本周活跃</span>
            <span class="plan-kpi-val">${weekChecks} / 7</span>
            <span class="plan-kpi-sub">已记录打卡天数</span>
          </div>
          <div class="apple-card plan-kpi-card">
            <span class="plan-kpi-lbl"><span class="plan-kpi-dot" style="background:#2563EB;"></span>排期时长</span>
            <span class="plan-kpi-val">${totalHrsTxt}</span>
            <span class="plan-kpi-sub">${todayFocusMins > 0 ? `已专注 ${todayFocusMins} 分钟 · ` : ""}共 ${totalCount} 段安排</span>
          </div>
        </div>
      </div>

      ${totalCount > 0 ? `
      <div class="apple-card plan-axis-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:13.8px;color:var(--text);">全天时间分布（06:00 – 23:00）</strong>
          <span style="font-family:var(--font-mono);font-size:11.4px;color:var(--text-muted);">当前 ${String(today.getHours()).padStart(2, "0")}:${String(today.getMinutes()).padStart(2, "0")}</span>
        </div>
        <div class="plan-axis-track">
          ${axisBlocksHtml}
          <span class="plan-axis-now" style="left:${nowPct.toFixed(2)}%;" title="当前时刻"></span>
        </div>
        <div class="plan-axis-ticks">
          <span>06:00</span><span>09:00</span><span>12:00</span><span>15:00</span><span>18:00</span><span>21:00</span><span>23:00</span>
        </div>
      </div>` : ""}

      <form class="apple-card plan-composer" onsubmit="KG.addPlan(event)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:14.2px;color:var(--text);">添加时间段计划</strong>
          <span style="font-size:11.8px;color:var(--text-muted);">自动按开始时间从早到晚归档</span>
        </div>
        <div class="plan-form-grid">
          <label class="plan-field-label">开始时间<input type="time" id="planStartInput" value="${slot.start}" required /></label>
          <label class="plan-field-label">结束时间<input type="time" id="planEndInput" value="${slot.end}" /></label>
          <label class="plan-field-label plan-span-2">计划内容<input type="text" id="planTitleInput" placeholder="输入你想做的事（如：资料分析第 2 章精读）" required /></label>
          <label class="plan-field-label">频率<select id="planFreqSelect"><option value="每日">每日固定</option><option value="仅今日">仅今日</option><option value="工作日">工作日</option></select></label>
          <button type="submit" class="plan-submit-btn">+ 添加到日程</button>
        </div>
        <div class="plan-color-row">
          <span>归属与单色标记：</span>
          ${PLAN_CATS.map((c) => `
            <button type="button" class="plan-color-btn ${c.id === draftCat ? "active" : ""}" style="--sw-c:${c.color};" data-plan-cat="${c.id}" onclick="KG.pickPlanDraftCat('${c.id}')" title="${c.label}" aria-label="${c.label}"></button>
          `).join("")}
          <span id="planDraftCatLbl" style="font-weight:700;color:${getPlanCat(draftCat).color};">${getPlanCat(draftCat).label}</span>
        </div>
      </form>

      ${totalCount > 0 ? `
      <div class="plan-filter-bar">
        <div class="plan-seg" role="tablist" aria-label="按完成状态筛选">
          <button type="button" class="plan-seg-btn ${state.planFilter === "all" ? "active" : ""}" onclick="KG.setPlanFilter('all')">全部 (${totalCount})</button>
          <button type="button" class="plan-seg-btn ${state.planFilter === "todo" ? "active" : ""}" onclick="KG.setPlanFilter('todo')">待完成 (${Math.max(0, totalCount - doneCount)})</button>
          <button type="button" class="plan-seg-btn ${state.planFilter === "done" ? "active" : ""}" onclick="KG.setPlanFilter('done')">已完成 (${doneCount})</button>
        </div>
        <div class="plan-seg" role="tablist" aria-label="按时段筛选">
          <button type="button" class="plan-seg-btn ${state.planBandFilter === "all" ? "active" : ""}" onclick="KG.setPlanBandFilter('all')">全天</button>
          ${PLAN_BANDS.map((b) => `<button type="button" class="plan-seg-btn ${state.planBandFilter === b.key ? "active" : ""}" onclick="KG.setPlanBandFilter('${b.key}')">${b.label}</button>`).join("")}
        </div>
      </div>` : ""}

      <div id="planTimelineSlot">
        ${bandsHtml || (totalCount === 0
          ? `<div class="plan-empty">
              <div class="plan-empty-icon">◷</div>
              <div style="font-size:15.5px;font-weight:700;color:var(--text);">今天还没有安排任何计划</div>
              <div style="font-size:13px;color:var(--text-muted);margin-top:4px;">在上方选好开始时间、结束时间与色标，添加属于你自己的从早到晚学习日程。</div>
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px;">
                <button type="button" class="btn btn-sm btn-primary" onclick="KG.setView('lectures',{subject:'xingce',lens:'read'})">去读模块讲义 →</button>
                <button type="button" class="btn btn-sm" onclick="KG.setView('pitfalls')">排查易忘避坑 →</button>
              </div>
            </div>`
          : `<div class="plan-empty"><div style="font-size:14px;color:var(--text-muted);">当前筛选条件下暂无安排。</div></div>`)}
      </div>

      <div class="apple-card plan-week-card" style="margin-top:20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:13.8px;color:var(--text);">本周与近 14 天打卡记录</strong>
          <span style="font-family:var(--font-mono);font-size:11.6px;color:var(--text-muted);">${todayKey}</span>
        </div>
        <div class="plan-week-strip">${weekHtml}</div>
        <div class="plan-heat-grid" style="margin-top:14px;">${heatHtml}</div>
        ${balanceBarHtml}
      </div>
    </div>`;
  }

  /* ====== Modals (Lightbox with Zoom + Prev/Next Keyboard Navigation) ====== */
  function syncLightboxZoom() {
    const stage = document.getElementById("lightboxStage");
    const pct = document.getElementById("lbZoomPct");
    if (pct) pct.textContent = `${lbZoom}%`;
    if (stage) {
      const svg = stage.querySelector("svg");
      if (svg) {
        // BUG-08：按舞台像素宽度换算缩放，避免百分比宽度 + flex 收缩导致 SVG 坍塌。
        const base = stage.clientWidth || 600;
        const px = Math.round(base * lbZoom / 100);
        svg.style.flex = "0 0 auto";
        svg.style.width = `${px}px`;
        svg.style.height = "auto";
      }
    }
  }

  function renderLightboxItem(svgHtml, title) {
    const tEl = document.getElementById("lightboxTitle");
    if (tEl) tEl.textContent = decodeHtml(title || "矢量图解详情");
    const stage = document.getElementById("lightboxStage");
    if (stage) stage.innerHTML = svgHtml;
    const navGrp = document.getElementById("lbNavGroup");
    const cnt = document.getElementById("lbCounter");
    const prevBtn = document.getElementById("btnLbPrev");
    const nextBtn = document.getElementById("btnLbNext");
    if (lbList.length > 1 && lbIdx >= 0) {
      if (navGrp) navGrp.style.display = "inline-flex";
      if (cnt) cnt.textContent = `${lbIdx + 1} / ${lbList.length}`;
      if (prevBtn) prevBtn.disabled = lbIdx <= 0;
      if (nextBtn) nextBtn.disabled = lbIdx >= lbList.length - 1;
    } else if (navGrp) {
      navGrp.style.display = "none";
    }
    syncLightboxZoom();
  }

  function openSvgLightbox(fullId) {
    const info = DATA.svgs[fullId] || (LEGACY.svgs && LEGACY.svgs[fullId]);
    if (!info) return;
    const cards = Array.from(document.querySelectorAll(".web-svg-card[data-svg-id]")).map((el) => el.dataset.svgId).filter(Boolean);
    lbList = cards.includes(fullId) ? cards : [fullId];
    lbIdx = Math.max(0, lbList.indexOf(fullId));
    lbZoom = 100;
    renderLightboxItem(info.svg, info.title);
    openModal("svgLightbox");
  }

  function openRawSvgLightbox(svgEl, title) {
    if (!svgEl) return;
    lbList = [];
    lbIdx = -1;
    lbZoom = 100;
    renderLightboxItem(svgEl.outerHTML, title || "矢量图解放大视图");
    openModal("svgLightbox");
  }

  function stepLightbox(delta) {
    if (lbList.length <= 1 || lbIdx < 0) return;
    const next = Math.max(0, Math.min(lbIdx + delta, lbList.length - 1));
    if (next === lbIdx) return;
    lbIdx = next;
    const sid = lbList[lbIdx];
    const info = DATA.svgs[sid] || (LEGACY.svgs && LEGACY.svgs[sid]);
    if (info) renderLightboxItem(info.svg, info.title);
  }

  function zoomLightbox(delta) {
    lbZoom = delta === 0 ? 100 : Math.max(70, Math.min(240, lbZoom + delta));
    syncLightboxZoom();
  }

  /* ====== Global Search (Ctrl+K: 讲义 + 图解 + 避坑 + 申论规范词/公文/案例) ====== */
  function runGlobalSearch(term) {
    const q = term.trim().toLowerCase();
    const box = document.getElementById("searchResults");
    const totalSvgs = (DATA.meta.svgCount || 0) + (LEGACY.meta.svgCount || 0);
    searchFocusIdx = -1;
    if (!q) {
      window.__searchHitActions = [];
      const bmList = Object.values(state.bookmarks || {}).filter((b) => b && b.key && b.title).sort((a, b) => Number(b.addedAt || 0) - Number(a.addedAt || 0));
      window.__searchBmActions = bmList.map((b) => () => {
        closeModal("searchModal");
        if (b.lens === "shizheng" && b.refId) {
          ensureShizhengLoaded().then(() => { setView("lectures", { subject: "xingce", modId: "zhengzhi", lens: "shizheng" }); KG.setSzTopic(b.refId); }).catch(() => setView("lectures", { subject: "xingce", modId: "zhengzhi", lens: "shizheng" }));
        } else if (b.lens === "gongji" && b.refId) {
          ensureChangshiExtraLoaded().then(() => { setView("lectures", { subject: "xingce", modId: "changshi", lens: "gongji" }); KG.setCsExtraTopic(b.refId); }).catch(() => setView("lectures", { subject: "xingce", modId: "changshi", lens: "gongji" }));
        } else if (b.lens === "cards" && b.refId) {
          const mappedChap = Number((PLATFORM.kpToV2Chapter && PLATFORM.kpToV2Chapter[b.refId]) || 1);
          setView("lectures", { subject: "xingce", modId: b.modId || "ziliao", chapterIdx: clampChapterIdx(b.modId || "ziliao", mappedChap), lens: "read" });
          requestAnimationFrame(() => {
            const dr = document.getElementById("chapRefDrawer");
            if (dr) { dr.open = true; dr.scrollIntoView({ behavior: "smooth", block: "start" }); }
          });
        } else {
          const tMod = b.modId || "ziliao";
          const cIdx = Number.isFinite(Number(b.refId)) ? clampChapterIdx(tMod, Number(b.refId)) : 0;
          setView("lectures", { subject: "xingce", modId: tMod, lens: "read", chapterIdx: cIdx });
        }
      });
      const bmHtml = bmList.length
        ? `<div class="search-bm-section"><div class="search-bm-head">★ 我的收藏夹（${bmList.length} 条 · 点击直达）</div><div class="search-bm-list">${bmList.map((b, i) => `<button type="button" class="search-bm-hit" onclick="window.__searchBmActions[${i}]()"><span class="pill" style="flex-shrink:0;">${escHtml(b.lens === "shizheng" ? "时政" : b.lens === "gongji" ? "公基" : (getMod(b.modId).shortName || "讲义"))}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(b.title)}</span></button>`).join("")}</div></div>`
        : "";
      box.innerHTML = `${bmHtml}<div style="padding:14px;color:var(--text-muted);font-size:13.5px;">支持全站检索：42 章系统教材、84 节考点精讲、${(SHIZHENG.meta && SHIZHENG.meta.topicCount) || 91} 篇权威时政专题、${(CHANGSHI_EXTRA.meta && CHANGSHI_EXTRA.meta.topicCount) || 25} 篇法规公基、${totalSvgs} 幅高清图解、305 条行测避坑、30 条申论避坑、${(PLATFORM.shenlun?.normDict || []).length} 条申论规范词、${(SHENLUN_DOCS.meta && SHENLUN_DOCS.meta.count) || 62} 类申论公文与范文、${(PLATFORM.shenlun?.sucai || []).length} 大主题素材与金句、${(PLATFORM.shenlun?.anhuiCases || []).length} 个安徽案例。支持 ↑ ↓ 选择、Enter 直达。</div>`;
      return;
    }
    const hits = [];
    // Audit #07: keep 去选岗搜索 separate from ranked hits[]!

    (PLATFORM.legacyPitfalls || []).forEach((lp) => {
      if (`${lp.title} ${lp.trapPattern} ${lp.ironRule}`.toLowerCase().includes(q)) {
        const m = getMod(lp.modId);
        hits.push({
          tag: `避坑 · ${m.shortName}`,
          title: stripHtml(lp.title),
          action: () => {
            closeModal("searchModal");
            state.pitMod = m.id; state.pitSev = "all"; state.pitFilter = "all";
            state.pitSearch = ""; state.pitTargetUid = `lp_${lp.id}`;
            setView("pitfalls", { subject: "xingce" });
          }
        });
      }
    });

    DATA.modules.forEach((m) => {
      const lm = getLegacyMod(m.id);
      (LEGACY.cardIndex || []).filter((ci) => ci.modId === m.id).forEach((ci) => {
        if (`${ci.code} ${ci.title}`.toLowerCase().includes(q)) {
          const mappedChap = Number((PLATFORM.kpToV2Chapter && PLATFORM.kpToV2Chapter[ci.id]) || 1);
          hits.push({
            tag: `${m.shortName} · 速查 ${ci.code}`,
            title: `${ci.code} ${ci.title}`,
            action: () => {
              closeModal("searchModal");
              window.__pendingRefCardId = ci.id;
              setView("lectures", { subject: "xingce", modId: m.id, chapterIdx: clampChapterIdx(m.id, mappedChap), lens: "read" });
              requestAnimationFrame(() => {
                const dr = document.getElementById("chapRefDrawer");
                if (dr) { dr.open = true; dr.scrollIntoView({ behavior: "smooth", block: "start" }); }
              });
            }
          });
        }
      });
      m.svgIds.forEach((sid) => {
        const sv = DATA.svgs[sid];
        if (sv.title.toLowerCase().includes(q)) {
          hits.push({ tag: `${m.shortName} · 核心图解`, title: decodeHtml(sv.title), action: () => { closeModal("searchModal"); openSvgLightbox(sid); } });
        }
      });
      [...(lm.svgIds || []), ...(lm.examSvgIds || [])].forEach((sid) => {
        const sv = LEGACY.svgs[sid];
        if (sv && sv.title.toLowerCase().includes(q)) {
          hits.push({ tag: `${m.shortName} · 随堂图解`, title: decodeHtml(sv.title), action: () => { closeModal("searchModal"); openSvgLightbox(sid); } });
        }
      });
      m.chapters.forEach((c, cIdx) => {
        c.sections.forEach((s) => {
          const bodyText = stripHtml(`${s.bodyHtml || s.body || ""}`);
          if (`${c.title} ${s.title} ${bodyText}`.replace(/<[^>]+>/g, "").toLowerCase().includes(q)) {
            hits.push({
              tag: `${m.shortName} · 讲义`,
              title: `${c.title} / ${stripHtml(s.title)}`,
              action: () => {
                closeModal("searchModal");
                setView("lectures", { subject: "xingce", modId: m.id, chapterIdx: cIdx, lens: "read" });
                requestAnimationFrame(() => {
                  const el = document.getElementById(`sec-${s.id}`);
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                });
              }
            });
          }
        });
      });
      m.pitfalls.forEach((p) => {
        if (p.plainText.toLowerCase().includes(q)) {
          const cleanName = stripHtml(p.name);
          hits.push({
            tag: `${m.shortName} · 坑${p.num}`,
            title: cleanName,
            action: () => {
              closeModal("searchModal");
              state.pitMod = m.id; state.pitSev = "all"; state.pitFilter = "all";
              state.pitSearch = ""; state.pitTargetUid = p.uid;
              setView("pitfalls", { subject: "xingce" });
            }
          });
        }
      });
    });

    (PLATFORM.shenlun?.normDict || []).forEach((it) => {
      if (`${it.c} ${it.o} ${it.f}`.toLowerCase().includes(q)) {
        hits.push({
          tag: `申论 · ${it.c}`,
          title: `${it.o} → ${it.f}`,
          action: () => { closeModal("searchModal"); state.slTab = "dict"; state.slNormSearch = term.trim(); setView("lectures", { subject: "shenlun" }); }
        });
      }
    });

    (PLATFORM.shenlun?.sucai || []).forEach((sc, si) => {
      const hay = `${sc.theme || ""} ${sc.title || ""} ${(sc.quotes || []).join(" ")} ${(sc.points || []).join(" ")} ${JSON.stringify(sc.body || "")}`.toLowerCase();
      if (hay.includes(q)) {
        hits.push({
          tag: `申论素材 · ${sc.theme || "金句"}`,
          title: sc.title || sc.theme || "主题素材",
          action: () => {
            closeModal("searchModal");
            state.slTab = "sucai";
            setView("lectures", { subject: "shenlun" });
            setTimeout(() => {
              const target = Array.from(document.querySelectorAll("#slContentWrap, .card, h3, p")).find((el) => (el.textContent || "").includes(term.trim()));
              if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 90);
          }
        });
      }
    });

    (PLATFORM.shenlun?.anhuiCases || []).forEach((c) => {
      if (`${c.title || ""} ${c.theme || ""} ${c.fact || ""} ${c.use || ""}`.toLowerCase().includes(q)) {
        hits.push({
          tag: `申论案例 · ${c.track || "本土"}`,
          title: c.title || "安徽本土案例",
          action: () => {
            closeModal("searchModal");
            state.slTab = "sucai";
            setView("lectures", { subject: "shenlun" });
            setTimeout(() => {
              const target = Array.from(document.querySelectorAll(".card, tr, h3, strong")).find((el) => (el.textContent || "").includes(c.title || term.trim()));
              if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 90);
          }
        });
      }
    });

    getAllShizhengTopics().forEach((tp) => {
      if (`${tp.partNum} ${tp.partTitle} ${tp.code} ${tp.title} ${(tp.keyPoints || []).join(" ")} ${(tp.trapPoints || []).join(" ")}`.toLowerCase().includes(q)) {
        hits.push({
          tag: `时政 · ${tp.partTitle}`,
          title: `${tp.code} ${tp.title}`,
          action: () => {
            closeModal("searchModal");
            state.view = "lectures"; state.subject = "xingce";
            KG.setSzTopic(tp.id);
          }
        });
      }
    });

    getAllChangshiExtraTopics().forEach((tp) => {
      if (`${tp.partNum} ${tp.partTitle} ${tp.code} ${tp.title} ${(tp.keyPoints || []).join(" ")} ${(tp.trapPoints || []).join(" ")}`.toLowerCase().includes(q)) {
        hits.push({
          tag: `公基 · ${tp.partTitle}`,
          title: `${tp.code} ${tp.title}`,
          action: () => {
            closeModal("searchModal");
            state.view = "lectures"; state.subject = "xingce";
            KG.setCsExtraTopic(tp.id);
          }
        });
      }
    });

    const slDocs = (SHENLUN_DOCS && SHENLUN_DOCS.docs) || [];
    if (slDocs.length) {
      slDocs.forEach((doc) => {
        const hay = `${doc.name || ""} ${doc.cat || ""} ${doc.freq || ""} ${doc.fmt || ""} ${doc.refTip || ""} ${doc.opening || ""} ${doc.body || ""} ${doc.ending || ""} ${(doc.pitfalls || []).join(" ")} ${(doc.sample && doc.sample.title) || ""}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            tag: `申论公文 · ${doc.cat || "范文"}`,
            title: doc.name || "公文范文",
            action: () => {
              closeModal("searchModal");
              state.slBpCat = "all";
              state.slBpId = doc.id;
              state.slTab = "blueprints";
              setView("lectures", { subject: "shenlun" });
              setTimeout(() => {
                const card = document.getElementById("slBpDetailCard");
                if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 80);
            }
          });
        }
      });
    } else {
      ensureShenlunDocsLoaded().then(() => {
        const modal = document.getElementById("searchModal");
        const inp = document.getElementById("globalSearchInput");
        if (modal && !modal.hidden && inp && inp.value.trim()) runGlobalSearch(inp.value);
      }).catch(() => {});
    }

    SHENLUN_PITFALLS_30.forEach((sp) => {
      if (`坑${sp.num} ${sp.cat} ${sp.sevLabel} ${sp.title} ${sp.rule}`.toLowerCase().includes(q)) {
        hits.push({
          tag: `申论避坑 · ${sp.cat}`,
          title: `坑 ${sp.num} · ${sp.title}`,
          action: () => {
            closeModal("searchModal");
            state.slPitCat = "all";
            state.slPitSev = "all";
            state.slPitFilter = "all";
            state.slPitSearch = sp.title;
            setView("pitfalls", { subject: "shenlun" });
          }
        });
      }
    });

    // Rank: exact title (0) > prefix (1) > title includes (2) > other (3)
    hits.sort((a, b) => {
      const rank = (t) => {
        const tl = String(t || "").toLowerCase();
        if (tl === q) return 0;
        if (tl.startsWith(q)) return 1;
        if (tl.includes(q)) return 2;
        return 3;
      };
      return rank(a.title) - rank(b.title);
    });
    const xgBarHtml = q.length >= 2
      ? `<div class="search-xg-bar"><span style="font-size:12.2px;color:var(--text-muted);">想查招录岗位？</span><button type="button" class="btn btn-sm" id="btnSearchXgJump">去选岗搜索「${escHtml(term.trim())}」 →</button></div>`
      : "";
    const shown = hits.slice(0, 50);
    window.__searchHitActions = shown.map((h) => h.action);
    if (!shown.length) {
      box.innerHTML = `<div style="padding:14px;color:var(--text-muted);">未找到匹配的讲义或避坑内容（共 0 条）。</div>${xgBarHtml}`;
    } else {
      searchFocusIdx = 0;
      box.innerHTML = `<div class="search-meta-bar"><span>共找到 <strong>${hits.length}</strong> 条结果${hits.length > 50 ? "（显示前 50 条）" : ""}</span><span>↑↓ 切换 · Enter 直达</span></div>` +
        shown.map((h, i) => `
        <div class="search-hit ${i === 0 ? "is-focused" : ""}" data-hit-idx="${i}" onclick="window.__searchHitActions[${i}]()">
          <span style="font-weight:700;font-size:13.2px;">${highlightMatch(h.title, term.trim())}</span>
          <span class="pill">${escHtml(h.tag)}</span>
        </div>`).join("") + xgBarHtml;
    }
    const xgBtn = document.getElementById("btnSearchXgJump");
    if (xgBtn) xgBtn.onclick = () => {
      closeModal("searchModal");
      window.__xgPendingKw = term.trim();
      setView("xuangang");
    };
  }

  function moveSearchFocus(delta) {
    const items = Array.from(document.querySelectorAll("#searchResults .search-hit"));
    if (!items.length) return;
    searchFocusIdx = (searchFocusIdx + delta + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle("is-focused", i === searchFocusIdx));
    items[searchFocusIdx].scrollIntoView({ block: "nearest" });
  }

  function render() {
    syncNavChrome();
    syncHash();
    const root = document.getElementById("appRoot");
    if (state.view === "situation") {
      root.innerHTML = renderSituation();
      enhanceHandbookContent();
    } else if (state.view === "pitfalls") {
      root.innerHTML = renderPitfalls();
    } else if (state.view === "xuangang") {
      root.innerHTML = `<div class="page-pad panel-enter" id="xgMount"><div class="xg-loading-card">正在加载安徽 2024–2026 全量招录库与互动地图…</div></div>`;
      ensureXuangangLoaded().then(() => {
        if (state.view === "xuangang" && window.KG_XUANGANG) {
          const kw = window.__xgPendingKw || "";
          window.__xgPendingKw = "";
          window.KG_XUANGANG.mount(document.getElementById("xgMount"), kw ? { kw } : undefined);
        }
      }).catch(() => {
        const m = document.getElementById("xgMount");
        if (m) m.innerHTML = `<div class="card" style="color:var(--crimson);padding:20px;">选岗模块加载失败，请刷新重试。</div>`;
      });
    } else if (state.view === "plan") {
      root.innerHTML = renderPlan();
    } else {
      root.innerHTML = renderLectures();
      enhanceHandbookContent();
      const actModTab = document.querySelector("#moduleStripBar .mod-strip-tab.active");
      if (actModTab && window.innerWidth <= 900) {
        actModTab.scrollIntoView({ inline: "center", block: "nearest" });
      }
    }
    requestAnimationFrame(updateReadingProgress);
  }

  function setView(view, opts = {}) {
    const prevView = state.view;
    const prevSubject = state.subject;
    const prevModId = state.modId;
    const prevChapIdx = state.chapterIdx;
    const prevLens = state.lens;
    const prevKpId = state.kpIdByMod[prevModId];

    const targetView = VALID_VIEWS.has(view) ? view : "lectures";
    if (prevView === "xuangang" && targetView !== "xuangang" && window.KG_XUANGANG && window.KG_XUANGANG.destroy) {
      window.KG_XUANGANG.destroy();
    }
    const targetSubject = opts.subject || state.subject;
    const targetModId = opts.modId || state.modId;
    const targetChapIdx = typeof opts.chapterIdx === "number" ? clampChapterIdx(targetModId, opts.chapterIdx) : state.chapterIdx;
    const targetLensRaw = (opts.lens && VALID_LENSES.has(opts.lens)) ? opts.lens : state.lens;
    const targetLens = ((targetLensRaw === "shizheng" && targetModId !== "zhengzhi") || (targetLensRaw === "gongji" && targetModId !== "changshi")) ? "read" : targetLensRaw;

    state.view = targetView;
    state.subject = targetSubject;
    state.modId = targetModId;
    state.chapterIdx = targetChapIdx;
    state.lens = targetLens;
    if (opts.kpId) {
      state.kpIdByMod[targetModId] = opts.kpId;
      state.kpExpandAll = false;
    }
    if (opts.pitMod) state.pitMod = opts.pitMod;
    if (opts.sitModId) state.sitModId = opts.sitModId;
    saveState();
    syncHash();
    syncNavChrome();
    closeDrawer();

    if (
      prevView === "lectures" &&
      targetView === "lectures" &&
      prevSubject === "xingce" &&
      targetSubject === "xingce" &&
      document.getElementById("academyShell")
    ) {
      const modChanged = targetModId !== prevModId;
      const chapChanged = targetChapIdx !== prevChapIdx;
      const lensChanged = targetLens !== prevLens;
      const cardChanged = Boolean(opts.kpId && opts.kpId !== prevKpId);
      if (modChanged || chapChanged || cardChanged || lensChanged) {
        patchAcademyShell({ modChanged, chapChanged, cardChanged, lensChanged });
        window.scrollTo(0, 0);
      }
      return;
    }

    render();
    window.scrollTo(0, 0);
  }

  /* ====== Delegated Listeners ====== */
  document.addEventListener("click", (e) => {
    const svgCard = e.target.closest(".web-svg-card[data-svg-id]");
    if (svgCard) { openSvgLightbox(svgCard.dataset.svgId); return; }

    const legacySvgBox = e.target.closest(".svg-showcase, .kp-atlas-svg");
    if (legacySvgBox) {
      const svgEl = legacySvgBox.querySelector("svg");
      if (svgEl) {
        const atlasCard = legacySvgBox.closest(".kp-atlas-card");
        const title = (atlasCard && atlasCard.querySelector(".kp-atlas-title")?.textContent) || svgEl.getAttribute("aria-label") || "矢量图解放大";
        openRawSvgLightbox(svgEl, title);
        return;
      }
    }

    // Optional reference self-check clicks (only if user deliberately expands <details>)
    const mcOpt = e.target.closest(".kp-mc-opt");
    if (mcOpt) {
      const item = mcOpt.closest(".kp-mc-item");
      if (item) {
        const picked = mcOpt.dataset.mcLetter;
        const ans = mcOpt.dataset.mcAns;
        item.querySelectorAll(".kp-mc-opt").forEach((b) => {
          b.classList.remove("is-correct", "is-wrong");
          if (b.dataset.mcLetter === ans) b.classList.add("is-correct");
        });
        if (picked !== ans) mcOpt.classList.add("is-wrong");
        item.dataset.mcDone = "1";
        item.dataset.mcRight = picked === ans ? "1" : "0";
        const exp = item.querySelector(".kp-mc-exp");
        if (exp) exp.hidden = false;
        const cardWrap = item.closest(".kp-dl-sec, .kp-article-card") || document;
        const scoreEl = cardWrap.querySelector(".kp-mc-score");
        if (scoreEl) {
          const allItems = Array.from(cardWrap.querySelectorAll(".kp-mc-item"));
          const doneCnt = allItems.filter((x) => x.dataset.mcDone === "1").length;
          const okCnt = allItems.filter((x) => x.dataset.mcRight === "1").length;
          scoreEl.textContent = `完成进度：${doneCnt} / ${allItems.length}${doneCnt > 0 ? ` · 答对 ${okCnt} 题` : ""}`;
        }
      }
      return;
    }

    const exOpt = e.target.closest(".kp-ex-opt");
    if (exOpt) {
      const exSec = exOpt.closest(".kp-dl-example") || exOpt.parentElement.parentElement;
      if (exSec) {
        const picked = exOpt.dataset.exOpt;
        const ans = exOpt.dataset.exAns;
        exSec.querySelectorAll(".kp-ex-opt").forEach((b) => {
          b.classList.remove("is-correct", "is-wrong");
          if (b.dataset.exOpt === ans) b.classList.add("is-correct");
        });
        if (picked !== ans) exOpt.classList.add("is-wrong");
        const rev = exSec.querySelector(".kp-ex-reveal");
        if (rev) rev.setAttribute("data-open", "1");
        const tog = exSec.querySelector(".kp-ex-toggle");
        if (tog) tog.textContent = "收起逐句精拆";
      }
      return;
    }

    const exTog = e.target.closest(".kp-ex-toggle");
    if (exTog) {
      const exSec = exTog.closest(".kp-dl-example") || exTog.parentElement.parentElement;
      const rev = exSec && exSec.querySelector(".kp-ex-reveal");
      if (rev) {
        const openNow = rev.getAttribute("data-open") === "1";
        rev.setAttribute("data-open", openNow ? "0" : "1");
        exTog.textContent = openNow ? "展开逐句精拆与排雷" : "收起逐句精拆与排雷";
      }
      return;
    }

    const wtNext = e.target.closest(".wt-next");
    if (wtNext) {
      const wt = wtNext.closest(".walkthrough");
      if (wt) {
        const hiddenSteps = wt.querySelectorAll(".wt-step:not(.wt-open)");
        if (hiddenSteps.length) hiddenSteps[0].classList.add("wt-open");
      }
      return;
    }
    const wtAll = e.target.closest(".wt-all");
    if (wtAll) {
      const wt = wtAll.closest(".walkthrough");
      if (wt) wt.querySelectorAll(".wt-step").forEach((s) => s.classList.add("wt-open"));
      return;
    }

    const bmBtn = e.target.closest(".bm-toggle-btn");
    if (bmBtn) {
      KG.toggleBookmark(bmBtn.dataset.bmKey, bmBtn.dataset.bmMod, bmBtn.dataset.bmLens, bmBtn.dataset.bmRef, bmBtn.dataset.bmTitle);
      return;
    }

    const szClozeKey = e.target.closest(".sz-article.sz-cloze-mode mark.sz-key");
    if (szClozeKey) {
      szClozeKey.classList.toggle("is-revealed");
      return;
    }
    const normClozeEl = e.target.closest(".norm-cloze-mode .norm-cloze-val");
    if (normClozeEl) {
      normClozeEl.classList.toggle("is-revealed");
      return;
    }

    const navBtn = e.target.closest(".nav-tab, .dock-btn");
    if (navBtn && navBtn.dataset.view) { setView(navBtn.dataset.view); return; }
    const segBtn = e.target.closest(".seg-btn[data-subject]");
    if (segBtn && segBtn.dataset.subject) { KG.switchSubject(segBtn.dataset.subject); }
  });

  document.getElementById("btnToggleDrawer").addEventListener("click", toggleDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
  window.addEventListener("resize", () => {
    closeDrawer();
    syncNavGlassPill();
    syncDockGlassPill();
  });

  const primaryNavEl = document.getElementById("primaryNav");
  if (primaryNavEl) {
    primaryNavEl.addEventListener("pointermove", (e) => {
      const r = primaryNavEl.getBoundingClientRect();
      primaryNavEl.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(1)}px`);
      primaryNavEl.style.setProperty("--my", `${(e.clientY - r.top).toFixed(1)}px`);
    });
  }

  // iOS 26 Liquid Glass horizontal drag/slide interaction on mobile bottom dock
  const mobileDockEl = document.getElementById("mobileDock");
  if (mobileDockEl) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let targetBtn = null;
    const getBtns = () => Array.from(mobileDockEl.querySelectorAll(".dock-btn"));
    const updateDragAt = (clientX) => {
      const pill = document.getElementById("dockGlassPill");
      const btns = getBtns();
      if (!pill || !btns.length) return;
      const dr = mobileDockEl.getBoundingClientRect();
      const pad = 5;
      const slotW = (dr.width - pad * 2) / btns.length;
      const minX = 0;
      const maxX = Math.max(0, dr.width - pad * 2 - slotW);
      const rawX = clientX - dr.left - pad - slotW / 2;
      const clampedX = Math.max(minX, Math.min(maxX, rawX));
      pill.style.width = `${slotW}px`;
      pill.style.transform = `translate3d(${clampedX}px, 0, 0)`;
      const idx = Math.max(0, Math.min(btns.length - 1, Math.round(clampedX / slotW)));
      targetBtn = btns[idx];
      btns.forEach((b, i) => b.classList.toggle("is-hover-blue", i === idx));
    };
    const clearDrag = (commit) => {
      if (!dragging) return;
      dragging = false;
      mobileDockEl.classList.remove("is-dragging");
      getBtns().forEach((b) => b.classList.remove("is-hover-blue"));
      if (commit && moved && targetBtn && targetBtn.dataset.view) {
        setView(targetBtn.dataset.view);
      } else {
        requestAnimationFrame(syncDockGlassPill);
      }
      targetBtn = null;
      moved = false;
    };
    mobileDockEl.addEventListener("pointerdown", (e) => {
      if (e.button && e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      targetBtn = e.target.closest(".dock-btn");
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      if (!moved && Math.abs(e.clientX - startX) > 6) {
        moved = true;
        mobileDockEl.classList.add("is-dragging");
      }
      if (moved) updateDragAt(e.clientX);
    }, { passive: true });
    window.addEventListener("pointerup", () => clearDrag(true));
    window.addEventListener("pointercancel", () => clearDrag(false));

    // Auto-hide mobile bottom dock when soft keyboard opens on text inputs
    const isTextInputEl = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const tag = el.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) return true;
      if (tag === "INPUT") {
        const t = (el.type || "text").toLowerCase();
        return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "hidden"].includes(t);
      }
      return false;
    };
    document.addEventListener("focusin", (e) => {
      if (window.innerWidth > 768) return;
      if (isTextInputEl(e.target)) mobileDockEl.classList.add("is-kbd-hidden");
    });
    document.addEventListener("focusout", () => {
      setTimeout(() => {
        if (!isTextInputEl(document.activeElement)) mobileDockEl.classList.remove("is-kbd-hidden");
      }, 80);
    });
  }

  // Apple-grade cursor-follow spotlight hover sheen across ALL 4 pages
  document.addEventListener("pointermove", (e) => {
    const card = e.target && e.target.closest && e.target.closest(".apple-card, .plan-task-card, .pit-card, .score-stat-box, .route-card, .ed-pager-btn");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(1)}px`);
    card.style.setProperty("--my", `${(e.clientY - r.top).toFixed(1)}px`);
  }, { passive: true });
  function applyRouteDeepLink(params) {
    if (state.view !== "lectures") return;
    const modParam = params.get("mod");
    const chParam = params.get("ch");
    if (modParam && VALID_MOD_IDS.has(modParam)) state.modId = modParam;
    if (chParam != null && /^\d{1,3}$/.test(String(chParam))) {
      const chNum = Number(chParam);
      if (Number.isFinite(chNum) && chNum >= 0 && chNum <= 200) state.chapterIdx = chNum;
    }
  }

  window.addEventListener("hashchange", () => {
    const { view: hv, params } = parseRouteHash();
    if (!VALID_VIEWS.has(hv)) return;
    if (hv === "lectures") {
      // 先切到 lectures 视图，再应用 #lectures?mod=&ch= 深链参数（避免视图门控拦截）。
      if (state.view !== "lectures") setView("lectures");
      applyRouteDeepLink(params);
      render();
    } else if (hv !== state.view) {
      setView(hv);
    } else {
      render();
    }
  });

  const tintToggleBtn = document.getElementById("btnTintToggle");
  if (tintToggleBtn) {
    tintToggleBtn.addEventListener("click", () => KG.toggleTintMode());
  }

  document.getElementById("btnThemeToggle").addEventListener("click", () => {
    document.documentElement.classList.add("theme-switching");
    state.theme = state.theme === "dark" ? "light" : "dark";
    saveState();
    applyThemeAndComfort();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.remove("theme-switching");
      });
    });
  });

  document.getElementById("btnOpenSearch").addEventListener("click", () => {
    openSearchModal();
  });
  document.getElementById("btnCloseSearch").addEventListener("click", () => {
    closeModal("searchModal");
    if (window.__searchTrigger && typeof window.__searchTrigger.focus === "function") try { window.__searchTrigger.focus(); } catch (_) {}
  });
  document.getElementById("globalSearchInput").addEventListener("input", (e) => runGlobalSearch(e.target.value));
  document.getElementById("globalSearchInput").addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveSearchFocus(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveSearchFocus(-1);
    } else if (e.key === "Enter" && searchFocusIdx >= 0 && window.__searchHitActions && window.__searchHitActions[searchFocusIdx]) {
      e.preventDefault();
      window.__searchHitActions[searchFocusIdx]();
    }
  });
  const backTopBtn = document.getElementById("btnBackTop");
  if (backTopBtn) backTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  document.getElementById("btnCloseLightbox").addEventListener("click", () => closeModal("svgLightbox"));
  document.getElementById("btnLbPrev").addEventListener("click", () => stepLightbox(-1));
  document.getElementById("btnLbNext").addEventListener("click", () => stepLightbox(1));
  document.getElementById("btnLbZoomOut").addEventListener("click", () => zoomLightbox(-25));
  document.getElementById("btnLbZoomIn").addEventListener("click", () => zoomLightbox(25));
  document.getElementById("btnLbZoomReset").addEventListener("click", () => zoomLightbox(0));
  document.getElementById("btnCloseRef").addEventListener("click", () => closeModal("refModal"));
  document.getElementById("brandLink").addEventListener("click", (e) => { e.preventDefault(); setView("lectures"); });

  document.querySelectorAll(".modal-overlay").forEach((ov) => {
    ov.addEventListener("click", (e) => { if (e.target === ov) closeModal(ov.id); });
  });

  function openSearchModal() {
    window.__searchTrigger = document.activeElement;
    openModal("searchModal");
    ensureShenlunDocsLoaded().catch(() => {});
    ensureChangshiExtraLoaded().catch(() => {});
    runGlobalSearch("");
    setTimeout(() => document.getElementById("globalSearchInput").focus(), 40);
  }

  document.addEventListener("keydown", (e) => {
    const inField = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "");
    // Tab 焦点陷阱 / 背景 inert / ESC 栈顶关闭：由 KG_UI 全局监听统一接管（SA-05）。
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearchModal();
      return;
    }
    if (e.key === "Escape") {
      if (KG_UI && typeof KG_UI.closeTop === "function") {
        // KG_UI 已在捕获阶段处理 ESC；这里兜底不再重复关闭底层弹窗。
        return;
      }
      const openModals = Array.from(document.querySelectorAll(".modal-overlay:not([hidden])"));
      if (openModals.length) {
        const top = openModals[openModals.length - 1];
        closeModal(top.id);
        if (top.id === "searchModal" && window.__searchTrigger && typeof window.__searchTrigger.focus === "function") {
          try { window.__searchTrigger.focus(); } catch (_) {}
        }
        return;
      }
      const rail = document.getElementById("academyLeftRail");
      if (rail && rail.classList.contains("open")) { closeDrawer(); return; }
      if (state.focusMode) {
        state.focusMode = false; saveState(); applyThemeAndComfort();
        const fb = document.getElementById("btnFocusToggle");
        if (fb) fb.textContent = "专注";
      }
      return;
    }
    const topId = topModalId();
    if (e.key === "[" && !inField && state.view === "lectures" && state.subject === "xingce") {
      KG.toggleFocusMode();
    } else if (topId === "svgLightbox") {
      if (e.key === "ArrowLeft") { e.preventDefault(); stepLightbox(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepLightbox(1); }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomLightbox(25); }
      else if (e.key === "-") { e.preventDefault(); zoomLightbox(-25); }
      else if (e.key === "0") { e.preventDefault(); zoomLightbox(0); }
    } else if (!inField && e.altKey && e.key === "ArrowLeft" && state.view === "lectures") {
      if (state.lens === "cards") KG.stepCard(-1);
      else KG.stepChapter(-1);
    } else if (!inField && e.altKey && e.key === "ArrowRight" && state.view === "lectures") {
      if (state.lens === "cards") KG.stepCard(1);
      else KG.stepChapter(1);
    }
  });

  window.KG = {
    setView,
    switchSubject(sub) {
      if (state.subject === sub) return;
      state.subject = sub;
      saveState();
      syncNavChrome();
      if (state.view === "lectures" || state.view === "situation" || state.view === "pitfalls") render();
    },
    setSitMod(modId) {
      if (state.sitModId === modId && document.getElementById("sitModulePane")) return;
      state.sitModId = modId;
      saveState();
      document.querySelectorAll("#sitModBar button[data-sit-mod]").forEach((b) => {
        b.classList.toggle("btn-primary", b.dataset.sitMod === modId);
      });
      const pane = document.getElementById("sitModulePane");
      if (pane) {
        pane.innerHTML = buildSitModulePaneHtml(modId);
        triggerEnter(pane);
        enhanceHandbookContent();
      }
    },
    applyScorePreset(key) {
      const arr = EXTRA_SCORE_PRESETS[key] || (PLATFORM.scorePresets && PLATFORM.scorePresets[key]) || [67, 53, 60, 80, 83, 90];
      const order = ["zhengzhi", "changshi", "shuliang", "yanyu", "panduan", "ziliao"];
      order.forEach((id, i) => { state.targetAcc[id] = arr[i]; });
      state.targetPreset = key;
      saveState();
      patchScoreProjection();
    },
    applyRoutePreset(key) {
      const rt = ROUTE_PRESETS[key];
      if (!rt) return;
      state.pace = { ...rt.pace };
      saveState();
      if (state.view === "situation" && document.getElementById("situationShell")) {
        patchPaceDisplay(null);
      } else {
        render();
      }
      showToast(`已套用「${rt.label}」并同步 ROI 表`);
    },
    setTargetAcc(modId, val) {
      state.targetAcc[modId] = Number(val);
      state.targetPreset = "custom";
      saveState({ debounce: true });
      patchScoreProjection();
    },
    switchModule(modId) {
      if (state.modId === modId && state.view === "lectures" && state.subject === "xingce") { closeDrawer(); return; }
      state.modId = modId;
      state.chapterIdx = clampChapterIdx(modId, 1);
      state.kpExpandAll = false;
      if (state.lens === "shizheng" && modId !== "zhengzhi") state.lens = "read";
      if (state.lens === "gongji" && modId !== "changshi") state.lens = "read";
      saveState();
      closeDrawer();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) {
        patchAcademyShell({ modChanged: true });
        window.scrollTo(0, 0);
        return;
      }
      setView("lectures", { subject: "xingce", modId });
    },
    setCard(kpId) {
      const lm = getLegacyMod(state.modId);
      if (!lm.cards.some((c) => c.id === kpId)) return;
      const cardChanged = state.kpIdByMod[state.modId] !== kpId || state.kpExpandAll;
      const lensChanged = state.lens !== "cards";
      state.kpIdByMod[state.modId] = kpId;
      state.kpExpandAll = false;
      state.lens = "cards";
      saveState();
      closeDrawer();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) {
        if (cardChanged || lensChanged) { patchAcademyShell({ cardChanged: true, lensChanged }); window.scrollTo(0, 0); }
        return;
      }
      setView("lectures", { subject: "xingce", modId: state.modId, kpId, lens: "cards" });
    },
    stepCard(delta) {
      const cards = getLegacyMod(state.modId).cards || [];
      if (!cards.length) return;
      const cur = getActiveCard(state.modId) || cards[0];
      const curIdx = Math.max(0, cards.findIndex((c) => c.id === cur.id));
      const nextIdx = Math.max(0, Math.min(curIdx + delta, cards.length - 1));
      if (nextIdx !== curIdx || state.kpExpandAll || state.lens !== "cards") KG.setCard(cards[nextIdx].id);
    },
    setKpFilter(f) {
      if (state.kpFilter === f) return;
      state.kpFilter = f;
      saveState();
      const tree = document.getElementById("chapTree");
      if (state.view === "lectures" && state.lens === "cards" && tree) tree.innerHTML = buildChapTreeHtml(getMod(state.modId));
      if (state.kpExpandAll) {
        const contentEl = document.getElementById("academyContent");
        const mod = getMod(state.modId);
        if (contentEl) {
          contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
          triggerEnter(contentEl);
          enhanceHandbookContent();
        }
      }
    },
    toggleKpExpand() {
      state.kpExpandAll = !state.kpExpandAll;
      saveState();
      if (state.view === "lectures" && state.lens === "cards") { patchAcademyShell({ lensChanged: true }); window.scrollTo(0, 0); return; }
      render();
    },
    cycleCardMastery(kpId, btnEl) {
      const next = (getCardMastery(kpId) + 1) % 3;
      state.kpMastery[kpId] = next;
      if (!state.kpMasteryTs || typeof state.kpMasteryTs !== "object") state.kpMasteryTs = {};
      state.kpMasteryTs[kpId] = Date.now();
      saveState();
      const mod = getMod(state.modId);
      const label = MASTERY_LABELS[next];
      document.querySelectorAll(`.mastery-btn[data-kp-id="${kpId}"]`).forEach((b) => { b.setAttribute("data-state", String(next)); b.textContent = label; });
      if (btnEl) { btnEl.setAttribute("data-state", String(next)); btnEl.textContent = label; }
      document.querySelectorAll(`.kp-state-dot[data-kp-id="${kpId}"]`).forEach((d) => d.setAttribute("data-state", String(next)));
      updateAcademyRightProgress(mod);
    },
    cycleFontScale() {
      const order = ["sm", "md", "lg"];
      state.fontScale = order[(order.indexOf(state.fontScale) + 1) % order.length];
      saveState();
      applyThemeAndComfort();
      const btn = document.getElementById("btnFontStep");
      if (btn) btn.textContent = `A${state.fontScale === "lg" ? "+" : state.fontScale === "sm" ? "-" : "·"}`;
    },
    // Ensure focus button stays a subtle editorial link (no thick btn-primary jump)
    toggleFocusMode() {
      state.focusMode = !state.focusMode;
      saveState();
      applyThemeAndComfort();
      const btn = document.getElementById("btnFocusToggle");
      if (btn) {
        btn.classList.toggle("is-accent", state.focusMode);
        btn.textContent = state.focusMode ? "退出专注" : "专注";
      }
    },
    stepChapter(delta) { KG.setChapter(state.chapterIdx + delta); },
    resumeLastRead() {
      const lr = state.lastRead;
      if (!lr) return;
      resumeDismissed = false;
      if (lr.lens === "shizheng" && lr.szTopicId) {
        KG.setSzTopic(lr.szTopicId);
      } else if (lr.lens === "gongji" && lr.csExtraId) {
        KG.setCsExtraTopic(lr.csExtraId);
      } else {
        setView("lectures", { subject: "xingce", modId: lr.modId || "ziliao", chapterIdx: Number(lr.chapterIdx || 0), lens: "read" });
      }
      setTimeout(() => {
        try {
          const rMap = JSON.parse(localStorage.getItem(READ_KEY) || "{}");
          const rk = currentReadKey();
          const saved = rk && rMap[rk];
          const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
          const targetY = (saved && saved.y > 40) ? saved.y : ((lr.pct && lr.pct > 5) ? Math.round((lr.pct / 100) * maxS) : 0);
          if (targetY > 40) window.scrollTo({ top: targetY, behavior: "smooth" });
        } catch (_) {
          if (lr.pct && lr.pct > 5) {
            const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            window.scrollTo({ top: Math.round((lr.pct / 100) * maxS), behavior: "smooth" });
          }
        }
      }, 260);
    },
    dismissResumePill() {
      resumeDismissed = true;
      const el = document.getElementById("resumePill");
      if (el) el.remove();
    },
    setChapter(idx) {
      const nextIdx = clampChapterIdx(state.modId, idx);
      const chapChanged = nextIdx !== state.chapterIdx;
      const lensChanged = state.lens !== "read";
      state.chapterIdx = nextIdx;
      state.lens = "read";
      const mod = getMod(state.modId);
      const ch = mod.chapters[nextIdx];
      if (ch) recordLastRead({ modId: mod.id, lens: "read", chapterIdx: nextIdx, title: `${mod.shortName} · ${formatShortChapTitle(ch.title)}`, pct: 0 });
      saveState();
      closeDrawer();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) {
        if (chapChanged || lensChanged) { patchAcademyShell({ chapChanged, lensChanged }); window.scrollTo(0, 0); }
        return;
      }
      render();
      window.scrollTo(0, 0);
    },
    setLens(l) {
      let nextLens = VALID_LENSES.has(l) ? l : "read";
      if (nextLens === "shizheng" && state.modId !== "zhengzhi") nextLens = "read";
      if (nextLens === "gongji" && state.modId !== "changshi") nextLens = "read";
      if (state.lens === nextLens && state.view === "lectures" && document.getElementById("academyContent")) return;
      state.lens = nextLens;
      saveState();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) { patchAcademyShell({ lensChanged: true }); window.scrollTo(0, 0); return; }
      render();
    },
    setGwTab(tab) {
      state.gwTab = ["types", "format", "rules"].includes(tab) ? tab : "types";
      saveState();
      const contentEl = document.getElementById("academyContent");
      if (contentEl && state.lens === "gongji") {
        const mod = getMod(state.modId);
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
      }
    },
    setGwType(id, scrollUp) {
      state.gwTypeId = id;
      state.gwTab = "types";
      saveState();
      const contentEl = document.getElementById("academyContent");
      if (contentEl && state.lens === "gongji") {
        const mod = getMod(state.modId);
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
        if (scrollUp) {
          const card = document.getElementById("gwDetailCard");
          if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    },
    setCsExtraTopic(id) {
      if (!id) return;
      state.csExtraId = id;
      state.modId = "changshi";
      state.lens = "gongji";
      const tp = getAllChangshiExtraTopics().find((t) => t.id === id);
      if (tp) recordLastRead({ modId: "changshi", lens: "gongji", csExtraId: id, title: `常识 · ${tp.code} ${tp.title}`, pct: 0 });
      saveState();
      closeDrawer();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) {
        patchAcademyShell({ lensChanged: true });
        window.scrollTo(0, 0);
        return;
      }
      render();
      window.scrollTo(0, 0);
    },
    setSzTopic(id) {
      if (!id) return;
      state.szTopicId = id;
      state.modId = "zhengzhi";
      state.lens = "shizheng";
      const tp = getAllShizhengTopics().find((t) => t.id === id);
      if (tp) recordLastRead({ modId: "zhengzhi", lens: "shizheng", szTopicId: id, title: `时政 · ${tp.code} ${tp.title}`, pct: 0 });
      saveState();
      closeDrawer();
      if (state.view === "lectures" && state.subject === "xingce" && document.getElementById("academyShell")) {
        patchAcademyShell({ lensChanged: true });
        window.scrollTo(0, 0);
        return;
      }
      render();
      window.scrollTo(0, 0);
    },
    stepSzTopic(delta) {
      if (state.lens === "gongji" && state.modId === "changshi") {
        const all = getAllChangshiExtraTopics();
        if (!all.length) return;
        const curIdx = Math.max(0, all.findIndex((t) => t.id === state.csExtraId));
        const next = all[Math.max(0, Math.min(all.length - 1, curIdx + delta))];
        if (next && next.id !== state.csExtraId) KG.setCsExtraTopic(next.id);
        return;
      }
      const all = getAllShizhengTopics();
      if (!all.length) return;
      const curIdx = Math.max(0, all.findIndex((t) => t.id === state.szTopicId));
      const next = all[Math.max(0, Math.min(all.length - 1, curIdx + delta))];
      if (next && next.id !== state.szTopicId) KG.setSzTopic(next.id);
    },
    toggleSzOnlyKeys() {
      state.szOnlyKeys = !state.szOnlyKeys;
      saveState();
      const art = document.querySelector(".sz-article");
      if (art) art.classList.toggle("sz-only-keys", state.szOnlyKeys);
      const contentEl = document.getElementById("academyContent");
      if (contentEl && isSpecialTopicLens(state.modId, state.lens)) {
        const mod = getMod(state.modId);
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
      }
    },
    toggleSzCloze() {
      state.szCloze = !state.szCloze;
      saveState();
      const contentEl = document.getElementById("academyContent");
      if (contentEl && isSpecialTopicLens(state.modId, state.lens)) {
        const mod = getMod(state.modId);
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
      }
    },
    revealAllSzCloze() {
      document.querySelectorAll(".sz-article mark.sz-key").forEach((m) => m.classList.add("is-revealed"));
    },
    toggleSzKeysExpand() {
      state.szKeysExpanded = !state.szKeysExpanded;
      saveState();
      const contentEl = document.getElementById("academyContent");
      if (contentEl && isSpecialTopicLens(state.modId, state.lens)) {
        const mod = getMod(state.modId);
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
      }
    },
    toggleBookmark(key, modId, lens, refId, title) {
      if (!state.bookmarks || typeof state.bookmarks !== "object") state.bookmarks = {};
      if (!state.deletedBookmarks || typeof state.deletedBookmarks !== "object") state.deletedBookmarks = {};
      if (state.bookmarks[key]) {
        delete state.bookmarks[key];
        state.deletedBookmarks[key] = Date.now();
        showToast("已取消收藏");
      } else {
        delete state.deletedBookmarks[key];
        state.bookmarks[key] = { key, modId, lens, refId, title, addedAt: Date.now() };
        showToast("已加入收藏");
      }
      saveState();
      if (state.view === "lectures" && document.getElementById("academyShell")) {
        patchAcademyShell({ chapChanged: false, lensChanged: true });
      }
    },
    setSzSearch(val) {
      state.szSearch = val || "";
      const chapTree = document.getElementById("chapTree");
      if (chapTree && isSpecialTopicLens(state.modId, state.lens)) {
        const mod = getMod(state.modId);
        const cursor = document.getElementById("szTocSearch")?.selectionStart;
        chapTree.innerHTML = buildChapTreeHtml(mod);
        const inp = document.getElementById("szTocSearch");
        if (inp) {
          inp.focus();
          if (typeof cursor === "number") inp.setSelectionRange(cursor, cursor);
        }
      }
    },
    toggleWideMode() {
      state.wideMode = !state.wideMode;
      saveState();
      const shell = document.getElementById("academyShell");
      const btn = document.getElementById("btnWideToggle");
      if (shell && btn) { shell.classList.toggle("wide-mode", state.wideMode); btn.textContent = state.wideMode ? "显示右栏" : "收起右栏"; return; }
      render();
    },
    setPitMod(m) {
      if (state.pitMod === m && !state.pitTargetUid && document.getElementById("pitfallsShell")) return;
      state.pitTargetUid = "";
      state.pitMod = m;
      saveState();
      if (state.view === "pitfalls" && document.getElementById("pitfallsShell")) { patchPitfallsPartial(); return; }
      render();
    },
    setPitFilter(f) {
      if (state.pitFilter === f && !state.pitTargetUid) return;
      state.pitTargetUid = "";
      state.pitFilter = f;
      saveState();
      if (state.view === "pitfalls" && document.getElementById("pitfallsShell")) { patchPitfallsPartial(); return; }
      render();
    },
    setGalleryFilter(f) {
      state.galleryFilter = ["all", "v2", "study", "exam"].includes(f) ? f : "all";
      saveState();
      const contentEl = document.getElementById("academyContent");
      const mod = getMod(state.modId);
      if (state.view === "lectures" && state.lens === "gallery" && contentEl) {
        contentEl.innerHTML = buildAcademyMainContent(mod, mod.chapters[state.chapterIdx]);
        const chapTree = document.getElementById("chapTree");
        if (chapTree) chapTree.innerHTML = buildChapTreeHtml(mod);
        triggerEnter(contentEl);
        enhanceHandbookContent();
        return;
      }
      render();
    },
    setPitSev(lvl) {
      state.pitTargetUid = "";
      state.pitSev = ["all", "high", "mid", "low"].includes(lvl) ? lvl : "all";
      state.pitHighOnly = state.pitSev === "high";
      saveState();
      if (state.view === "pitfalls" && document.getElementById("pitfallsShell")) { patchPitfallsPartial(); return; }
      render();
    },
    togglePitHighOnly() {
      const next = getActivePitSev() === "high" ? "all" : "high";
      KG.setPitSev(next);
    },
    setPitSearch(val) {
      state.pitTargetUid = "";
      state.pitSearch = val;
      saveState({ debounce: true });
      if (pitSearchTimer) clearTimeout(pitSearchTimer);
      pitSearchTimer = setTimeout(() => {
        if (state.view === "pitfalls" && document.getElementById("pitfallsShell")) patchPitfallsPartial();
      }, 180);
    },
    togglePit(uid, btnEl) {
      KG.cyclePitMastery(uid, btnEl);
    },
    cyclePitMastery(uid, btnEl) {
      if (!state.pitMastery || typeof state.pitMastery !== "object") state.pitMastery = {};
      if (!state.pitMasteryTs || typeof state.pitMasteryTs !== "object") state.pitMasteryTs = {};
      const next = (getPitMastery(uid) + 1) % 3;
      state.pitMastery[uid] = next;
      state.clearedPits[uid] = next === 2;
      state.pitMasteryTs[uid] = Date.now();
      saveState();
      const card = (btnEl && btnEl.closest("[data-pit-uid]")) || document.querySelector(`[data-pit-uid="${uid}"]`);
      if (card) {
        if (card.classList.contains("pit-card")) {
          card.classList.toggle("cleared", next === 2);
          card.classList.toggle("is-forget", next === 1);
        } else {
          card.classList.remove("is-st-0", "is-st-1", "is-st-2");
          card.classList.add(`is-st-${next}`);
        }
        const btn = btnEl || card.querySelector(".pit-st-btn");
        if (btn) {
          btn.className = `pit-st-btn is-st-${next}`;
          btn.textContent = PIT_STATE_LABELS[next];
        }
        if ((state.pitFilter === "todo" && next === 2) || (state.pitFilter === "forget" && next !== 1) || (state.pitFilter === "done" && next !== 2)) {
          card.remove();
        }
      }
      const allAll = getCombinedPitfallsForMod("all");
      const clearedAll = allAll.filter((it) => getPitMastery(it.uid) === 2).length;
      const forgetAll = allAll.filter((it) => getPitMastery(it.uid) === 1).length;
      const titleHead = document.getElementById("pitTitleHeading");
      if (titleHead) titleHead.textContent = `全模块反直觉避坑指南（${allAll.length} 条 · 已吃透 ${clearedAll}${forgetAll ? ` · 易忘 ${forgetAll}` : ""}）`;
      const mBar = document.getElementById("pitMicroBarSlot");
      if (mBar) mBar.innerHTML = buildPitMasteryMicroBarHtml();
      const list = getFilteredPitfalls();
      const subHead = document.getElementById("pitTotalHeading");
      if (subHead) subHead.textContent = `全模块避坑排雷手册（当前展示 ${list.length} 条${getPitSevLabel(getActivePitSev())}）`;
    },
    togglePitCompact() {
      state.pitCompact = !state.pitCompact;
      saveState();
      if (state.view === "pitfalls" && document.getElementById("pitfallsShell")) { patchPitfallsPartial(); return; }
      render();
    },
    addCustomPit(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      const modId = document.getElementById("cpMod")?.value || "ziliao";
      const sev = document.getElementById("cpSev")?.value || "high";
      const name = (document.getElementById("cpName")?.value || "").trim();
      const fix = (document.getElementById("cpFix")?.value || "").trim();
      if (!name) return;
      state.customPits = Array.isArray(state.customPits) ? state.customPits : [];
      state.customPits.unshift({
        id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        modId, sev, name, trap: "", fix: fix || "考场慢半拍核验口径与单位。", createdAt: Date.now(),
      });
      const ok = saveState();
      render();
      if (ok) showToast("已记录专属避坑条目");
    },
    deleteCustomPit(id) {
      state.customPits = (Array.isArray(state.customPits) ? state.customPits : []).filter((p) => p.id !== id);
      if (!state.deletedCustomPitIds || typeof state.deletedCustomPitIds !== "object") state.deletedCustomPitIds = {};
      state.deletedCustomPitIds[id] = Date.now();
      const ok = saveState();
      render();
      if (ok) showToast("已删除该条个人避坑");
    },
    toggleTintMode() {
      state.tintMode = state.tintMode === "plain" ? "pastel" : "plain";
      saveState();
      applyThemeAndComfort();
      showToast(state.tintMode === "pastel" ? "已开启柔和七彩微底色" : "已切换为极简纯白底色");
    },
    pickPlanDraftCat(catId) {
      state.planDraftCat = catId;
      saveState();
      document.querySelectorAll(".plan-color-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.planCat === catId);
      });
      const lbl = document.getElementById("planDraftCatLbl");
      if (lbl) {
        const cat = getPlanCat(catId);
        lbl.textContent = cat.label;
        lbl.style.color = cat.color;
      }
    },
    addPlan(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      const startEl = document.getElementById("planStartInput");
      const endEl = document.getElementById("planEndInput");
      const titleEl = document.getElementById("planTitleInput");
      const freqEl = document.getElementById("planFreqSelect");
      const title = ((titleEl && titleEl.value) || "").trim();
      const startTime = (startEl && startEl.value) || "08:00";
      const endTime = (endEl && endEl.value) || "";
      if (!title) { if (titleEl) titleEl.focus(); return; }
      const item = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        startTime,
        endTime: endTime && parseTimeMins(endTime) > parseTimeMins(startTime) ? endTime : "",
        cat: state.planDraftCat || "ziliao",
        freq: (freqEl && freqEl.value) || "每日",
        taskDate: toDateKey(new Date()),
      };
      state.plans = Array.isArray(state.plans) ? state.plans : [];
      state.plans.push(item);
      state.planBandFilter = "all";
      const ok = saveState();
      render();
      if (ok) showToast(`已添加到 ${startTime}「${title.slice(0, 14)}${title.length > 14 ? "…" : ""}」`);
    },
    startEditPlan(id) {
      editingPlanId = id;
      render();
    },
    cancelEditPlan() {
      editingPlanId = null;
      render();
    },
    saveEditPlan(id) {
      const p = (state.plans || []).find((x) => x.id === id);
      if (!p) return;
      const st = document.getElementById(`peStart-${id}`)?.value || p.startTime || "09:00";
      const en = document.getElementById(`peEnd-${id}`)?.value || "";
      const ti = (document.getElementById(`peTitle-${id}`)?.value || "").trim();
      const ca = document.getElementById(`peCat-${id}`)?.value || p.cat;
      if (!ti) return;
      p.startTime = st;
      p.endTime = en && parseTimeMins(en) > parseTimeMins(st) ? en : "";
      p.title = ti;
      p.cat = ca;
      p.updatedAt = Date.now();
      if (focusTimer.planId === id) { stopFocusTimer(); renderFocusCapsule(); }
      editingPlanId = null;
      const ok = saveState();
      render();
      if (ok) showToast("计划时间与内容已更新");
    },
    togglePlanDone(id, btnEl) {
      const todayKey = toDateKey(new Date());
      if (!state.planLogs || typeof state.planLogs !== "object") state.planLogs = {};
      if (!state.planDoneMeta || typeof state.planDoneMeta !== "object") state.planDoneMeta = {};
      const cur = Array.isArray(state.planLogs[todayKey]) ? [...state.planLogs[todayKey]] : [];
      const idx = cur.indexOf(id);
      const willDone = idx === -1;
      if (willDone) cur.push(id);
      else cur.splice(idx, 1);
      state.planLogs[todayKey] = cur;
      state.planDoneMeta[`${todayKey}::${id}`] = { done: willDone, ts: Date.now() };
      const ok = saveState();
      const planObj = (state.plans || []).find((p) => p.id === id);
      const cat = getPlanCat(planObj && planObj.cat);
      if (willDone) spawnConfetti(btnEl, cat.color);
      render();
      if (willDone && ok) {
        const popCard = document.querySelector(`.plan-task-card[data-plan-id="${id}"]`);
        if (popCard) {
          popCard.classList.add("is-pop");
          setTimeout(() => popCard.classList.remove("is-pop"), 520);
        }
        const total = (state.plans || []).length;
        const doneValid = cur.filter((x) => (state.plans || []).some((p) => p.id === x)).length;
        showToast(total > 0 && doneValid >= total ? "今日日程已全部完成" : `已完成「${(planObj && planObj.title || "").slice(0, 14)}」`);
      }
    },
    deletePlan(id) {
      const list = Array.isArray(state.plans) ? state.plans : [];
      const idx = list.findIndex((p) => p.id === id);
      if (idx === -1) return;
      lastDeletedPlan = { item: list[idx], index: idx };
      if (!state.deletedPlanIds || typeof state.deletedPlanIds !== "object") state.deletedPlanIds = {};
      state.deletedPlanIds[id] = Date.now();
      state.plans.splice(idx, 1);
      if (editingPlanId === id) editingPlanId = null;
      if (focusTimer.planId === id) { stopFocusTimer(); renderFocusCapsule(); }
      const ok = saveState();
      render();
      if (ok) showToast("已删除该条计划", {
        undoLabel: "撤销",
        onUndo: () => KG.undoDeletePlan(),
        durationMs: 5200,
      });
    },
    undoDeletePlan() {
      if (!lastDeletedPlan) return;
      const { item, index } = lastDeletedPlan;
      lastDeletedPlan = null;
      if (!item) return;
      if (state.deletedPlanIds && item.id) delete state.deletedPlanIds[item.id];
      item.updatedAt = Date.now();
      const pos = Math.max(0, Math.min(index, (state.plans || []).length));
      state.plans.splice(pos, 0, item);
      saveState();
      render();
    },
    deferPlanToToday(id) {
      const p = (state.plans || []).find((x) => x.id === id);
      if (!p) return;
      p.taskDate = toDateKey(new Date());
      const ok = saveState();
      render();
      if (ok) showToast("已顺延至今日日程");
    },
    startFocusTimer(planId) {
      const p = (state.plans || []).find((x) => x.id === planId);
      if (!p) return;
      let durMins = 25;
      if (p.startTime && p.endTime) {
        const d = parseTimeMins(p.endTime) - parseTimeMins(p.startTime);
        if (d >= 5 && d <= 180) durMins = d;
      }
      const totalSec = durMins * 60;
      focusTimer.planId = planId;
      focusTimer.title = p.title;
      focusTimer.cat = p.cat;
      focusTimer.totalSec = totalSec;
      focusTimer.remainingSec = totalSec;
      focusTimer.endAt = Date.now() + totalSec * 1000;
      focusTimer.running = true;
      focusTimer.sessionId = `fs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      focusTimer.taskVer = Number(p.updatedAt || 0);
      startFocusTicker();
      renderFocusCapsule();
    },
    toggleFocusTimer() {
      if (!focusTimer.planId) return;
      if (focusTimer.running) {
        focusTimer.remainingSec = Math.max(0, Math.round((focusTimer.endAt - Date.now()) / 1000));
        focusTimer.running = false;
      } else {
        focusTimer.endAt = Date.now() + focusTimer.remainingSec * 1000;
        focusTimer.running = true;
        startFocusTicker();
      }
      renderFocusCapsule();
    },
    finishFocusTimer() {
      if (!focusTimer.planId) return;
      const pid = focusTimer.planId;
      const sessId = focusTimer.sessionId || `fs_${pid}_${focusTimer.endAt}`;
      const pObj = (state.plans || []).find((x) => x.id === pid);
      // Audit #14/#16: invalidate if task was deleted or edited since timer started!
      if (!pObj || Number(pObj.updatedAt || 0) !== Number(focusTimer.taskVer || 0)) {
        stopFocusTimer(); renderFocusCapsule();
        showToast("原任务已修改或删除，已取消本次计时结算");
        return;
      }
      const nowMs = Date.now();
      const autoDone = focusTimer.running && nowMs >= focusTimer.endAt;
      // Archive on scheduled end time (Beijing date) when auto-completed, preventing next-day rollover!
      const archiveTs = autoDone ? focusTimer.endAt : nowMs;
      const archiveKey = beijingDateKey(archiveTs);
      const elapsedSec = autoDone ? focusTimer.totalSec : Math.max(60, focusTimer.totalSec - (focusTimer.running ? Math.max(0, Math.round((focusTimer.endAt - nowMs) / 1000)) : focusTimer.remainingSec));
      const mins = Math.max(1, Math.round(elapsedSec / 60));
      if (!state.focusSessions || typeof state.focusSessions !== "object") state.focusSessions = {};
      if (!state.focusSessions[sessId]) {
        state.focusSessions[sessId] = { dateKey: archiveKey, mins };
        if (!state.focusLogs || typeof state.focusLogs !== "object") state.focusLogs = {};
        state.focusLogs[archiveKey] = Number(state.focusLogs[archiveKey] || 0) + mins;
      }
      const cur = Array.isArray(state.planLogs[archiveKey]) ? state.planLogs[archiveKey] : [];
      if (!cur.includes(pid)) cur.push(pid);
      state.planLogs[archiveKey] = cur;
      stopFocusTimer();
      saveState();
      render();
      showToast(`已完成专注 ${mins} 分钟（记入 ${archiveKey}）并自动打卡`);
    },
    cancelFocusTimer() {
      stopFocusTimer();
      renderFocusCapsule();
    },
    setPlanFilter(f) {
      state.planFilter = ["all", "todo", "done"].includes(f) ? f : "all";
      saveState();
      render();
    },
    setPlanBandFilter(b) {
      state.planBandFilter = ["all", "morning", "forenoon", "afternoon", "evening"].includes(b) ? b : "all";
      saveState();
      render();
    },
    jumpToPlanModule(catId) {
      if (catId === "shenlun") {
        setView("lectures", { subject: "shenlun" });
      } else if (DATA.modules.some((m) => m.id === catId)) {
        setView("lectures", { subject: "xingce", modId: catId, lens: "read", chapterIdx: clampChapterIdx(catId, 1) });
      }
    },
    resetTodayPlans() {
      const todayKey = beijingDateKey(Date.now());
      if (!state.planLogs || typeof state.planLogs !== "object") state.planLogs = {};
      if (!state.planResetTs || typeof state.planResetTs !== "object") state.planResetTs = {};
      state.planLogs[todayKey] = [];
      state.planResetTs[todayKey] = Date.now();
      const ok = saveState();
      render();
      if (ok) showToast("已重置今日打卡状态");
    },
    updatePace(k, val) {
      state.pace[k] = Number(val);
      saveState({ debounce: true });
      if (state.view === "situation" && document.getElementById("situationShell")) { patchPaceDisplay(k); return; }
      render();
    },
    resetPace() {
      state.pace = { ...defaultState.pace };
      saveState();
      if (state.view === "situation" && document.getElementById("situationShell")) { patchPaceDisplay(null); return; }
      render();
    },
    setExamDate(val) {
      if (!val) return;
      state.examDate = val;
      saveState();
      const pill = document.getElementById("examCountdownPill");
      if (pill) {
        const daysLeft = Math.max(0, Math.ceil((new Date(state.examDate).getTime() - Date.now()) / 86400000));
        pill.textContent = `距开考 ${daysLeft} 天`;
      }
    },
    setSlTab(t) { state.slTab = t; saveState(); render(); },
    setSlPaper(pid) { state.slPaperId = pid; saveState(); render(); },
    setSlSitPt(pt) { state.slSitPt = pt; saveState(); render(); },
    applySlScorePreset(key) {
      const pr = SL_SCORE_PRESETS[key];
      if (!pr) return;
      state.slSitPreset = key;
      state.slSitPcts = { ...pr.pcts };
      saveState();
      patchShenlunProjection();
    },
    setSlTargetPct(key, val) {
      state.slSitPreset = "custom";
      state.slSitPcts = { ...(state.slSitPcts || {}), [key]: Number(val) };
      saveState({ debounce: true });
      patchShenlunProjection();
    },
    applySlRoute(rk) {
      const rt = SL_ROUTE_PRESETS[rk];
      if (!rt) return;
      state.slPace = { ...rt.pace };
      saveState();
      render();
    },
    updateSlPace(key, val) {
      state.slPace = { ...(state.slPace || defaultState.slPace), [key]: Number(val) };
      saveState({ debounce: true });
      const valEl = document.getElementById(`slPaceVal-${key}`);
      if (valEl) valEl.textContent = `${val} 分`;
      const { sum, ok, advice } = getSlPaceSummary();
      const pill = document.getElementById("slPaceTotalPill");
      if (pill) {
        pill.textContent = `总耗时 ${sum} / 150 分钟`;
        pill.className = `pill ${ok ? "pill-accent" : ""}`;
        pill.style.cssText = ok ? "" : "color:#B91C1C;border-color:#FECACA;background:#FEF2F2;";
      }
      const advEl = document.getElementById("slPaceAdvice");
      if (advEl) advEl.textContent = advice;
      // Audit #27: sync 当前配速 badges immediately when sliders change!
      document.querySelectorAll(".route-card").forEach((card) => {
        const btn = card.querySelector(".route-apply-btn");
        if (!btn) return;
        const m = (btn.getAttribute("onclick") || "").match(/applySlRoute\('([^']+)'\)/);
        const rk = m ? m[1] : "";
        const preset = SL_ROUTE_PRESETS[rk];
        const match = preset && Object.keys(preset.pace).every((k) => Number(state.slPace[k]) === Number(preset.pace[k]));
        card.classList.toggle("is-applied", !!match);
        btn.classList.toggle("btn-primary", !!match);
        btn.textContent = match ? "✓ 当前配速" : "套用此动线";
      });
    },
    resetSlPace() {
      const rk = ["A类", "B类", "C类"].includes(state.slSitPt) ? state.slSitPt : "A类";
      state.slPace = { ...SL_ROUTE_PRESETS[rk].pace };
      saveState();
      render();
    },
    setSlSitFilter(f) {
      state.slSitFilter = f;
      saveState();
      const tb = document.getElementById("slIndexTbody");
      if (tb) {
        document.querySelectorAll("#slSitFilterBar button[data-sl-f]").forEach((b) => b.classList.toggle("btn-primary", b.dataset.slF === f));
        tb.innerHTML = buildSlIndexRowsHtml((PLATFORM.shenlun && PLATFORM.shenlun.papers) || []);
        return;
      }
      render();
    },
    jumpToSlPaper(pid) {
      state.slPaperId = pid;
      state.slTab = "exam";
      saveState();
      setView("lectures", { subject: "shenlun" });
    },
    setSlPitCat(c) { state.slPitCat = c; saveState(); if (document.getElementById("slPitfallsShell")) { patchSlPitfallsPartial(); return; } render(); },
    setSlPitSev(s) { state.slPitSev = s; saveState(); if (document.getElementById("slPitfallsShell")) { patchSlPitfallsPartial(); return; } render(); },
    setSlPitFilter(f) { state.slPitFilter = f; saveState(); if (document.getElementById("slPitfallsShell")) { patchSlPitfallsPartial(); return; } render(); },
    setSlPitSearch(v) {
      state.slPitSearch = v;
      saveState({ debounce: true });
      if (slPitSearchTimer) clearTimeout(slPitSearchTimer);
      slPitSearchTimer = setTimeout(() => {
        if (document.getElementById("slPitfallsShell")) patchSlPitfallsPartial();
      }, 180);
    },
    toggleSlPitCompact() { state.slPitCompact = !state.slPitCompact; saveState(); if (document.getElementById("slPitfallsShell")) { patchSlPitfallsPartial(); return; } render(); },
    cycleSlPitMastery(uid, btnEl) {
      if (!state.pitMastery || typeof state.pitMastery !== "object") state.pitMastery = {};
      if (!state.pitMasteryTs || typeof state.pitMasteryTs !== "object") state.pitMasteryTs = {};
      const next = (getPitMastery(uid) + 1) % 3;
      state.pitMastery[uid] = next;
      state.clearedPits[uid] = next === 2;
      state.pitMasteryTs[uid] = Date.now();
      saveState();
      const card = (btnEl && btnEl.closest("[data-sl-pit-uid]")) || document.querySelector(`[data-sl-pit-uid="${uid}"]`);
      if (card) {
        if (card.classList.contains("pit-card")) {
          card.classList.toggle("cleared", next === 2);
          card.classList.toggle("is-forget", next === 1);
        } else {
          card.classList.remove("is-st-0", "is-st-1", "is-st-2");
          card.classList.add(`is-st-${next}`);
        }
        const btn = btnEl || card.querySelector(".pit-st-btn");
        if (btn) { btn.className = `pit-st-btn is-st-${next}`; btn.textContent = PIT_STATE_LABELS[next]; }
      }
      patchSlPitfallsPartial();
    },
    addCustomSlPit(ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      const cat = document.getElementById("slCpCat")?.value || "公文格式";
      const sev = document.getElementById("slCpSev")?.value || "high";
      const name = (document.getElementById("slCpName")?.value || "").trim();
      const fix = (document.getElementById("slCpFix")?.value || "").trim();
      if (!name) return;
      state.customPits = Array.isArray(state.customPits) ? state.customPits : [];
      state.customPits.unshift({
        id: `slcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        modId: "shenlun", cat, sev, name, trap: "", fix: fix || "考场逐项核查范围、格式与字数。", createdAt: Date.now(),
      });
      const ok = saveState();
      render();
      if (ok) showToast("已记录专属申论避坑条目");
    },
    setSlBpCat(c) {
      state.slBpCat = c;
      const docs = (SHENLUN_DOCS && SHENLUN_DOCS.docs) || [];
      if (docs.length) {
        const filtered = c === "all" ? docs : docs.filter((d) => d.cat === c);
        if (filtered.length && !filtered.some((d) => d.id === state.slBpId)) {
          state.slBpId = filtered[0].id;
        }
      }
      saveState();
      const wb = document.getElementById("slBpWorkbench");
      if (wb) {
        wb.innerHTML = buildSlBlueprintsHtml();
        triggerEnter(wb);
        return;
      }
      render();
    },
    setSlBpId(id, scrollUp) {
      if (!id) return;
      state.slBpId = id;
      saveState();
      const wb = document.getElementById("slBpWorkbench");
      if (wb) {
        wb.innerHTML = buildSlBlueprintsHtml();
        if (scrollUp) {
          const card = document.getElementById("slBpDetailCard");
          if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }
      render();
    },
    setSlNormCat(c) {
      state.slNormCat = c;
      saveState();
      const wrap = document.getElementById("normDictTableWrap");
      if (wrap) {
        document.querySelectorAll("#slNormCatBar button[data-sl-cat]").forEach((b) => b.classList.toggle("btn-primary", b.dataset.slCat === state.slNormCat));
        wrap.innerHTML = buildNormDictHtml();
        return;
      }
      render();
    },
    getXgState() {
      return {
        favs: Array.isArray(state.xgFavs) ? state.xgFavs : [],
        deletedFavs: state.deletedXgFavs && typeof state.deletedXgFavs === "object" ? state.deletedXgFavs : {},
        profile: state.xgProfile || null,
        hasCloud: !!auth.user,
      };
    },
    saveXgState(favs, profile, favId, isAdd) {
      if (Array.isArray(favs)) state.xgFavs = favs;
      if (favId) {
        if (!state.xgFavTs || typeof state.xgFavTs !== "object") state.xgFavTs = {};
        if (!state.deletedXgFavs || typeof state.deletedXgFavs !== "object") state.deletedXgFavs = {};
        if (isAdd) {
          delete state.deletedXgFavs[favId];
          state.xgFavTs[favId] = Date.now();
        } else {
          delete state.xgFavTs[favId];
          state.deletedXgFavs[favId] = Date.now();
        }
      }
      if (profile && typeof profile === "object") state.xgProfile = profile;
      state.xgUpdatedAt = Date.now();
      saveState();
    },
    toggleChapRead(modId, chapIdx) {
      if (!modId) return;
      const key = `${modId}_${Number(chapIdx) || 0}`;
      if (!state.chapRead || typeof state.chapRead !== "object") state.chapRead = {};
      if (!state.deletedChapRead || typeof state.deletedChapRead !== "object") state.deletedChapRead = {};
      const nextDone = !state.chapRead[key];
      if (nextDone) {
        delete state.deletedChapRead[key];
        state.chapRead[key] = Date.now();
      } else {
        delete state.chapRead[key];
        state.deletedChapRead[key] = Date.now();
      }
      const ok = saveState();
      const btn = document.getElementById("btnChapReadToggle");
      if (btn) {
        btn.classList.toggle("is-sz-active", nextDone);
        btn.textContent = nextDone ? "✓ 已读" : "○ 标记已读";
      }
      if (ok) showToast(nextDone ? "已标记本章已读，计入考情进度" : "已取消本章已读标记");
    },
    toast(msg) {
      showToast(msg);
    },
    setSlNormSearch(val) {
      state.slNormSearch = val;
      saveState({ debounce: true });
      const wrap = document.getElementById("normDictTableWrap");
      if (wrap) { wrap.innerHTML = buildNormDictHtml(); return; }
      render();
    },
    toggleSlNormCloze() {
      state.slNormCloze = !state.slNormCloze;
      const btn = document.getElementById("btnSlNormCloze");
      if (btn) {
        btn.classList.toggle("btn-primary", !!state.slNormCloze);
        btn.textContent = state.slNormCloze ? "退出挖空" : "挖空背诵";
      }
      const wrap = document.getElementById("normDictTableWrap");
      if (wrap) { wrap.innerHTML = buildNormDictHtml(); return; }
      render();
    },
    exportBackup() {
      const payload = { version: 5, exportedAt: new Date().toISOString(), versionTag: V_TAG, state };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `anhui-kaogong-handbook-backup.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    },
    importBackup(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        showToast("备份文件超过 8MB，为避免误载入损坏数据已拦截", { type: "error" });
        inputEl.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const rawText = String(reader.result || "{}");
          const parsed = JSON.parse(rawText);
          const incomingRaw = parsed && typeof parsed === "object" && parsed.state && typeof parsed.state === "object"
            ? parsed.state : (parsed && typeof parsed === "object" ? parsed : null);
          if (!incomingRaw) { showToast("备份文件格式无效，请检查 JSON"); return; }
          const sanitized = sanitizeStateSafe(incomingRaw);
          const incomingMeta = countStateItems(sanitized);
          const localMeta = countStateItems(state);
          if (incomingMeta.total === 0) { showToast("备份文件内没有可恢复的学习数据，已取消"); return; }
          pendingImportBackup = { incoming: sanitized, incomingMeta, localMeta };
          renderImportPreview();
        } catch (e) {
          showToast("备份文件读取失败，请检查 JSON 格式", { type: "error" });
        }
      };
      reader.onerror = () => showToast("备份文件读取失败", { type: "error" });
      reader.readAsText(file);
      inputEl.value = "";
    },
    confirmImportBackup() {
      if (!pendingImportBackup) return;
      try { localStorage.setItem(PRE_IMPORT_KEY, JSON.stringify(state)); } catch (_) {}
      saveBackupSlot(state, "导入前自动备份");
      const ok = restoreBackupState(pendingImportBackup.incoming);
      const meta = pendingImportBackup.incomingMeta;
      pendingImportBackup = null;
      renderAuthModal();
      if (ok) showToast(`已整体替换备份（计划 ${meta.plans} · 收藏 ${meta.bookmarks} · 避坑掌握 ${meta.pitMastery}）`, {
        undoLabel: "撤销",
        onUndo: () => KG.restorePreImportBackup(),
        durationMs: 8000,
      });
    },
    cancelImportBackup() {
      pendingImportBackup = null;
      renderAuthModal();
    },
    restorePreImportBackup() {
      try {
        const prev = JSON.parse(localStorage.getItem(PRE_IMPORT_KEY) || "null");
        if (prev && typeof prev === "object") { const ok = restoreBackupState(prev); if (ok) showToast("已撤销本次导入，恢复到导入前进度"); }
      } catch (_) { showToast("未找到可恢复的导入前快照", { type: "error" }); }
    },
    restoreAutoBackup(ts) {
      const all = listBackups();
      const slot = all[String(ts)];
      if (slot && slot.state) {
        const ok = restoreBackupState(slot.state);
        if (ok) showToast(`已恢复快照 ${escHtml(slot.label || "")}`);
      } else showToast("该快照已不存在", { type: "error" });
    },
    restoreCorruptBackup() {
      const corruptKey = `kaogong_corrupt_backup_${getActiveLsKey().replace(/^kaogong_handbook_/, "")}_v1`;
      try {
        const prev = JSON.parse(localStorage.getItem(corruptKey) || "null");
        if (prev && prev.raw) {
          const raw = JSON.parse(prev.raw);
          const ok = restoreBackupState(raw);
          if (ok) showToast("已从损坏备份的原始内容恢复（如仍异常请用 JSON 备份）");
        } else showToast("暂无可恢复的损坏备份", { type: "error" });
      } catch (_) { showToast("损坏备份内容已不可解析", { type: "error" }); }
    },
    createSnapshot() {
      saveBackupSlot(state, "手动快照");
      showToast("已创建本地快照");
      renderAuthModal();
    },
    scrollToSec(id, ev) {
      ev.preventDefault();
      const target = document.getElementById(id);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    // ===== 契约 2.7 公开方法（供 xuangang.js / 页面内联钩子调用） =====
    getXgState() {
      return {
        profile: state.xgProfile ? cloneDeep(state.xgProfile) : null,
        favs: Array.isArray(state.xgFavs) ? [...state.xgFavs] : [],
        favTs: { ...(state.xgFavTs || {}) },
        updatedAt: Number(state.xgUpdatedAt || 0),
      };
    },
    saveXgState(patch) {
      if (!patch || typeof patch !== "object") return;
      if (patch.profile != null) state.xgProfile = patch.profile;
      if (Array.isArray(patch.favs)) state.xgFavs = [...patch.favs];
      if (patch.favTs && typeof patch.favTs === "object") state.xgFavTs = { ...patch.favTs };
      if (patch.updatedAt != null) state.xgUpdatedAt = Number(patch.updatedAt);
      saveState();
      if (state.view === "xuangang") render();
    },
    toast(msg, opts) { showToast(msg, opts || {}); },
    modal: {
      open(id) { openModal(id); },
      close(id) { closeModal(id); },
    },
    getActiveUserId() {
      return auth.user ? (auth.user.id || auth.user.username || "") : "";
    },
    getState() { return state; },
  };

  /* ====== V10.0 · Username + 4-Digit Password Auth & Smart Cloud Sync ====== */
  const auth = {
    user: null,
    syncStatus: "idle", // idle | syncing | ok | err
    updatedAt: 0,
    revision: 0,
    mode: "login", // login | register
    lastKv: {},
    error: "",
    busy: false,
    showPwForm: false,
    timer: null,
  };

  function setSyncDot(status) {
    auth.syncStatus = status;
    const dot = document.getElementById("authSyncDot");
    const lbl = document.getElementById("authTriggerLabel");
    if (dot) {
      dot.className = "sync-dot" + (status === "ok" ? " is-ok" : status === "syncing" ? " is-syncing" : status === "err" ? " is-err" : "");
    }
    if (lbl) lbl.textContent = auth.user ? auth.user.username : "登录";
  }

  function buildCloudSnapshot() {
    const kv = { ...(auth.lastKv || {}) };
    kv[LS_KEY] = JSON.stringify(state);
    return { kv };
  }

  // ===== 本地备份管理（GROW-03 / BUG-10）：轮换保留最近 5 份自动快照 =====
  const BACKUP_LIST_KEY = "kaogong_backups_v1";
  const PRE_IMPORT_KEY = "kaogong_pre_import_bak";
  function listBackups() {
    try { return JSON.parse(localStorage.getItem(BACKUP_LIST_KEY) || "{}"); } catch (_) { return {}; }
  }
  function saveBackupSlot(stateObj, label) {
    const all = listBackups();
    const ts = Date.now();
    all[`${ts}`] = { exportedAt: new Date().toISOString(), label: label || "手动快照", counts: countStateItems(stateObj), state: stateObj };
    const keys = Object.keys(all).sort();
    while (keys.length > 5) { delete all[keys.shift()]; }
    try { localStorage.setItem(BACKUP_LIST_KEY, JSON.stringify(all)); } catch (_) {}
    return ts;
  }
  function restoreBackupState(stateObj) {
    stopFocusTimer(); renderFocusCapsule();
    state = sanitizeStateSafe(stateObj);
    const ok = persistLocal();
    render();
    return ok;
  }

  function smartMergeCloudState(remoteRaw) {
    if (!remoteRaw) return false;
    let remote = null;
    try {
      remote = typeof remoteRaw === "string" ? JSON.parse(remoteRaw) : remoteRaw;
    } catch (e) { return false; }
    if (!remote || typeof remote !== "object") return false;
    state = mergeIntoDisk(remote, state);
    saveState(true);
    return true;
  }

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({ ok: false, error: "服务响应异常" }));
    return { status: res.status, data };
  }

  function scheduleCloudPush() {
    if (!auth.user) return;
    if (auth.timer) clearTimeout(auth.timer);
    setSyncDot("syncing");
    auth.timer = setTimeout(() => { pushCloudState(false); }, 1100);
  }

  async function pushCloudState(showMsg) {
    if (!auth.user) return;
    // GROW-02：本地为空而云端有数据时，禁止空状态覆盖云端。
    const localMeta = countStateItems(state);
    if (localMeta.total === 0) {
      const remoteRaw = auth.lastKv && auth.lastKv[LS_KEY];
      if (remoteRaw) {
        try {
          const remote = JSON.parse(remoteRaw);
          if (remote && countStateItems(remote).total > 0) {
            setSyncDot("err");
            showToast("本地进度为空，已避免覆盖云端记录", { type: "error" });
            return;
          }
        } catch (_) {}
      }
    }
    setSyncDot("syncing");
    try {
      const { status, data } = await apiFetch("/api/sync/push", {
        method: "POST",
        body: JSON.stringify({ state: buildCloudSnapshot() }),
      });
      if (status === 401) {
        auth.user = null;
        setSyncDot("idle");
        showToast("登录已失效，请重新登录");
        return;
      }
      if (!data.ok) throw new Error(data.error || "同步失败");
      auth.updatedAt = Number(data.updatedAt || 0);
      auth.revision = Number(data.revision || 0);
      setSyncDot("ok");
      if (showMsg) showToast("已同步至云端");
      if (topModalId() === "authModal") renderAuthModal();
    } catch (e) {
      setSyncDot("err");
      if (showMsg) showToast("同步失败，稍后重试");
    }
  }

  async function pullCloudState(quiet) {
    if (!auth.user) return;
    setSyncDot("syncing");
    try {
      const { status, data } = await apiFetch("/api/sync/pull");
      if (status === 401) { auth.user = null; setSyncDot("idle"); return; }
      if (!data.ok) throw new Error(data.error || "拉取失败");
      auth.updatedAt = Number(data.updatedAt || 0);
      auth.revision = Number(data.revision || 0);
      if (data.state && data.state.kv) {
        auth.lastKv = { ...data.state.kv };
        const changed = smartMergeCloudState(data.state.kv[LS_KEY]);
        if (changed) render();
      }
      setSyncDot("ok");
      if (!quiet) showToast("已从云端合并最新进度");
      if (topModalId() === "authModal") renderAuthModal();
    } catch (e) {
      setSyncDot("err");
      if (!quiet) showToast("云端拉取失败，当前保留本地记录");
    }
  }

  function formatSyncTime(ts) {
    if (!ts) return "尚未同步";
    const d = new Date(ts * 1000);
    return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function renderMergePreview() {
    const body = document.getElementById("authModalBody");
    if (!body || !pendingMerge) return;
    const { localMeta, remoteMeta } = pendingMerge;
    const rows = [
      ["学习计划", "plans"], ["收藏条目", "bookmarks"], ["避坑掌握", "pitMastery"],
      ["知识点掌握", "kp"], ["自定义避坑", "customPits"], ["打卡天数", "planLogs"],
    ];
    body.innerHTML = `
      <div style="margin-bottom:10px;">
        <h3 style="margin:0 0 6px;font-size:16px;">检测到两端均有学习数据，请选择合并策略</h3>
        <p class="auth-hint" style="margin:0;">合并前本地进度已留存快照，可随时取消并恢复。</p>
      </div>
      <table class="glass-table" style="margin-bottom:12px;">
        <thead><tr><th>数据项</th><th>本地</th><th>云端</th></tr></thead>
        <tbody>
          ${rows.map(([label, key]) => `
            <tr><td>${label}</td><td>${localMeta[key]}</td><td><strong>${remoteMeta[key]}</strong></td></tr>
          `).join("")}
        </tbody>
      </table>
      <div class="auth-actions-row" style="flex-direction:column;gap:8px;">
        <button type="button" class="btn btn-primary" onclick="KG_AUTH.chooseMerge('smart')">智能合并（时间戳 + 墓碑，推荐）</button>
        <button type="button" class="btn" onclick="KG_AUTH.chooseMerge('cloud')">保留云端数据，覆盖本地</button>
        <button type="button" class="btn" onclick="KG_AUTH.chooseMerge('local')">保留本地数据，覆盖云端</button>
        <button type="button" class="btn" onclick="KG_AUTH.cancelPendingLogin()">取消登录并恢复原进度</button>
      </div>`;
  }

  function renderImportPreview() {
    const body = document.getElementById("authModalBody");
    if (!body || ! pendingImportBackup) return;
    const { incomingMeta, localMeta } = pendingImportBackup;
    const rows = [
      ["学习计划", "plans", "条"],
      ["收藏条目", "bookmarks", "条"],
      ["避坑掌握", "pitMastery", "条"],
      ["知识点掌握", "kp", "条"],
      ["自定义避坑", "customPits", "条"],
      ["打卡天数", "planLogs", "天"],
    ];
    body.innerHTML = `
      <div style="margin-bottom:10px;">
        <h3 style="margin:0 0 6px;font-size:16px;">导入备份预览</h3>
        <p class="auth-hint" style="margin:0;">确认后将<strong>整体替换</strong>当前本地进度；导入前会自动留存一份可撤销快照。</p>
      </div>
      <table class="glass-table" style="margin-bottom:12px;">
        <thead><tr><th>数据项</th><th>当前本地</th><th>备份文件</th></tr></thead>
        <tbody>
          ${rows.map(([label, key, unit]) => `
            <tr><td>${label}</td><td>${localMeta[key]} ${unit}</td><td><strong>${incomingMeta[key]} ${unit}</strong></td></tr>
          `).join("")}
        </tbody>
      </table>
      <div class="auth-actions-row">
        <button type="button" class="btn btn-primary" onclick="KG.confirmImportBackup()">确认整体替换</button>
        <button type="button" class="btn" onclick="KG.cancelImportBackup()">取消</button>
      </div>`;
  }

  function renderBackupBoxHtml() {
    const all = listBackups();
    const keys = Object.keys(all).sort().reverse();
    const slots = keys.slice(0, 5).map((ts) => {
      const slot = all[ts];
      return `<button type="button" class="btn btn-sm" onclick="KG.restoreAutoBackup('${jsSafeId(ts)}')">恢复 ${escHtml(slot.label || "快照")}（${slot.counts.total} 项）</button>`;
    }).join("");
    return `
      <div class="auth-backup-box">
        <div style="font-size:12.2px;font-weight:700;color:var(--text-secondary);">本地 JSON 备份与快照</div>
        <div class="auth-backup-row">
          <button type="button" class="btn btn-sm" onclick="KG.exportBackup()">导出备份 JSON</button>
          <label class="btn btn-sm" style="cursor:pointer;">导入备份 JSON<input type="file" accept=".json,application/json" style="display:none;" onchange="KG.importBackup(this)" /></label>
          <button type="button" class="btn btn-sm" onclick="KG.createSnapshot()">创建快照</button>
        </div>
        <div class="auth-backup-row" style="margin-top:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" onclick="KG.restorePreImportBackup()">撤销最近导入</button>
          <button type="button" class="btn btn-sm" onclick="KG.restoreCorruptBackup()">恢复损坏备份</button>
        </div>
        ${slots ? `<div class="auth-backup-row" style="margin-top:8px;flex-wrap:wrap;">${slots}</div>` : ""}
      </div>`;
  }

  function renderAuthModal() {
    const titleEl = document.getElementById("authModalTitle");
    const body = document.getElementById("authModalBody");
    if (!body) return;
    if (pendingImportBackup) { renderImportPreview(); return; }
    if (pendingMerge) { renderMergePreview(); return; }
    if (auth.user) {
      if (titleEl) titleEl.textContent = "我的账号与云同步";
      const ch = String(auth.user.username || "U").slice(0, 1).toUpperCase();
      body.innerHTML = `
        <div class="auth-profile-card">
          <div class="auth-avatar">${escHtml(ch)}</div>
          <div style="min-width:0;">
            <div style="font-size:16px;font-weight:800;color:var(--text);">${escHtml(auth.user.username)}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
              云端版本 #${auth.revision || 0} · 上次同步 ${formatSyncTime(auth.updatedAt)}
            </div>
          </div>
        </div>
        ${auth.error ? `<div class="auth-err" style="margin-bottom:10px;">${escHtml(auth.error)}</div>` : ""}
        <div class="auth-actions-row">
          <button type="button" class="btn btn-primary" style="flex:1;" onclick="KG_AUTH.syncNow()">立即双向同步</button>
          <button type="button" class="btn" onclick="KG_AUTH.togglePwForm()">${auth.showPwForm ? "收起" : "改密码"}</button>
          <button type="button" class="btn" onclick="KG_AUTH.logout()">退出</button>
        </div>
        ${auth.showPwForm ? `
          <form class="auth-form" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border-subtle);" onsubmit="KG_AUTH.changePw(event)">
            <label class="auth-field">原密码<input type="password" id="authOldPw" autocomplete="current-password" required /></label>
            <label class="auth-field">新密码（4 位及以上）<input type="password" id="authNewPw" minlength="4" maxlength="64" autocomplete="new-password" required /></label>
            <button type="submit" class="btn btn-primary">确认修改密码</button>
          </form>` : ""}
        <p class="auth-hint" style="margin-top:12px;">计划、打卡记录、避坑已掌握进度、讲义阅读进度与考情目标均会自动云同步（多端按时间戳与墓碑合并，互不覆盖）。</p>
        ${renderBackupBoxHtml()}`;
      return;
    }

    if (titleEl) titleEl.textContent = auth.mode === "register" ? "创建云同步账号" : "登录云同步账号";
    body.innerHTML = `
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tab ${auth.mode === "login" ? "active" : ""}" onclick="KG_AUTH.setMode('login')">登录</button>
        <button type="button" class="auth-tab ${auth.mode === "register" ? "active" : ""}" onclick="KG_AUTH.setMode('register')">注册</button>
      </div>
      <form class="auth-form" onsubmit="KG_AUTH.submit(event)">
        <label class="auth-field">用户名（3–24 位中英文/数字）
          <input type="text" id="authUsername" placeholder="如：xiaochen" minlength="3" maxlength="24" autocomplete="username" required />
        </label>
        <label class="auth-field">密码（至少 4 位即可）
          <input type="password" id="authPassword" placeholder="输入 4 位及以上密码" minlength="4" maxlength="64" autocomplete="${auth.mode === "register" ? "new-password" : "current-password"}" required />
        </label>
        ${auth.error ? `<div class="auth-err">${escHtml(auth.error)}</div>` : ""}
        <button type="submit" class="btn btn-primary" style="height:40px;margin-top:2px;" ${auth.busy ? "disabled" : ""}>${auth.busy ? "处理中…" : (auth.mode === "register" ? "注册并开启云同步" : "登录并同步进度")}</button>
        <p class="auth-hint">登录后保持 30 天免密状态；未登录也可使用下方本地 JSON 备份。</p>
      </form>
      ${renderBackupBoxHtml()}`;
  }

  window.KG_AUTH = {
    open() {
      auth.error = "";
      renderAuthModal();
      openModal("authModal");
      setTimeout(() => { const el = document.getElementById("authUsername"); if (el) el.focus(); }, 40);
    },
    close() { closeModal("authModal"); },
    setMode(m) { auth.mode = m === "register" ? "register" : "login"; auth.error = ""; renderAuthModal(); },
    togglePwForm() { auth.showPwForm = !auth.showPwForm; auth.error = ""; renderAuthModal(); },
    async submit(ev) {
      ev.preventDefault();
      const username = (document.getElementById("authUsername")?.value || "").trim();
      const password = document.getElementById("authPassword")?.value || "";
      if (!username || password.length < 4) { auth.error = "请填写用户名与至少 4 位密码"; renderAuthModal(); return; }
      auth.busy = true; auth.error = ""; renderAuthModal();
      try {
        const endpoint = auth.mode === "register" ? "/api/auth/register" : "/api/auth/login";
        const payload = auth.mode === "register"
          ? { username, password, initialState: buildCloudSnapshot() }
          : { username, password };
        const { data } = await apiFetch(endpoint, { method: "POST", body: JSON.stringify(payload) });
        if (!data.ok) { auth.error = data.error || "操作失败"; auth.busy = false; renderAuthModal(); return; }
        auth.user = data.user;
        auth.updatedAt = Number(data.updatedAt || 0);
        auth.revision = Number(data.revision || 0);
        auth.busy = false;

        // 登录前快照（撤销用）
        const localSnapshot = cloneDeep(state);
        try { localStorage.setItem("kaogong_pre_login_bak_v1", JSON.stringify(localSnapshot)); } catch (_) {}

        // 账号隔离：uid 走 SA-04 makeUserUid 规则，禁止用户名注入槽位名。
        const uid = makeUserUidSafe(data.user);
        if (uid) {
          try {
            const legacyGuest = localStorage.getItem(LS_KEY);
            if (legacyGuest && !localStorage.getItem("kaogong_handbook_legacy_bak")) {
              localStorage.setItem("kaogong_handbook_legacy_bak", legacyGuest);
            }
            localStorage.setItem(ACTIVE_USER_KEY, uid);
            localStorage.setItem("kaogong_session_hint", "1");
          } catch (_) {}
        }
        const scopedState = loadState();

        let remoteState = null;
        if (data.state && data.state.kv) {
          auth.lastKv = { ...data.state.kv };
          try { remoteState = JSON.parse(data.state.kv[LS_KEY]); } catch (_) { remoteState = null; }
        }
        // 本机候选：登录前内存快照（含游客）与新账号本地 scoped 数据字段级合并。
        // 是否需要三选一预览，只依据登录前快照（游客侧）是否带学习产物；返回已登录账号时，
        // 其自身 scoped 持久化不算游客冲突，不能据此误判弹出预览。
        const localCandidate = mergeStatesSafe(localSnapshot, scopedState, { now: Date.now() });
        const localMeta = countStateItems(localCandidate);
        const snapshotMeta = countStateItems(localSnapshot);
        const remoteMeta = remoteState ? countStateItems(remoteState) : { total: 0 };

        if (remoteMeta.total > 0 && snapshotMeta.total > 0 && hasLocalArtifact(localSnapshot)) {
          // 本机游客侧与云端都含学习产物：进入三选一合并预览，不在此自动覆盖。
          pendingMerge = { remote: sanitizeStateSafe(remoteState), localCandidate, localSnapshot, localMeta, remoteMeta, choice: "smart" };
          renderMergePreview();
          return;
        }
        if (remoteMeta.total > 0) {
          // 新设备空本机（或仅有避坑勾选）：云端并入本机，避免空本机洗白云端。
          state = mergeStatesSafe(sanitizeStateSafe(remoteState), localCandidate, { now: Date.now() });
        } else {
          state = localCandidate;
        }
        persistLocal();
        render();
        await pushCloudState(false);
        setSyncDot("ok");
        // 保留 #authModal 内的账号概览与「退出」按钮可达，由 logout 负责关闭弹窗。
        renderAuthModal();
        showToast(`欢迎 ${auth.user.username}，已切换至独立云同步空间`);
      } catch (e) {
        auth.busy = false; auth.error = "网络异常，请稍后重试"; renderAuthModal();
      }
    },
    chooseMerge(choice) {
      if (!pendingMerge) return;
      const { remote, localCandidate, localSnapshot } = pendingMerge;
      if (choice === "cloud") {
        state = sanitizeStateSafe(remote);
      } else if (choice === "local") {
        state = sanitizeStateSafe(localCandidate || localSnapshot);
      } else {
        // 智能合并：以云端为基、本机候选并入，字段级时间戳 + 墓碑取并集。
        state = mergeStatesSafe(sanitizeStateSafe(remote), sanitizeStateSafe(localCandidate || localSnapshot), { now: Date.now() });
      }
      pendingMerge = null;
      persistLocal();
      render();
      pushCloudState(false);
      setSyncDot("ok");
      // 选完合并后切回已登录账号概览（保留「退出」按钮在 #authModal 内可达），由 logout 负责关闭弹窗。
      renderAuthModal();
      showToast("合并完成，已按所选策略保留进度");
    },
    cancelPendingLogin() {
      if (pendingMerge && pendingMerge.localSnapshot) state = sanitizeStateSafe(pendingMerge.localSnapshot);
      pendingMerge = null;
      // 撤销账号切换：回到游客/上一账号槽位；游客原 LS_KEY 保留不删。
      try { localStorage.removeItem(ACTIVE_USER_KEY); } catch (_) {}
      state = loadState();
      auth.user = null; auth.lastKv = {};
      render();
      closeModal("authModal");
      showToast("已取消登录合并，保留原本地进度");
    },
    async logout() {
      try { await apiFetch("/api/auth/logout", { method: "POST" }); } catch (e) {}
      auth.user = null; auth.lastKv = {}; pendingMerge = null;
      if (auth.timer) { clearTimeout(auth.timer); auth.timer = null; }
      try { localStorage.removeItem(ACTIVE_USER_KEY); localStorage.removeItem("kaogong_session_hint"); } catch (_) {}
      stopFocusTimer(); renderFocusCapsule();
      state = loadState();
      setSyncDot("idle");
      closeModal("authModal");
      render();
      showToast("已退出登录（已切回独立游客空间，账号数据已隔离保存）");
    },
    async syncNow() {
      await pullCloudState(true);
      await pushCloudState(true);
    },
    async changePw(ev) {
      ev.preventDefault();
      const oldPassword = document.getElementById("authOldPw")?.value || "";
      const newPassword = document.getElementById("authNewPw")?.value || "";
      if (newPassword.length < 4) { auth.error = "新密码至少 4 位"; renderAuthModal(); return; }
      const { data } = await apiFetch("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      if (!data.ok) { auth.error = data.error || "修改失败"; renderAuthModal(); return; }
      auth.error = ""; auth.showPwForm = false; renderAuthModal();
      showToast("密码已更新");
    },
  };

  const openAuthBtn = document.getElementById("btnOpenAuth");
  if (openAuthBtn) openAuthBtn.addEventListener("click", () => window.KG_AUTH.open());
  const closeAuthBtn = document.getElementById("btnCloseAuth");
  if (closeAuthBtn) closeAuthBtn.addEventListener("click", () => window.KG_AUTH.close());

  async function initCloudAuthSession() {
    if (!/^https?:/.test(window.location.protocol)) return;
    // BUG-07：仅在本地留有登录线索时才询问 /me，避免游客首启产生 401 留痕与误判离线。
    let hint = "";
    try { hint = localStorage.getItem("kaogong_session_hint") || ""; } catch (_) {}
    if (!hint) { setSyncDot("idle"); return; }
    try {
      const { status, data } = await apiFetch("/api/auth/me");
      if (status === 200 && data && data.authenticated && data.user) {
        auth.user = data.user;
        auth.updatedAt = Number(data.updatedAt || 0);
        auth.revision = Number(data.revision || 0);
        const uid = makeUserUidSafe(data.user);
        if (uid) { try { localStorage.setItem(ACTIVE_USER_KEY, uid); } catch (_) {} }
        state = loadState();
        setSyncDot("ok");
        await pullCloudState(true);
      } else {
        try { localStorage.removeItem("kaogong_session_hint"); } catch (_) {}
        setSyncDot("idle");
      }
    } catch (e) {
      setSyncDot("idle");
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") persistNow();
    if (document.visibilityState === "visible" && auth.user) pullCloudState(true);
    if (document.visibilityState === "visible" && focusTimer.planId && focusTimer.running) {
      const rem = Math.max(0, Math.round((focusTimer.endAt - Date.now()) / 1000));
      focusTimer.remainingSec = rem;
      if (rem <= 0) KG.finishFocusTimer();
      else renderFocusCapsule();
    }
  });

  document.addEventListener("toggle", (e) => {
    const dr = e.target;
    if (dr && dr.id === "chapRefDrawer" && dr.open) {
      const modId = dr.dataset.modId;
      const chapIdx = Number(dr.dataset.chapIdx || 0);
      const body = document.getElementById("chapRefBody");
      if (!body || body.dataset.loaded === "1") return;
      ensureRefPackLoaded(modId).then((pack) => {
        const map = PLATFORM.kpToV2Chapter || {};
        const cards = (pack.cards || []).filter((c) => Number(map[c.id]) === chapIdx);
        body.dataset.loaded = "1";
        body.innerHTML = cards.length
          ? cards.map((c) => `<div class="kp-article-card" id="ref-card-${escHtml(c.id)}" style="padding:12px 0;border-bottom:1px solid var(--border);"><h3 style="margin:0 0 8px;font-size:15.5px;">${escHtml(c.code)} ${c.title}</h3>${c.bodyHtml}</div>`).join("")
          : `<div class="chap-ref-loading">本章暂无额外配套卡片。</div>`;
        enhanceHandbookContent();
        if (window.__pendingRefCardId) {
          const targetEl = document.getElementById(`ref-card-${window.__pendingRefCardId}`);
          window.__pendingRefCardId = "";
          if (targetEl) setTimeout(() => targetEl.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
        }
      }).catch(() => {
        body.innerHTML = `<div class="chap-ref-loading">加载失败，请稍后重试。</div>`;
      });
    }
  }, true);

  applyThemeAndComfort();
  render();
  initCloudAuthSession();

  // Audit #01/#05/#06: Cross-tab storage sync + canonical per-chapter scroll tracking under READ_KEY!
  let storageMergeTimer = null;
  window.addEventListener("storage", (e) => {
    if (e.key !== getActiveLsKey() || !e.newValue) return;
    try {
      const incoming = JSON.parse(e.newValue);
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return;
      if (storageMergeTimer) clearTimeout(storageMergeTimer);
      // BUG-01：150ms 节流，避免事件风暴；监听内不回写 localStorage、不调 saveState。
      storageMergeTimer = setTimeout(() => {
        storageMergeTimer = null;
        const prevScrollY = window.scrollY;
        state = mergeStatesSafe(state, incoming, { now: Date.now() });
        const ae = document.activeElement;
        const inField = ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName);
        if (inField) return; // 输入中不打断，等待下次操作自然渲染
        render();
        window.scrollTo(0, prevScrollY);
      }, 150);
    } catch (_) {}
  });

  function currentReadKey() {
    if (state.view !== "lectures" || state.subject !== "xingce" || state.lens === "gallery") return "";
    if (state.lens === "shizheng") return `xc:zhengzhi:sz:${state.szTopicId || ""}`;
    if (state.lens === "gongji") return `xc:changshi:gj:${state.csExtraId || ""}`;
    return `xc:${state.modId}:ch:${state.chapterIdx}`;
  }

  window.addEventListener("scroll", () => {
    const rk = currentReadKey();
    if (!rk) return;
    const now = Date.now();
    if (now - lastScrollSaveTs < 1200) return;
    lastScrollSaveTs = now;
    const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.max(0, Math.min(100, Math.round((window.scrollY / maxS) * 100)));
    try {
      const map = JSON.parse(localStorage.getItem(READ_KEY) || "{}");
      map[rk] = { pct, y: Math.round(window.scrollY), updatedAt: now };
      localStorage.setItem(READ_KEY, JSON.stringify(map));
    } catch (_) {}
    if (
      state.lastRead && pct >= 5 &&
      state.lastRead.modId === state.modId &&
      state.lastRead.lens === state.lens &&
      ((state.lens === "read" && Number(state.lastRead.chapterIdx) === Number(state.chapterIdx)) ||
       (state.lens === "shizheng" && state.lastRead.szTopicId === state.szTopicId) ||
       (state.lens === "gongji" && state.lastRead.csExtraId === state.csExtraId))
    ) {
      state.lastRead.pct = pct;
      state.lastRead.updatedAt = now;
    }
  }, { passive: true });

  // 页面卸载前冲刷防抖中的本地写盘，避免最后一次变更丢失。
  window.addEventListener("beforeunload", () => persistNow());

  // PERF-13：时政 / 公基 / 申论三大懒加载数据包仅在进入对应 lens、标签或全局搜索时按需加载，
  // 不在首屏空闲态无条件预热，避免首屏带宽与内存被未访问数据挤占。
  const idleWarm = () => { /* 按需加载，见 ensureShizhengLoaded / ensureChangshiExtraLoaded / ensureShenlunDocsLoaded */ };
  if (typeof requestIdleCallback === "function") requestIdleCallback(idleWarm, { timeout: 2200 });
  else setTimeout(idleWarm, 1200);

  if ("serviceWorker" in navigator && /^https?:/.test(window.location.protocol)) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swRefreshed = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swRefreshed) return;
      swRefreshed = true;
      showToast("内容已更新到最新版", { undoLabel: "刷新", onUndo: () => location.reload(), durationMs: 12000 });
    });
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // 自测钩子：仅在本地回环环境暴露，避免向生产页面泄露内部状态句柄。
  if (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    window.__KG_TEST__ = {
      version: V_TAG,
      getState: () => state,
      seedState: (s) => { state = sanitizeStateSafe({ ...cloneDeep(defaultState), ...s }); persistLocal(); render(); },
      reset: () => { state = sanitizeStateSafe(defaultState); persistLocal(); render(); },
    };
  }
})();
