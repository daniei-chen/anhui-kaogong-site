/*!
 * state_core.js — 状态核心纯模块（SA-04）
 *
 * UMD 双导出：浏览器 `window.KG_STATE_CORE`，Node `module.exports`。
 * 纯函数、无 DOM 依赖、不抛异常（除显式非法参数外），可被 SA-07（app.js）
 * 与跨标签页 / 云端合并流程直接消费。
 *
 * 契约基准：docs/CONTRACT_12AGENTS.md 第 2.4 节、附录 A 白名单。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else if (typeof root === "object" && root !== null) {
    root.KG_STATE_CORE = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 常量与枚举（与 app.js 现有合法值保持一致）
  // ---------------------------------------------------------------------------

  var VALID_VIEWS = ["situation", "lectures", "pitfalls", "xuangang", "plan"];
  var VALID_SUBJECTS = ["xingce", "shenlun"];
  var VALID_LENSES = ["cards", "read", "gallery", "shizheng", "gongji"];
  var VALID_MOD_IDS = ["zhengzhi", "changshi", "shuliang", "yanyu", "panduan", "ziliao"];
  var VALID_PLAN_CATS = ["ziliao", "panduan", "yanyu", "shuliang", "zhengzhi", "changshi", "shenlun", "custom"];
  var VALID_FREQS = ["每日", "仅今日", "工作日"];
  var VALID_SEVS = ["high", "mid", "low"];
  var VALID_FONT_SCALES = ["sm", "md", "lg"];
  var VALID_THEMES = ["light", "dark"];
  var VALID_TINT_MODES = ["pastel", "plain"];

  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var CONTROL_RE = /[\u0000-\u001F\u007F]/g;
  var DANGER_KEYS = ["__proto__", "constructor", "prototype"];

  var PACE_KEYS = ["zhengzhi", "changshi", "shuliang", "yanyu", "panduan", "ziliao"];
  var SL_SIT_PCT_KEYS = ["single", "analysis", "policy", "gongwen", "essay"];
  var SL_PACE_KEYS = ["read", "q1", "q2", "q3", "q4", "check"];

  /** 附录 A 白名单键 + 契约额外允许的 planDoneMeta / pitMasteryTs / kpMasteryTs */
  var STATE_KEYS = [
    "view", "subject", "modId", "chapterIdx", "lens", "sitModId", "targetAcc", "targetPreset",
    "kpIdByMod", "kpMastery", "kpFilter", "kpExpandAll", "szTopicId", "csExtraId", "szSearch",
    "szOnlyKeys", "szCloze", "szKeysExpanded", "gwTab", "gwTypeId", "pitMod", "pitFilter",
    "pitSev", "pitHighOnly", "pitSearch", "pitCompact", "pitMastery", "customPits",
    "deletedCustomPitIds", "bookmarks", "deletedBookmarks", "chapRead", "deletedChapRead",
    "xgFavs", "xgFavTs", "deletedXgFavs", "xgProfile", "xgUpdatedAt", "lastRead", "galleryFilter",
    "clearedPits", "wideMode", "focusMode", "fontScale", "theme", "tintMode", "pace", "examDate",
    "plans", "planLogs", "planSnapshots", "planResetTs", "focusLogs", "focusSessions",
    "deletedPlanIds", "pitTargetUid", "planFilter", "planBandFilter", "planDraftCat", "slTab",
    "slPaperId", "slNormSearch", "slNormCat", "slBpCat", "slBpId", "slSitPt", "slSitPreset",
    "slSitPcts", "slPace", "slSitFilter", "slPitCat", "slPitSev", "slPitFilter", "slPitSearch",
    "slPitCompact",
    // 契约额外白名单（SA-07 写入，SA-04 清洗 / 合并）
    "planDoneMeta", "pitMasteryTs", "kpMasteryTs"
  ];

  // ---------------------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------------------

  function isPlainObject(v) {
    if (v === null || typeof v !== "object") return false;
    var proto = Object.getPrototypeOf(v);
    return proto === null || proto === Object.prototype;
  }

  function isSafeKey(k) {
    return typeof k === "string" && k.length >= 1 && k.length <= 160 &&
      CONTROL_RE.test(k) === false && DANGER_KEYS.indexOf(k) === -1;
  }

  /** 字符串归一：非字符串转 ""，去控制字符，截断长度。 */
  function cleanStr(v, maxLen) {
    if (typeof v !== "string") return "";
    var s = v.replace(CONTROL_RE, "");
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
    return s;
  }

  /** 校验真实日历日期（拒绝 2026-02-30 / 2026-13-01）。空串允许。非法回退 fallback。 */
  function cleanDate(v, fallback) {
    var s = cleanStr(v, 10);
    var m = DATE_RE.exec(s);
    if (!m) return fallback;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var ts = Date.UTC(y, mo - 1, d);
    var back = new Date(ts);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
      return fallback;
    }
    return s;
  }

  function cleanTime(v, fallback) {
    var s = cleanStr(v, 5);
    return TIME_RE.test(s) ? s : fallback;
  }

  function clampNum(v, lo, hi, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, Math.round(n)));
  }

  /** UTF-8 字节 FNV-1a 32 位哈希 → 8 位 hex。 */
  function fnv1a32(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) { bytes.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
      else { bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    var h = 0x811c9dc5;
    for (var j = 0; j < bytes.length; j++) {
      h ^= bytes[j];
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  /** djb2 32 位哈希 → 8 位 hex。 */
  function djb2(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h, 33) + str.charCodeAt(i);
      h |= 0;
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  /** 双哈希拼接，保证不同中文用户名生成不同、稳定的 hex。 */
  function stableHex(str) {
    return fnv1a32(str) + djb2(str);
  }

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  // ---------------------------------------------------------------------------
  // makeUserUid
  // ---------------------------------------------------------------------------

  /**
   * 生成合法、稳定、唯一的用户 uid。
   * @param {object} user - { id?, username? }
   * @returns {string} 匹配 /^[A-Za-z0-9_-]{1,64}$/，以 `u_` 开头
   */
  function makeUserUid(user) {
    if (!isPlainObject(user)) user = {};
    var rawId = user.id === undefined ? "" : String(user.id);
    var id = cleanStr(rawId, 64);
    if (ID_RE.test(id) && id.replace(/_/g, "").length > 0) return id;
    var username = cleanStr(user.username, 64);
    var seed = username.length > 0 ? username : "__guest__";
    return "u_" + stableHex(seed);
  }

  // ---------------------------------------------------------------------------
  // defaultState
  // ---------------------------------------------------------------------------

  function deepCopy(v) {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(deepCopy);
    var out = {};
    Object.keys(v).forEach(function (k) { out[k] = deepCopy(v[k]); });
    return out;
  }

  /**
   * 默认状态深拷贝。`view` 默认 `"situation"`（考情分析首页），
   * `lens` 默认 `"read"`（合法值含 `"cards"`）。
   */
  function defaultState() {
    return deepCopy({
      view: "situation",
      subject: "xingce",
      modId: "ziliao",
      chapterIdx: 2,
      lens: "read",
      sitModId: "overview",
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
      gwTab: "types",
      gwTypeId: "jueyi",
      pitMod: "all",
      pitFilter: "all",
      pitSev: "all",
      pitHighOnly: false,
      pitSearch: "",
      pitCompact: false,
      pitMastery: {},
      customPits: [],
      deletedCustomPitIds: {},
      bookmarks: {},
      deletedBookmarks: {},
      chapRead: {},
      deletedChapRead: {},
      xgFavs: [],
      xgFavTs: {},
      deletedXgFavs: {},
      xgProfile: null,
      xgUpdatedAt: 0,
      lastRead: null,
      galleryFilter: "all",
      clearedPits: {},
      wideMode: false,
      focusMode: false,
      fontScale: "md",
      theme: "light",
      tintMode: "pastel",
      pace: { zhengzhi: 10, changshi: 8, shuliang: 15, yanyu: 25, panduan: 34, ziliao: 24 },
      examDate: "2027-03-14",
      plans: [],
      planLogs: {},
      planSnapshots: {},
      planResetTs: {},
      focusLogs: {},
      focusSessions: {},
      deletedPlanIds: {},
      pitTargetUid: "",
      planFilter: "all",
      planBandFilter: "all",
      planDraftCat: "ziliao",
      slTab: "exam",
      slPaperId: "2026-B类",
      slNormSearch: "",
      slNormCat: "all",
      slBpCat: "all",
      slBpId: "fayan_tigang",
      slSitPt: "A类",
      slSitPreset: "main",
      slSitPcts: { single: 79, analysis: 71, policy: 75, gongwen: 75, essay: 73 },
      slPace: { read: 30, q1: 18, q2: 22, q3: 25, q4: 50, check: 5 },
      slSitFilter: "all",
      slPitCat: "all",
      slPitSev: "all",
      slPitFilter: "all",
      slPitSearch: "",
      slPitCompact: false,
      planDoneMeta: {},
      pitMasteryTs: {},
      kpMasteryTs: {}
    });
  }

  // ---------------------------------------------------------------------------
  // sanitizeState 内部子清洗
  // ---------------------------------------------------------------------------

  function sanitizePlanItem(item, index) {
    if (!isPlainObject(item)) return null;
    var id = cleanStr(item.id, 64);
    if (!ID_RE.test(id)) {
      id = "p_" + stableHex(cleanStr(item.title, 120) + "#" + index);
    }
    var title = cleanStr(item.title, 120).trim();
    if (title === "") return null;

    var freq = cleanStr(item.freq, 10);
    if (freq === "单次") freq = "仅今日";
    if (VALID_FREQS.indexOf(freq) === -1) freq = "每日";

    var cat = cleanStr(item.cat, 20);
    if (VALID_PLAN_CATS.indexOf(cat) === -1) cat = "ziliao";

    var out = {
      id: id,
      title: title,
      cat: cat,
      startTime: cleanTime(item.startTime, cleanTime(item.start, "09:00")),
      endTime: cleanTime(item.endTime, cleanTime(item.end, "")),
      start: cleanTime(item.start, "09:00"),
      end: cleanTime(item.end, ""),
      freq: freq,
      taskDate: cleanDate(item.taskDate, ""),
      createdAt: num(item.createdAt)
    };
    out.updatedAt = num(item.updatedAt) || out.createdAt;
    if (typeof item.note === "string") out.note = cleanStr(item.note, 200);
    if (typeof item.band === "string") out.band = cleanStr(item.band, 20);
    return out;
  }

  function sanitizeCustomPit(item, index) {
    if (!isPlainObject(item)) return null;
    var id = cleanStr(item.id, 64);
    if (!ID_RE.test(id)) id = "cp_" + stableHex(cleanStr(item.name, 120) + "#" + index);
    var name = cleanStr(item.name || item.title, 120).trim();
    if (name === "") return null;
    var sev = cleanStr(item.sev, 10);
    if (VALID_SEVS.indexOf(sev) === -1) sev = "high";
    var out = {
      id: id,
      modId: VALID_MOD_IDS.indexOf(cleanStr(item.modId, 20)) !== -1 ? cleanStr(item.modId, 20) : "ziliao",
      name: name,
      trap: cleanStr(item.trap, 2000),
      fix: cleanStr(item.fix, 2000),
      sev: sev,
      createdAt: num(item.createdAt),
      updatedAt: num(item.updatedAt)
    };
    return out;
  }

  /** 安全字典构建：跳过危险键 / 非法键，值经 valueSanitizer 归一。 */
  function sanitizeDict(raw, valueSanitizer) {
    var out = {};
    if (!isPlainObject(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      if (!isSafeKey(k)) return;
      var v = valueSanitizer ? valueSanitizer(raw[k], k) : raw[k];
      if (v === undefined) return;
      out[k] = v;
    });
    return out;
  }

  function sanitizeMastery(v) {
    var n = Number(v);
    if (n === 0) return 0;
    if (n === 1 || n === 2) return n;
    if (v === true) return 2;
    return undefined;
  }

  function sanitizeChapRead(v) {
    if (v === true) return true;
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : undefined;
  }

  function sanitizePlanLogsVal(v) {
    if (!Array.isArray(v)) return undefined;
    var seen = {};
    var out = [];
    v.forEach(function (pid) {
      var s = cleanStr(pid, 64);
      if (s && !seen[s]) { seen[s] = 1; out.push(s); }
    });
    return out;
  }

  function sanitizeMetaVal(v) {
    if (!isPlainObject(v)) return undefined;
    var done = v.done === true;
    var ts = num(v.ts);
    return { done: done, ts: ts };
  }

  function sanitizeNestedNumbers(raw, keys, fallback) {
    var out = {};
    keys.forEach(function (k) {
      out[k] = fallback[k];
    });
    if (!isPlainObject(raw)) return out;
    keys.forEach(function (k) {
      if (isFinite(Number(raw[k]))) out[k] = clampNum(raw[k], 0, 300, fallback[k]);
    });
    return out;
  }

  /**
   * 清洗任意 state 输入，绝不抛异常、绝不修改传入 raw、绝不返回含 null
   * 元素的计划数组；未知键一律剔除（防注入 / 膨胀）。
   *
   * @param {*} raw
   * @param {object} [opts] 预留（当前未使用）
   * @returns {object} 干净 state 对象
   */
  function sanitizeState(raw, opts) {
    var base = defaultState();
    if (!isPlainObject(raw)) return base;

    var s = base;
    function pick(key) { return Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : undefined; }

    // 标量 / 枚举
    s.view = VALID_VIEWS.indexOf(cleanStr(pick("view"), 20)) !== -1 ? cleanStr(pick("view"), 20) : "situation";
    s.subject = VALID_SUBJECTS.indexOf(cleanStr(pick("subject"), 20)) !== -1 ? cleanStr(pick("subject"), 20) : "xingce";
    s.modId = VALID_MOD_IDS.indexOf(cleanStr(pick("modId"), 20)) !== -1 ? cleanStr(pick("modId"), 20) : "ziliao";
    s.chapterIdx = clampNum(pick("chapterIdx"), 0, 200, 2);
    s.lens = VALID_LENSES.indexOf(cleanStr(pick("lens"), 20)) !== -1 ? cleanStr(pick("lens"), 20) : "read";
    s.sitModId = cleanStr(pick("sitModId"), 64);
    s.targetPreset = cleanStr(pick("targetPreset"), 20);
    s.kpFilter = cleanStr(pick("kpFilter"), 20);
    s.kpExpandAll = pick("kpExpandAll") === true;
    s.szTopicId = cleanStr(pick("szTopicId"), 64);
    s.csExtraId = cleanStr(pick("csExtraId"), 64);
    s.szSearch = cleanStr(pick("szSearch"), 120);
    s.szOnlyKeys = pick("szOnlyKeys") === true;
    s.szCloze = pick("szCloze") === true;
    s.szKeysExpanded = pick("szKeysExpanded") === true;
    s.gwTab = cleanStr(pick("gwTab"), 20);
    s.gwTypeId = cleanStr(pick("gwTypeId"), 20);
    s.pitMod = cleanStr(pick("pitMod"), 20);
    s.pitFilter = cleanStr(pick("pitFilter"), 20);
    s.pitSev = cleanStr(pick("pitSev"), 20);
    s.pitHighOnly = pick("pitHighOnly") === true;
    s.pitSearch = cleanStr(pick("pitSearch"), 120);
    s.pitCompact = pick("pitCompact") === true;
    s.galleryFilter = cleanStr(pick("galleryFilter"), 20);
    s.wideMode = pick("wideMode") === true;
    s.focusMode = pick("focusMode") === true;
    s.fontScale = VALID_FONT_SCALES.indexOf(cleanStr(pick("fontScale"), 10)) !== -1 ? cleanStr(pick("fontScale"), 10) : "md";
    s.theme = VALID_THEMES.indexOf(cleanStr(pick("theme"), 10)) !== -1 ? cleanStr(pick("theme"), 10) : "light";
    s.tintMode = VALID_TINT_MODES.indexOf(cleanStr(pick("tintMode"), 10)) !== -1 ? cleanStr(pick("tintMode"), 10) : "pastel";
    s.examDate = cleanDate(pick("examDate"), "2027-03-14");
    s.pitTargetUid = cleanStr(pick("pitTargetUid"), 64);
    s.planFilter = cleanStr(pick("planFilter"), 20);
    s.planBandFilter = cleanStr(pick("planBandFilter"), 20);
    s.planDraftCat = VALID_PLAN_CATS.indexOf(cleanStr(pick("planDraftCat"), 20)) !== -1 ? cleanStr(pick("planDraftCat"), 20) : "ziliao";
    s.slTab = cleanStr(pick("slTab"), 20);
    s.slPaperId = cleanStr(pick("slPaperId"), 64);
    s.slNormSearch = cleanStr(pick("slNormSearch"), 120);
    s.slNormCat = cleanStr(pick("slNormCat"), 20);
    s.slBpCat = cleanStr(pick("slBpCat"), 20);
    s.slBpId = cleanStr(pick("slBpId"), 64);
    s.slSitPt = cleanStr(pick("slSitPt"), 20);
    s.slSitPreset = cleanStr(pick("slSitPreset"), 20);
    s.slSitFilter = cleanStr(pick("slSitFilter"), 20);
    s.slPitCat = cleanStr(pick("slPitCat"), 20);
    s.slPitSev = cleanStr(pick("slPitSev"), 20);
    s.slPitFilter = cleanStr(pick("slPitFilter"), 20);
    s.slPitSearch = cleanStr(pick("slPitSearch"), 120);
    s.slPitCompact = pick("slPitCompact") === true;
    s.xgUpdatedAt = num(pick("xgUpdatedAt"));

    // 数值嵌套
    s.targetAcc = sanitizeNestedNumbers(pick("targetAcc"), PACE_KEYS, base.targetAcc);
    s.pace = sanitizeNestedNumbers(pick("pace"), PACE_KEYS, base.pace);
    s.slSitPcts = sanitizeNestedNumbers(pick("slSitPcts"), SL_SIT_PCT_KEYS, base.slSitPcts);
    s.slPace = sanitizeNestedNumbers(pick("slPace"), SL_PACE_KEYS, base.slPace);

    // 字典
    s.kpIdByMod = sanitizeDict(pick("kpIdByMod"), function (v) { return cleanStr(v, 64); });
    s.kpMastery = sanitizeDict(pick("kpMastery"), sanitizeMastery);
    s.pitMastery = sanitizeDict(pick("pitMastery"), sanitizeMastery);
    s.clearedPits = sanitizeDict(pick("clearedPits"), function (v) { return v === true ? true : undefined; });
    s.bookmarks = sanitizeDict(pick("bookmarks"), function (v) { return isPlainObject(v) ? v : undefined; });
    s.chapRead = sanitizeDict(pick("chapRead"), sanitizeChapRead);
    s.planLogs = sanitizeDict(pick("planLogs"), sanitizePlanLogsVal);
    s.planSnapshots = sanitizeDict(pick("planSnapshots"), function (v) { return isPlainObject(v) ? v : undefined; });
    s.planResetTs = sanitizeDict(pick("planResetTs"), function (v) { return num(v); });
    s.focusLogs = sanitizeDict(pick("focusLogs"), function (v) { return clampNum(v, 0, 100000, 0); });
    s.focusSessions = sanitizeDict(pick("focusSessions"), function (v) { return isPlainObject(v) ? v : undefined; });
    s.deletedPlanIds = sanitizeDict(pick("deletedPlanIds"), function (v) { return num(v); });
    s.deletedCustomPitIds = sanitizeDict(pick("deletedCustomPitIds"), function (v) { return num(v); });
    s.deletedBookmarks = sanitizeDict(pick("deletedBookmarks"), function (v) { return num(v); });
    s.deletedChapRead = sanitizeDict(pick("deletedChapRead"), function (v) { return num(v); });
    s.deletedXgFavs = sanitizeDict(pick("deletedXgFavs"), function (v) { return num(v); });
    s.xgFavTs = sanitizeDict(pick("xgFavTs"), function (v) { return num(v); });
    s.planDoneMeta = sanitizeDict(pick("planDoneMeta"), sanitizeMetaVal);
    s.pitMasteryTs = sanitizeDict(pick("pitMasteryTs"), function (v) { return num(v); });
    s.kpMasteryTs = sanitizeDict(pick("kpMasteryTs"), function (v) { return num(v); });

    // 数组
    var plansRaw = Array.isArray(pick("plans")) ? pick("plans") : [];
    s.plans = plansRaw.map(sanitizePlanItem).filter(function (x) { return x !== null; });

    var pitsRaw = Array.isArray(pick("customPits")) ? pick("customPits") : [];
    s.customPits = pitsRaw.map(sanitizeCustomPit).filter(function (x) { return x !== null; });

    var favsRaw = Array.isArray(pick("xgFavs")) ? pick("xgFavs") : [];
    var favSeen = {};
    s.xgFavs = favsRaw.map(function (f) { return cleanStr(f, 64); }).filter(function (f) {
      if (!f || favSeen[f]) return false;
      favSeen[f] = 1; return true;
    });

    // 对象 / null
    s.xgProfile = isPlainObject(pick("xgProfile")) ? pick("xgProfile") : null;
    s.lastRead = isPlainObject(pick("lastRead")) ? pick("lastRead") : null;

    return s;
  }

  // ---------------------------------------------------------------------------
  // mergeStates 内部辅助
  // ---------------------------------------------------------------------------

  function mergeTombstones(a, b, cutoff) {
    var out = {};
    Object.keys(a).forEach(function (k) { if (isSafeKey(k)) out[k] = num(a[k]); });
    Object.keys(b).forEach(function (k) {
      if (!isSafeKey(k)) return;
      out[k] = Math.max(num(out[k]), num(b[k]));
    });
    if (cutoff > 0) {
      Object.keys(out).forEach(function (k) { if (out[k] < cutoff) delete out[k]; });
    }
    return out;
  }

  /** 合并两个纯时间戳墓碑字典。 */
  function mergeTsDict(a, b) {
    var out = {};
    Object.keys(a).forEach(function (k) { if (isSafeKey(k)) out[k] = num(a[k]); });
    Object.keys(b).forEach(function (k) {
      if (!isSafeKey(k)) return;
      out[k] = Math.max(num(out[k]), num(b[k]));
    });
    return out;
  }

  /**
   * 掌握度合并：若两侧存在 *Ts 时间戳映射，按 ts 裁决（支持改回 0 的同步）；
   * 否则非 0 优先。
   */
  function mergeMastery(mapA, mapB, tsA, tsB) {
    var out = {};
    var keys = {};
    Object.keys(mapA).forEach(function (k) { keys[k] = 1; });
    Object.keys(mapB).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (!isSafeKey(k)) return;
      var va = sanitizeMastery(mapA[k]);
      var vb = sanitizeMastery(mapB[k]);
      if (va === undefined && vb === undefined) return;
      var ta = tsA && num(tsA[k]);
      var tb = tsB && num(tsB[k]);
      if (ta || tb) {
        if (ta > tb) out[k] = va === undefined ? (vb === undefined ? 0 : vb) : va;
        else if (tb > ta) out[k] = vb === undefined ? (va === undefined ? 0 : va) : vb;
        else out[k] = vb === undefined ? va : vb;
      } else {
        var nonZero = va !== undefined && va !== 0 ? va : (vb !== undefined && vb !== 0 ? vb : undefined);
        out[k] = nonZero === undefined ? 0 : nonZero;
      }
    });
    return out;
  }

  /**
   * 计划 / 自定义坑 / 书签 / 收藏的墓碑裁决：
   * 条目最新时间戳 > 墓碑时间戳 → 视为重新添加，保留条目并清除旧墓碑；
   * 否则墓碑胜出，剔除条目。
   */
  function tombstoneWins(entryTs, tombTs) {
    if (!tombTs || tombTs <= 0) return false;
    return !(entryTs > tombTs);
  }

  function mergeBookmarks(delA, delB, bmA, bmB) {
    var del = mergeTombstones(delA, delB, 0);
    var out = {};
    var keys = {};
    Object.keys(bmA).forEach(function (k) { keys[k] = 1; });
    Object.keys(bmB).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (!isSafeKey(k)) return;
      var a = bmA[k], b = bmB[k];
      var tsA = isPlainObject(a) ? num(a.addedAt) : 0;
      var tsB = isPlainObject(b) ? num(b.addedAt) : 0;
      var pick = tsB >= tsA ? b : a;
      var pickTs = Math.max(tsA, tsB);
      if (tombstoneWins(pickTs, del[k])) return;
      if (isPlainObject(pick)) {
        out[k] = pick;
        if (pickTs > del[k]) delete del[k]; // 重新添加：清除旧墓碑
      }
    });
    return { bookmarks: out, deletedBookmarks: del };
  }

  function mergeChapRead(delA, delB, crA, crB) {
    var del = mergeTombstones(delA, delB, 0);
    var out = {};
    var keys = {};
    Object.keys(crA).forEach(function (k) { keys[k] = 1; });
    Object.keys(crB).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (!isSafeKey(k)) return;
      var va = crA[k] === true ? 1 : num(crA[k]);
      var vb = crB[k] === true ? 1 : num(crB[k]);
      var best = Math.max(va, vb);
      if (best <= 0) return;
      if (tombstoneWins(best, del[k])) return;
      out[k] = best === 1 ? true : best;
      if (best > del[k]) delete del[k];
    });
    return { chapRead: out, deletedChapRead: del };
  }

  function mergeXgFavs(delA, delB, favA, favTsA, favB, favTsB) {
    var del = mergeTombstones(delA, delB, 0);
    var favTs = {};
    var favs = [];
    var keys = {};
    favA.forEach(function (id) { keys[id] = 1; });
    favB.forEach(function (id) { keys[id] = 1; });
    Object.keys(keys).forEach(function (k) {
      if (!isSafeKey(k)) return;
      var ta = num(favTsA[k]) || (favA.indexOf(k) !== -1 ? 1 : 0);
      var tb = num(favTsB[k]) || (favB.indexOf(k) !== -1 ? 1 : 0);
      var best = Math.max(ta, tb);
      if (best <= 0) return;
      if (tombstoneWins(best, del[k])) return;
      favs.push(k);
      favTs[k] = best;
      if (best > del[k]) delete del[k];
    });
    return { xgFavs: favs, xgFavTs: favTs, deletedXgFavs: del };
  }

  function mergeCustomPits(delA, delB, pitsA, pitsB) {
    var del = mergeTombstones(delA, delB, 0);
    var byId = {};
    pitsA.forEach(function (p) { if (p && p.id) byId[p.id] = p; });
    pitsB.forEach(function (p) {
      if (!p || !p.id) return;
      var prev = byId[p.id];
      var tsP = num(p.updatedAt) || num(p.createdAt);
      var tsPrev = prev ? num(prev.updatedAt) || num(prev.createdAt) : 0;
      if (!prev || tsP >= tsPrev) byId[p.id] = p;
    });
    var out = [];
    Object.keys(byId).forEach(function (id) {
      var p = byId[id];
      var entryTs = num(p.updatedAt) || num(p.createdAt);
      if (tombstoneWins(entryTs, del[id])) return;
      out.push(p);
      if (entryTs > del[id]) delete del[id];
    });
    return { customPits: out, deletedCustomPitIds: del };
  }

  function mergePlans(delA, delB, plansA, plansB) {
    var del = mergeTombstones(delA, delB, 0);
    var byId = {};
    plansA.forEach(function (p) { if (p && p.id) byId[p.id] = p; });
    plansB.forEach(function (p) {
      if (!p || !p.id) return;
      var prev = byId[p.id];
      var tsP = num(p.updatedAt) || num(p.createdAt);
      var tsPrev = prev ? num(prev.updatedAt) || num(prev.createdAt) : 0;
      if (!prev || tsP >= tsPrev) byId[p.id] = p;
    });
    var out = [];
    Object.keys(byId).forEach(function (id) {
      var p = byId[id];
      var entryTs = num(p.updatedAt) || num(p.createdAt);
      var tombTs = num(del[id]);
      // 契约规则：plan.updatedAt > tombstoneTs → 保留计划并清除旧墓碑；否则墓碑胜出。
      if (entryTs > tombTs) {
        out.push(p);
        delete del[id];
      } else if (tombTs <= 0) {
        out.push(p);
      }
    });
    return { plans: out, deletedPlanIds: del };
  }

  /**
   * planLogs + planResetTs + planDoneMeta 打卡合并。
   * 有 planDoneMeta 时以最大 ts 的显式操作为准；无 meta 的旧数据按重置时间戳裁决，
   * 修复旧侧 planResetTs 更小时仍被 union 回滚导致取消打卡复活的 Bug。
   */
  function mergePlanCheckins(a, b) {
    var resetA = a.planResetTs || {};
    var resetB = b.planResetTs || {};
    var metaA = a.planDoneMeta || {};
    var metaB = b.planDoneMeta || {};
    var logsA = a.planLogs || {};
    var logsB = b.planLogs || {};

    var resetOut = mergeTsDict(resetA, resetB);
    var metaOut = {};
    Object.keys(metaA).forEach(function (k) { if (isSafeKey(k) && metaA[k]) metaOut[k] = metaA[k]; });
    Object.keys(metaB).forEach(function (k) {
      if (!isSafeKey(k) || !metaB[k]) return;
      var prev = metaOut[k];
      if (!prev || num(metaB[k].ts) >= num(prev.ts)) metaOut[k] = metaB[k];
    });

    // 收集所有出现过的 dateKey
    var dateKeys = {};
    Object.keys(resetA).forEach(function (k) { dateKeys[k] = 1; });
    Object.keys(resetB).forEach(function (k) { dateKeys[k] = 1; });
    Object.keys(logsA).forEach(function (k) { dateKeys[k] = 1; });
    Object.keys(logsB).forEach(function (k) { dateKeys[k] = 1; });
    Object.keys(metaOut).forEach(function (k) {
      var i = k.indexOf("::");
      if (i > 0) dateKeys[k.slice(0, i)] = 1;
    });

    var logsOut = {};
    Object.keys(dateKeys).forEach(function (dk) {
      if (!isSafeKey(dk)) return;
      var dR = num(resetA[dk]);
      var mR = num(resetB[dk]);
      var aPids = Array.isArray(logsA[dk]) ? logsA[dk] : [];
      var bPids = Array.isArray(logsB[dk]) ? logsB[dk] : [];
      var pids = {};
      aPids.forEach(function (p) { pids[p] = 1; });
      bPids.forEach(function (p) { pids[p] = 1; });
      Object.keys(metaOut).forEach(function (k) {
        var prefix = dk + "::";
        if (k.indexOf(prefix) === 0) pids[k.slice(prefix.length)] = 1;
      });

      var doneList = [];
      Object.keys(pids).forEach(function (pid) {
        var metaKey = dk + "::" + pid;
        var ma = metaA[metaKey];
        var mb = metaB[metaKey];
        var finalDone;
        if (ma || mb) {
          var pick;
          var ta = ma ? num(ma.ts) : -1;
          var tb = mb ? num(mb.ts) : -1;
          if (ta > tb) pick = ma;
          else if (tb > ta) pick = mb;
          else pick = mb || ma; // ts 相等取 incoming（B）
          finalDone = pick.done === true;
        } else {
          var inA = aPids.indexOf(pid) !== -1;
          var inB = bPids.indexOf(pid) !== -1;
          if (dR > mR) finalDone = inA;       // A 侧重置更新 → 只看 A
          else if (mR > dR) finalDone = inB;  // B 侧重置更新 → 只看 B
          else finalDone = inA || inB;         // 相等 → 并集
        }
        if (finalDone) doneList.push(pid);
      });
      logsOut[dk] = doneList;
    });

    return { planLogs: logsOut, planResetTs: resetOut, planDoneMeta: metaOut };
  }

  function mergeFocusSessions(sessA, sessB, logsA, logsB) {
    var out = {};
    Object.keys(sessA).forEach(function (k) { if (isPlainObject(sessA[k])) out[k] = sessA[k]; });
    Object.keys(sessB).forEach(function (k) {
      if (!isPlainObject(sessB[k])) return;
      var prev = out[k];
      if (!prev || num(sessB[k].mins) >= num(prev.mins)) out[k] = sessB[k];
    });
    var logs = {};
    Object.keys(logsA).forEach(function (k) { if (isSafeKey(k)) logs[k] = num(logsA[k]); });
    Object.keys(logsB).forEach(function (k) {
      if (!isSafeKey(k)) return;
      logs[k] = Math.max(num(logs[k]), num(logsB[k]));
    });
    var sums = {};
    Object.keys(out).forEach(function (k) {
      var s = out[k];
      if (s && s.dateKey && num(s.mins) > 0) sums[s.dateKey] = (sums[s.dateKey] || 0) + num(s.mins);
    });
    Object.keys(sums).forEach(function (dk) {
      logs[dk] = Math.max(num(logs[dk]), sums[dk]);
    });
    return { focusSessions: out, focusLogs: logs };
  }

  function mergeSnapshots(a, b) {
    var out = {};
    Object.keys(a).forEach(function (k) { if (isSafeKey(k) && isPlainObject(a[k])) out[k] = a[k]; });
    Object.keys(b).forEach(function (k) {
      if (!isSafeKey(k) || !isPlainObject(b[k])) return;
      var prev = out[k];
      if (!prev || num(b[k].done) >= num(prev.done)) out[k] = b[k];
    });
    return out;
  }

  // 偏好类标量：按 opts.prefer 取一侧（默认 'b'）
  var PREFER_SCALAR_KEYS = [
    "view", "subject", "modId", "chapterIdx", "lens", "sitModId", "targetPreset", "kpFilter",
    "kpExpandAll", "szTopicId", "csExtraId", "szSearch", "szOnlyKeys", "szCloze", "szKeysExpanded",
    "gwTab", "gwTypeId", "pitMod", "pitFilter", "pitSev", "pitHighOnly", "pitSearch", "pitCompact",
    "galleryFilter", "wideMode", "focusMode", "fontScale", "theme", "tintMode", "examDate",
    "pitTargetUid", "planFilter", "planBandFilter", "planDraftCat", "slTab", "slPaperId",
    "slNormSearch", "slNormCat", "slBpCat", "slBpId", "slSitPt", "slSitPreset", "slSitFilter",
    "slPitCat", "slPitSev", "slPitFilter", "slPitSearch", "slPitCompact"
  ];
  var PREFER_NESTED_KEYS = ["targetAcc", "pace", "slSitPcts", "slPace"];

  /**
   * 对称双向解冲突合并。绝不把 incoming 的非时间戳偏好无条件覆盖 base；
   * 标量偏好按 opts.prefer（'a' | 'b'，默认 'b'）取一侧，数据集合按并集 /
   * 时间戳 / 墓碑规则合并。返回全新对象，不修改入参；输出再过 sanitizeState。
   *
   * @param {object} base
   * @param {object} incoming
   * @param {object} [opts] { prefer: 'a'|'b', now: number }
   * @returns {object}
   */
  function mergeStates(base, incoming, opts) {
    opts = opts || {};
    var prefer = opts.prefer === "a" ? "a" : "b";
    var now = typeof opts.now === "number" && isFinite(opts.now) ? opts.now : Date.now();
    var cutoff = now - 30 * 86400000;

    var A = sanitizeState(base);
    var B = sanitizeState(incoming);

    var out = defaultState();

    // 偏好标量
    PREFER_SCALAR_KEYS.forEach(function (k) {
      out[k] = prefer === "a" ? A[k] : B[k];
    });
    PREFER_NESTED_KEYS.forEach(function (k) {
      out[k] = prefer === "a" ? A[k] : B[k];
    });

    // 纯字典 / 集合
    out.kpIdByMod = mergeTsDict(A.kpIdByMod, B.kpIdByMod);
    out.kpMastery = mergeMastery(A.kpMastery, B.kpMastery, A.kpMasteryTs, B.kpMasteryTs);
    out.pitMastery = mergeMastery(A.pitMastery, B.pitMastery, A.pitMasteryTs, B.pitMasteryTs);
    out.clearedPits = mergeTsDict(A.clearedPits, B.clearedPits);
    out.kpMasteryTs = mergeTsDict(A.kpMasteryTs, B.kpMasteryTs);
    out.pitMasteryTs = mergeTsDict(A.pitMasteryTs, B.pitMasteryTs);

    var bm = mergeBookmarks(A.deletedBookmarks, B.deletedBookmarks, A.bookmarks, B.bookmarks);
    out.bookmarks = bm.bookmarks; out.deletedBookmarks = bm.deletedBookmarks;

    var cr = mergeChapRead(A.deletedChapRead, B.deletedChapRead, A.chapRead, B.chapRead);
    out.chapRead = cr.chapRead; out.deletedChapRead = cr.deletedChapRead;

    var xg = mergeXgFavs(A.deletedXgFavs, B.deletedXgFavs, A.xgFavs, A.xgFavTs, B.xgFavs, B.xgFavTs);
    out.xgFavs = xg.xgFavs; out.xgFavTs = xg.xgFavTs; out.deletedXgFavs = xg.deletedXgFavs;

    var cp = mergeCustomPits(A.deletedCustomPitIds, B.deletedCustomPitIds, A.customPits, B.customPits);
    out.customPits = cp.customPits; out.deletedCustomPitIds = cp.deletedCustomPitIds;

    var pl = mergePlans(A.deletedPlanIds, B.deletedPlanIds, A.plans, B.plans);
    out.plans = pl.plans; out.deletedPlanIds = pl.deletedPlanIds;

    var chk = mergePlanCheckins(A, B);
    out.planLogs = chk.planLogs; out.planResetTs = chk.planResetTs; out.planDoneMeta = chk.planDoneMeta;

    var fs = mergeFocusSessions(A.focusSessions, B.focusSessions, A.focusLogs, B.focusLogs);
    out.focusSessions = fs.focusSessions; out.focusLogs = fs.focusLogs;

    out.planSnapshots = mergeSnapshots(A.planSnapshots, B.planSnapshots);

    // 30 天墓碑 cutoff（plans/pits/bookmarks/chapRead/xgFavs 的墓碑均在此裁剪）
    [out.deletedPlanIds, out.deletedCustomPitIds, out.deletedBookmarks, out.deletedChapRead, out.deletedXgFavs].forEach(function (dict) {
      Object.keys(dict).forEach(function (k) { if (num(dict[k]) < cutoff) delete dict[k]; });
    });

    // 偏好侧对象字段
    out.xgProfile = prefer === "a" ? A.xgProfile : B.xgProfile;
    out.lastRead = prefer === "a" ? A.lastRead : B.lastRead;
    out.xgUpdatedAt = Math.max(A.xgUpdatedAt, B.xgUpdatedAt);

    // 输出再过一遍轻量清洗，保证可安全 JSON.stringify
    return sanitizeState(out);
  }

  // ---------------------------------------------------------------------------
  // 导出
  // ---------------------------------------------------------------------------

  return {
    makeUserUid: makeUserUid,
    defaultState: defaultState,
    sanitizeState: sanitizeState,
    mergeStates: mergeStates,
    // 内部常量供测试 / 文档引用
    VALID_VIEWS: VALID_VIEWS,
    VALID_LENSES: VALID_LENSES
  };
});
