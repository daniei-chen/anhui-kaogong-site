/* Anhui Kaogong V25.0 — 安徽选岗决策台（第四版招录库 + 全量审计修复） */
(function () {
  "use strict";

  const PROFILE_KEY = "kg_xg_profile_v4";
  const FAV_KEY = "kg_xg_favs_v1";
  const PAGE_SIZE = 18;
  const DATA_VER = "25.2";

  const MAJOR_CHIPS = [
    { label: "计算机", keys: ["计算机", "软件", "网络", "信息安全", "大数据", "人工智能", "物联网", "电子信息", "通信"] },
    { label: "法学", keys: ["法学", "法律", "纪检监察", "知识产权", "监狱", "公安", "侦查", "治安"] },
    { label: "财会审计", keys: ["会计", "财务", "审计", "税务", "财政"] },
    { label: "中文新闻", keys: ["汉语言", "中文", "中国语言", "秘书", "新闻", "传播", "编辑", "出版", "广播电视"] },
    { label: "经济金融", keys: ["经济", "金融", "国际经济", "贸易", "保险", "统计"] },
    { label: "管理行政", keys: ["管理", "行政", "人力资源", "公共事业", "工商", "旅游管理", "物流", "市场营销"] },
    { label: "机械电子", keys: ["机械", "自动化", "电气", "车辆", "材料", "仪器", "光电", "能源动力"] },
    { label: "土建水利", keys: ["土木", "建筑", "城乡规划", "水利", "交通", "工程造价", "给排水", "测绘", "道路"] },
    { label: "医学药学", keys: ["医学", "临床", "护理", "药学", "中药", "预防", "检验", "影像", "口腔", "康复"] },
    { label: "教育体育", keys: ["教育", "师范", "学前", "心理", "体育", "英语", "数学", "物理", "化学", "历史", "地理"] },
    { label: "农林食品", keys: ["农学", "植保", "园艺", "畜牧", "兽医", "林学", "食品", "生态", "环境", "水产"] },
    { label: "不限专业", keys: ["__UNLIMITED__"] },
  ];

  const MAP_PALETTES = {
    ease: { label: "上岸友好度", stops: ["#059669", "#34D399", "#FDE68A", "#FB923C", "#E11D48"], lowTxt: "友好", highTxt: "偏卷" },
    ratio: { label: "竞争热度", stops: ["#ECFDF5", "#BBF7D0", "#FED7AA", "#FB923C", "#DC2626"], lowTxt: "较低", highTxt: "激烈" },
    avgLine: { label: "进面门槛", stops: ["#F5F3FF", "#DDD6FE", "#A78BFA", "#7C3AED", "#5B21B6"], lowTxt: "较低", highTxt: "较高" },
    jobs: { label: "岗位规模", stops: ["#EFF6FF", "#BFDBFE", "#60A5FA", "#2563EB", "#1E40AF"], lowTxt: "较少", highTxt: "最多" },
  };

  // flags bitmask in xg_core.json v25.0-v4
  const FL_NON_QUOTA = 1;
  const FL_SNAP_AP = 2;
  const FL_SNAP_LINE = 4;
  const FL_CONV_ONLY = 8;
  const FL_LOW_FINAL = 16;
  const FL_SCALE_WARN = 32;
  const FL_ADJ_PLAN = 64;
  const FL_STAGE_EV = 128;

  // ef bitmask in xg_core.json v25.0-v4
  const EF_OPEN_FRESH = 1;
  const EF_LIMIT_FRESH = 2;
  const EF_HAS_EXP = 4;
  const EF_RETIRE_BASE = 8;
  const EF_PURE_UNLIM = 16;
  const EF_COND_UNLIM = 32;
  const EF_CHECK_NOTE = 64;

  const DEFAULT_FILTER = {
    exam: "0",        // "0" 安徽省考 | "1" 事业单位联考
    year: "2026",     // "2026" | "2025" | "2024" | "all"
    city: "",
    dist: "",
    major: "",
    majorPreset: "",
    includeUnlimited: true,
    includeCondUnlim: false,
    edu: "all",
    eduCompat: true,
    pol: "all",       // "all" | "nonparty" | "party_ok"
    partyOnly: false, // separate toggle: 只看限党员岗
    exp: "all",       // "all" | "unlimited" | "fresh_union" | "fresh" | "has_exp" | "retire"
    sex: "all",
    mockScore: "",
    mockUnit: "pct100", // "pct100" | "sum200" | "sum300"
    tier: "all",
    cat: "all",
    batch: "all",
    hukou: "all",
    kw: "",
    onlyFinal: false,
    includeCanceled: false,
    excludeNonQuota: false,
    quickMode: "all", // all | safe | multi | lowline | fav
    viewMode: "card", // card | table
    sort: "smart",    // smart | ratio_asc | line_asc | hc_desc | year_desc | ratio_desc
    mapMetric: "ease",
    page: 1,
    advOpen: false,
  };

  let DATA = null;
  let DETAILS = null;
  let LOAD_PROMISE = null;
  let DET_PROMISE = null;
  let FILTER = loadProfile();
  let FAVS = loadFavs();
  let COMPARE_IDS = [];
  let LAST_COMPUTE = null;
  let LAST_CACHE_KEY = "";
  let LAST_MATCHED = [];
  let CITY_STATS = {};
  let PROV_AVG_RATIO = 0;
  let PROV_AVG_LINE = 0;
  let DEPT_HISTORY = {};
  let MOUNT_EL = null;
  let LAST_TRIGGER_EL = null;

  function notify(msg) {
    if (window.KG && typeof window.KG.toast === "function") window.KG.toast(msg);
  }

  function loadProfile() {
    try {
      const cloud = window.KG && window.KG.getXgState ? window.KG.getXgState() : null;
      const saved = (cloud && cloud.profile) || JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      if (saved && typeof saved === "object") {
        const merged = { ...DEFAULT_FILTER, ...saved, page: 1 };
        if (merged.exam !== "0" && merged.exam !== "1") merged.exam = "0";
        if (!["2026", "2025", "2024", "all"].includes(merged.year)) merged.year = "2026";
        if (merged.exam === "1") merged.mockUnit = "sum300";
        else if (merged.mockUnit !== "pct100" && merged.mockUnit !== "sum200") merged.mockUnit = "pct100";
        // Legacy "party" value meant party-only; convert cleanly to party_ok unless flagged
        if (merged.pol === "party") merged.pol = "party_ok";
        return merged;
      }
    } catch (_) {}
    return { ...DEFAULT_FILTER };
  }

  function saveProfile() {
    try {
      const keep = {
        exam: FILTER.exam, year: FILTER.year, city: FILTER.city, dist: FILTER.dist,
        major: FILTER.major, majorPreset: FILTER.majorPreset,
        includeUnlimited: FILTER.includeUnlimited, includeCondUnlim: FILTER.includeCondUnlim,
        edu: FILTER.edu, eduCompat: FILTER.eduCompat, pol: FILTER.pol, partyOnly: FILTER.partyOnly,
        exp: FILTER.exp, sex: FILTER.sex, mockScore: FILTER.mockScore, mockUnit: FILTER.mockUnit,
        tier: FILTER.tier, cat: FILTER.cat, batch: FILTER.batch, hukou: FILTER.hukou,
        kw: FILTER.kw, onlyFinal: FILTER.onlyFinal, includeCanceled: FILTER.includeCanceled,
        excludeNonQuota: FILTER.excludeNonQuota, quickMode: FILTER.quickMode,
        viewMode: FILTER.viewMode, sort: FILTER.sort, mapMetric: FILTER.mapMetric,
      };
      localStorage.setItem(PROFILE_KEY, JSON.stringify(keep));
      if (window.KG && window.KG.saveXgState) window.KG.saveXgState(Array.from(FAVS), keep);
    } catch (_) {}
  }

  function loadFavs() {
    try {
      const cloud = window.KG && window.KG.getXgState ? window.KG.getXgState() : null;
      const delMap = (cloud && cloud.deletedFavs) || {};
      const arr = (cloud && Array.isArray(cloud.favs) && (cloud.favs.length || cloud.hasCloud))
        ? cloud.favs
        : JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      return new Set((Array.isArray(arr) ? arr : []).filter((id) => id && !delMap[id]));
    } catch (_) {
      return new Set();
    }
  }

  function saveFavs(changedId, isAdd) {
    try {
      const arr = Array.from(FAVS);
      localStorage.setItem(FAV_KEY, JSON.stringify(arr));
      if (window.KG && window.KG.saveXgState) {
        const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
        window.KG.saveXgState(arr, saved || null, changedId, isAdd);
      }
    } catch (_) {}
  }

  function rowId(r) {
    return `${r[0]}_${r[1]}_${r[2]}_${r[4]}_${r[24] || ""}_${r[6] || r[5]}`;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Audit #02: explicit unit selector — NEVER auto-switch scale at 100.5!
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

  function ensureDataLoaded() {
    if (DATA) return Promise.resolve(DATA);
    if (LOAD_PROMISE) return LOAD_PROMISE;
    LOAD_PROMISE = fetch(`./assets/xg_core.json?v=${DATA_VER}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        DATA = json;
        const { depts, dists, cats } = DATA;
        DEPT_HISTORY = {};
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
            idx,
            id: rowId(r),
            majLo: (r[8] || "").toLowerCase(),
            pureUnlim,
            condUnlim,
            isThreeUnlim,
            ratio,
            zeroPaid: r[18] === 0,
            kwLo: `${depts[r[4]] || ""} ${r[5] || ""} ${r[6] || ""} ${r[8] || ""} ${dists[r[3]] || ""} ${cats[r[15]] || ""} ${r[16] || ""}`.toLowerCase(),
          };
        });
        return DATA;
      })
      .catch((err) => {
        LOAD_PROMISE = null;
        throw err;
      });
    return LOAD_PROMISE;
  }

  function ensureDetailsLoaded() {
    if (DETAILS) return Promise.resolve(DETAILS);
    if (DET_PROMISE) return DET_PROMISE;
    DET_PROMISE = fetch(`./assets/xg_details.json?v=${DATA_VER}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => { DETAILS = json; return DETAILS; })
      .catch(() => { DET_PROMISE = null; return null; });
    return DET_PROMISE;
  }

  function getChanceTier(r, info) {
    if (r[23] === "3") return { code: "cancel", label: "取消开考", cls: "is-muted", rank: 9 };
    if (r[23] === "4" && info.ratio == null) return { code: "unknown", label: (r[28] & FL_CONV_ONLY) ? "原件待核" : "暂缺成绩", cls: "is-muted", rank: 8 };
    if (info.zeroPaid || info.ratio == null) return { code: "unknown", label: info.zeroPaid ? "缴费0/异常" : "无报名快照", cls: "is-muted", rank: 8 };
    const ratio = info.ratio;
    if (ratio < 1) return { code: "unknown", label: "异常(<1:1)", cls: "is-muted", rank: 7 };
    if (ratio <= 15) return { code: "safe", label: "冷门稳妥", cls: "is-safe", rank: 1 };
    if (ratio <= 30) return { code: "mid", label: "适中推荐", cls: "is-mid", rank: 2 };
    if (ratio <= 60) return { code: "warm", label: "竞争偏热", cls: "is-warm", rank: 3 };
    return { code: "hot", label: "百里挑一", cls: "is-hot", rank: 4 };
  }

  function isLineComparable(r) {
    return r[23] !== "3" && r[19] != null && r[19] > 30 && !(r[28] & FL_SCALE_WARN);
  }

  function formatPenHiLoRange(s) {
    if (!s) return "";
    const parts = String(s).split("/").map((x) => parseFloat(x)).filter(Number.isFinite);
    if (parts.length === 2) return `${Math.min(parts[0], parts[1]).toFixed(1)}–${Math.max(parts[0], parts[1]).toFixed(1)}`;
    return esc(s);
  }

  function getScoreFit(r, mockObj) {
    if (!mockObj || mockObj.invalid || !isLineComparable(r)) return null;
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
    if (r[23] === "3") {
      parts.push("官方核实该岗取消开考，仅供历史参考");
    } else if (fl & FL_CONV_ONLY) {
      parts.push("仅有转换件/转载线索，未计入正式排名");
    } else if (r[23] === "2") {
      parts.push("已核无进面/放弃，暂无最终分");
    } else if (r[23] === "4") {
      parts.push("暂未收录可排名最终分，可重点看笔试名册");
    } else {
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

  function matchesBase(r, info, skipCity, skipYear) {
    if (String(r[0]) !== FILTER.exam) return false;
    if (!FILTER.includeCanceled && r[23] === "3") return false;
    if (FILTER.excludeNonQuota && (r[28] & FL_NON_QUOTA)) return false;
    if (!skipYear && FILTER.year !== "all" && String(r[1]) !== FILTER.year) return false;
    if (!skipCity && FILTER.city && DATA.cities[r[2]] !== FILTER.city) return false;
    if (!skipCity && FILTER.dist && DATA.dists[r[3]] !== FILTER.dist) return false;

    const unlimOk = (info.pureUnlim || (FILTER.includeCondUnlim && info.condUnlim));
    if (FILTER.majorPreset === "不限专业") {
      if (!unlimOk) return false;
    } else if (FILTER.majorPreset) {
      const chip = MAJOR_CHIPS.find((c) => c.label === FILTER.majorPreset);
      if (chip) {
        const hit = chip.keys.some((k) => info.majLo.includes(k.toLowerCase()));
        if (!hit && !(FILTER.includeUnlimited && unlimOk)) return false;
      }
    } else if (FILTER.major.trim()) {
      const toks = FILTER.major.trim().toLowerCase().split(/[\s,，、/]+/).filter(Boolean);
      const hit = toks.some((t) => info.majLo.includes(t));
      if (!hit && !(FILTER.includeUnlimited && unlimOk)) return false;
    }

    // Strict V4 education matching: 7 (待核) never leaks into 高中!
    if (FILTER.edu !== "all") {
      const uEdu = Number(FILTER.edu); // 0=高中, 1=专科, 3=本科, 5=研究生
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

    // Audit #13: Split personal identity (pol) vs filter toggle (partyOnly)!
    if (FILTER.pol === "nonparty" && r[11] === 1) return false;
    if (FILTER.partyOnly && r[11] !== 1) return false;

    // Round-2 #6: Strict experience & fresh-grad matching
    const ef = r[10] || 0;
    if (FILTER.exp === "unlimited") {
      if (!(ef & EF_OPEN_FRESH) || (ef & EF_HAS_EXP) || (ef & EF_RETIRE_BASE)) return false;
    } else if (FILTER.exp === "fresh_union") {
      // 我是应届生：既可报应届专属岗，也可报无限制岗（排除要求工作经历/退役的岗位）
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
    if (FILTER.cat !== "all" && DATA.cats[r[15]] !== FILTER.cat) return false;
    if (FILTER.exam === "1" && FILTER.batch !== "all" && (r[24] || "上半年") !== FILTER.batch) return false;
    if (FILTER.hukou === "unlim" && r[13] === 1) return false;
    if (FILTER.hukou === "limited" && r[13] !== 1) return false;
    if (FILTER.onlyFinal && r[21] == null) return false;

    const kw = FILTER.kw.trim().toLowerCase();
    if (kw && !info.kwLo.includes(kw)) return false;
    return true;
  }

  function makeComputeKey() {
    return JSON.stringify({
      e: FILTER.exam, y: FILTER.year, c: FILTER.city, d: FILTER.dist,
      m: FILTER.major, mp: FILTER.majorPreset, iu: FILTER.includeUnlimited, icu: FILTER.includeCondUnlim,
      ed: FILTER.edu, ec: FILTER.eduCompat, p: FILTER.pol, po: FILTER.partyOnly,
      ex: FILTER.exp, sx: FILTER.sex, ms: FILTER.mockScore, mu: FILTER.mockUnit,
      ti: FILTER.tier, ct: FILTER.cat, ba: FILTER.batch, hk: FILTER.hukou,
      kw: FILTER.kw, of: FILTER.onlyFinal, ic: FILTER.includeCanceled, enq: FILTER.excludeNonQuota,
      qm: FILTER.quickMode, so: FILTER.sort, fc: FAVS.size,
      fKey: FILTER.quickMode === "fav" ? Array.from(FAVS).sort().join(",") : "",
    });
  }

  function computeAll(force) {
    const ck = makeComputeKey();
    if (!force && LAST_COMPUTE && ck === LAST_CACHE_KEY) return LAST_COMPUTE;

    const rows = DATA.rows;
    const idx = DATA._idx;
    const lowThresh = FILTER.exam === "0" ? 64 : 192;
    const cityStats = {};
    DATA.cities.forEach((c) => {
      cityStats[c] = { jobs: 0, headcnt: 0, rHc: 0, rSum: 0, lSum: 0, lCnt: 0, minLine: null, y24: 0, y25: 0, y26: 0, safeCnt: 0, pickTop: [] };
    });

    const baseMatched = [];
    const yrCompare = {
      2026: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0 },
      2025: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0 },
      2024: { jobs: 0, hc: 0, rSum: 0, rHc: 0, lSum: 0, lCnt: 0 },
    };
    let pPaid = 0, pRHc = 0, pLSum = 0, pLCnt = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const info = idx[i];
      if (!matchesBase(r, info, true, true)) continue;
      const cn = DATA.cities[r[2]];
      const validRatio = info.ratio != null && info.ratio >= 1 && r[23] !== "3";
      const ap = validRatio ? (r[18] != null && r[18] > 0 ? r[18] : r[17]) : null;
      const lineOk = isLineComparable(r);

      const inCity = (!FILTER.city || cn === FILTER.city) && (!FILTER.dist || DATA.dists[r[3]] === FILTER.dist);
      if (inCity && yrCompare[r[1]]) {
        const yc = yrCompare[r[1]];
        yc.jobs += 1;
        yc.hc += r[7] || 1;
        if (ap != null) { yc.rSum += ap; yc.rHc += r[7] || 1; }
        if (lineOk) { yc.lSum += r[19]; yc.lCnt += 1; }
      }

      const cs = cityStats[cn];
      if (r[1] === 2024) cs.y24 += r[7] || 1;
      if (r[1] === 2025) cs.y25 += r[7] || 1;
      if (r[1] === 2026) cs.y26 += r[7] || 1;

      if (FILTER.year !== "all" && String(r[1]) !== FILTER.year) continue;

      cs.jobs += 1;
      cs.headcnt += r[7] || 1;
      if (ap != null) {
        cs.rSum += ap; cs.rHc += r[7] || 1;
        pPaid += ap; pRHc += r[7] || 1;
      }
      if (lineOk) {
        cs.lSum += r[19]; cs.lCnt += 1;
        if (cs.minLine == null || r[19] < cs.minLine) cs.minLine = r[19];
        pLSum += r[19]; pLCnt += 1;
      }
      if (validRatio && info.ratio <= 15) cs.safeCnt += 1;
      if (validRatio && lineOk && (FILTER.quickMode !== "lowline" || r[19] <= lowThresh)) {
        cs.pickTop.push({ r, info, score: info.ratio - (r[7] >= 2 ? 4 : 0) });
      }
      if (!inCity) continue;
      baseMatched.push({ r, info });
    }

    PROV_AVG_RATIO = pRHc > 0 ? pPaid / pRHc : 0;
    PROV_AVG_LINE = pLCnt > 0 ? pLSum / pLCnt : 0;

    const mapNames = (window.KAOGONG_XG_MAP ? window.KAOGONG_XG_MAP.cities.map((c) => c.name) : []);
    const activeCities = mapNames.filter((n) => cityStats[n] && cityStats[n].jobs > 0);
    const ratios = activeCities.map((n) => cityStats[n].rHc > 0 ? cityStats[n].rSum / cityStats[n].rHc : null).filter((v) => v != null);
    const lines = activeCities.map((n) => cityStats[n].lCnt > 0 ? cityStats[n].lSum / cityStats[n].lCnt : null).filter((v) => v != null);
    const rMin = ratios.length ? Math.min(...ratios) : 0, rMax = ratios.length ? Math.max(...ratios) : 1;
    const lMin = lines.length ? Math.min(...lines) : 0, lMax = lines.length ? Math.max(...lines) : 1;

    Object.keys(cityStats).forEach((n) => {
      const cs = cityStats[n];
      cs.avgRatio = cs.rHc > 0 ? cs.rSum / cs.rHc : null;
      cs.avgLine = cs.lCnt > 0 ? cs.lSum / cs.lCnt : null;
      cs.pickTop.sort((a, b) => a.score - b.score || b.r[1] - a.r[1]);
      cs.pickTop = cs.pickTop.slice(0, 3);
      if (cs.jobs === 0) { cs.ease = null; return; }
      const rn = (cs.avgRatio != null && rMax > rMin) ? (cs.avgRatio - rMin) / (rMax - rMin) : 0.5;
      const ln = (cs.avgLine != null && lMax > lMin) ? (cs.avgLine - lMin) / (lMax - lMin) : 0.5;
      cs.ease = Math.round((rn * 0.62 + ln * 0.38) * 100);
    });

    const counts = { all: baseMatched.length, safe: 0, multi: 0, lowline: 0, fav: 0 };
    for (let i = 0; i < baseMatched.length; i++) {
      const { r, info } = baseMatched[i];
      if (info.ratio != null && info.ratio >= 1 && info.ratio <= 15 && r[23] !== "3") counts.safe++;
      if (r[7] >= 2) counts.multi++;
      if (isLineComparable(r) && r[19] <= lowThresh) counts.lowline++;
      if (FAVS.has(info.id)) counts.fav++;
    }

    const matched = baseMatched.filter(({ r, info }) => {
      if (FILTER.quickMode === "safe") return info.ratio != null && info.ratio >= 1 && info.ratio <= 15 && r[23] !== "3";
      if (FILTER.quickMode === "multi") return r[7] >= 2;
      if (FILTER.quickMode === "lowline") return isLineComparable(r) && r[19] <= lowThresh;
      if (FILTER.quickMode === "fav") return FAVS.has(info.id);
      return true;
    });

    const mockObj = getMockScaleNormalized();
    const smartKey = (item) => {
      const r = item.r;
      if (r[23] === "3") return -999;
      let sc = 0;
      if (r[1] === 2026) sc += 25;
      else if (r[1] === 2025) sc += 15;
      else sc += 5;
      if (item.info.ratio != null && item.info.ratio >= 1) {
        if (item.info.ratio <= 10) sc += 32;
        else if (item.info.ratio <= 20) sc += 24;
        else if (item.info.ratio <= 40) sc += 12;
        else sc -= Math.min(20, (item.info.ratio - 40) / 8);
      } else {
        sc -= 6;
      }
      if (r[7] >= 3) sc += 16;
      else if (r[7] === 2) sc += 10;
      if (r[21] != null) sc += 6;
      if (mockObj && !mockObj.invalid && isLineComparable(r)) {
        const fit = getScoreFit(r, mockObj);
        if (fit && fit.cls === "is-safe") sc += 18;
        else if (fit && fit.cls === "is-warm") sc += 10;
        else if (fit && fit.cls === "is-hot") sc -= 12;
      }
      return sc;
    };

    const ratioSortVal = (item) => (item.info.ratio != null && item.info.ratio >= 1 && item.r[23] !== "3") ? item.info.ratio : 999999;
    const lineSortVal = (item) => isLineComparable(item.r) ? item.r[19] : 99999;
    const sortKey = FILTER.sort;
    matched.sort((a, b) => {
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

  function renderTopControlDeck(yrCompare) {
    const y26 = yrCompare[2026], y25 = yrCompare[2025], y24 = yrCompare[2024];
    const fmtAvgR = (d) => d.rHc > 0 ? `${(d.rSum / d.rHc).toFixed(1)}:1` : "—";
    const fmtAvgL = (d) => d.lCnt > 0 ? (d.lSum / d.lCnt).toFixed(1) : "—";
    const deltaChip = (cur, prev) => {
      if (!prev || prev <= 0) return "";
      const pct = Math.round(((cur - prev) / prev) * 100);
      if (pct === 0) return `<span class="xg-delta is-flat">持平</span>`;
      return `<span class="xg-delta ${pct > 0 ? "is-up" : "is-down"}">${pct > 0 ? "扩 +" : "缩 "}${pct}%</span>`;
    };
    const curYr = FILTER.year;
    return `
      <section class="xg-top-deck" aria-label="考试与年份切换">
        <div class="xg-deck-controls">
          <div class="xg-seg-exam" role="tablist" aria-label="考试类型">
            <button type="button" class="xg-seg-btn ${FILTER.exam === "0" ? "active" : ""}" data-xg-exam="0">
              <span>安徽省考</span>
              <small>12,009 岗 · 百分制</small>
            </button>
            <button type="button" class="xg-seg-btn ${FILTER.exam === "1" ? "active" : ""}" data-xg-exam="1">
              <span>事业单位联考</span>
              <small>9,676 岗 · 300分制</small>
            </button>
          </div>
          <div class="xg-seg-year" role="tablist" aria-label="筛选年份">
            ${[["2026", "2026 年"], ["2025", "2025 年"], ["2024", "2024 年"], ["all", "三年合看"]].map(([v, lbl]) => `
              <button type="button" class="xg-yr-pill ${curYr === v ? "active" : ""}" data-xg-year="${v}">${lbl}</button>
            `).join("")}
          </div>
        </div>
        <div class="xg-yr-compare-grid">
          ${[
            { y: 2026, d: y26, tag: "默认", cmp: deltaChip(y26.hc, y25.hc), cmpLbl: "较25" },
            { y: 2025, d: y25, tag: "对照", cmp: deltaChip(y25.hc, y24.hc), cmpLbl: "较24" },
            { y: 2024, d: y24, tag: "基线", cmp: "", cmpLbl: "往年基准" },
          ].map((c) => `
            <button type="button" class="xg-yr-card ${curYr === String(c.y) ? "is-active" : ""}" data-xg-year="${c.y}">
              <div class="xg-yr-card-top">
                <span class="xg-yr-num">${c.y}</span>
                <span class="xg-yr-tag">${c.tag}</span>
                <span class="xg-yr-cmp">${c.cmp ? `${c.cmpLbl} ${c.cmp}` : c.cmpLbl}</span>
              </div>
              <div class="xg-yr-card-main">
                <strong>${c.d.jobs.toLocaleString()}</strong><span>岗</span>
                <i class="xg-dot-sep">·</i>
                <strong>${c.d.hc.toLocaleString()}</strong><span>人</span>
              </div>
              <div class="xg-yr-card-sub">均比<small class="xg-snap-tag">快照</small> <b>${fmtAvgR(c.d)}</b> ｜ 均线 <b>${fmtAvgL(c.d)}</b> 分</div>
            </button>`).join("")}
        </div>
      </section>`;
  }

  function renderMapCard(cityStats) {
    const mapData = window.KAOGONG_XG_MAP;
    if (!mapData) return `<div class="xg-map-empty">地图加载中…</div>`;
    const metric = FILTER.mapMetric || "ease";
    const pal = MAP_PALETTES[metric] || MAP_PALETTES.ease;
    const vals = mapData.cities.map((c) => getCityMetric(cityStats[c.name], metric)).filter((v) => v != null);
    const minV = vals.length ? Math.min(...vals) : 0;
    const maxV = vals.length ? Math.max(...vals) : 1;

    const pathsHtml = mapData.cities.map((c) => {
      const cs = cityStats[c.name];
      const val = getCityMetric(cs, metric);
      const t = (val != null && maxV > minV) ? (val - minV) / (maxV - minV) : 0.5;
      const fill = val == null ? "var(--surface-muted)" : colorForRamp(t, pal.stops);
      const isActive = FILTER.city === c.name;
      const darkText = !isActive && (metric === "ease" ? (t > 0.25 && t < 0.72) : t < 0.58);
      const lblColor = isActive ? "#FFFFFF" : (val == null ? "#64748B" : (darkText ? "#18181B" : "#FFFFFF"));
      const subColor = isActive ? "rgba(255,255,255,0.92)" : (darkText ? "rgba(24,24,27,0.75)" : "rgba(255,255,255,0.9)");
      const halo = isActive || !darkText ? "rgba(0,0,0,0.22)" : "rgba(255,255,255,0.7)";
      return `
        <g class="xg-city-g ${isActive ? "is-active" : ""} ${!cs || !cs.jobs ? "is-empty" : ""}" data-city="${esc(c.name)}" role="button" tabindex="0" aria-pressed="${isActive ? "true" : "false"}" aria-label="${esc(c.name)} ${cs ? cs.jobs : 0} 岗">
          <path class="xg-city-path" d="${c.d}" style="fill:${fill};" />
          <text class="xg-city-lbl" x="${c.lx}" y="${c.ly - 2}" style="fill:${lblColor};stroke:${halo};">${esc(c.short)}</text>
          ${cs && cs.jobs > 0 ? `<text class="xg-city-cnt" x="${c.lx}" y="${c.ly + 11}" style="fill:${subColor};stroke:${halo};">${fmtCityMetric(val, metric)}</text>` : ""}
        </g>`;
    }).join("");

    const ranked = mapData.cities
      .map((c) => ({ name: c.name, short: c.short, cs: cityStats[c.name] }))
      .filter((x) => x.cs && x.cs.jobs > 0 && x.cs.ease != null)
      .sort((a, b) => a.cs.ease - b.cs.ease);
    const easiest = ranked.slice(0, 4);
    const hardest = ranked.slice(-4).reverse();
    const sz = cityStats["省直"] || { jobs: 0, avgRatio: null };

    return `
      <div class="xg-map-stage">
        <div class="xg-map-head-row">
          <span class="xg-map-kicker">点选地图查看城市机会</span>
          <div class="xg-map-metric-bar" role="tablist">
            ${Object.entries(MAP_PALETTES).map(([k, p]) => `<button type="button" class="xg-metric-pill ${metric === k ? "active" : ""}" data-xg-metric="${k}">${p.label}</button>`).join("")}
          </div>
        </div>
        <div class="xg-map-canvas-wrap" id="xgMapCanvasWrap">
          <svg class="xg-anhui-svg" viewBox="${mapData.viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="安徽省16地市选岗决策地图">
            ${pathsHtml}
          </svg>
          <div class="xg-map-tooltip" id="xgMapTooltip" hidden></div>
        </div>
        <div class="xg-legend">
          <span>${pal.lowTxt}</span>
          <i style="background:linear-gradient(90deg, ${pal.stops.join(", ")});"></i>
          <span>${pal.highTxt}</span>
        </div>
        <div class="xg-quick-region">
          <button type="button" class="xg-region-chip ${!FILTER.city ? "active" : ""}" data-xg-city="">全省总览</button>
          <button type="button" class="xg-region-chip ${FILTER.city === "省直" ? "active" : ""}" data-xg-city="省直">省直 · ${sz.jobs}岗 · ${sz.avgRatio ? sz.avgRatio.toFixed(1) + ":1" : "—"}</button>
        </div>
        ${easiest.length ? `
          <div class="xg-rank-duo">
            <div class="xg-rank-col">
              <span class="xg-rank-hdr is-safe">相对友好 Top 4</span>
              <div class="xg-rank-pills">${easiest.map((x) => `<button type="button" class="xg-rank-pill ${FILTER.city === x.name ? "active" : ""}" data-xg-city="${esc(x.name)}">${esc(x.short)} <b>${x.cs.avgRatio ? x.cs.avgRatio.toFixed(0) + ":1" : "—"}</b></button>`).join("")}</div>
            </div>
            <div class="xg-rank-col">
              <span class="xg-rank-hdr is-hot">竞争激烈 Top 4</span>
              <div class="xg-rank-pills">${hardest.map((x) => `<button type="button" class="xg-rank-pill ${FILTER.city === x.name ? "active" : ""}" data-xg-city="${esc(x.name)}">${esc(x.short)} <b>${x.cs.avgRatio ? x.cs.avgRatio.toFixed(0) + ":1" : "—"}</b></button>`).join("")}</div>
            </div>
          </div>` : ""}
      </div>`;
  }

  function renderProfileCard(counts, cityStats) {
    const mockObj = getMockScaleNormalized();
    const curCs = FILTER.city ? cityStats[FILTER.city] : null;
    const dispAvgRatio = (curCs && curCs.avgRatio != null) ? curCs.avgRatio : PROV_AVG_RATIO;
    const dispAvgLine = (curCs && curCs.avgLine != null) ? curCs.avgLine : PROV_AVG_LINE;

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
            <input type="search" id="xgMajorInput" value="${esc(FILTER.major)}" placeholder="输入专业关键词（如：计算机、法学、汉语言、会计）" />
            <label class="xg-inline-check"><input type="checkbox" id="xgChkUnlim" ${FILTER.includeUnlimited ? "checked" : ""} /> 含纯不限专业</label>
          </div>
          <div class="xg-chip-group is-compact">
            ${MAJOR_CHIPS.map((c) => `<button type="button" class="xg-chip is-sm ${FILTER.majorPreset === c.label ? "active" : ""}" data-xg-maj="${esc(c.label)}">${esc(c.label)}</button>`).join("")}
          </div>
        </div>

        <div class="xg-fgrid">
          <label class="xg-field">
            <span>我的学历</span>
            <select id="xgSelEdu">
              <option value="all" ${FILTER.edu === "all" ? "selected" : ""}>不限</option>
              <option value="5" ${FILTER.edu === "5" ? "selected" : ""}>研究生</option>
              <option value="3" ${FILTER.edu === "3" ? "selected" : ""}>本科</option>
              <option value="1" ${FILTER.edu === "1" ? "selected" : ""}>大专</option>
              <option value="0" ${FILTER.edu === "0" ? "selected" : ""}>高中/中专</option>
            </select>
          </label>
          <label class="xg-field">
            <span>我的政治面貌</span>
            <select id="xgSelPol">
              <option value="all" ${FILTER.pol === "all" ? "selected" : ""}>不限</option>
              <option value="nonparty" ${FILTER.pol === "nonparty" ? "selected" : ""}>非党员（群众/团员）</option>
              <option value="party_ok" ${FILTER.pol === "party_ok" ? "selected" : ""}>中共党员（含全部可报）</option>
            </select>
          </label>
          <label class="xg-field">
            <span>身份 / 经历</span>
            <select id="xgSelExp">
              <option value="all" ${FILTER.exp === "all" ? "selected" : ""}>不限</option>
              <option value="unlimited" ${FILTER.exp === "unlimited" ? "selected" : ""}>仅无特殊经历限制</option>
              <option value="fresh_union" ${FILTER.exp === "fresh_union" ? "selected" : ""}>我是应届生（合并可报）</option>
              <option value="fresh" ${FILTER.exp === "fresh" ? "selected" : ""}>仅看限应届毕业生</option>
              <option value="has_exp" ${FILTER.exp === "has_exp" ? "selected" : ""}>涉及工作经历要求</option>
              <option value="retire" ${FILTER.exp === "retire" ? "selected" : ""}>退役军人/服务基层项目</option>
            </select>
          </label>
          <label class="xg-field">
            <span>性别</span>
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
          <summary>更多条件（层级 / 类别 / 户籍 / 限党员 / 含取消岗 / 关键词）</summary>
          <div class="xg-fgrid" style="margin-top:10px;">
            <label class="xg-field">
              <span>机构层级</span>
              <select id="xgSelTier">
                <option value="all" ${FILTER.tier === "all" ? "selected" : ""}>全部层级</option>
                ${DATA.tiers.map((t) => `<option value="${esc(t)}" ${FILTER.tier === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
              </select>
            </label>
            <label class="xg-field">
              <span>岗位 / 笔试类别</span>
              <select id="xgSelCat">
                <option value="all" ${FILTER.cat === "all" ? "selected" : ""}>全部类别</option>
                ${DATA.cats.map((c) => `<option value="${esc(c)}" ${FILTER.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
            </label>
            <label class="xg-field">
              <span>户籍限制</span>
              <select id="xgSelHukou">
                <option value="all" ${FILTER.hukou === "all" ? "selected" : ""}>不限</option>
                <option value="unlim" ${FILTER.hukou === "unlim" ? "selected" : ""}>无户籍要求</option>
                <option value="limited" ${FILTER.hukou === "limited" ? "selected" : ""}>有户籍要求</option>
              </select>
            </label>
            ${FILTER.exam === "1" ? `
              <label class="xg-field">
                <span>考试批次</span>
                <select id="xgSelBatch">
                  <option value="all" ${FILTER.batch === "all" ? "selected" : ""}>全部批次</option>
                  <option value="上半年" ${FILTER.batch === "上半年" ? "selected" : ""}>上半年</option>
                  <option value="下半年" ${FILTER.batch === "下半年" ? "selected" : ""}>下半年</option>
                </select>
              </label>` : ""}
            <label class="xg-field">
              <span>搜单位 / 岗位 / 代码</span>
              <input type="search" id="xgKwInput" value="${esc(FILTER.kw)}" placeholder="如：税务、法院、010001" />
            </label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkPartyOnly" ${FILTER.partyOnly ? "checked" : ""} /> 只看限党员岗</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkCondUnlim" ${FILTER.includeCondUnlim ? "checked" : ""} /> 含条件性不限专业</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkEduCompat" ${FILTER.eduCompat ? "checked" : ""} /> 学历向下兼容可报</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkOnlyFinal" ${FILTER.onlyFinal ? "checked" : ""} /> 仅看有最终成绩</label>
            <label class="xg-inline-check"><input type="checkbox" id="xgChkIncludeCancel" ${FILTER.includeCanceled ? "checked" : ""} /> 含取消开考岗</label>
            ${FILTER.exam === "1" ? `<label class="xg-inline-check"><input type="checkbox" id="xgChkExclNonQuota" ${FILTER.excludeNonQuota ? "checked" : ""} /> 排除编外/非编制岗</label>` : ""}
          </div>
        </details>

        <div class="xg-summary-strip">
          <span>匹配 <b>${counts.all.toLocaleString()}</b> 岗${FILTER.city ? `（${esc(FILTER.city)}）` : "（全省）"}</span>
          <span class="xg-sep">·</span>
          <span>冷门稳妥 <b>${counts.safe}</b></span>
          <span class="xg-sep">·</span>
          <span>招≥2人 <b>${counts.multi}</b></span>
          <span class="xg-sep">·</span>
          <span>${FILTER.city ? "本市均比" : "均比"} <b>${dispAvgRatio ? dispAvgRatio.toFixed(1) + ":1" : "—"}</b></span>
          ${dispAvgLine ? `<span class="xg-sep">·</span><span>${FILTER.city ? "本市均线" : "均线"} <b>${dispAvgLine.toFixed(1)}</b></span>` : ""}
        </div>
      </section>`;
  }

  function renderCityDecisionBanner(cityStats) {
    if (!FILTER.city) return "";
    const cs = cityStats[FILTER.city];
    if (!cs || !cs.jobs) return "";
    const rDiff = (cs.avgRatio != null && PROV_AVG_RATIO > 0) ? Math.round((cs.avgRatio / PROV_AVG_RATIO - 1) * 100) : 0;
    const trendTxt = cs.y24 > 0 ? (cs.y26 >= cs.y24 ? `较2024扩招 +${Math.round((cs.y26 / cs.y24 - 1) * 100)}%` : `较2024缩招 ${Math.round((cs.y26 / cs.y24 - 1) * 100)}%`) : `2026招 ${cs.y26} 人`;
    const lowSample = cs.jobs < 30;
    return `
      <section class="xg-city-banner">
        <div class="xg-city-banner-top">
          <div>
            <h3>${esc(FILTER.city)} · 城市选岗速览${lowSample ? ` <span class="xg-mini-tag is-warn">⚠ 样本偏少（仅 ${cs.jobs} 岗，慎判友好度）</span>` : ""}</h3>
            <p>匹配 <b>${cs.jobs}</b> 岗（共 <b>${cs.headcnt}</b> 人）｜ ${trendTxt} ｜ 均比 <b>${cs.avgRatio ? cs.avgRatio.toFixed(1) + ":1" : "—"}</b>${rDiff !== 0 ? `（较全省${rDiff > 0 ? "高" : "低"} ${Math.abs(rDiff)}%）` : ""} ｜ 入面均线 <b>${cs.avgLine ? cs.avgLine.toFixed(1) : "—"}</b>（最低 ${cs.minLine != null ? cs.minLine.toFixed(1) : "—"}）</p>
          </div>
          <button type="button" class="btn btn-sm" id="xgClearCityTop">看回全省 ✕</button>
        </div>
        ${cs.pickTop.length ? `
          <div class="xg-city-picks">
            <span class="xg-rank-hdr is-safe" style="white-space:nowrap;">本市低竞争关注</span>
            ${cs.pickTop.map((pt) => `<button type="button" class="xg-pick-chip" data-xg-direct-id="${esc(pt.info.id)}">${pt.r[1]} · ${esc(DATA.depts[pt.r[4]].slice(0, 12))} · ${esc(pt.r[5])}（<b>${pt.info.ratio.toFixed(1)}:1</b> · 线${pt.r[19].toFixed(1)}）</button>`).join("")}
          </div>` : ""}
      </section>`;
  }

  function renderJobCard(item, idx, cityAvgRatio, mockObj) {
    const r = item.r, id = item.info.id, fav = FAVS.has(id), inCmp = COMPARE_IDS.includes(id);
    const fl = r[28] || 0;
    const loc = `${DATA.cities[r[2]]}${r[3] >= 0 && DATA.dists[r[3]] !== DATA.cities[r[2]] ? " · " + DATA.dists[r[3]] : ""}`;
    const tier = getChanceTier(r, item.info);
    const fit = getScoreFit(r, mockObj);
    const ratioPct = (item.info.ratio != null && item.info.ratio >= 1) ? Math.min(100, Math.round((item.info.ratio / 80) * 100)) : 0;
    const ratioClr = tier.code === "safe" ? "#10B981" : (tier.code === "mid" ? "#007AFF" : (tier.code === "warm" ? "#F59E0B" : "#E11D48"));
    const diag = buildDiagnosis(r, item.info, cityAvgRatio);
    const histIdxs = DEPT_HISTORY[`${r[0]}|${r[2]}|${r[4]}`] || [];
    const prevYrRow = histIdxs
      .map((hi) => DATA.rows[hi])
      .filter((hr) => hr[1] < r[1] && isLineComparable(hr) && hr[5] === r[5])
      .sort((a, b) => b[1] - a[1])[0] || histIdxs
      .map((hi) => DATA.rows[hi])
      .filter((hr) => hr[1] < r[1] && isLineComparable(hr))
      .sort((a, b) => b[1] - a[1])[0];

    const flags = [];
    if (r[7] >= 2) flags.push(`<span class="xg-mini-tag is-green">招 ${r[7]} 人</span>`);
    if (fl & FL_NON_QUOTA) flags.push(`<span class="xg-mini-tag is-warn">编外/非编制</span>`);
    if (fl & FL_ADJ_PLAN) flags.push(`<span class="xg-mini-tag is-blue">已核减/调整</span>`);
    if (FILTER.exam === "1" && r[24] && r[24] !== "上半年") flags.push(`<span class="xg-mini-tag is-warn">${esc(r[24])}批次</span>`);
    if (FILTER.exam === "1" && r[26] != null) flags.push(`<span class="xg-mini-tag">${esc(r[25] || "名册")} ${r[26]}人</span>`);
    if (prevYrRow) flags.push(`<span class="xg-mini-tag is-blue">${prevYrRow[5] === r[5] ? "同名" : "同单位"}对照${String(prevYrRow[1]).slice(2)}：线${prevYrRow[19].toFixed(1)} · 招${prevYrRow[7]}</span>`);
    if (r[11] === 1) flags.push(`<span class="xg-mini-tag is-warn">限党员</span>`);
    if (r[12] === 1) flags.push(`<span class="xg-mini-tag">限男</span>`);
    else if (r[12] === 2) flags.push(`<span class="xg-mini-tag">限女</span>`);
    if (r[10] & EF_LIMIT_FRESH) flags.push(`<span class="xg-mini-tag is-blue">限应届</span>`);
    if (r[10] & EF_COND_UNLIM) flags.push(`<span class="xg-mini-tag is-warn">条件性不限</span>`);
    if (r[13] === 1) flags.push(`<span class="xg-mini-tag is-warn">户籍限制</span>`);
    if (item.info.isThreeUnlim) flags.push(`<span class="xg-mini-tag is-warn">⚠ 三不限</span>`);
    if (fl & FL_LOW_FINAL) flags.push(`<span class="xg-mini-tag is-warn" title="最终最低分显著低于入面线，疑含缺考/面试0分">⚠ 最低分异常</span>`);
    if (fl & FL_SCALE_WARN) flags.push(`<span class="xg-mini-tag is-warn">口径待核</span>`);
    if (fl & FL_CONV_ONLY) flags.push(`<span class="xg-mini-tag is-warn">转换件/待核</span>`);

    return `
      <article class="xg-job-card" data-xg-idx="${idx}">
        <div class="xg-jc-top">
          <div class="xg-row-tags">
            <span class="xg-chance-pill ${tier.cls}">${tier.label}</span>
            ${fit ? `<span class="xg-chance-pill ${fit.cls}">${fit.label}</span>` : ""}
            <span class="xg-loc-tag">${r[1]} · ${esc(loc)}</span>
          </div>
          <div class="xg-jc-actions" onclick="event.stopPropagation();">
            <button type="button" class="xg-cmp-btn ${inCmp ? "is-on" : ""}" data-xg-cmp="${esc(id)}">${inCmp ? "✓ 已加对比" : "＋对比"}</button>
            <button type="button" class="xg-fav-btn ${fav ? "is-on" : ""}" data-xg-fav="${esc(id)}" aria-label="${fav ? "取消收藏" : "收藏岗位"}" title="收藏">${fav ? "★" : "☆"}</button>
          </div>
        </div>
        <h3 class="xg-jc-title">${esc(DATA.depts[r[4]])} · <span>${esc(r[5])}</span></h3>
        <div class="xg-jc-meta">${esc(DATA.edu[r[9]])} · ${esc(DATA.cats[r[15]])}${r[16] ? `(${esc(r[16])})` : ""} · 招 <b>${r[7]}</b> 人 · 专业：${esc(r[8].length > 34 ? r[8].slice(0, 34) + "…" : r[8])}</div>
        <div class="xg-jc-metrics">
          <div>
            <span class="xg-m-lbl">竞争比（缴费/招录）</span>
            <strong class="xg-m-val">${item.info.ratio != null ? `${item.info.ratio.toFixed(1)} : 1` : "—"}</strong>
            <div class="xg-heat-bar"><i style="width:${ratioPct}%;background:${ratioClr};"></i></div>
          </div>
          <div>
            <span class="xg-m-lbl">当年入面线${(fl & FL_SNAP_LINE) ? '<small class="xg-snap-tag">参考</small>' : ""}</span>
            <strong class="xg-m-val">${r[19] != null && !(fl & FL_SCALE_WARN) ? r[19].toFixed(1) : ((fl & FL_SCALE_WARN) ? "待核" : "—")}</strong>
            <span class="xg-m-sub">${FILTER.exam === "0" ? "折合百分制" : "300分制"}</span>
          </div>
          <div>
            <span class="xg-m-lbl">${r[21] != null ? "最终有效区间" : (r[27] ? "笔试名册区间" : "最终有效区间")}</span>
            <strong class="xg-m-val">${r[21] != null ? `${r[22] != null ? r[22].toFixed(1) : "—"}–${r[21].toFixed(1)}` : (r[27] ? formatPenHiLoRange(r[27]) : (r[23] === "3" ? "无成绩" : "—"))}</strong>
            <span class="xg-m-sub">${r[21] != null ? (r[20] ? `共 ${r[20]} 人${(fl & FL_LOW_FINAL) ? " · 疑含0分" : ""}` : "第四版核验") : (r[27] ? `${esc(r[25] || "笔试")} · 点开看前10` : (r[23] === "4" ? "暂缺最终成绩" : "—"))}</span>
          </div>
        </div>
        <div class="xg-jc-flags">${flags.join("")}</div>
        <div class="xg-jc-diag">
          <span>${esc(diag)}</span>
          <button type="button" class="ed-text-link xg-jc-more xg-detail-btn" data-xg-open-idx="${idx}" aria-label="查看 ${esc(DATA.depts[r[4]])} ${esc(r[5])} 详情">详情与3年追踪 →</button>
        </div>
      </article>`;
  }

  function renderResults(matched, counts) {
    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (FILTER.page > totalPages) FILTER.page = totalPages;
    if (FILTER.page < 1) FILTER.page = 1;
    const start = (FILTER.page - 1) * PAGE_SIZE;
    const pageRows = matched.slice(start, start + PAGE_SIZE);
    const mockObj = getMockScaleNormalized();

    const quickTabs = [
      ["all", `全部 (${counts.all})`],
      ["safe", `冷门捡漏 ≤15:1 (${counts.safe})`],
      ["multi", `招≥2人 (${counts.multi})`],
      ["lowline", `${FILTER.exam === "0" ? "入面≤64" : "入面≤192"} (${counts.lowline})`],
      ["fav", `★ 已收藏 (${counts.fav})`],
    ];

    const bodyHtml = FILTER.viewMode === "card"
      ? `<div class="xg-card-grid">${pageRows.map((it, i) => renderJobCard(it, start + i, (CITY_STATS[DATA.cities[it.r[2]]] || {}).avgRatio || PROV_AVG_RATIO, mockObj)).join("") || `<div class="xg-empty-box">当前条件无匹配岗位，建议放宽专业、切换年份或点「全省总览」。</div>`}</div>`
      : `<div class="table-scroll"><table class="xg-table"><thead><tr><th class="left">岗位 / 单位</th><th class="center">招录</th><th class="center">竞争比</th><th class="center">入面线</th><th class="center">最终分</th><th class="center">操作</th></tr></thead><tbody>
          ${pageRows.map((it, i) => {
            const r = it.r, id = it.info.id, fav = FAVS.has(id);
            const tier = getChanceTier(r, it.info);
            return `<tr class="xg-row" data-xg-idx="${start + i}"><td><div class="xg-cell-main"><div class="xg-row-tags"><span class="xg-chance-pill ${tier.cls}">${tier.label}</span><span class="xg-loc-tag">${r[1]} · ${esc(DATA.cities[r[2]])}</span></div><button type="button" class="ed-text-link xg-pos-title" style="text-align:left;padding:0;font-weight:700;" data-xg-open-idx="${start + i}">${esc(DATA.depts[r[4]])} · ${esc(r[5])}</button><div class="xg-pos-sub">${esc(DATA.edu[r[9]])} · ${esc(r[8].slice(0, 38))}</div></div></td>
              <td class="xg-num"><b>${r[7]}</b><span class="xg-sub">人</span></td>
              <td class="xg-num"><b>${it.info.ratio != null ? it.info.ratio.toFixed(1) + ":1" : "—"}</b></td>
              <td class="xg-num"><b>${isLineComparable(r) ? r[19].toFixed(1) : "—"}</b></td>
              <td class="xg-num"><b>${r[21] != null ? `${r[22]?.toFixed(1) ?? "—"}–${r[21].toFixed(1)}` : "—"}</b></td>
              <td class="xg-act" onclick="event.stopPropagation();"><button type="button" class="xg-fav-btn ${fav ? "is-on" : ""}" data-xg-fav="${esc(id)}" aria-label="${fav ? "取消收藏" : "收藏"}">${fav ? "★" : "☆"}</button></td></tr>`;
          }).join("") || `<tr><td colspan="6" style="padding:36px;text-align:center;color:var(--text-muted);">暂无匹配岗位</td></tr>`}
        </tbody></table></div>`;

    return `
      <section class="xg-res-wrap">
        <div class="xg-res-toolbar">
          <div class="xg-quick-tabs">
            ${quickTabs.map(([k, lbl]) => `<button type="button" class="xg-qtab ${FILTER.quickMode === k ? "active" : ""}" data-xg-qm="${k}">${lbl}</button>`).join("")}
          </div>
          <div class="xg-res-tools">
            <select id="xgSelSort" aria-label="排序">
              <option value="smart" ${FILTER.sort === "smart" ? "selected" : ""}>智能推荐排序</option>
              <option value="ratio_asc" ${FILTER.sort === "ratio_asc" ? "selected" : ""}>竞争比：低 → 高</option>
              <option value="line_asc" ${FILTER.sort === "line_asc" ? "selected" : ""}>入面线：低 → 高</option>
              <option value="hc_desc" ${FILTER.sort === "hc_desc" ? "selected" : ""}>招录人数：多 → 少</option>
              <option value="year_desc" ${FILTER.sort === "year_desc" ? "selected" : ""}>年份：新 → 旧</option>
              <option value="ratio_desc" ${FILTER.sort === "ratio_desc" ? "selected" : ""}>竞争比：高 → 低</option>
            </select>
            <div class="xg-vm-switch">
              <button type="button" class="${FILTER.viewMode === "card" ? "active" : ""}" data-xg-vm="card">卡片</button>
              <button type="button" class="${FILTER.viewMode === "table" ? "active" : ""}" data-xg-vm="table">表格</button>
            </div>
            <button type="button" class="btn btn-sm" id="xgBtnExport" title="导出全部匹配岗位为 CSV">导出全部 (${total.toLocaleString()})</button>
          </div>
        </div>
        ${bodyHtml}
        ${totalPages > 1 ? `
          <div class="xg-pager">
            <button type="button" class="btn btn-sm" id="xgPrev" ${FILTER.page <= 1 ? "disabled" : ""}>← 上一页</button>
            <span>第 <b>${FILTER.page}</b> / ${totalPages} 页 · 共 ${total.toLocaleString()} 岗</span>
            <button type="button" class="btn btn-sm" id="xgNext" ${FILTER.page >= totalPages ? "disabled" : ""}>下一页 →</button>
          </div>` : ""}
        <p class="xg-footnote">数据口径：主表、笔试名册/前10名及最终成绩基于 <b>安徽招录数据_2024-2026_第四版</b>（省考 12,009 岗 / 事业 9,676 岗，逐岗复算差异 0；2024 蚌埠 165 岗转换件未计入主表排名，已排除仅商业转载 418 条旧记录）。未核实报名/缴费/入面线保留历史阶段参考快照并明确标注，仅适合<b>同年同考</b>横向比较，不预测 2027 岗位与分数。</p>
      </section>`;
  }

  function renderCompareFloatBar() {
    let bar = document.getElementById("xgCmpBar");
    if (!COMPARE_IDS.length) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "xgCmpBar";
      bar.className = "xg-cmp-bar";
      document.body.appendChild(bar);
    }
    bar.innerHTML = `
      <span>已选 <b>${COMPARE_IDS.length}</b> / 4 个岗位</span>
      <button type="button" class="btn btn-sm btn-primary" id="xgBtnOpenCmp" ${COMPARE_IDS.length < 2 ? "disabled" : ""}>横排 PK 对比 →</button>
      <button type="button" class="btn btn-sm" id="xgBtnClearCmp">清空</button>`;
    bar.querySelector("#xgBtnOpenCmp").onclick = openCompareModal;
    bar.querySelector("#xgBtnClearCmp").onclick = () => { COMPARE_IDS = []; renderAll(); };
  }

  function restoreTriggerFocus() {
    if (LAST_TRIGGER_EL && typeof LAST_TRIGGER_EL.focus === "function" && document.body.contains(LAST_TRIGGER_EL)) {
      try { LAST_TRIGGER_EL.focus(); } catch (_) {}
    }
    LAST_TRIGGER_EL = null;
  }

  function openCompareModal() {
    const items = COMPARE_IDS.map((id) => DATA._idx.find((x) => x.id === id)).filter(Boolean).map((info) => ({ info, r: DATA.rows[info.idx] }));
    if (items.length < 2) return;
    LAST_TRIGGER_EL = document.activeElement;
    let ov = document.getElementById("xgCmpModal");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "xgCmpModal";
      ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal-card xg-modal-card" style="max-width:920px;" role="dialog" aria-modal="true" aria-label="岗位横排对比"><div class="modal-head"><h3>岗位横排 PK 对比</h3><button class="close-btn" id="xgCloseCmp" type="button">关闭 ✕</button></div><div class="xg-modal-body" id="xgCmpBody"></div></div>`;
      document.body.appendChild(ov);
      ov.addEventListener("click", (e) => { if (e.target === ov) { ov.hidden = true; restoreTriggerFocus(); } });
      ov.querySelector("#xgCloseCmp").onclick = () => { ov.hidden = true; restoreTriggerFocus(); };
    }
    const rows = [
      ["考试 / 年份", (it) => `${it.r[1]} ${DATA.exams[it.r[0]]}`],
      ["地市 / 区县", (it) => `${DATA.cities[it.r[2]]}${it.r[3] >= 0 ? " · " + DATA.dists[it.r[3]] : ""}`],
      ["招录人数", (it) => `<b>${it.r[7]} 人</b>`],
      ["竞争比（参考）", (it) => it.info.ratio != null ? `<b>${it.info.ratio.toFixed(1)} : 1</b>` : "—"],
      ["入面线（参考）", (it) => isLineComparable(it.r) ? `<b>${it.r[19].toFixed(2)}</b>` : "待核/—"],
      ["最终有效区间", (it) => it.r[21] != null ? `${it.r[22]?.toFixed(2) ?? "—"} – ${it.r[21].toFixed(2)}` : "无"],
      ["学历 / 类别", (it) => `${DATA.edu[it.r[9]]} · ${DATA.cats[it.r[15]]}`],
      ["政治面貌", (it) => it.r[11] === 1 ? "限中共党员" : (it.r[11] === 2 ? "核对原文" : "非党员可报")],
      ["性别限制", (it) => ["不限", "限男", "限女", "适合男", "适合女"][it.r[12]] || "不限"],
      ["户籍限制", (it) => it.r[13] === 1 ? "有户籍要求" : "无户籍要求"],
      ["专业要求", (it) => esc(it.r[8])],
    ];
    ov.querySelector("h3").textContent = `岗位横排 PK 对比（${items.length} 岗）`;
    ov.querySelector("#xgCmpBody").innerHTML = `
      <div class="table-scroll">
        <table class="mk-cmp-table">
          <thead><tr><th>对比维度</th>${items.map((it) => `<th>${esc(DATA.depts[it.r[4]])}<br/><small>${esc(it.r[5])}</small></th>`).join("")}</tr></thead>
          <tbody>${rows.map(([lbl, fn]) => `<tr><td><b>${lbl}</b></td>${items.map((it) => `<td>${fn(it)}</td>`).join("")}</tr>`).join("")}</tbody>
        </table>
      </div>`;
    ov.hidden = false;
    ov.querySelector("#xgCloseCmp").focus();
  }

  function renderDetailInner(item, det) {
    const r = item.r, id = item.info.id, fl = r[28] || 0;
    const exLbl = DATA.exams[r[0]];
    const city = DATA.cities[r[2]];
    const dist = r[3] >= 0 ? DATA.dists[r[3]] : "";
    const ratioTxt = item.info.ratio != null ? `${item.info.ratio.toFixed(1)} : 1` : "—";

    const topFinalStr = det ? det[0] : "";
    const noteStr = det ? det[1] : "";
    const penTopStr = det ? det[2] : "";
    const origPlan = det ? det[3] : r[7];
    const statText = det ? det[4] : "";
    const url = det ? det[5] : "";
    const ageStr = det ? det[7] : "";
    const degStr = det ? det[8] : "";
    const expStr = det ? det[9] : "";
    const retStr = det ? det[10] : "";
    const polRaw = det ? det[11] : "";
    const phone = det ? det[12] : "";

    const topItems = topFinalStr ? topFinalStr.split("|").filter(Boolean).map((seg, idx) => {
      const p = seg.split("/");
      return `<tr><td class="center">第 ${idx + 1} 名</td><td class="center">${esc(p[0] || "—")}</td><td class="center">${esc(p[1] || "—")}</td><td class="center"><b>${esc(p[2] || "—")}</b></td></tr>`;
    }).join("") : "";

    // Always include current job itself + up to 9 other same-department records!
    const histIdxs = DEPT_HISTORY[`${r[0]}|${r[2]}|${r[4]}`] || [];
    const others = histIdxs.filter((hi) => hi !== item.info.idx).map((hi) => ({ r: DATA.rows[hi], info: DATA._idx[hi] }))
      .sort((a, b) => ((a.r[5] === r[5] ? -1 : 1) - (b.r[5] === r[5] ? -1 : 1)) || b.r[1] - a.r[1])
      .slice(0, 9);
    const histRows = [item, ...others].sort((a, b) => b.r[1] - a.r[1] || ((a.info.id === id ? -1 : 1) - (b.info.id === id ? -1 : 1)));

    return `
      <div class="xg-det-chips">
        <span class="xg-chance-pill ${getChanceTier(r, item.info).cls}">${getChanceTier(r, item.info).label}</span>
        <span class="xg-loc-tag">${esc(city)}${dist && dist !== city ? ` · ${esc(dist)}` : ""}</span>
        <span class="xg-mini-tag">${esc(DATA.tiers[r[14]])}</span>
        <span class="xg-mini-tag">${esc(DATA.cats[r[15]])}</span>
        <span class="xg-mini-tag">代码 ${esc(r[6] || "—")}</span>
        ${(fl & FL_NON_QUOTA) ? `<span class="xg-mini-tag is-warn">编外/不纳入编制</span>` : ""}
        <button type="button" class="btn btn-sm ${FAVS.has(id) ? "btn-primary" : ""}" id="xgModalFavBtn">${FAVS.has(id) ? "★ 已收藏" : "☆ 收藏"}</button>
        <button type="button" class="btn btn-sm ${COMPARE_IDS.includes(id) ? "btn-primary" : ""}" id="xgModalCmpBtn">${COMPARE_IDS.includes(id) ? "✓ 已加对比" : "＋ 加入对比"}</button>
      </div>
      <div class="xg-det-kpis">
        <div><span>招录人数</span><b>${r[7]} 人</b>${origPlan && origPlan !== r[7] ? `<small class="xg-m-sub">原计划 ${origPlan} 人</small>` : ""}</div>
        <div><span>报名 / 缴费${(fl & FL_SNAP_AP) ? '<small class="xg-snap-tag">参考</small>' : ""}</span><b>${r[17] ?? "—"} / ${r[18] ?? "—"}</b></div>
        <div><span>竞争比</span><b>${ratioTxt}</b></div>
        <div><span>入面线${(fl & FL_SNAP_LINE) ? '<small class="xg-snap-tag">参考</small>' : ""}</span><b>${isLineComparable(r) ? r[19].toFixed(2) : ((fl & FL_SCALE_WARN) ? "口径待核" : "—")}</b></div>
        <div><span>有效最高/最低</span><b>${r[21] != null ? `${r[21].toFixed(2)} / ${r[22]?.toFixed(2) ?? "—"}` : "无"}</b>${(fl & FL_LOW_FINAL) ? `<small class="xg-m-sub" style="color:#D97706;">疑含缺考/面试0分，请优先参考入面线与前10</small>` : ""}</div>
      </div>
      <div class="xg-det-sec">
        <h4>报考条件与核验状态</h4>
        <p><b>专业要求：</b>${esc(r[8])}</p>
        <p><b>学历 / 学位：</b>${esc(DATA.edu[r[9]])}${degStr ? ` / ${esc(degStr)}` : ""} · <b>年龄：</b>${esc(ageStr || "见公告")} · <b>性别：</b>${["不限", "限男", "限女", "适合男", "适合女"][r[12]] || "不限"}</p>
        <p><b>政治面貌：</b>${esc(polRaw || (r[11] === 1 ? "限中共党员" : "未见党员要求"))} · <b>经历：</b>${esc(expStr || "未提及")} · <b>退役/基层：</b>${esc(retStr || "未提及")}</p>
        <p><b>状态与核查：</b>${esc(statText || "—")}${phone ? ` ｜ <b>咨询电话：</b>${esc(phone)}` : ""}</p>
        <p><b>其他条件与备注：</b>${esc(noteStr || (det ? "按当年官方公告通用条件执行" : "详情扩展包加载中/离线暂不可用"))}</p>
        ${url && /^https?:\/\//.test(url) ? `<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="ed-text-link">查看官方公告原文 ↗</a></p>` : ""}
      </div>
      ${(r[26] != null || r[27] || penTopStr) ? `
        <div class="xg-det-sec">
          <h4>笔试名册与得分概况（口径：${esc(r[25] || "官方公示")}）</h4>
          <p><b>名单人数：</b>${r[26] != null ? `${r[26]} 人` : "—"}${r[27] ? ` ｜ <b>笔试最高 / 最低：</b>${esc(r[27].replace("/", " / "))}` : ""}</p>
          ${penTopStr ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;"><span class="xg-mini-tag">笔试前 ${penTopStr.split("|").length} 名成绩</span>${penTopStr.split("|").map((sc, k) => `<span class="xg-mini-tag is-blue">#${k + 1} ${esc(sc)}</span>`).join("")}</div>` : ""}
        </div>` : ""}
      ${topItems ? `
        <div class="xg-det-sec">
          <h4>官方最终成绩前 ${topFinalStr.split("|").length} 名（笔试 / 面试 / 总成绩）</h4>
          <div class="table-scroll"><table class="mk-cmp-table"><thead><tr><th>名次</th><th>笔试</th><th>面试</th><th>总成绩</th></tr></thead><tbody>${topItems}</tbody></table></div>
        </div>` : ""}
      ${histRows.length >= 2 ? `
        <div class="xg-det-sec">
          <h4>同单位历年招录追踪（共 ${histIdxs.length} 条记录，始终包含本岗）</h4>
          <div class="table-scroll">
            <table class="mk-cmp-table">
              <thead><tr><th>年份</th><th>代码</th><th>岗位名称</th><th>招录</th><th>竞争比</th><th>入面线</th><th>最终分</th></tr></thead>
              <tbody>${histRows.map((h) => `<tr ${h.info.id === id ? 'style="background:var(--accent-soft);"' : ""}><td>${h.r[1]}</td><td>${esc(h.r[6] || "—")}</td><td>${esc(h.r[5])}</td><td>${h.r[7]}</td><td>${h.info.ratio != null ? h.info.ratio.toFixed(1) + ":1" : "—"}</td><td>${isLineComparable(h.r) ? h.r[19].toFixed(1) : "—"}</td><td>${h.r[21] != null ? `${h.r[22]?.toFixed(1) ?? "—"}–${h.r[21].toFixed(1)}` : "—"}</td></tr>`).join("")}</tbody>
            </table>
          </div>
        </div>` : ""}`;
  }

  function bindDetailActions(ov, item) {
    const id = item.info.id;
    const favBtn = ov.querySelector("#xgModalFavBtn");
    if (favBtn) favBtn.onclick = () => {
      const willAdd = !FAVS.has(id);
      if (willAdd) FAVS.add(id); else FAVS.delete(id);
      saveFavs(id, willAdd);
      favBtn.classList.toggle("btn-primary", FAVS.has(id));
      favBtn.textContent = FAVS.has(id) ? "★ 已收藏" : "☆ 收藏";
      renderAll(true);
    };
    const cmpBtn = ov.querySelector("#xgModalCmpBtn");
    if (cmpBtn) cmpBtn.onclick = () => {
      toggleCompare(id);
      cmpBtn.classList.toggle("btn-primary", COMPARE_IDS.includes(id));
      cmpBtn.textContent = COMPARE_IDS.includes(id) ? "✓ 已加对比" : "＋ 加入对比";
    };
  }

  function openDetailModal(item) {
    LAST_TRIGGER_EL = document.activeElement;
    let ov = document.getElementById("xgDetailModal");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "xgDetailModal";
      ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal-card xg-modal-card" role="dialog" aria-modal="true" aria-labelledby="xgModalTitle"><div class="modal-head"><h3 id="xgModalTitle">岗位详情</h3><button class="close-btn" id="xgCloseModal" type="button">关闭 ✕</button></div><div class="xg-modal-body" id="xgModalBody"></div></div>`;
      document.body.appendChild(ov);
      ov.addEventListener("click", (e) => { if (e.target === ov) { ov.hidden = true; restoreTriggerFocus(); } });
      ov.querySelector("#xgCloseModal").onclick = () => { ov.hidden = true; restoreTriggerFocus(); };
    }
    const r = item.r;
    ov.querySelector("#xgModalTitle").textContent = `${r[1]} ${DATA.exams[r[0]]} · ${DATA.depts[r[4]]} · ${r[5]}`;
    const det = DETAILS && DETAILS.rows ? DETAILS.rows[item.info.idx] : null;
    ov.querySelector("#xgModalBody").innerHTML = renderDetailInner(item, det);
    ov.hidden = false;
    ov.querySelector("#xgCloseModal").focus();
    bindDetailActions(ov, item);
    if (!det) {
      ensureDetailsLoaded().then((d) => {
        if (d && !ov.hidden && d.rows[item.info.idx]) {
          ov.querySelector("#xgModalBody").innerHTML = renderDetailInner(item, d.rows[item.info.idx]);
          bindDetailActions(ov, item);
        }
      });
    }
  }

  function toggleCompare(id) {
    const i = COMPARE_IDS.indexOf(id);
    if (i >= 0) COMPARE_IDS.splice(i, 1);
    else if (COMPARE_IDS.length < 4) COMPARE_IDS.push(id);
    else notify("最多同时对比 4 个岗位，请先取消一个。");
    renderAll(false);
  }

  // Audit #21: page turn ONLY updates #xgResultsSlot without rebuilding filter/map DOM or re-running computeAll!
  function bindResultsEvents() {
    const slot = document.getElementById("xgResultsSlot");
    if (!slot) return;
    slot.querySelectorAll("[data-xg-qm]").forEach((b) => { b.onclick = () => { FILTER.quickMode = b.dataset.xgQm; FILTER.page = 1; refreshPartial(); }; });
    slot.querySelectorAll("[data-xg-vm]").forEach((b) => { b.onclick = () => { FILTER.viewMode = b.dataset.xgVm; saveProfile(); updateResultsSlotOnly(); }; });
    const sortEl = document.getElementById("xgSelSort");
    if (sortEl) sortEl.onchange = () => { FILTER.sort = sortEl.value; FILTER.page = 1; saveProfile(); computeAll(true); updateResultsSlotOnly(); };
    document.getElementById("xgPrev")?.addEventListener("click", () => {
      if (FILTER.page > 1) { FILTER.page--; updateResultsSlotOnly(); slot.scrollIntoView({ behavior: "smooth" }); }
    });
    document.getElementById("xgNext")?.addEventListener("click", () => {
      FILTER.page++; updateResultsSlotOnly(); slot.scrollIntoView({ behavior: "smooth" });
    });
    document.getElementById("xgBtnExport")?.addEventListener("click", exportCsv);
    slot.querySelectorAll(".xg-fav-btn").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.xgFav;
        const willAdd = !FAVS.has(id);
        if (willAdd) FAVS.add(id); else FAVS.delete(id);
        saveFavs(id, willAdd);
        refreshPartial();
      };
    });
    slot.querySelectorAll(".xg-cmp-btn").forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); toggleCompare(btn.dataset.xgCmp); };
    });
    slot.querySelectorAll(".xg-job-card, .xg-row").forEach((el) => {
      el.onclick = () => { const it = LAST_MATCHED[Number(el.dataset.xgIdx)]; if (it) openDetailModal(it); };
    });
    slot.querySelectorAll("[data-xg-open-idx]").forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); const it = LAST_MATCHED[Number(btn.dataset.xgOpenIdx)]; if (it) openDetailModal(it); };
    });
  }

  function updateResultsSlotOnly() {
    const slot = document.getElementById("xgResultsSlot");
    if (!slot || !LAST_COMPUTE) return;
    slot.innerHTML = renderResults(LAST_COMPUTE.matched, LAST_COMPUTE.counts);
    renderCompareFloatBar();
    bindResultsEvents();
  }

  function renderAll(forceCompute) {
    if (!MOUNT_EL || !DATA) return;
    const { cityStats, matched, counts, yrCompare } = computeAll(!!forceCompute);
    MOUNT_EL.innerHTML = `
      <div class="xg-header">
        <div>
          <h1 class="view-title">安徽选岗决策台</h1>
          <p class="view-sub">默认展示 <b>安徽省考 · 2026</b>（第四版核验库），可一键切换 <b>事业单位联考</b> 并对照 2025 / 2024。</p>
        </div>
      </div>
      ${renderTopControlDeck(yrCompare)}
      <div class="xg-top-grid">
        <div class="card xg-map-card">${renderMapCard(cityStats)}</div>
        <div class="xg-side-col">
          ${renderProfileCard(counts, cityStats)}
        </div>
      </div>
      ${renderCityDecisionBanner(cityStats)}
      <div id="xgResultsSlot">${renderResults(matched, counts)}</div>`;
    renderCompareFloatBar();
    bindEvents();
    bindResultsEvents();
  }

  function refreshPartial(preserveId) {
    if (!MOUNT_EL || !DATA) return;
    const active = preserveId ? document.getElementById(preserveId) : null;
    const pos = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    renderAll(true);
    saveProfile();
    if (preserveId) {
      const next = document.getElementById(preserveId);
      if (next) {
        next.focus();
        if (pos != null && next.setSelectionRange) { try { next.setSelectionRange(pos, pos); } catch (_) {} }
      }
    }
  }

  function bindEvents() {
    const mapWrap = document.getElementById("xgMapCanvasWrap");
    const tooltip = document.getElementById("xgMapTooltip");
    if (mapWrap && tooltip) {
      mapWrap.querySelectorAll(".xg-city-g").forEach((g) => {
        const cn = g.dataset.city;
        const showTip = (e) => {
          const cs = CITY_STATS[cn] || { jobs: 0, headcnt: 0, avgRatio: null, avgLine: null, safeCnt: 0 };
          tooltip.innerHTML = `<strong>${esc(cn)}${cs.jobs > 0 && cs.jobs < 30 ? ' <em style="color:#D97706;font-style:normal;font-size:11px;">(样本偏少)</em>' : ""}</strong><span>匹配 ${cs.jobs} 岗 / 招 ${cs.headcnt} 人（冷门 ${cs.safeCnt}）</span><span>均比 ${cs.avgRatio ? cs.avgRatio.toFixed(1) + ":1" : "—"} · 线 ${cs.avgLine ? cs.avgLine.toFixed(1) : "—"}</span>`;
          tooltip.hidden = false;
          const rect = mapWrap.getBoundingClientRect();
          const px = (e.clientX || rect.left + rect.width / 2) - rect.left;
          const py = (e.clientY || rect.top + rect.height / 2) - rect.top;
          tooltip.style.left = `${Math.min(rect.width - 180, Math.max(8, px + 14))}px`;
          tooltip.style.top = `${Math.max(8, py - 56)}px`;
        };
        const toggleCity = () => { FILTER.city = FILTER.city === cn ? "" : cn; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); };
        g.addEventListener("pointerenter", showTip);
        g.addEventListener("pointermove", showTip);
        g.addEventListener("pointerleave", () => { tooltip.hidden = true; });
        g.addEventListener("click", toggleCity);
        g.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleCity(); }
        });
      });
    }

    MOUNT_EL.querySelectorAll("[data-xg-metric]").forEach((b) => { b.onclick = () => { FILTER.mapMetric = b.dataset.xgMetric; saveProfile(); renderAll(false); }; });
    MOUNT_EL.querySelectorAll("[data-xg-city]").forEach((b) => { b.onclick = () => { FILTER.city = b.dataset.xgCity; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-exam]").forEach((b) => {
      b.onclick = () => {
        FILTER.exam = b.dataset.xgExam;
        FILTER.cat = "all";
        FILTER.batch = "all";
        FILTER.mockScore = "";
        FILTER.mockUnit = FILTER.exam === "1" ? "sum300" : "pct100";
        FILTER.page = 1;
        refreshPartial();
      };
    });
    MOUNT_EL.querySelectorAll("[data-xg-year]").forEach((b) => { b.onclick = () => { FILTER.year = b.dataset.xgYear; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-maj]").forEach((b) => {
      b.onclick = () => {
        const lbl = b.dataset.xgMaj;
        FILTER.majorPreset = FILTER.majorPreset === lbl ? "" : lbl;
        if (FILTER.majorPreset) FILTER.major = "";
        FILTER.page = 1; refreshPartial();
      };
    });

    let t1 = null;
    const majIn = document.getElementById("xgMajorInput");
    if (majIn) majIn.oninput = () => { FILTER.major = majIn.value; FILTER.majorPreset = ""; FILTER.page = 1; clearTimeout(t1); t1 = setTimeout(() => refreshPartial("xgMajorInput"), 220); };

    let t2 = null;
    const mkIn = document.getElementById("xgMockInput");
    if (mkIn) mkIn.oninput = () => { FILTER.mockScore = mkIn.value; FILTER.page = 1; clearTimeout(t2); t2 = setTimeout(() => refreshPartial("xgMockInput"), 320); };

    let t3 = null;
    const kwIn = document.getElementById("xgKwInput");
    if (kwIn) kwIn.oninput = () => { FILTER.kw = kwIn.value; FILTER.advOpen = true; FILTER.page = 1; clearTimeout(t3); t3 = setTimeout(() => refreshPartial("xgKwInput"), 220); };

    const bindSel = (id, key, adv) => { const el = document.getElementById(id); if (el) el.onchange = () => { FILTER[key] = el.value; if (adv) FILTER.advOpen = true; FILTER.page = 1; refreshPartial(); }; };
    bindSel("xgSelEdu", "edu", false); bindSel("xgSelPol", "pol", false); bindSel("xgSelExp", "exp", false); bindSel("xgSelSex", "sex", false);
    bindSel("xgSelMockUnit", "mockUnit", false);
    bindSel("xgSelTier", "tier", true); bindSel("xgSelCat", "cat", true); bindSel("xgSelHukou", "hukou", true); bindSel("xgSelBatch", "batch", true);

    const bindChk = (id, key, adv) => { const el = document.getElementById(id); if (el) el.onchange = () => { FILTER[key] = el.checked; if (adv) FILTER.advOpen = true; FILTER.page = 1; refreshPartial(); }; };
    bindChk("xgChkUnlim", "includeUnlimited", false);
    bindChk("xgChkPartyOnly", "partyOnly", true);
    bindChk("xgChkCondUnlim", "includeCondUnlim", true);
    bindChk("xgChkEduCompat", "eduCompat", true);
    bindChk("xgChkOnlyFinal", "onlyFinal", true);
    bindChk("xgChkIncludeCancel", "includeCanceled", true);
    bindChk("xgChkExclNonQuota", "excludeNonQuota", true);

    const advBox = document.getElementById("xgAdvBox");
    if (advBox) advBox.addEventListener("toggle", () => { FILTER.advOpen = advBox.open; });

    document.getElementById("xgBtnReset")?.addEventListener("click", () => { FILTER = { ...DEFAULT_FILTER, exam: FILTER.exam, mockUnit: FILTER.exam === "1" ? "sum300" : "pct100" }; refreshPartial(); });
    document.getElementById("xgClearCityTop")?.addEventListener("click", () => { FILTER.city = ""; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); });
    MOUNT_EL.querySelectorAll("[data-xg-direct-id]").forEach((btn) => {
      btn.onclick = () => {
        const info = DATA._idx.find((x) => x.id === btn.dataset.xgDirectId);
        if (info) openDetailModal({ info, r: DATA.rows[info.idx] });
      };
    });
  }

  // Audit #08: export ALL matched rows (no silent 2,000 cap!) + formula-injection safe
  async function exportCsv() {
    const rows = LAST_MATCHED;
    if (!rows.length) { notify("当前没有可导出的岗位"); return; }
    if (!DETAILS) {
      notify(`正在拉取详情并导出全部 ${rows.length.toLocaleString()} 条…`);
      await ensureDetailsLoaded();
    }
    const header = ["年份", "批次", "考试类型", "地市", "区县", "单位", "岗位", "代码", "招录人数", "专业", "学历", "类别", "报名(参考)", "缴费(参考)", "竞争比", "入面线(参考)", "最终最高分", "最终最低分", "状态", "备注"];
    const cell = (v) => {
      let s = String(v == null ? "" : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [header.map(cell).join(",")];
    for (let i = 0; i < rows.length; i++) {
      const { r, info } = rows[i];
      const det = DETAILS && DETAILS.rows ? DETAILS.rows[info.idx] : null;
      lines.push([
        r[1], r[24], DATA.exams[r[0]], DATA.cities[r[2]], r[3] >= 0 ? DATA.dists[r[3]] : "",
        DATA.depts[r[4]], r[5], r[6], r[7], r[8], DATA.edu[r[9]], DATA.cats[r[15]],
        r[17], r[18], info.ratio != null ? info.ratio.toFixed(1) : "",
        isLineComparable(r) ? r[19] : "", r[21], r[22],
        det ? det[4] : r[23], det ? det[1] : "",
      ].map(cell).join(","));
    }
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `安徽选岗决策_${FILTER.city || "全省"}_${rows.length}条.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    notify(`已导出全部 ${rows.length.toLocaleString()} 条岗位`);
  }

  window.KG_XUANGANG = {
    mount(el, opts) {
      MOUNT_EL = el;
      FAVS = loadFavs();
      FILTER = loadProfile();
      if (opts && typeof opts.kw === "string" && opts.kw.trim()) {
        FILTER.kw = opts.kw.trim();
        FILTER.advOpen = true;
        FILTER.page = 1;
      }
      if (!DATA) {
        el.innerHTML = `<div class="xg-loading-card">正在加载第四版招录库（21,685 岗）与安徽地图…</div>`;
      }
      ensureDataLoaded()
        .then(() => renderAll(true))
        .catch(() => {
          if (MOUNT_EL) {
            MOUNT_EL.innerHTML = `<div class="card" style="padding:24px;text-align:center;">
              <h3 style="margin:0 0 8px;">选岗数据库加载失败</h3>
              <p style="color:var(--text-muted);font-size:13.5px;margin:0 0 14px;">如当前处于离线状态且首次打开选岗，请联网后点击重试（约 0.87 MB 压缩包，加载一次后即可离线使用）。</p>
              <button type="button" class="btn btn-sm btn-primary" id="xgRetryBtn">重新加载</button>
            </div>`;
            document.getElementById("xgRetryBtn")?.addEventListener("click", () => window.KG_XUANGANG.mount(MOUNT_EL, opts));
          }
        });
    },
    destroy() {
      const bar = document.getElementById("xgCmpBar");
      if (bar) bar.remove();
    },
    // Expose pure helpers for audit testing
    __test: { getMockScaleNormalized, isLineComparable, matchesBase, computeAll, setState: (d, f) => { DATA = d; FILTER = { ...DEFAULT_FILTER, ...f }; } },
  };
})();
