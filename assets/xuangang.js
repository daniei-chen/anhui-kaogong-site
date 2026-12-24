/* Anhui Kaogong V25.3 — 安徽选岗决策台（SA-08 审计整改）
 * 分桶按需加载 · KG_MAJOR_MATCHER 接入 · 成绩口径拆分 · 对照胶囊/历年追踪 ·
 * 几率牌 · 下拉清洗 · 账号隔离 · PK 同类型约束/深链 · 地图分位 · 防抖局部重绘 · XSS 委托治理
 */
(function () {
  "use strict";

  const VERSION = "25.3.1";
  const COMPARE_KEY = "kg_xg_compare_ids_v1";
  const PAGE_SIZE = 18;

  // 标志位 / 经历位（与 ETL 对齐：FL_SCALE_WARN=32，EF_RETIRE_BASE=8）
  const FL_NON_QUOTA = 1, FL_SNAP_AP = 2, FL_SNAP_LINE = 4, FL_CONV_ONLY = 8,
    FL_LOW_FINAL = 16, FL_SCALE_WARN = 32, FL_ADJ_PLAN = 64, FL_STAGE_EV = 128;
  const EF_OPEN_FRESH = 1, EF_LIMIT_FRESH = 2, EF_HAS_EXP = 4, EF_RETIRE_BASE = 8,
    EF_PURE_UNLIM = 16, EF_COND_UNLIM = 32, EF_CHECK_NOTE = 64;

  const DEFAULT_FILTER = {
    exam: "0", year: "2026", city: "", dist: "",
    major: "", majorPreset: "", majorLogic: "and",
    includeUnlimited: true, includeCondUnlim: false,
    edu: "all", eduCompat: true, pol: "all", partyOnly: false,
    exp: "all", sex: "all", mockScore: "", mockUnit: "pct100",
    tier: "all", cat: "all", batch: "all", hukou: "all",
    kw: "", searchDetailKw: false,
    onlyFinal: false, includeCanceled: false, excludeNonQuota: false,
    qualRetire: false, qualCertA: false, condAllowOther: false,
    quickMode: "all", viewMode: "card", sort: "smart", mapMetric: "ease",
    page: 1, advOpen: false,
  };

  // 常用具体专业快捷标签（点击填入专业输入框）
  const QUICK_MAJORS = ["计算机科学与技术", "软件工程", "会计学", "汉语言文学", "法学", "土木工程", "财务管理", "审计学", "金融学", "法学类"];

  const MAP_PALETTES = {
    ease: { label: "上岸友好度", stops: ["#059669", "#34D399", "#FDE68A", "#FB923C", "#E11D48"], lowTxt: "友好", highTxt: "偏卷" },
    ratio: { label: "竞争热度", stops: ["#ECFDF5", "#BBF7D0", "#FED7AA", "#FB923C", "#DC2626"], lowTxt: "较低", highTxt: "激烈" },
    avgLine: { label: "进面门槛", stops: ["#F5F3FF", "#DDD6FE", "#A78BFA", "#7C3AED", "#5B21B6"], lowTxt: "较低", highTxt: "较高" },
    jobs: { label: "岗位规模", stops: ["#EFF6FF", "#BFDBFE", "#60A5FA", "#2563EB", "#1E40AF"], lowTxt: "较少", highTxt: "最多" },
  };

  let DATA = null, DETAILS = null, LOAD_PROMISE = null, DET_PROMISE = null;
  let FILTER = { ...DEFAULT_FILTER };
  let FAVS = new Set();
  let COMPARE_IDS = [];
  let LAST_COMPUTE = null, LAST_CACHE_KEY = "", LAST_MATCHED = [];
  let CITY_STATS = {}, PROV_AVG_RATIO = 0, PROV_AVG_LINE = 0;
  let DEPT_HISTORY = {};
  let MOUNT_EL = null, LAST_TRIGGER_EL = null;
  let detailLoadToken = 0;
  let bucketPromises = new Map(), detailCache = new Map();
  let detKwText = null;
  let composing = false;
  let depPromise = null;

  /* ---------------- 基础工具 ---------------- */

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function notify(msg, opts) {
    try {
      if (window.KG && typeof window.KG.toast === "function") window.KG.toast(msg, opts);
      else if (window.KG_UI && typeof window.KG_UI.toast === "function") window.KG_UI.toast(msg, opts);
    } catch (_) {}
  }

  function loadScriptOnce(src, cache) {
    cache = cache || {};
    if (cache[src]) return cache[src];
    cache[src] = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => { delete cache[src]; reject(new Error("load failed: " + src)); };
      document.head.appendChild(s);
    });
    return cache[src];
  }

  const _scriptCache = {};

  // 依赖解耦：matcher / dict / utils / ui_layer 未就绪时按需动态加载，不阻塞主流程
  function ensureDeps() {
    if (depPromise) return depPromise;
    const steps = [];
    if (typeof window.KAOGONG_MAJOR_DICT === "undefined")
      steps.push(loadScriptOnce(`./assets/major_dict.js?v=${VERSION}`, _scriptCache));
    if (typeof window.KG_MAJOR_MATCHER === "undefined")
      steps.push(loadScriptOnce(`./assets/major_matcher.js?v=${VERSION}`, _scriptCache));
    if (typeof window.KG_XG_UTILS === "undefined")
      steps.push(loadScriptOnce(`./assets/xg_score_utils.js?v=${VERSION}`, _scriptCache));
    if (typeof window.KG_UI === "undefined")
      steps.push(loadScriptOnce(`./assets/ui_layer.js?v=${VERSION}`, _scriptCache).catch(() => true));
    depPromise = Promise.all(steps).then(() => true);
    return depPromise;
  }

  // 访问跨模块冻结接口（缺失时降级为内置最小兜底，保证页面不白屏）
  function M() { return window.KG_MAJOR_MATCHER || null; }
  function U() { return window.KG_XG_UTILS || null; }

  function uHasValidFinal(r) {
    const u = U();
    if (u && typeof u.hasValidFinal === "function") return u.hasValidFinal(r, FL_SCALE_WARN);
    return Array.isArray(r) && r[21] != null && r[22] != null && Number(r[22]) > 0 && Number(r[22]) === r[22] && Number(r[21]) === r[21] && !(Number(r[28] || 0) & FL_SCALE_WARN);
  }
  function uHasValidLine(r) {
    const u = U();
    if (u && typeof u.hasValidLine === "function") return u.hasValidLine(r);
    return Array.isArray(r) && r[19] != null && Number(r[19]) > 0 && Number(r[19]) === r[19];
  }
  function uScaleMeta(r) {
    const u = U();
    if (u && typeof u.getScaleMeta === "function") return u.getScaleMeta(r);
    return r[0] === 0
      ? { exam: "sk", lineUnit: "/100", lineFullText: "折合百分制 /100", finalUnit: "/100", finalFullText: "总成绩百分制 /100", lineMax: 100 }
      : { exam: "sy", lineUnit: "/300", lineFullText: "职测+综应满分300", finalUnit: "/100", finalFullText: "总成绩百分制 /100", lineMax: 300 };
  }
  function uFormatFinal(r) {
    const u = U();
    if (u && typeof u.formatFinalRange === "function") return u.formatFinalRange(r, FL_SCALE_WARN);
    if (!uHasValidFinal(r)) return "口径待核";
    return Number(r[22]).toFixed(2) + "–" + Number(r[21]).toFixed(2);
  }

  /* ---------------- 画像 / 收藏账号隔离（XG-13） ---------------- */

  function readXgState() {
    try {
      if (window.KG && typeof window.KG.getXgState === "function") return window.KG.getXgState() || {};
    } catch (_) {}
    return {};
  }

  // 兼容新旧两种 saveXgState 签名：新签名 patch 对象；旧签名 (favs, profile, favId, isAdd)
  function persistXgState(opts) {
    try {
      if (window.KG && typeof window.KG.saveXgState === "function") {
        if (window.KG.saveXgState.length === 1)
          window.KG.saveXgState({ profile: opts.profile, favs: opts.favs, favTs: opts.favTs });
        else
          window.KG.saveXgState(opts.favs, opts.profile, opts.favId, opts.isAdd);
      }
      return true;
    } catch (_) { return false; }
  }

  function loadProfile() {
    const state = readXgState();
    let saved = state.profile && typeof state.profile === "object" ? state.profile : null;
    if (!saved) {
      try {
        const legacy = JSON.parse(localStorage.getItem("kg_xg_profile_v4") || "null");
        if (legacy && typeof legacy === "object") { saved = legacy; persistXgState({ profile: legacy }); }
      } catch (_) {}
    }
    try { localStorage.removeItem("kg_xg_profile_v4"); } catch (_) {}
    const merged = { ...DEFAULT_FILTER, ...(saved || {}), page: 1 };
    if (merged.exam !== "0" && merged.exam !== "1") merged.exam = "0";
    if (!["2026", "2025", "2024", "all"].includes(merged.year)) merged.year = "2026";
    if (merged.exam === "1") merged.mockUnit = "sum300";
    else if (merged.mockUnit !== "pct100" && merged.mockUnit !== "sum200") merged.mockUnit = "pct100";
    if (merged.pol === "party") merged.pol = "party_ok";
    return merged;
  }

  function saveProfile() {
    try {
      const keep = {
        exam: FILTER.exam, year: FILTER.year, city: FILTER.city, dist: FILTER.dist,
        major: FILTER.major, majorPreset: FILTER.majorPreset, majorLogic: FILTER.majorLogic,
        includeUnlimited: FILTER.includeUnlimited, includeCondUnlim: FILTER.includeCondUnlim,
        edu: FILTER.edu, eduCompat: FILTER.eduCompat, pol: FILTER.pol, partyOnly: FILTER.partyOnly,
        exp: FILTER.exp, sex: FILTER.sex, mockScore: FILTER.mockScore, mockUnit: FILTER.mockUnit,
        tier: FILTER.tier, cat: FILTER.cat, batch: FILTER.batch, hukou: FILTER.hukou,
        kw: FILTER.kw, searchDetailKw: FILTER.searchDetailKw, onlyFinal: FILTER.onlyFinal,
        includeCanceled: FILTER.includeCanceled, excludeNonQuota: FILTER.excludeNonQuota,
        qualRetire: FILTER.qualRetire, qualCertA: FILTER.qualCertA, condAllowOther: FILTER.condAllowOther,
        quickMode: FILTER.quickMode, viewMode: FILTER.viewMode, sort: FILTER.sort, mapMetric: FILTER.mapMetric,
      };
      persistXgState({ profile: keep, favs: Array.from(FAVS) });
    } catch (_) {}
  }

  function loadFavs() {
    const state = readXgState();
    let arr = Array.isArray(state.favs) ? state.favs : null;
    if (!arr) {
      try {
        arr = JSON.parse(localStorage.getItem("kg_xg_favs_v1") || "[]");
        if (Array.isArray(arr) && arr.length) persistXgState({ favs: arr.slice() });
      } catch (_) { arr = []; }
    }
    try { localStorage.removeItem("kg_xg_favs_v1"); } catch (_) {}
    const delMap = state.deletedFavs || {};
    return new Set((Array.isArray(arr) ? arr : []).filter((id) => id && !delMap[id]));
  }

  function persistFav(id, isAdd) {
    persistXgState({ favs: Array.from(FAVS), favId: id, isAdd });
  }

  function rowId(r) {
    return `${r[0]}_${r[1]}_${r[2]}_${r[4]}_${r[24] || ""}_${r[6] || r[5]}`;
  }

  function getMockScaleNormalized() {
    const v = parseFloat(FILTER.mockScore);
    if (!Number.isFinite(v) || v <= 0) return null;
    if (FILTER.exam === "0") {
      if (FILTER.mockUnit === "sum200") {
        if (v < 40 || v > 200) return { invalid: true, note: "两科总分请输入 40–200" };
        return { val: v / 2, raw: v, unit: "sum200", note: `两科总分 ${v.toFixed(1)}/200 → 折合 ${(v / 2).toFixed(1)}/100` };
      }
      if (v < 20 || v > 100) return { invalid: true, note: "折合百分制请输入 20–100（如填两科总分请切到 /200）" };
      return { val: v, raw: v, unit: "pct100", note: `折合百分制 ${v.toFixed(1)} / 100` };
    }
    if (v < 60 || v > 300) return { invalid: true, note: "事业单位总分请输入 60–300" };
    return { val: v, raw: v, unit: "sum300", note: `职测+综应 ${v.toFixed(1)} / 300` };
  }

  /* ---------------- 数据加载与 64 桶按需拉取（PERF-07 / XG-14） ---------------- */

  function ensureDataLoaded() {
    if (DATA) return Promise.resolve(DATA);
    if (LOAD_PROMISE) return LOAD_PROMISE;
    LOAD_PROMISE = fetch(`./assets/xg_core.json?v=${VERSION}`)
      .then((res) => { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
      .then((json) => {
        DATA = json;
        DEPT_HISTORY = {};
        const m = M();
        DATA._majParsed = DATA.rows.map((r) =>
          (m && typeof m.parseMajorRequirement === "function") ? m.parseMajorRequirement(r[8])
          : { raw: r[8] || "", segs: [], hasPureUnlim: false, condType: null, isPureUnlimOnly: false });
        DATA._idx = DATA.rows.map((r, idx) => {
          const ef = r[10] || 0;
          const pureUnlim = !!(ef & EF_PURE_UNLIM);
          const condUnlim = !!(ef & EF_COND_UNLIM);
          const paidVal = (r[18] != null && r[18] > 0) ? r[18] : (r[18] == null && r[17] != null && r[17] > 0 ? r[17] : null);
          const ratio = (r[23] !== "3" && paidVal != null && r[7] > 0) ? paidVal / r[7] : null;
          const isThreeUnlim = pureUnlim && (ef & EF_OPEN_FRESH) && !(ef & EF_HAS_EXP) && !(ef & EF_RETIRE_BASE) && r[11] !== 1;
          const hKey = `${r[0]}|${r[2]}|${r[4]}`;
          if (!DEPT_HISTORY[hKey]) DEPT_HISTORY[hKey] = [];
          DEPT_HISTORY[hKey].push(idx);
          return {
            idx, id: rowId(r), majLo: (r[8] || "").toLowerCase(),
            pureUnlim, condUnlim, isThreeUnlim, ratio, zeroPaid: r[18] === 0,
            parsed: DATA._majParsed[idx],
            kwLo: `${DATA.depts[r[4]] || ""} ${r[5] || ""} ${r[6] || ""} ${r[8] || ""} ${DATA.dists[r[3]] || ""} ${DATA.cats[r[15]] || ""} ${r[16] || ""}`.toLowerCase(),
          };
        });
        return DATA;
      })
      .catch((err) => { LOAD_PROMISE = null; throw err; });
    return LOAD_PROMISE;
  }

  function loadDetailBucket(b) {
    if (bucketPromises.has(b)) return bucketPromises.get(b);
    const p = fetch(`./assets/xg_details/b_${String(b).padStart(2, "0")}.json?v=${VERSION}`)
      .then((res) => { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
      .then((json) => { const rows = (json && json.rows) || {}; bucketPromises.delete(b); return rows; })
      .catch((err) => { bucketPromises.delete(b); throw err; });
    bucketPromises.set(b, p);
    return p;
  }

  function loadDetailForIdx(idx) {
    if (detailCache.has(idx)) return Promise.resolve(detailCache.get(idx));
    const b = ((idx % 64) + 64) % 64;
    return loadDetailBucket(b).then((rows) => { const det = rows[idx] || null; detailCache.set(idx, det); return det; });
  }

  // 兼容旧接口：仅在全量导出 CSV / 全文搜备注等批处理时调用，并发拉全部 64 桶
  function ensureDetailsLoaded(onProgress) {
    if (DETAILS) return Promise.resolve(DETAILS);
    if (DET_PROMISE) return DET_PROMISE;
    const total = 64; const all = new Array(total); let done = 0;
    const pool = new Set();
    let next = 0;
    const worker = () => {
      if (next >= total) return Promise.resolve();
      const b = next++;
      return loadDetailBucket(b).then((rows) => {
        all[b] = rows; done++;
        if (typeof onProgress === "function") onProgress(Math.round(done / total * 100));
        return worker();
      });
    };
    DET_PROMISE = Promise.all(Array.from({ length: 6 }, worker)).then(() => {
      const rows = [];
      all.forEach((bk) => bk && Object.keys(bk).forEach((k) => { rows[Number(k)] = bk[k]; }));
      DETAILS = { rows };
      return DETAILS;
    }).catch((err) => { DET_PROMISE = null; throw err; });
    return DET_PROMISE;
  }

  /* ---------------- 专业匹配（XG-04 / XG-12 / XG-18） ---------------- */

  function resolveUEdu() {
    if (FILTER.edu === "all") return "all";
    return Number(FILTER.edu);
  }

  function matcherOpts() {
    return {
      uEdu: resolveUEdu(),
      includeUnlimited: FILTER.includeUnlimited !== false,
      majorLogic: FILTER.majorLogic || "and",
      condQual: { retire: FILTER.exp === "retire" || !!FILTER.qualRetire, certA: !!FILTER.qualCertA },
      condAllowOther: !!FILTER.condAllowOther,
    };
  }

  function majorHitForRow(r, parsed) {
    const m = M();
    if (!m || !FILTER.major.trim()) return null;
    try { return m.matchMajorQuery(parsed || r[8], FILTER.major.trim(), matcherOpts()); }
    catch (_) { return null; }
  }

  function chipDefs() {
    const m = M();
    return (m && Array.isArray(m.MAJOR_CHIP_DEFS)) ? m.MAJOR_CHIP_DEFS : [];
  }

  function chipHitForRow(parsed, chip) {
    const m = M();
    if (!chip) return false;
    if (chip.unlim) return !!(parsed && parsed.hasPureUnlim);
    if (m && typeof m.matchChipToParsed === "function") {
      try { return m.matchChipToParsed(parsed, chip, resolveUEdu()); } catch (_) { return false; }
    }
    return false;
  }

  function parseGroupValues(v) {
    if (!v || v === "all") return [];
    return String(v).split(",").map(Number).filter((n) => Number.isFinite(n));
  }

  function kwMatchRow(info) {
    const kw = FILTER.kw.trim().toLowerCase();
    if (!kw) return true;
    const toks = kw.split(/[\s,，、/]+/).filter(Boolean);
    const inBase = toks.every((t) => info.kwLo.includes(t));
    if (inBase) return true;
    if (FILTER.searchDetailKw && detKwText && detKwText[info.idx]) {
      const t = detKwText[info.idx].toLowerCase();
      return toks.every((x) => t.includes(x));
    }
    return false;
  }

  function matchesBase(r, info, skipCity, skipYear) {
    if (String(r[0]) !== FILTER.exam) return false;
    if (!FILTER.includeCanceled && r[23] === "3") return false;
    if (FILTER.excludeNonQuota && (r[28] & FL_NON_QUOTA)) return false;
    if (!skipYear && FILTER.year !== "all" && String(r[1]) !== FILTER.year) return false;
    if (!skipCity && FILTER.city && DATA.cities[r[2]] !== FILTER.city) return false;
    if (!skipCity && FILTER.dist && FILTER.dist !== "all" && !parseGroupValues(FILTER.dist).includes(r[3])) return false;

    const parsed = info.parsed;
    const unlimOk = info.pureUnlim || (FILTER.includeCondUnlim && info.condUnlim);

    if (FILTER.majorPreset === "不限专业") {
      if (!unlimOk) return false;
    } else if (FILTER.majorPreset) {
      const chip = chipDefs().find((c) => c.label === FILTER.majorPreset);
      if (chip) {
        const hit = chipHitForRow(parsed, chip);
        info.chipHit = hit;
        if (!hit && !(FILTER.includeUnlimited && unlimOk)) return false;
      }
    } else if (FILTER.major.trim()) {
      const hit = majorHitForRow(r, parsed);
      info.majorHit = hit;
      if (!hit || !hit.hit) return false;
    }

    // 学历：7（待核）不泄漏到高中；向下兼容 / 精确两种口径
    if (FILTER.edu !== "all") {
      const uEdu = Number(FILTER.edu);
      const rEdu = r[9];
      if (rEdu === 7) return false;
      if (FILTER.eduCompat) {
        if (uEdu === 0 && rEdu > 0) return false;
        if (uEdu === 1 && rEdu > 2) return false;
        if (uEdu === 3 && rEdu > 4) return false;
        if (uEdu === 5 && rEdu === 6) return false;
      } else {
        if (uEdu === 1 && !(rEdu === 1 || rEdu === 2)) return false;
        else if (uEdu === 3 && !(rEdu === 3 || rEdu === 4)) return false;
        else if (uEdu !== 1 && uEdu !== 3 && rEdu !== uEdu) return false;
      }
    }

    if (FILTER.pol === "nonparty" && r[11] === 1) return false;
    if (FILTER.partyOnly && r[11] !== 1) return false;

    const ef = r[10] || 0;
    if (FILTER.exp === "unlimited") {
      if (!(ef & EF_OPEN_FRESH) || (ef & EF_HAS_EXP) || (ef & EF_RETIRE_BASE)) return false;
    } else if (FILTER.exp === "fresh_union") {
      if ((ef & EF_HAS_EXP) || (ef & EF_RETIRE_BASE)) return false;
    } else if (FILTER.exp === "fresh") {
      if (!(ef & EF_LIMIT_FRESH)) return false;
    } else if (FILTER.exp === "has_exp") {
      if (!(ef & EF_HAS_EXP)) return false;
    } else if (FILTER.exp === "retire") {
      if (!(ef & EF_RETIRE_BASE)) return false;
    }

    if (FILTER.sex === "male" && r[12] === 2) return false;
    if (FILTER.sex === "female" && r[12] === 1) return false;
    if (FILTER.sex === "unlim" && r[12] !== 0) return false;

    if (FILTER.tier !== "all" && DATA.tiers[r[14]] !== FILTER.tier) return false;
    if (FILTER.cat !== "all" && !parseGroupValues(FILTER.cat).includes(r[15])) return false;
    if (FILTER.exam === "1" && FILTER.batch !== "all" && (r[24] || "上半年") !== FILTER.batch) return false;
    if (FILTER.hukou === "unlim" && r[13] === 1) return false;
    if (FILTER.hukou === "limited" && r[13] !== 1) return false;
    if (FILTER.onlyFinal && !uHasValidFinal(r)) return false;

    return kwMatchRow(info);
  }

  function chanceTier(r, info) {
    const u = U();
    if (u && typeof u.getChanceTier === "function") {
      const t = u.getChanceTier(r, { ratio: info ? info.ratio : null });
      return { code: t.code, label: t.label, cls: t.badgeClass, rank: t.isSafeEligible ? 2 : 8, badgeClass: t.badgeClass, isSafeEligible: t.isSafeEligible, isColdEligible: t.isColdEligible, note: t.note || "" };
    }
    if (r[23] === "3") return { code: "cancel", label: "已取消", cls: "is-muted", rank: 9, isSafeEligible: false, isColdEligible: false };
    if (r[23] === "2") return { code: "no_entry", label: "未达开考/无进面", cls: "is-none", rank: 8, isSafeEligible: false, isColdEligible: false };
    if (r[23] === "5") return { code: "partial", label: "部分成绩待核", cls: "is-warn", rank: 8, isSafeEligible: false, isColdEligible: false };
    if (!info || info.ratio == null || info.ratio < 1) return { code: "unknown", label: "无报名快照", cls: "is-muted", rank: 8, isSafeEligible: false, isColdEligible: false };
    if (info.ratio <= 15) return { code: "safe", label: "冷门稳妥", cls: "is-safe", rank: 1, isSafeEligible: true, isColdEligible: true };
    if (info.ratio <= 30) return { code: "mid", label: "适中推荐", cls: "is-mid", rank: 2, isSafeEligible: true, isColdEligible: false };
    if (info.ratio <= 60) return { code: "warm", label: "竞争偏热", cls: "is-warm", rank: 3, isSafeEligible: false, isColdEligible: false };
    return { code: "hot", label: "百里挑一", cls: "is-hot", rank: 4, isSafeEligible: false, isColdEligible: false };
  }

  function getScoreFit(r, mockObj) {
    if (!mockObj || mockObj.invalid || !uHasValidLine(r)) return null;
    const diff = mockObj.val - r[19];
    if (FILTER.exam === "0") {
      if (diff >= 2.5) return { cls: "is-safe", label: `高于线 +${diff.toFixed(1)}`, diff };
      if (diff >= -2.0) return { cls: "is-warm", label: `贴近线 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`, diff };
      return { cls: "is-hot", label: `差线 ${diff.toFixed(1)}`, diff };
    }
    if (diff >= 8) return { cls: "is-safe", label: `高于线 +${diff.toFixed(1)}`, diff };
    if (diff >= -6) return { cls: "is-warm", label: `贴近线 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`, diff };
    return { cls: "is-hot", label: `差线 ${diff.toFixed(1)}`, diff };
  }

  function buildDiagnosis(r, info, cityAvgRatio) {
    const parts = [];
    const fl = r[28] || 0;
    if (r[23] === "3") parts.push("官方核实该岗取消开考，仅供历史参考");
    else if (fl & FL_CONV_ONLY) parts.push("仅有转换件/转载线索，未计入正式排名");
    else if (r[23] === "2") parts.push("已核无进面/放弃，暂无最终分");
    else if (r[23] === "5") parts.push("部分成绩已核，另有待核记录");
    else if (r[23] === "4") parts.push("暂未收录可排名最终分，可重点看笔试名册");
    else {
      if (r[7] >= 2) parts.push(`招 ${r[7]} 人容错较高`);
      else parts.push("仅招 1 人需稳笔试");
      if (info.ratio != null && info.ratio >= 1 && cityAvgRatio > 0) {
        const delta = Math.round((1 - info.ratio / cityAvgRatio) * 100);
        if (delta >= 20) parts.push(`竞争比低于本地均值 ${delta}%`);
        else if (delta <= -40) parts.push(`热度高于本地均值 ${Math.abs(delta)}%`);
      }
      if (r[11] === 1) parts.push("限党员挡掉一批竞争者");
      else if (info.isThreeUnlim) parts.push("偏“三不限”，易扎堆需防爆热");
      if (r[10] & EF_LIMIT_FRESH) parts.push("应届专属，社会考生不可报");
    }
    return parts.slice(0, 3).join(" · ");
  }

  function makeComputeKey() {
    return JSON.stringify({
      e: FILTER.exam, y: FILTER.year, c: FILTER.city, d: FILTER.dist,
      m: FILTER.major, mp: FILTER.majorPreset, ml: FILTER.majorLogic, iu: FILTER.includeUnlimited,
      ed: FILTER.edu, ec: FILTER.eduCompat, p: FILTER.pol, po: FILTER.partyOnly,
      ex: FILTER.exp, sx: FILTER.sex, ms: FILTER.mockScore, mu: FILTER.mockUnit,
      ti: FILTER.tier, ct: FILTER.cat, ba: FILTER.batch, hk: FILTER.hukou,
      kw: FILTER.kw, sdk: FILTER.searchDetailKw, of: FILTER.onlyFinal, ic: FILTER.includeCanceled,
      enq: FILTER.excludeNonQuota, qr: FILTER.qualRetire, qc: FILTER.qualCertA, ca: FILTER.condAllowOther,
      qm: FILTER.quickMode, so: FILTER.sort, fc: FAVS.size,
      fKey: FILTER.quickMode === "fav" ? Array.from(FAVS).sort().join(",") : "",
    });
  }

  function majorTierOf(item) {
    const h = item.info.majorHit;
    if (h && h.hit) return Number(h.tier);
    if (item.info.chipHit) return 1;
    return 99;
  }

  function computeAll(force) {
    const ck = makeComputeKey();
    if (!force && LAST_COMPUTE && ck === LAST_CACHE_KEY) return LAST_COMPUTE;

    const rows = DATA.rows, idx = DATA._idx;
    const lowThresh = FILTER.exam === "0" ? 64 : 192;
    const cityStats = {};
    DATA.cities.forEach((c) => { cityStats[c] = { jobs: 0, headcnt: 0, rHc: 0, rSum: 0, lSum: 0, lCnt: 0, minLine: null, y24: 0, y25: 0, y26: 0, safeCnt: 0, pickTop: [] }; });

    const baseMatched = [];
    const yrCompare = {
      2026: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0, canceled: 0 },
      2025: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0, canceled: 0 },
      2024: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0, canceled: 0 },
    };
    let pPaid = 0, pRHc = 0, pLSum = 0, pLCnt = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], info = idx[i];
      if (!matchesBase(r, info, true, true)) continue;
      const cn = DATA.cities[r[2]];
      const validRatio = info.ratio != null && info.ratio >= 1 && r[23] !== "3";
      const ap = validRatio ? (r[18] != null && r[18] > 0 ? r[18] : r[17]) : null;
      const lineOk = uHasValidLine(r);

      const inCity = (!FILTER.city || cn === FILTER.city) && (!FILTER.dist || FILTER.dist === "all" || parseGroupValues(FILTER.dist).includes(r[3]));
      if (inCity && yrCompare[r[1]]) {
        const yc = yrCompare[r[1]];
        yc.jobs += 1; yc.hc += r[7] || 1;
        if (r[23] === "3") yc.canceled += 1;
        if (ap != null) { yc.rSum += ap; yc.rHc += r[7] || 1; }
        if (lineOk) { yc.lSum += r[19]; yc.lCnt += 1; }
      }

      const cs = cityStats[cn];
      if (r[1] === 2024) cs.y24 += r[7] || 1;
      if (r[1] === 2025) cs.y25 += r[7] || 1;
      if (r[1] === 2026) cs.y26 += r[7] || 1;

      if (FILTER.year !== "all" && String(r[1]) !== FILTER.year) continue;

      cs.jobs += 1; cs.headcnt += r[7] || 1;
      if (ap != null) { cs.rSum += ap; cs.rHc += r[7] || 1; pPaid += ap; pRHc += r[7] || 1; }
      if (lineOk) {
        cs.lSum += r[19]; cs.lCnt += 1;
        if (cs.minLine == null || r[19] < cs.minLine) cs.minLine = r[19];
        pLSum += r[19]; pLCnt += 1;
      }
      const tier = chanceTier(r, info);
      if (tier.isSafeEligible && info.ratio <= 15) cs.safeCnt += 1;
      if (validRatio && lineOk && (FILTER.quickMode !== "lowline" || r[19] <= lowThresh)) {
        cs.pickTop.push({ r, info, score: info.ratio - (r[7] >= 2 ? 4 : 0) });
      }
      if (!inCity) continue;
      baseMatched.push({ r, info });
    }

    PROV_AVG_RATIO = pRHc > 0 ? pPaid / pRHc : 0;
    PROV_AVG_LINE = pLCnt > 0 ? pLSum / pLCnt : 0;

    Object.keys(cityStats).forEach((n) => {
      const cs = cityStats[n];
      cs.avgRatio = cs.rHc > 0 ? cs.rSum / cs.rHc : null;
      cs.avgLine = cs.lCnt > 0 ? cs.lSum / cs.lCnt : null;
      cs.pickTop.sort((a, b) => a.score - b.score || b.r[1] - a.r[1]);
      cs.pickTop = cs.pickTop.slice(0, 3);
    });

    const counts = { all: baseMatched.length, safe: 0, multi: 0, lowline: 0, fav: 0, canceled: 0 };
    for (let i = 0; i < baseMatched.length; i++) {
      const { r, info } = baseMatched[i];
      const tier = chanceTier(r, info);
      if (tier.isSafeEligible && info.ratio != null && info.ratio >= 1 && info.ratio <= 15) counts.safe++;
      if (r[7] >= 2) counts.multi++;
      if (uHasValidLine(r) && r[19] <= lowThresh) counts.lowline++;
      if (r[23] === "3") counts.canceled++;
      if (FAVS.has(info.id)) counts.fav++;
    }

    const matched = baseMatched.filter(({ r, info }) => {
      const tier = chanceTier(r, info);
      if (FILTER.quickMode === "safe") return tier.isSafeEligible && info.ratio != null && info.ratio >= 1 && info.ratio <= 15;
      if (FILTER.quickMode === "multi") return r[7] >= 2;
      if (FILTER.quickMode === "lowline") return uHasValidLine(r) && r[19] <= lowThresh;
      if (FILTER.quickMode === "fav") return FAVS.has(info.id);
      return true;
    });

    const mockObj = getMockScaleNormalized();
    const smartKey = (item) => {
      const r = item.r;
      if (r[23] === "3") return -999;
      let sc = 0;
      if (r[1] === 2026) sc += 25; else if (r[1] === 2025) sc += 15; else sc += 5;
      if (item.info.ratio != null && item.info.ratio >= 1) {
        if (item.info.ratio <= 10) sc += 32;
        else if (item.info.ratio <= 20) sc += 24;
        else if (item.info.ratio <= 40) sc += 12;
        else sc -= Math.min(20, (item.info.ratio - 40) / 8);
      } else sc -= 6;
      if (r[7] >= 3) sc += 16; else if (r[7] === 2) sc += 10;
      if (uHasValidFinal(r)) sc += 6;
      const fit = mockObj && !mockObj.invalid && getScoreFit(r, mockObj);
      if (fit) { if (fit.cls === "is-safe") sc += 18; else if (fit.cls === "is-warm") sc += 10; else sc -= 12; }
      return sc;
    };

    const ratioSortVal = (item) => (item.info.ratio != null && item.info.ratio >= 1 && item.r[23] !== "3") ? item.info.ratio : 999999;
    const lineSortVal = (item) => uHasValidLine(item.r) ? item.r[19] : 99999;
    const sortKey = FILTER.sort;
    const majorActive = !!(FILTER.major.trim() || FILTER.majorPreset);
    matched.sort((a, b) => {
      if (majorActive && sortKey === "smart") {
        const ta = majorTierOf(a) - majorTierOf(b);
        if (ta !== 0) return ta;
      }
      if (sortKey === "ratio_asc") return ratioSortVal(a) - ratioSortVal(b) || b.r[1] - a.r[1];
      if (sortKey === "ratio_desc") return ((b.info.ratio != null && b.info.ratio >= 1 ? b.info.ratio : -1) - (a.info.ratio != null && a.info.ratio >= 1 ? a.info.ratio : -1)) || b.r[1] - a.r[1];
      if (sortKey === "line_asc") return lineSortVal(a) - lineSortVal(b) || b.r[1] - a.r[1];
      if (sortKey === "hc_desc") return (b.r[7] - a.r[7]) || (ratioSortVal(a) - ratioSortVal(b));
      if (sortKey === "year_desc") return (b.r[1] - a.r[1]) || (ratioSortVal(a) - ratioSortVal(b));
      return smartKey(b) - smartKey(a);
    });

    CITY_STATS = cityStats;
    LAST_MATCHED = matched;
    LAST_CACHE_KEY = ck;
    LAST_COMPUTE = { cityStats, matched, counts, baseMatched, yrCompare };
    return LAST_COMPUTE;
  }

  /* ---------------- 渲染：顶部切换台 ---------------- */

  function renderTopControlDeck(yrCompare) {
    const y26 = yrCompare[2026], y25 = yrCompare[2025], y24 = yrCompare[2024];
    const fmtAvgR = (d) => d.rHc > 0 ? `${(d.rSum / d.rHc).toFixed(1)}:1` : "—";
    const fmtAvgL = (d) => d.lCnt > 0 ? (d.lSum / d.lCnt).toFixed(1) : "—";
    const deltaChip = (cur, prev) => {
      if (!prev || prev <= 0) return "";
      const pct = Math.round(((cur - prev) / prev) * 100);
      if (pct === 0) return `<span class="xg-delta is-flat">持平</span>`;
      return `<span class="xg-delta ${pct > 0 ? "is-up" : "is-down"}">${pct > 0 ? "扩 +" : "缩 "}${Math.abs(pct)}%</span>`;
    };
    const curYr = FILTER.year;
    const card = (c) => `
      <button type="button" class="xg-yr-card ${curYr === String(c.y) ? "is-active" : ""}" data-xg-year="${c.y}">
        <div class="xg-yr-card-top">
          <span class="xg-yr-num">${c.y}</span><span class="xg-yr-tag">${c.tag}</span>
          <span class="xg-yr-cmp">${c.cmp ? `${c.cmpLbl} ${c.cmp}` : c.cmpLbl}</span>
        </div>
        <div class="xg-yr-card-main">
          <strong>${c.d.jobs.toLocaleString()}</strong><span>岗</span><i class="xg-dot-sep">·</i>
          <strong>${c.d.hc.toLocaleString()}</strong><span>人</span>
        </div>
        <div class="xg-yr-card-sub">均比<small class="xg-snap-tag">快照</small> <b>${fmtAvgR(c.d)}</b> ｜ 均线 <b>${fmtAvgL(c.d)}</b> 分</div>
        ${c.d.canceled > 0 ? `<div class="xg-yr-card-sub">已剔除取消开考 ${c.d.canceled} 岗</div>` : ""}
      </button>`;
    return `
      <section class="xg-top-deck" aria-label="考试与年份切换">
        <div class="xg-deck-controls">
          <div class="xg-seg-exam" role="group" aria-label="考试类型">
            <button type="button" class="xg-seg-btn ${FILTER.exam === "0" ? "active" : ""}" data-xg-exam="0" aria-pressed="${FILTER.exam === "0"}">
              <span>安徽省考</span><small>百分制 · 折合 /100</small>
            </button>
            <button type="button" class="xg-seg-btn ${FILTER.exam === "1" ? "active" : ""}" data-xg-exam="1" aria-pressed="${FILTER.exam === "1"}">
              <span>事业单位联考</span><small>入面线 /300 · 总成绩 /100</small>
            </button>
          </div>
          <div class="xg-seg-year" role="group" aria-label="筛选年份">
            ${[["2026", "2026 年"], ["2025", "2025 年"], ["2024", "2024 年"], ["all", "三年合看"]].map(([v, lbl]) => `
              <button type="button" class="xg-yr-pill ${curYr === v ? "active" : ""}" data-xg-year="${v}" aria-pressed="${curYr === v}">${lbl}</button>
            `).join("")}
          </div>
        </div>
        <div class="xg-yr-compare-grid">
          ${card({ y: 2026, d: y26, tag: "默认", cmp: deltaChip(y26.hc, y25.hc), cmpLbl: "较25" })}
          ${card({ y: 2025, d: y25, tag: "对照", cmp: deltaChip(y25.hc, y24.hc), cmpLbl: "较24" })}
          ${card({ y: 2024, d: y24, tag: "基线", cmp: "", cmpLbl: "往年基准" })}
        </div>
      </section>`;
  }

  /* ---------------- 渲染：地图（XG-16 分位映射 / 对比度 / 无障碍） ---------------- */

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mixColor(aHex, bHex, t) {
    const a = hexToRgb(aHex), b = hexToRgb(bHex);
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
  }
  function colorForRamp(t, stops) {
    t = Math.max(0, Math.min(1, t));
    const seg = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(seg));
    return mixColor(stops[i], stops[i + 1], seg - i);
  }
  function getCityMetric(cs, metric) {
    if (!cs || cs.jobs === 0) return null;
    if (metric === "ease") return cs.ease;
    if (metric === "ratio") return cs.avgRatio;
    if (metric === "avgLine") return cs.avgLine;
    return cs.jobs;
  }
  function fmtCityMetric(val, metric) {
    if (val == null) return "—";
    if (metric === "ease") return val <= 33 ? "友好" : (val <= 66 ? "适中" : "偏卷");
    if (metric === "ratio") return `${val.toFixed(0)}:1`;
    if (metric === "avgLine") return `${val.toFixed(1)}`;
    return `${Math.round(val)}`;
  }

  function renderMapCard(cityStats) {
    const mapData = window.KAOGONG_XG_MAP;
    if (!mapData) return `<div class="xg-map-empty">地图加载中…</div>`;
    const metric = FILTER.mapMetric || "ease";
    const pal = MAP_PALETTES[metric] || MAP_PALETTES.ease;
    const pickText = (bg) => {
      const u = U();
      if (u && typeof u.pickContrastText === "function") return u.pickContrastText(bg);
      return "#18181B";
    };

    const cityItems = mapData.cities.map((c) => {
      const cs = cityStats[c.name];
      return { ci: DATA.cities.indexOf(c.name), name: c.name, short: c.short, value: getCityMetric(cs, metric), cs };
    }).filter((x) => x.value != null);
    let quantMap = new Map();
    const u = U();
    if (u && typeof u.computeCityQuantiles === "function") quantMap = u.computeCityQuantiles(cityItems);

    const pathsHtml = mapData.cities.map((c) => {
      const cs = cityStats[c.name];
      const val = getCityMetric(cs, metric);
      const qi = DATA.cities.indexOf(c.name);
      const q = quantMap.get(qi);
      const t = q ? q.q / 100 : 0.5;
      const fill = val == null ? "var(--surface-muted)" : colorForRamp(t, pal.stops);
      const isActive = FILTER.city === c.name;
      const txtColor = val == null ? "#64748B" : pickText(fill);
      const subColor = val == null ? "rgba(100,116,139,0.9)" : txtColor;
      return `
        <g class="xg-city-g ${isActive ? "is-active" : ""} ${!cs || !cs.jobs ? "is-empty" : ""}" data-city="${esc(c.name)}" role="button" tabindex="0" aria-pressed="${isActive}" aria-label="${esc(c.name)} ${cs ? cs.jobs : 0} 岗">
          <path class="xg-city-path" d="${c.d}" style="fill:${fill};" />
          <text class="xg-city-lbl" x="${c.lx}" y="${c.ly - 2}" style="fill:${txtColor};stroke:${fill};stroke-width:3px;paint-order:stroke;">${esc(c.short)}</text>
          ${cs && cs.jobs > 0 ? `<text class="xg-city-cnt" x="${c.lx}" y="${c.ly + 11}" style="fill:${subColor};stroke:${fill};stroke-width:2px;paint-order:stroke;">${fmtCityMetric(val, metric)}</text>` : ""}
        </g>`;
    }).join("");

    const ranked = cityItems.slice().sort((a, b) => {
      if (metric === "ratio") return (b.value || 0) - (a.value || 0);
      if (metric === "avgLine") return (b.value || 0) - (a.value || 0);
      if (metric === "jobs") return (b.value || 0) - (a.value || 0);
      return a.value - b.value;
    });
    const easiest = ranked.slice(0, 4);
    const hardest = ranked.slice(-4).reverse();
    const sz = cityStats["省直"] || { jobs: 0, avgRatio: null };

    return `
      <div class="xg-map-stage">
        <div class="xg-map-head-row">
          <span class="xg-map-kicker">点选地图查看城市机会</span>
          <div class="xg-map-metric-bar" role="group">
            ${Object.entries(MAP_PALETTES).map(([k, p]) => `<button type="button" class="xg-metric-pill ${metric === k ? "active" : ""}" data-xg-metric="${k}" aria-pressed="${metric === k}">${p.label}</button>`).join("")}
          </div>
        </div>
        <div class="xg-map-canvas-wrap" id="xgMapCanvasWrap">
          <svg class="xg-anhui-svg" viewBox="${mapData.viewBox}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="地市竞争分布图">
            ${pathsHtml}
          </svg>
          <div class="xg-map-tooltip" id="xgMapTooltip" hidden></div>
        </div>
        <div class="xg-legend">
          <span>${pal.lowTxt}</span><i style="background:linear-gradient(90deg, ${pal.stops.join(", ")});"></i><span>${pal.highTxt}</span>
        </div>
        <div class="xg-quick-region">
          <button type="button" class="xg-region-chip ${!FILTER.city ? "active" : ""}" data-xg-city="" aria-pressed="${!FILTER.city}">全省总览</button>
          <button type="button" class="xg-region-chip ${FILTER.city === "省直" ? "active" : ""}" data-xg-city="省直" aria-pressed="${FILTER.city === "省直"}">省直 · ${sz.jobs}岗 · ${sz.avgRatio ? sz.avgRatio.toFixed(1) + ":1" : "—"}</button>
        </div>
        ${easiest.length ? `
          <div class="xg-rank-duo">
            <div class="xg-rank-col">
              <span class="xg-rank-hdr is-safe">相对友好 Top 4</span>
              <div class="xg-rank-pills">${easiest.map((x) => `<button type="button" class="xg-rank-pill ${FILTER.city === x.name ? "active" : ""}" data-xg-city="${esc(x.name)}">${esc(x.short)} <b>${fmtCityMetric(x.value, metric)}</b></button>`).join("")}</div>
            </div>
            <div class="xg-rank-col">
              <span class="xg-rank-hdr is-hot">竞争激烈 Top 4</span>
              <div class="xg-rank-pills">${hardest.map((x) => `<button type="button" class="xg-rank-pill ${FILTER.city === x.name ? "active" : ""}" data-xg-city="${esc(x.name)}">${esc(x.short)} <b>${fmtCityMetric(x.value, metric)}</b></button>`).join("")}</div>
            </div>
          </div>` : ""}
      </div>`;
  }

  /* ---------------- 渲染：画像筛选卡（XG-08/09/12/18） ---------------- */

  function cityIdx() { return FILTER.city ? DATA.cities.indexOf(FILTER.city) : ""; }

  function catOptions() {
    const u = U();
    if (u && typeof u.cleanCatOptions === "function") return u.cleanCatOptions(DATA.cats);
    return DATA.cats.map((c, i) => ({ value: String(i), label: String(c).replace(/\s+/g, " ").trim(), values: [i] }));
  }
  function distOptions() {
    const u = U();
    if (u && typeof u.cleanDistOptions === "function") return u.cleanDistOptions(DATA.dists, cityIdx(), DATA.rows, DATA.cities);
    return DATA.dists.map((d, i) => ({ label: String(d), values: [i] }));
  }

  function majorNoteHtml() {
    const m = M();
    const term = FILTER.major.trim().split(/[\s,，、/]+/)[0];
    if (!m || !term) return "";
    try {
      const info = typeof m.getUserMajorInfo === "function" ? m.getUserMajorInfo(term) : null;
      const note = (info && info.note) || "";
      const classes = (info && info.classes) || [];
      const bits = [];
      if (classes.length) bits.push(`所属类：${esc(classes.join("、"))}`);
      if (note) bits.push(esc(note));
      return bits.length ? `<div class="xg-maj-note">${bits.join(" · ")}</div>` : "";
    } catch (_) { return ""; }
  }

  function activeConditions() {
    const list = [];
    const push = (key, label, active) => { if (active) list.push({ key, label }); };
    push("exam", FILTER.exam === "0" ? "省考" : "事业单位", FILTER.exam !== "0" || true);
    push("city", FILTER.city, !!FILTER.city);
    push("dist", "区县已选", FILTER.dist && FILTER.dist !== "all");
    push("edu", "学历：" + (FILTER.edu === "all" ? "" : DATA.edu[Number(FILTER.edu)] || FILTER.edu), FILTER.edu !== "all");
    push("pol", "非党员可报", FILTER.pol === "nonparty");
    push("partyOnly", "限党员岗", FILTER.partyOnly);
    push("exp", "经历：" + FILTER.exp, FILTER.exp !== "all");
    push("sex", "性别：" + FILTER.sex, FILTER.sex !== "all");
    push("major", "专业：" + FILTER.major, !!FILTER.major.trim());
    push("majorPreset", "方向片：" + FILTER.majorPreset, !!FILTER.majorPreset);
    push("tier", "层级：" + FILTER.tier, FILTER.tier !== "all");
    push("cat", "类别已选", FILTER.cat !== "all");
    push("hukou", "户籍：" + FILTER.hukou, FILTER.hukou !== "all");
    push("batch", "批次：" + FILTER.batch, FILTER.batch !== "all");
    push("kw", "关键词：" + FILTER.kw, !!FILTER.kw.trim());
    push("searchDetailKw", "含备注/学位详情搜", FILTER.searchDetailKw);
    push("qualRetire", "退役身份放宽", FILTER.qualRetire);
    push("qualCertA", "法考 A 证放宽", FILTER.qualCertA);
    push("condAllowOther", "含其他条件性放宽", FILTER.condAllowOther);
    push("includeCondUnlim", "含条件性不限", FILTER.includeCondUnlim);
    return list;
  }

  function renderActiveChips() {
    const list = activeConditions();
    if (!list.length) return "";
    return `
      <div class="xg-active-chips" aria-label="已激活筛选条件">
        ${list.map((c) => `
          <span class="xg-active-chip">${esc(c.label)}
            <button type="button" class="xg-chip-x" data-clear-key="${esc(c.key)}" aria-label="移除条件：${esc(c.label)}">×</button>
          </span>`).join("")}
        <button type="button" class="xg-chip-clearall" data-clear-all="1">清空全部筛选</button>
      </div>`;
  }

  function renderSummaryStrip(counts) {
    return `<div class="xg-summary-strip">
      <span>匹配 <b>${counts.all.toLocaleString()}</b> 岗${FILTER.city ? `（${esc(FILTER.city)}）` : "（全省）"}</span>
      <span class="xg-sep">·</span><span>稳妥可报 <b>${counts.safe}</b></span>
      <span class="xg-sep">·</span><span>招≥2人 <b>${counts.multi}</b></span>
      <span class="xg-sep">·</span><span>${FILTER.city ? "本市均比" : "均比"} <b>${PROV_AVG_RATIO ? PROV_AVG_RATIO.toFixed(1) + ":1" : "—"}</b></span>
      ${PROV_AVG_LINE ? `<span class="xg-sep">·</span><span>${FILTER.city ? "本市均线" : "均线"} <b>${PROV_AVG_LINE.toFixed(1)}</b></span>` : ""}
    </div>`;
  }

  function renderProfileCard(counts, cityStats) {
    const mockObj = getMockScaleNormalized();
    const chips = chipDefs();
    const cats = catOptions();
    const dists = distOptions();
    const tierOpts = (DATA.tiers || []).slice(0, 4);

    return `
      <section class="xg-filter-card" aria-label="个人选岗画像">
        <div class="xg-filter-head">
          <div>
            <h2>告诉我你的条件，帮你挑出值得报的岗位</h2>
            <p>${(!FILTER.major && !FILTER.majorPreset && FILTER.edu === "all") ? `<strong>快速上手：</strong>先选下方「专业 + 学历 + 身份」，再点「冷门捡漏」，3 秒筛掉无关岗位。` : `默认剔除取消开考岗；上方卡片随时对照 2024–2026 扩缩招与分数线。`}</p>
          </div>
          <button type="button" class="btn btn-sm" id="xgBtnReset">重置条件</button>
        </div>

        <div class="xg-frow is-stack">
          <span class="xg-flbl">我的专业</span>
          <div class="xg-major-input-row">
            <input type="search" id="xgMajorInput" value="${esc(FILTER.major)}" placeholder="输入专业全称（如：计算机科学与技术、法学类）" autocomplete="off" />
            <label class="xg-inline-check"><input type="checkbox" id="xgChkUnlim" ${FILTER.includeUnlimited ? "checked" : ""} /> 含专业不限岗</label>
            <span class="xg-major-logic" role="group" aria-label="多专业词逻辑">
              <button type="button" class="xg-logic-btn ${FILTER.majorLogic === "and" ? "active" : ""}" data-xg-logic="and" aria-pressed="${FILTER.majorLogic === "and"}">同时满足 AND</button>
              <button type="button" class="xg-logic-btn ${FILTER.majorLogic === "or" ? "active" : ""}" data-xg-logic="or" aria-pressed="${FILTER.majorLogic === "or"}">任一满足 OR</button>
            </span>
          </div>
          ${majorNoteHtml()}
          <div class="xg-chip-group is-compact">
            ${chips.map((c) => `<button type="button" class="xg-chip is-sm ${FILTER.majorPreset === c.label ? "active" : ""}" data-xg-maj="${esc(c.label)}" aria-pressed="${FILTER.majorPreset === c.label}">${esc(c.label)}</button>`).join("")}
          </div>
          <div class="xg-quick-majors">
            <span class="xg-flbl">常用专业：</span>
            ${QUICK_MAJORS.map((t) => `<button type="button" class="xg-quick-maj" data-quick-major="${esc(t)}">${esc(t)}</button>`).join("")}
          </div>
          <p class="xg-maj-hint">方向片按专业类精确匹配；在上方输入具体专业全称可获得本专业精确结果。多个专业词默认需同时满足（AND），可切换为 OR。</p>
        </div>

        <div class="xg-fgrid">
          <label class="xg-field"><span>我的学历</span>
            <select id="xgSelEdu">
              <option value="all" ${FILTER.edu === "all" ? "selected" : ""}>不限</option>
              <option value="5" ${FILTER.edu === "5" ? "selected" : ""}>研究生</option>
              <option value="3" ${FILTER.edu === "3" ? "selected" : ""}>本科</option>
              <option value="1" ${FILTER.edu === "1" ? "selected" : ""}>大专</option>
              <option value="0" ${FILTER.edu === "0" ? "selected" : ""}>高中/中专</option>
            </select>
          </label>
          <label class="xg-field"><span>我的政治面貌</span>
            <select id="xgSelPol">
              <option value="all" ${FILTER.pol === "all" ? "selected" : ""}>不限</option>
              <option value="nonparty" ${FILTER.pol === "nonparty" ? "selected" : ""}>非党员（群众/团员）</option>
              <option value="party_ok" ${FILTER.pol === "party_ok" ? "selected" : ""}>中共党员（含全部可报）</option>
            </select>
          </label>
          <label class="xg-field"><span>身份 / 经历</span>
            <select id="xgSelExp">
              <option value="all" ${FILTER.exp === "all" ? "selected" : ""}>不限</option>
              <option value="unlimited" ${FILTER.exp === "unlimited" ? "selected" : ""}>仅无特殊经历限制</option>
              <option value="fresh_union" ${FILTER.exp === "fresh_union" ? "selected" : ""}>我是应届生（合并可报）</option>
              <option value="fresh" ${FILTER.exp === "fresh" ? "selected" : ""}>仅看限应届毕业生</option>
              <option value="has_exp" ${FILTER.exp === "has_exp" ? "selected" : ""}>涉及工作经历要求</option>
              <option value="retire" ${FILTER.exp === "retire" ? "selected" : ""}>退役军人/服务基层项目</option>
            </select>
          </label>
          <label class="xg-field"><span>性别</span>
            <select id="xgSelSex">
              <option value="all" ${FILTER.sex === "all" ? "selected" : ""}>不限</option>
              <option value="male" ${FILTER.sex === "male" ? "selected" : ""}>男</option>
              <option value="female" ${FILTER.sex === "female" ? "selected" : ""}>女</option>
              <option value="unlim" ${FILTER.sex === "unlim" ? "selected" : ""}>仅无性别限制</option>
            </select>
          </label>
        </div>

        <div class="xg-mock-bar" style="flex-wrap:wrap;">
          <span class="xg-flbl" style="min-width:auto;">模考分对比</span>
          ${FILTER.exam === "0" ? `
            <select id="xgSelMockUnit" aria-label="模考分制" style="width:auto;min-width:118px;">
              <option value="pct100" ${FILTER.mockUnit === "pct100" ? "selected" : ""}>折合分 / 100</option>
              <option value="sum200" ${FILTER.mockUnit === "sum200" ? "selected" : ""}>两科总分 / 200</option>
            </select>` : `<span class="xg-mini-tag">总分 / 300</span>`}
          <input type="number" step="0.5" id="xgMockInput" value="${esc(FILTER.mockScore)}" placeholder="${FILTER.exam === "0" ? (FILTER.mockUnit === "sum200" ? "如 136" : "如 68") : "如 205"}" aria-label="模考分数" />
          <span class="xg-mock-hint" ${mockObj && mockObj.invalid ? 'style="color:#DC2626;"' : ""}>${mockObj ? (mockObj.invalid ? `⚠ ${esc(mockObj.note)}` : `✓ ${esc(mockObj.note)}`) : "请先选定分制再填分数"}</span>
        </div>

        <details class="xg-adv-box" id="xgAdvBox" ${FILTER.advOpen ? "open" : ""}>
          <summary>更多条件（城市 / 区县 / 层级 / 类别 / 户籍 / 资格放宽 / 关键词）</summary>
          <div class="xg-fgrid" style="margin-top:10px;">
            <label class="xg-field"><span>地市</span>
              <select id="xgSelCity">
                <option value="" ${!FILTER.city ? "selected" : ""}>全省</option>
                ${DATA.cities.map((c, i) => `<option value="${i}" ${FILTER.city === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
            </label>
            <label class="xg-field"><span>区县</span>
              <select id="xgSelDist">
                <option value="all" ${FILTER.dist === "all" ? "selected" : ""}>全部区县</option>
                ${dists.map((d) => `<option value="${d.values.join(",")}" ${FILTER.dist === d.values.join(",") ? "selected" : ""}>${esc(d.label)}</option>`).join("")}
              </select>
            </label>
            ${FILTER.exam === "0" ? `
            <label class="xg-field"><span>机构层级</span>
              <select id="xgSelTier">
                <option value="all" ${FILTER.tier === "all" ? "selected" : ""}>全部层级</option>
                ${tierOpts.map((t) => `<option value="${esc(t)}" ${FILTER.tier === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
              </select>
            </label>` : ""}
            <label class="xg-field"><span>岗位 / 笔试类别</span>
              <select id="xgSelCat">
                <option value="all" ${FILTER.cat === "all" ? "selected" : ""}>全部类别</option>
                ${cats.map((c) => `<option value="${c.values.join(",")}" ${FILTER.cat === c.values.join(",") ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
              </select>
            </label>
            <label class="xg-field"><span>户籍限制</span>
              <select id="xgSelHukou">
                <option value="all" ${FILTER.hukou === "all" ? "selected" : ""}>不限</option>
                <option value="unlim" ${FILTER.hukou === "unlim" ? "selected" : ""}>无户籍要求</option>
                <option value="limited" ${FILTER.hukou === "limited" ? "selected" : ""}>有户籍要求</option>
              </select>
            </label>
            ${FILTER.exam === "1" ? `
            <label class="xg-field"><span>考试批次</span>
              <select id="xgSelBatch">
                <option value="all" ${FILTER.batch === "all" ? "selected" : ""}>全部批次</option>
                <option value="上半年" ${FILTER.batch === "上半年" ? "selected" : ""}>上半年</option>
                <option value="下半年" ${FILTER.batch === "下半年" ? "selected" : ""}>下半年</option>
              </select>
            </label>` : ""}
            <label class="xg-field"><span>搜单位 / 岗位 / 代码</span>
              <input type="search" id="xgKwInput" value="${esc(FILTER.kw)}" placeholder="如：税务、法院、010001" autocomplete="off" />
            </label>
          </div>
          <div class="xg-check-grid">
            <label class="xg-inline-check"><input type="checkbox" id="xgChkDetailKw" ${FILTER.searchDetailKw ? "checked" : ""} /> 同时搜备注 / 学位 / 年龄等详情条件</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkPartyOnly" ${FILTER.partyOnly ? "checked" : ""} /> 只看限党员岗</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkCondUnlim" ${FILTER.includeCondUnlim ? "checked" : ""} /> 含条件性不限专业</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkEduCompat" ${FILTER.eduCompat ? "checked" : ""} /> 学历向下兼容可报</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkOnlyFinal" ${FILTER.onlyFinal ? "checked" : ""} /> 仅看有最终成绩</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkIncludeCancel" ${FILTER.includeCanceled ? "checked" : ""} /> 含取消开考岗</label>
            ${FILTER.exam === "1" ? `<label class="xg-inline-check"><input type="checkbox" id="xgChkExclNonQuota" ${FILTER.excludeNonQuota ? "checked" : ""} /> 排除编外/非编制岗</label>` : ""}
            <label class="xg-inline-check"><input type="checkbox" id="xgChkQualRetire" ${FILTER.qualRetire ? "checked" : ""} /> 我具备退役身份（放宽退役类不限）</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkQualCertA" ${FILTER.qualCertA ? "checked" : ""} /> 我有法律职业资格 A 证</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkCondOther" ${FILTER.condAllowOther ? "checked" : ""} /> 含其他条件性放宽（需自行核对前提）</label>
          </div>
        </details>

        ${renderSummaryStrip(counts)}
      </section>`;
  }

  /* ---------------- 渲染：岗位卡片（XG-01/04/05/12） ---------------- */

  function majorLineHtml(r, info) {
    const m = M();
    const raw = r[8] || "";
    const hit = info.majorHit || (info.chipHit ? { hit: info.chipHit } : null);
    let hl = esc(raw);
    if (m && typeof m.highlightClause === "function" && hit) {
      try { hl = m.highlightClause(raw, hit); } catch (_) { hl = esc(raw); }
    }
    const tierNum = info.majorHit && Number.isFinite(Number(info.majorHit.tier)) ? Number(info.majorHit.tier) : null;
    const tierCls = tierNum != null && tierNum >= 0 && tierNum <= 4 ? `is-t${tierNum}` : "";
    const tag = (info.majorHit && info.majorHit.hit) ? esc(info.majorHit.label || "") : (info.chipHit ? "方向片命中" : "");
    return `<div class="xg-major-line"><span class="xg-major-lbl">专业</span><div class="xg-major-text">${hl}</div>${tag ? `<span class="xg-major-tag ${tierCls}">${tag}</span>` : ""}</div>`;
  }

  function statusBadge(r) {
    if (r[23] === "3") return `<span class="xg-badge is-cancel">已取消</span>`;
    if (r[23] === "2") return `<span class="xg-badge is-none">未达开考</span>`;
    if (r[23] === "5") return `<span class="xg-badge is-warn">成绩待核</span>`;
    if (r[23] === "4") return `<span class="xg-badge is-muted">未出最终分</span>`;
    return "";
  }

  function scaleLineHtml(r, info) {
    const meta = uScaleMeta(r);
    const lineOk = uHasValidLine(r);
    const lineTxt = lineOk ? Number(r[19]).toFixed(1) : "—";
    const finalTxt = uFormatFinal(r);
    const finalWarn = !uHasValidFinal(r) && !(r[28] & FL_LOW_FINAL);
    return `
      <div class="xg-score-block">
        <div class="xg-score-item" title="${esc(meta.lineFullText)}">
          <span class="xg-score-lbl">入面线</span>
          <b class="xg-score-val">${lineTxt}</b><span class="xg-score-unit">${meta.lineUnit}</span>
        </div>
        <div class="xg-score-item" title="${esc(meta.finalFullText)}">
          <span class="xg-score-lbl">总成绩</span>
          <b class="xg-score-val ${finalWarn ? "is-muted" : ""}">${esc(finalTxt)}</b><span class="xg-score-unit">${meta.finalUnit}</span>
        </div>
        <div class="xg-score-item">
          <span class="xg-score-lbl">缴费比</span>
          <b class="xg-score-val">${infoRatioText(r, info)}</b>
        </div>
      </div>`;
  }

  function infoRatioText(r, info) {
    if (r[23] === "3") return "—";
    if (info.zeroPaid) return "0 缴费";
    if (info.ratio == null) return "快照缺";
    return info.ratio.toFixed(1) + ":1";
  }

  function renderCard(item) {
    const { r, info } = item;
    const cs = DATA.cities[r[2]], ds = DATA.dists[r[3]];
    const tier = chanceTier(r, info);
    const fit = getScoreFit(r, getMockScaleNormalized());
    const isFav = FAVS.has(info.id);
    const inCmp = COMPARE_IDS.includes(info.id);
    const sexTxt = ["不限", "男", "女"][r[12]] || "不限";
    const expTxt = ["不限", "应届", "社会", "退役", "项目"][r[10] & 3] || "不限";
    const hukouTxt = r[13] === 1 ? "有户籍要求" : "无户籍限制";
    const diagnosis = buildDiagnosis(r, info, CITY_STATS[cs] ? CITY_STATS[cs].avgRatio : null);

    return `
      <article class="xg-card ${FILTER.viewMode === "grid" ? "is-grid" : ""}" data-xg-idx="${info.idx}" tabindex="0">
        <div class="xg-card-top">
          <div class="xg-code-badge">${esc(r[6] || "—")}</div>
          <div class="xg-card-title-wrap">
            <h3 class="xg-card-title">${esc(r[5] || "—")}</h3>
            <div class="xg-meta-org">${esc(DATA.depts[r[4]] || "—")}<span class="xg-meta-org-sub">${esc(DATA.cats[r[15]] || "")}</span></div>
          </div>
          <div class="xg-card-actions">
            <button type="button" class="xg-fav-btn ${isFav ? "active" : ""}" data-fav-idx="${info.idx}" aria-label="收藏岗位" aria-pressed="${isFav}">★</button>
            <button type="button" class="xg-cmp-btn ${inCmp ? "active" : ""}" data-cmp-idx="${info.idx}" aria-label="加入岗位对比" aria-pressed="${inCmp}">${inCmp ? "✓" : "＋"}</button>
          </div>
        </div>
        <div class="xg-card-tags">
          ${statusBadge(r)}
          <span class="xg-badge ${tier.cls}">${esc(tier.label)}</span>
          ${DATA.tiers[r[14]] ? `<span class="xg-chip is-sm">${esc(DATA.tiers[r[14]])}</span>` : ""}
          <span class="xg-chip is-sm">${esc(cs)}${ds ? " · " + esc(ds) : ""}</span>
          <span class="xg-chip is-sm">${expTxt}</span>
          <span class="xg-chip is-sm">${sexTxt}</span>
          <span class="xg-chip is-sm">${hukouTxt}</span>
        </div>
        ${majorLineHtml(r, info)}
        ${scaleLineHtml(r, info)}
        <div class="xg-card-foot">
          <div class="xg-diagnosis">${diagnosis ? esc(diagnosis) : "暂无快照，可优先核对招录条件与笔试名册。"}</div>
          <div class="xg-card-foot-right">
            ${fit ? `<span class="xg-fit ${fit.cls}">${esc(fit.label)}</span>` : ""}
            <span class="xg-card-foot-meta">招 ${r[7]} 人 · ${r[1]}</span>
          </div>
        </div>
      </article>`;
  }

  function findRowById(id) {
    if (!DATA) return null;
    for (const it of DATA._idx) if (it.id === id) return { r: DATA.rows[it.idx], info: it };
    return null;
  }

  /* ---------------- 渲染：结果区 / 工具栏 / 分页 / PK（XG-11/16/17） ---------------- */

  function quickModeHtml() {
    const opts = [["all", "全部", "bg-secondary"], ["safe", "冷门捡漏", "bg-success-soft"], ["multi", "招≥2人", "bg-warning-soft"], ["lowline", "低门槛", "bg-info-soft"], ["fav", "我的收藏", "bg-danger-soft"]];
    return opts.map(([v, lbl, cls]) => `<button type="button" class="btn ${FILTER.quickMode === v ? "btn-primary" : cls}" data-xg-quick="${v}">${lbl}</button>`).join("");
  }

  function renderResults(items) {
    const total = items.length;
    const per = PAGE_SIZE;
    const pages = Math.max(1, Math.ceil(total / per));
    const page = Math.min(FILTER.page, pages);
    const slice = items.slice((page - 1) * per, page * per);
    const cmpActive = COMPARE_IDS.length > 0;

    const toolbar = `
      <div class="xg-results-toolbar">
        <div class="xg-toolbar-left">
          <div class="xg-quick-group" role="group" aria-label="快捷筛选">${quickModeHtml()}</div>
          <select id="xgSelSort" aria-label="排序方式">
            <option value="smart" ${FILTER.sort === "smart" ? "selected" : ""}>综合推荐</option>
            <option value="ratio_asc" ${FILTER.sort === "ratio_asc" ? "selected" : ""}>竞争比从低到高</option>
            <option value="ratio_desc" ${FILTER.sort === "ratio_desc" ? "selected" : ""}>竞争比从高到低</option>
            <option value="line_asc" ${FILTER.sort === "line_asc" ? "selected" : ""}>入面线从低到高</option>
            <option value="hc_desc" ${FILTER.sort === "hc_desc" ? "selected" : ""}>招录人数从多到少</option>
            <option value="year_desc" ${FILTER.sort === "year_desc" ? "selected" : ""}>年份从新到旧</option>
          </select>
          <div class="xg-view-group" role="group" aria-label="视图切换">
            <button type="button" class="xg-view-btn ${FILTER.viewMode !== "grid" ? "active" : ""}" data-xg-view="list" aria-pressed="${FILTER.viewMode !== "grid"}">列表</button>
            <button type="button" class="xg-view-btn ${FILTER.viewMode === "grid" ? "active" : ""}" data-xg-view="grid" aria-pressed="${FILTER.viewMode === "grid"}">网格</button>
          </div>
        </div>
        <div class="xg-toolbar-right">
          <button type="button" class="btn btn-sm bg-secondary" data-xg-csv="1">导出 CSV</button>
          <button type="button" class="btn btn-sm ${cmpActive ? "btn-primary" : "bg-secondary"}" data-xg-compare-open="1" ${cmpActive ? "" : "disabled"}>岗位对比（${COMPARE_IDS.length}）</button>
        </div>
      </div>`;

    if (!slice.length) {
      return `
        <div id="xgResultsSlot">
          ${toolbar}
          <div class="xg-empty">
            <h3>当前条件下没有可报岗位</h3>
            <p>试试放宽专业、学历或去掉热门地市；也可勾选「含专业不限岗」后再看。</p>
            <button type="button" class="btn btn-primary" data-xg-reset="1">重置全部条件</button>
          </div>
        </div>`;
    }

    const cards = slice.map(renderCard).join("");
    const pager = pages > 1 ? `
      <div class="xg-pager">
        <button type="button" class="btn btn-sm bg-secondary" data-xg-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>上一页</button>
        <span>第 ${page} / ${pages} 页</span>
        <button type="button" class="btn btn-sm bg-secondary" data-xg-page="${page + 1}" ${page >= pages ? "disabled" : ""}>下一页</button>
      </div>` : "";

    return `
      <div id="xgResultsSlot">
        ${toolbar}
        <div class="xg-card-grid ${FILTER.viewMode === "grid" ? "is-grid" : ""}">${cards}</div>
        ${pager}
      </div>`;
  }

  function renderCompareFloatBar() {
    if (!COMPARE_IDS.length) return `<div id="xgCompareFloat" hidden></div>`;
    return `
      <div class="xg-compare-float" id="xgCompareFloat">
        <span>已选 ${COMPARE_IDS.length} 个岗位对比</span>
        <button type="button" class="btn btn-sm btn-primary" data-xg-compare-open="1">打开对比</button>
        <button type="button" class="btn btn-sm bg-secondary" data-xg-compare-clear="1">清空</button>
      </div>`;
  }

  function compareRowHtml(id) {
    const found = findRowById(id);
    if (!found) return "";
    const { r, info } = found;
    const tier = chanceTier(r, info);
    const meta = uScaleMeta(r);
    const lineOk = uHasValidLine(r);
    return `
      <tr>
        <td><span class="xg-code-badge">${esc(r[6] || "—")}</span></td>
        <td><b>${esc(r[5] || "—")}</b><div class="xg-meta-org-sub">${esc(DATA.depts[r[4]] || "—")}</div></td>
        <td>${esc(DATA.cities[r[2]])}${DATA.dists[r[3]] ? " · " + esc(DATA.dists[r[3]]) : ""}</td>
        <td>${esc(DATA.edu[r[9]] || "不限")}</td>
        <td class="xg-major-cell">${esc((r[8] || "").slice(0, 40))}</td>
        <td>${r[7]}</td>
        <td>${info.ratio != null ? info.ratio.toFixed(1) + ":1" : "—"}</td>
        <td>${lineOk ? Number(r[19]).toFixed(1) : "—"}<span class="xg-score-unit">${meta.lineUnit}</span></td>
        <td>${esc(uFormatFinal(r))}<span class="xg-score-unit">${meta.finalUnit}</span></td>
        <td><span class="xg-badge ${tier.cls}">${esc(tier.label)}</span></td>
        <td><button type="button" class="btn btn-sm bg-secondary" data-cmp-remove="${esc(id)}">移出</button></td>
      </tr>`;
  }

  function compareShareUrl() {
    const codes = COMPARE_IDS.map((id) => { const f = findRowById(id); return f && f.r[6]; }).filter(Boolean);
    return location.origin + location.pathname + "#xuangang?pk=" + codes.join(",");
  }

  function copyCompareLink() {
    const url = compareShareUrl();
    const done = () => notify("对比链接已复制", { type: "success" });
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(() => fallbackCopy(url, done));
    } else { fallbackCopy(url, done); }
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch (_) { notify("复制失败，请手动复制：" + text, { type: "warning" }); }
    document.body.removeChild(ta);
  }

  function openCompareModal() {
    if (!COMPARE_IDS.length) return;
    const first = findRowById(COMPARE_IDS[0]);
    const examLabel = first ? (first.r[0] === 0 ? "省考" : "事业单位") : "";
    const rows = COMPARE_IDS.map(compareRowHtml).join("");
    openModal(`
      <div class="xg-compare-modal" role="dialog" aria-label="岗位对比">
        <div class="xg-modal-head">
          <h3>岗位对比（${COMPARE_IDS.length} 个 · ${esc(examLabel)}）</h3>
          <div class="xg-modal-head-actions">
            <button type="button" class="btn btn-sm bg-secondary" data-xg-copy-link="1">复制对比链接</button>
            <button type="button" class="xg-modal-close" data-xg-modal-close="1" aria-label="关闭">×</button>
          </div>
        </div>
        <div class="xg-compare-table-wrap">
          <table class="xg-compare-table">
            <thead><tr>
              <th>代码</th><th>岗位</th><th>地区</th><th>学历</th><th>专业</th><th>招录</th><th>缴费比</th><th>入面线</th><th>总成绩</th><th>几率</th><th></th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`);
  }

  function loadCompareIds() {
    try {
      const arr = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
      return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch (_) { return []; }
  }
  function persistCompareIds() {
    try { localStorage.setItem(COMPARE_KEY, JSON.stringify(COMPARE_IDS.slice(0, 6))); } catch (_) {}
  }

  function toggleCompare(id) {
    const found = findRowById(id);
    if (!found) { notify("岗位不存在", { type: "error" }); return; }
    if (COMPARE_IDS.includes(id)) {
      COMPARE_IDS = COMPARE_IDS.filter((x) => x !== id);
      persistCompareIds();
      updateCompareUi();
      return;
    }
    if (COMPARE_IDS.length >= 6) { notify("最多同时对比 6 个岗位", { type: "warning" }); return; }
    if (COMPARE_IDS.length) {
      const first = findRowById(COMPARE_IDS[0]);
      if (first && String(first.r[0]) !== String(found.r[0])) {
        notify("对比岗位须为同一考试类型（省考 / 事业单位不可混比）", { type: "warning" });
        return;
      }
    }
    COMPARE_IDS.push(id);
    persistCompareIds();
    updateCompareUi();
    notify(`已加入对比（${COMPARE_IDS.length}/6）`, { type: "success" });
  }

  // 仅局部更新浮条与按钮态，不整表重绘
  function updateCompareUi() {
    const float = MOUNT_EL && MOUNT_EL.querySelector("#xgCompareFloat");
    const html = renderCompareFloatBar();
    if (float) float.outerHTML = html;
    else if (MOUNT_EL) MOUNT_EL.insertAdjacentHTML("beforeend", html);
    MOUNT_EL && MOUNT_EL.querySelectorAll("[data-cmp-idx]").forEach((btn) => {
      const idx = Number(btn.getAttribute("data-cmp-idx"));
      const info = DATA && DATA._idx[idx];
      if (!info) return;
      const active = COMPARE_IDS.includes(info.id);
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.textContent = active ? "✓" : "＋";
    });
    const openBtn = MOUNT_EL && MOUNT_EL.querySelector("[data-xg-compare-open]");
    if (openBtn) { openBtn.disabled = !COMPARE_IDS.length; openBtn.textContent = `岗位对比（${COMPARE_IDS.length}）`; }
  }

  /* ---------------- 弹窗基座 ---------------- */

  function openModal(html) {
    closeModal();
    let layer = document.getElementById("xgModalLayer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "xgModalLayer";
      layer.className = "modal-overlay";
      document.body.appendChild(layer);
      layer.addEventListener("click", (e) => {
        if (e.target === layer || e.target.closest("[data-xg-modal-close]")) closeModal();
      });
    }
    layer.innerHTML = `<div class="xg-modal-mask"><div class="xg-modal-panel">${html}</div></div>`;
    layer.hidden = false;
    if (window.KG_UI && typeof window.KG_UI.open === "function") { try { window.KG_UI.open(layer); } catch (_) {} }
  }
  function closeModal() {
    if (window.KG_UI && typeof window.KG_UI.close === "function") { try { window.KG_UI.close(document.getElementById("xgModalLayer")); } catch (_) {} }
    const layer = document.getElementById("xgModalLayer");
    if (layer) { layer.hidden = true; layer.innerHTML = ""; }
  }

  function refCapsulesHtml(r) {
    const u = U();
    if (!u || typeof u.buildRefCapsules !== "function") return "";
    let capsules = [];
    try { capsules = u.buildRefCapsules(DATA.rows, r, { depts: DATA.depts, cities: DATA.cities, provAvg: {} }); } catch (_) { capsules = []; }
    if (!capsules.length) return "";
    return `
      <div class="xg-detail-block">
        <h4>跨年对照（同单位往年）</h4>
        <div class="xg-capsule-row">
          ${capsules.map((c) => `
            <div class="xg-capsule">
              <span class="xg-capsule-kind">${esc(c.kindLabel)}</span>
              <b>${esc(c.year)} ${esc(c.code)}</b>
              <span>${esc(c.title)}</span>
              <span class="xg-capsule-line">入面线 ${Number(c.line).toFixed(1)}${c.netDelta != null ? ` <i class="${c.netDelta >= 0 ? "is-up" : "is-down"}">${c.netDelta >= 0 ? "+" : ""}${c.netDelta}</i>` : ""}</span>
            </div>`).join("")}
        </div>
      </div>`;
  }

  function historyTraceHtml(r) {
    const u = U();
    if (!u || typeof u.buildHistoryTrace !== "function") return "";
    let trace;
    try { trace = u.buildHistoryTrace(DATA.rows, r, {}); } catch (_) { trace = { primary: [], extra: [], sameUnitTotal: 0 }; }
    if (!trace || !trace.primary.length) return "";
    const lineOf = (x) => uHasValidLine(x) ? Number(x[19]).toFixed(1) + " 分" : "—";
    return `
      <div class="xg-detail-block">
        <h4>同单位历年追踪（${trace.sameUnitTotal} 条）</h4>
        <div class="xg-history-list">
          ${trace.primary.map((x) => `
            <div class="xg-history-item">
              <span class="xg-history-year">${x[1]}</span>
              <span class="xg-history-code">${esc(x[6] || "—")}</span>
              <span class="xg-history-title">${esc(x[5] || "—")}</span>
              <span class="xg-history-line">${lineOf(x)}</span>
            </div>`).join("")}
        </div>
        ${trace.extra.length ? `<div class="xg-history-extra">另有 ${trace.extra.length} 条同单位记录，详见年度公告。</div>` : ""}
      </div>`;
  }

  function fmtScoreCell(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(2) : esc(v == null ? "—" : String(v));
  }

  function finalScoreTableHtml(det) {
    const top = det && det[0];
    if (!top) return "";
    const segs = String(top).split("|").filter(Boolean);
    if (!segs.length) return "";
    const rows = segs.map((seg, i) => {
      const p = seg.split("/");
      return `<tr><td class="center">第 ${i + 1} 名</td><td class="center">${fmtScoreCell(p[0])}</td><td class="center">${fmtScoreCell(p[1])}</td><td class="center"><b>${fmtScoreCell(p[2])}</b></td></tr>`;
    }).join("");
    return `<div class="xg-detail-block"><h4>官方最终成绩前 ${segs.length} 名（笔试 / 面试 / 总成绩）</h4><div class="table-scroll"><table class="mk-cmp-table"><thead><tr><th>名次</th><th>笔试</th><th>面试</th><th>总成绩</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  function sourceLinkHtml(url) {
    if (!url || !/^https?:\/\//.test(url)) return "";
    let host = "";
    try { host = new URL(url).hostname; } catch (_) { return ""; }
    let label = "转载/参考链接（非官网原文） ↗";
    if (host === "ahxf.gov.cn") label = "安徽先锋网（官方） ↗";
    else if (/gov\.cn$/.test(host)) label = "政府官网 ↗";
    return `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="ed-text-link">${esc(label)}</a></p>`;
  }

  function detailFlagsBoxHtml(det) {
    if (!Array.isArray(det) || !det[13]) return "";
    const f = det[13];
    const parts = [];
    if (Array.isArray(f.below60) && f.below60.length) {
      parts.push(`<details class="xg-below60-box"><summary>查看面试未达 60 分（未计入区间）记录（${f.below60.length} 条）</summary><ul>${f.below60.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`);
    }
    if (Array.isArray(f.removedInvalid) && f.removedInvalid.length) {
      parts.push(`<details><summary>已剔除无效/错列条款（${f.removedInvalid.length} 条）</summary><ul>${f.removedInvalid.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>`);
    }
    if (f.scaleWarn) parts.push(`<div class="xg-flag-line">⚠ 成绩分制口径待核（百分制/300 分制存疑），最终总成绩区间以官方原表为准</div>`);
    if (!parts.length) return "";
    return `<div class="xg-detail-block">${parts.join("")}</div>`;
  }

  function renderDetailInner(idx, det) {
    const info = DATA._idx[idx];
    if (!info) { openModal(`<div class="xg-modal-panel">未找到岗位</div>`); return; }
    const r = DATA.rows[idx];
    const meta = uScaleMeta(r);
    const lineOk = uHasValidLine(r);
    const ds = DATA.dists[r[3]];
    const detail = Array.isArray(det) ? det : null;

    const field = (label, val) => (val == null || val === "") ? "" : `<div class="xg-detail-field"><span class="xg-detail-lbl">${label}</span><span>${esc(String(val))}</span></div>`;
    const penFormula = detail && detail[13] && detail[13].penFormula ? detail[13].penFormula : "";

    openModal(`
      <div class="xg-detail-modal" role="dialog" aria-label="岗位详情">
        <div class="xg-modal-head">
          <div>
            <div class="xg-code-badge">${esc(r[6] || "—")}</div>
            <h3>${esc(r[5] || "—")}</h3>
            <div class="xg-meta-org">${esc(DATA.depts[r[4]] || "—")} · ${esc(DATA.cities[r[2]])}${ds ? " · " + esc(ds) : ""}</div>
          </div>
          <button type="button" class="xg-modal-close" data-xg-modal-close="1" aria-label="关闭">×</button>
        </div>

        <div class="xg-detail-kpis">
          <div class="xg-detail-kpi" title="${esc(meta.lineFullText)}"><span>入面线</span><b>${lineOk ? Number(r[19]).toFixed(1) : "—"}</b><i>${meta.lineUnit}</i></div>
          <div class="xg-detail-kpi" title="${esc(meta.finalFullText)}"><span>总成绩</span><b>${esc(uFormatFinal(r))}</b><i>${meta.finalUnit}</i></div>
          <div class="xg-detail-kpi"><span>缴费比</span><b>${infoRatioText(r, info)}</b></div>
          <div class="xg-detail-kpi"><span>招录</span><b>${r[7]}</b><i>人</i></div>
        </div>

        <div class="xg-detail-block">
          <h4>报考条件</h4>
          <div class="xg-detail-grid">
            ${field("学历/学位", DATA.edu[r[9]] || "不限") + (detail && detail[8] ? ` · ${esc(detail[8])}` : "")}
            ${field("政治面貌", detail[11] || (r[11] === 1 ? "限中共党员" : "未见党员要求"))}
            ${field("性别", ["不限", "男", "女"][r[12]] || "不限")}
            ${field("户籍", r[13] === 1 ? "有户籍要求" : "无户籍限制")}
            ${field("层级", DATA.tiers[r[14]] || "")}
            ${field("类别", DATA.cats[r[15]] || "")}
            ${field("年龄", detail ? detail[7] : "")}
          </div>
          <div class="xg-major-line">${majorLineHtml(r, info)}</div>
        </div>

        ${detailFlagsBoxHtml(detail)}

        ${detail ? `
        <div class="xg-detail-block">
          <h4>资格与备注</h4>
          <div class="xg-detail-grid">
            ${field("基层经历", detail[9])}
            ${field("退役/基层", detail[10])}
            ${field("其他条件", detail[6])}
            ${field("备注", detail[1])}
            ${field("咨询电话", detail[12])}
            ${field("状态核查", detail[4])}
          </div>
          ${penFormula ? `<div class="xg-flag-line">成绩口径：${esc(meta.penUnitNote || "")}${r[25] ? ` · ${esc(r[25])}` : ""}${penFormula ? ` · ${esc(penFormula)}` : ""}</div>` : ""}
          ${sourceLinkHtml(detail[5])}
        </div>` : `<div class="xg-detail-block xg-detail-loading">详情分片加载中…</div>`}

        ${finalScoreTableHtml(detail)}
        ${refCapsulesHtml(r)}
        ${historyTraceHtml(r)}
      </div>`);
  }

  function openDetailModal(idx) {
    const info = DATA && DATA._idx[idx];
    if (!info) { notify("岗位不存在", { type: "error" }); return; }
    const token = ++detailLoadToken;
    openModal(`
      <div class="xg-detail-modal" role="dialog" aria-label="岗位详情">
        <div class="xg-modal-head"><h3>岗位详情</h3><button type="button" class="xg-modal-close" data-xg-modal-close="1" aria-label="关闭">×</button></div>
        <div class="xg-detail-loading">
          <span class="xg-spinner"></span><span>正在按需拉取岗位详情分片…</span>
        </div>
      </div>`);
    loadDetailForIdx(idx).then((det) => {
      if (token !== detailLoadToken) return;
      renderDetailInner(idx, det);
    }).catch(() => {
      if (token !== detailLoadToken) return;
      openModal(`
        <div class="xg-detail-modal" role="dialog" aria-label="岗位详情">
          <div class="xg-modal-head"><h3>详情加载失败</h3><button type="button" class="xg-modal-close" data-xg-modal-close="1" aria-label="关闭">×</button></div>
          <div class="xg-detail-loading">详情分片暂不可用，请稍后重试。
            <div style="margin-top:10px;"><button type="button" class="btn btn-sm btn-primary" data-detail-retry="${idx}">重试</button></div>
          </div>
        </div>`);
    });
  }

  /* ---------------- CSV 导出（XG-01 口径一致 / 详情按需） ---------------- */

  function csvCell(v) {
    v = String(v == null ? "" : v);
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }

  function buildDetKwText(idx) {
    const det = DETAILS && DETAILS.rows[idx];
    if (!Array.isArray(det)) return "";
    return [det[2], det[4], det[5], det[6], det[7], det[10], det[11], det[12]].filter((x) => x != null && x !== "").join(" ");
  }

  function exportCsv() {
    const rows = LAST_MATCHED || [];
    if (!rows.length) { notify("当前无岗位可导出", { type: "warning" }); return; }
    notify("正在加载详情分片用于导出 CSV…", { type: "info" });
    ensureDetailsLoaded().then(() => {
      const head = ["代码", "岗位", "单位", "地市", "区县", "类别", "层级", "招录", "缴费比", "入面线", "入面线分制", "总成绩", "总成绩分制", "几率", "专业", "学历", "经历", "性别", "户籍", "备注"];
      const lines = [head];
      rows.forEach(({ r, info }) => {
        const meta = uScaleMeta(r);
        const det = DETAILS && DETAILS.rows[info.idx] || null;
        const tier = chanceTier(r, info);
        lines.push([
          r[6] || "", r[5] || "", DATA.depts[r[4]] || "", DATA.cities[r[2]] || "", DATA.dists[r[3]] || "",
          DATA.cats[r[15]] || "", DATA.tiers[r[14]] || "", r[7] || "", info.ratio != null ? info.ratio.toFixed(1) + ":1" : "—",
          uHasValidLine(r) ? Number(r[19]).toFixed(1) : "—", meta.lineUnit,
          uFormatFinal(r), meta.finalUnit, tier.label, r[8] || "", DATA.edu[r[9]] || "",
          ["不限", "应届", "社会", "退役", "项目"][r[10] & 3] || "不限", ["不限", "男", "女"][r[12]] || "不限",
          r[13] === 1 ? "有户籍要求" : "无户籍限制",
          Array.isArray(det) ? [det[4], det[5], det[6], det[7]].filter((x) => x != null && x !== "").join("；") : "",
        ]);
      });
      const csv = "﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `安徽选岗_${FILTER.exam === "0" ? "省考" : "事业"}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(a.href);
      notify(`已导出 ${rows.length} 个岗位`, { type: "success" });
    }).catch(() => notify("详情分片加载失败，CSV 导出中止", { type: "error" }));
  }

  /* ---------------- 深链解析（XG-11：#xuangang?pk=&kw=） ---------------- */

  function parseHashQuery() {
    const h = window.location.hash || "";
    const q = h.includes("?") ? h.split("?")[1] : "";
    if (!q) return {};
    try { return Object.fromEntries(new URLSearchParams(q)); } catch (_) { return {}; }
  }

  function applyDeepLink() {
    const q = parseHashQuery();
    if (q.kw) FILTER.kw = String(q.kw).slice(0, 60);
    if (q.pk && DATA) {
      const codes = String(q.pk).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);
      codes.forEach((code) => {
        let hit = DATA._idx.find((it) => String(DATA.rows[it.idx][6]) === code);
        if (!hit && Number.isFinite(Number(code))) hit = DATA._idx[Number(code)];
        if (hit && !COMPARE_IDS.includes(hit.id)) COMPARE_IDS.push(hit.id);
      });
      persistCompareIds();
    }
  }

  /* ---------------- 事件治理（XG-15 委托 + data-idx 整数索引） ---------------- */

  function clearCondition(key) {
    switch (key) {
      case "exam": FILTER.exam = "0"; break;
      case "city": FILTER.city = ""; FILTER.dist = "all"; break;
      case "dist": FILTER.dist = "all"; break;
      case "edu": FILTER.edu = "all"; break;
      case "pol": FILTER.pol = "all"; break;
      case "partyOnly": FILTER.partyOnly = false; break;
      case "exp": FILTER.exp = "all"; break;
      case "sex": FILTER.sex = "all"; break;
      case "major": FILTER.major = ""; break;
      case "majorPreset": FILTER.majorPreset = ""; break;
      case "tier": FILTER.tier = "all"; break;
      case "cat": FILTER.cat = "all"; break;
      case "hukou": FILTER.hukou = "all"; break;
      case "batch": FILTER.batch = "all"; break;
      case "kw": FILTER.kw = ""; break;
      case "searchDetailKw": FILTER.searchDetailKw = false; break;
      case "qualRetire": FILTER.qualRetire = false; break;
      case "qualCertA": FILTER.qualCertA = false; break;
      case "condAllowOther": FILTER.condAllowOther = false; break;
      case "includeCondUnlim": FILTER.includeCondUnlim = false; break;
    }
    FILTER.page = 1;
  }

  function resetAll() {
    FILTER = { ...DEFAULT_FILTER };
    FAVS.clear();
    saveProfile();
    renderAll();
  }

  function switchExam(v) {
    FILTER.exam = v;
    FILTER.tier = "all"; FILTER.cat = "all"; FILTER.dist = "all"; FILTER.batch = "all";
    FILTER.mockUnit = v === "1" ? "sum300" : "pct100";
    FILTER.page = 1;
  }

  function buildDetKwIndex() {
    detKwText = {};
    if (!DETAILS) return;
    Object.keys(DETAILS.rows).forEach((k) => { detKwText[Number(k)] = buildDetKwText(Number(k)); });
  }

  function bindMapTooltip() {
    const wrap = MOUNT_EL && MOUNT_EL.querySelector("#xgMapCanvasWrap");
    if (!wrap) return;
    const tip = wrap.querySelector("#xgMapTooltip");
    wrap.querySelectorAll(".xg-city-g").forEach((g) => {
      const show = () => {
        const name = g.getAttribute("data-city");
        const cs = CITY_STATS[name];
        if (!tip || !cs) return;
        tip.innerHTML = `<b>${esc(name)}</b><div>${cs.jobs} 岗 · 招 ${cs.headcnt} 人</div>${cs.avgRatio != null ? `<div>均比 ${cs.avgRatio.toFixed(1)}:1</div>` : ""}${cs.avgLine != null ? `<div>均线 ${cs.avgLine.toFixed(1)}</div>` : ""}`;
        tip.hidden = false;
      };
      const hide = () => { if (tip) tip.hidden = true; };
      g.addEventListener("mouseenter", show);
      g.addEventListener("focus", show);
      g.addEventListener("mouseleave", hide);
      g.addEventListener("blur", hide);
    });
  }

  let _inputTimer = null;
  function schedulePartial() {
    if (_inputTimer) clearTimeout(_inputTimer);
    _inputTimer = setTimeout(() => refreshPartial(), 180);
  }

  function refreshPartial() {
    computeAll(true);
    const slot = MOUNT_EL && MOUNT_EL.querySelector("#xgResultsSlot");
    if (slot) slot.outerHTML = renderResults(LAST_MATCHED);
    const strip = MOUNT_EL && MOUNT_EL.querySelector(".xg-summary-strip");
    if (strip && LAST_COMPUTE) strip.outerHTML = renderSummaryStrip(LAST_COMPUTE.counts);
  }

  function renderAll() {
    computeAll();
    const { cityStats, matched, counts, yrCompare } = LAST_COMPUTE;
    MOUNT_EL.innerHTML = `
      ${renderTopControlDeck(yrCompare)}
      <div class="xg-main-grid">
        <div class="xg-map-col">${renderMapCard(cityStats)}</div>
        <div class="xg-list-col">
          ${renderActiveChips()}
          ${renderProfileCard(counts, cityStats)}
          ${renderResults(matched)}
        </div>
      </div>
      ${renderCompareFloatBar()}`;
    bindMapTooltip();
  }

  function applySelect(id, fn) {
    const el = MOUNT_EL && MOUNT_EL.querySelector("#" + id);
    if (!el) return;
    fn(el.value, el);
  }

  function bindDelegation() {
    if (!MOUNT_EL) return;

    MOUNT_EL.addEventListener("click", (e) => {
      const t = e.target.closest("[data-fav-idx],[data-cmp-idx],[data-cmp-remove],[data-xg-exam],[data-xg-year],[data-xg-metric],[data-xg-city],[data-xg-maj],[data-xg-quick],[data-xg-view],[data-xg-logic],[data-xg-page],[data-xg-csv],[data-xg-compare-open],[data-xg-compare-clear],[data-xg-copy-link],[data-xg-reset],[data-quick-major],[data-detail-retry],[data-clear-key],[data-clear-all],[data-xg-idx]");
      if (!t) return;

      // 收藏（整数索引）
      if (t.hasAttribute("data-fav-idx")) {
        e.stopPropagation();
        const idx = Number(t.getAttribute("data-fav-idx"));
        const info = DATA && DATA._idx[idx];
        if (!info) return;
        if (FAVS.has(info.id)) { FAVS.delete(info.id); persistFav(info.id, false); }
        else { FAVS.add(info.id); persistFav(info.id, true); }
        t.classList.toggle("active", FAVS.has(info.id));
        t.setAttribute("aria-pressed", FAVS.has(info.id) ? "true" : "false");
        computeAll(true);
        return;
      }
      // 加入 / 移出对比
      if (t.hasAttribute("data-cmp-idx")) {
        e.stopPropagation();
        const idx = Number(t.getAttribute("data-cmp-idx"));
        const info = DATA && DATA._idx[idx];
        if (info) toggleCompare(info.id);
        return;
      }
      if (t.hasAttribute("data-cmp-remove")) {
        e.stopPropagation();
        const id = t.getAttribute("data-cmp-remove");
        COMPARE_IDS = COMPARE_IDS.filter((x) => x !== id);
        persistCompareIds();
        openCompareModal();
        updateCompareUi();
        return;
      }

      if (t.hasAttribute("data-xg-exam")) { switchExam(t.getAttribute("data-xg-exam")); saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-xg-year")) { FILTER.year = t.getAttribute("data-xg-year"); FILTER.page = 1; saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-xg-metric")) { FILTER.mapMetric = t.getAttribute("data-xg-metric"); renderAll(); return; }
      if (t.hasAttribute("data-xg-city")) { FILTER.city = t.getAttribute("data-xg-city"); FILTER.dist = "all"; FILTER.page = 1; saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-xg-maj")) {
        const label = t.getAttribute("data-xg-maj");
        FILTER.majorPreset = FILTER.majorPreset === label ? "" : label;
        if (FILTER.majorPreset) FILTER.major = "";
        FILTER.page = 1; saveProfile(); renderAll(); return;
      }
      if (t.hasAttribute("data-xg-quick")) { FILTER.quickMode = t.getAttribute("data-xg-quick"); FILTER.page = 1; renderAll(); return; }
      if (t.hasAttribute("data-xg-view")) { FILTER.viewMode = t.getAttribute("data-xg-view"); saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-xg-logic")) { FILTER.majorLogic = t.getAttribute("data-xg-logic"); saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-xg-page")) { FILTER.page = Number(t.getAttribute("data-xg-page")); renderAll(); return; }
      if (t.hasAttribute("data-xg-csv")) { exportCsv(); return; }
      if (t.hasAttribute("data-xg-compare-open")) { openCompareModal(); return; }
      if (t.hasAttribute("data-xg-compare-clear")) { COMPARE_IDS = []; persistCompareIds(); updateCompareUi(); renderAll(); return; }
      if (t.hasAttribute("data-xg-copy-link")) { copyCompareLink(); return; }
      if (t.hasAttribute("data-xg-reset")) { resetAll(); return; }
      if (t.hasAttribute("data-quick-major")) { FILTER.major = t.getAttribute("data-quick-major"); FILTER.majorPreset = ""; saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-detail-retry")) { openDetailModal(Number(t.getAttribute("data-detail-retry"))); return; }
      if (t.hasAttribute("data-clear-key")) { clearCondition(t.getAttribute("data-clear-key")); saveProfile(); renderAll(); return; }
      if (t.hasAttribute("data-clear-all")) { resetAll(); return; }

      // 卡片点开详情
      if (t.hasAttribute("data-xg-idx")) {
        const idx = Number(t.getAttribute("data-xg-idx"));
        if (Number.isFinite(idx)) openDetailModal(idx);
      }
    });

    MOUNT_EL.addEventListener("change", (e) => {
      const el = e.target;
      const id = el.id;
      switch (id) {
        case "xgSelEdu": FILTER.edu = el.value; break;
        case "xgSelPol": FILTER.pol = el.value; break;
        case "xgSelExp": FILTER.exp = el.value; break;
        case "xgSelSex": FILTER.sex = el.value; break;
        case "xgSelMockUnit": FILTER.mockUnit = el.value; break;
        case "xgSelTier": FILTER.tier = el.value; break;
        case "xgSelCat": FILTER.cat = el.value; break;
        case "xgSelHukou": FILTER.hukou = el.value; break;
        case "xgSelBatch": FILTER.batch = el.value; break;
        case "xgSelSort": FILTER.sort = el.value; break;
        case "xgSelCity": {
          const ci = Number(el.value);
          FILTER.city = Number.isFinite(ci) && ci >= 0 ? DATA.cities[ci] : "";
          FILTER.dist = "all"; break;
        }
        case "xgSelDist": FILTER.dist = el.value; break;
        case "xgChkUnlim": FILTER.includeUnlimited = el.checked; break;
        case "xgChkPartyOnly": FILTER.partyOnly = el.checked; break;
        case "xgChkCondUnlim": FILTER.includeCondUnlim = el.checked; break;
        case "xgChkEduCompat": FILTER.eduCompat = el.checked; break;
        case "xgChkOnlyFinal": FILTER.onlyFinal = el.checked; break;
        case "xgChkIncludeCancel": FILTER.includeCanceled = el.checked; break;
        case "xgChkExclNonQuota": FILTER.excludeNonQuota = el.checked; break;
        case "xgChkQualRetire": FILTER.qualRetire = el.checked; break;
        case "xgChkQualCertA": FILTER.qualCertA = el.checked; break;
        case "xgChkCondOther": FILTER.condAllowOther = el.checked; break;
        case "xgChkDetailKw": {
          FILTER.searchDetailKw = el.checked;
          if (el.checked && !detKwText) {
            notify("正在加载详情分片用于关键词检索…", { type: "info" });
            ensureDetailsLoaded().then(buildDetKwIndex).then(() => { saveProfile(); renderAll(); }).catch(() => notify("详情分片加载失败", { type: "error" }));
            return;
          }
          break;
        }
        default: return;
      }
      FILTER.page = 1;
      saveProfile();
      renderAll();
    });

    MOUNT_EL.addEventListener("input", (e) => {
      if (composing) return;
      const el = e.target;
      if (el.id === "xgMajorInput") { FILTER.major = el.value; if (el.value.trim()) FILTER.majorPreset = ""; schedulePartial(); }
      else if (el.id === "xgKwInput") { FILTER.kw = el.value; schedulePartial(); }
      else if (el.id === "xgMockInput") { FILTER.mockScore = el.value; schedulePartial(); }
    });

    MOUNT_EL.addEventListener("compositionstart", () => { composing = true; });
    MOUNT_EL.addEventListener("compositionend", () => { composing = false; schedulePartial(); });
  }

  let _hashHandler = null;

  function mount(el, opts) {
    MOUNT_EL = el;
    FILTER = loadProfile();
    FAVS = loadFavs();
    COMPARE_IDS = loadCompareIds();
    if (opts && opts.kw) FILTER.kw = String(opts.kw);

    ensureDeps()
      .then(() => ensureDataLoaded())
      .then(() => {
        applyDeepLink();
        FILTER.page = 1;
        renderAll();
        bindDelegation();
        if (COMPARE_IDS.length) openCompareModal();
      })
      .catch((err) => {
        el.innerHTML = `<div class="xg-empty">数据加载失败：${esc(err && err.message ? err.message : String(err))}</div>`;
      });

    _hashHandler = () => {
      if (!MOUNT_EL) return;
      applyDeepLink();
      if (LAST_COMPUTE) renderAll();
    };
    window.addEventListener("hashchange", _hashHandler);
  }

  function destroy() {
    if (_hashHandler) { window.removeEventListener("hashchange", _hashHandler); _hashHandler = null; }
    closeModal();
    const layer = document.getElementById("xgModalLayer");
    if (layer) layer.remove();
    if (MOUNT_EL) MOUNT_EL.innerHTML = "";
    MOUNT_EL = null;
  }

  window.KG_XUANGANG = {
    mount,
    destroy,
    __test: {
      version: VERSION,
      getFilter: () => ({ ...FILTER }),
      getState: () => ({ hasData: !!DATA, matched: LAST_MATCHED.length, favs: FAVS.size, compare: COMPARE_IDS.length }),
      computeAll: (force) => computeAll(force !== false),
      matchesBase: (r, info) => matchesBase(r, info, true, true),
      resetFilter: () => { FILTER = { ...DEFAULT_FILTER }; },
      parseHashQuery,
    },
  };
})();
