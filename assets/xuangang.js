/* Anhui Kaogong V21.0 — 面向真实考生的安徽选岗决策工作台 (Lazy-Loaded) */
(function () {
  "use strict";

  const PROFILE_KEY = "kg_xg_profile_v3";
  const FAV_KEY = "kg_xg_favs_v1";
  const PAGE_SIZE = 18;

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

  // Calm Apple-grade decision palettes (min -> max)
  const MAP_PALETTES = {
    ease: {
      label: "上岸友好度",
      stops: ["#059669", "#34D399", "#FDE68A", "#FB923C", "#E11D48"],
      lowTxt: "友好",
      highTxt: "偏卷",
    },
    ratio: {
      label: "竞争热度",
      stops: ["#ECFDF5", "#BBF7D0", "#FED7AA", "#FB923C", "#DC2626"],
      lowTxt: "较低",
      highTxt: "激烈",
    },
    avgLine: {
      label: "进面门槛",
      stops: ["#F5F3FF", "#DDD6FE", "#A78BFA", "#7C3AED", "#5B21B6"],
      lowTxt: "较低",
      highTxt: "较高",
    },
    jobs: {
      label: "岗位规模",
      stops: ["#EFF6FF", "#BFDBFE", "#60A5FA", "#2563EB", "#1E40AF"],
      lowTxt: "较少",
      highTxt: "最多",
    },
  };

  const DEFAULT_FILTER = {
    exam: "0",   // Default 安徽省考 (0–100 scale) | "1" 事业单位联考 (0–300 scale)
    year: "2026", // Default 2026 (compare easily against 2025 & 2024!)
    city: "",
    dist: "",
    major: "",
    majorPreset: "",
    includeUnlimited: true,
    edu: "all",
    eduCompat: true,
    pol: "all",
    exp: "all",
    sex: "all",
    mockScore: "", // User mock score (省考: 折合百分制 50-85 OR 原始 100-170 自动÷2; 事业: 130-260)
    tier: "all",
    cat: "all",
    batch: "all",
    hukou: "all",
    kw: "",
    onlyFinal: false,
    quickMode: "all", // all | safe | multi | lowline | fav
    viewMode: "card", // card | table
    sort: "smart",    // smart | ratio_asc | line_asc | hc_desc | year_desc | ratio_desc
    mapMetric: "ease",
    page: 1,
    advOpen: false,
  };

  let DATA = null;
  let LOAD_PROMISE = null;
  let FILTER = loadProfile();
  let FAVS = loadFavs();
  let COMPARE_IDS = []; // up to 4 positions for side-by-side PK
  let LAST_MATCHED = [];
  let CITY_STATS = {};
  let PROV_AVG_RATIO = 0;
  let PROV_AVG_LINE = 0;
  let DEPT_HISTORY = {}; // `${exam}|${cityIdx}|${deptIdx}` -> rows[]
  let MOUNT_EL = null;
  let ACTIVE_TOOLTIP = null;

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
        return merged;
      }
    } catch (_) {}
    return { ...DEFAULT_FILTER };
  }

  function saveProfile() {
    try {
      const keep = {
        exam: FILTER.exam, year: FILTER.year, city: FILTER.city,
        major: FILTER.major, majorPreset: FILTER.majorPreset, includeUnlimited: FILTER.includeUnlimited,
        edu: FILTER.edu, eduCompat: FILTER.eduCompat, pol: FILTER.pol,
        exp: FILTER.exp, sex: FILTER.sex, mockScore: FILTER.mockScore,
        tier: FILTER.tier, cat: FILTER.cat, hukou: FILTER.hukou,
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
    return `${r[0]}_${r[1]}_${r[2]}_${r[4]}_${r[27] || ""}_${r[6] || r[5]}`;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isUnlimitedMajor(m) {
    return !m || /^(不限|专业不限|无限制|无|不限专业)/.test(m) || /专业不限|不限专业|任何专业/.test(m);
  }

  function getMockScaleNormalized() {
    const v = parseFloat(FILTER.mockScore);
    if (!Number.isFinite(v) || v <= 0) return null;
    if (FILTER.exam === "0") {
      // If user enters raw 行测+申论 total (e.g., 135), convert to 100-scale (÷2)
      if (v > 100 && v <= 200) return { val: v / 2, raw: v, note: `按总分 ${v} ÷ 2 折合 ${ (v / 2).toFixed(1) } 分` };
      if (v >= 35 && v <= 100) return { val: v, raw: v, note: `折合百分制 ${v.toFixed(1)} 分` };
      return null;
    }
    if (FILTER.exam === "1") {
      if (v >= 90 && v <= 300) return { val: v, raw: v, note: `职测+综应 ${v.toFixed(1)} / 300` };
      return null;
    }
    return null;
  }

  function ensureDataLoaded() {
    if (DATA) return Promise.resolve(DATA);
    if (LOAD_PROMISE) return LOAD_PROMISE;
    LOAD_PROMISE = fetch("./assets/xg_core.json?v=24.2")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        DATA = json;
        const { depts, dists, cats } = DATA;
        DEPT_HISTORY = {};
        DATA._idx = DATA.rows.map((r, idx) => {
          const majUnlim = isUnlimitedMajor(r[8]);
          // Exclude zero-paid rows from ratio calculation to avoid canceled/missing snapshots polluting stats
          const paidVal = (r[18] != null && r[18] > 0) ? r[18] : (r[18] == null && r[17] != null && r[17] > 0 ? r[17] : null);
          const ratio = (paidVal != null && r[7] > 0) ? paidVal / r[7] : null;
          const isThreeUnlim = majUnlim && (r[10] & 1) && r[11] !== 1;
          const hKey = `${r[0]}|${r[2]}|${r[4]}`;
          if (!DEPT_HISTORY[hKey]) DEPT_HISTORY[hKey] = [];
          DEPT_HISTORY[hKey].push(idx);
          return {
            idx,
            id: rowId(r),
            majLo: (r[8] || "").toLowerCase(),
            majUnlim,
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

  function getChanceTier(r, info) {
    if (r[24] === "3") return { code: "cancel", label: "取消开考", cls: "is-muted", rank: 9 };
    if (r[24] === "4" && info.ratio == null) return { code: "unknown", label: "暂缺成绩", cls: "is-muted", rank: 8 };
    if (info.zeroPaid || info.ratio == null) return { code: "unknown", label: info.zeroPaid ? "缴费0/异常" : "无报名快照", cls: "is-muted", rank: 8 };
    const ratio = info.ratio;
    if (ratio < 1) return { code: "unknown", label: "异常(<1:1)", cls: "is-muted", rank: 7 };
    if (ratio <= 15) return { code: "safe", label: "冷门稳妥", cls: "is-safe", rank: 1 };
    if (ratio <= 30) return { code: "mid", label: "适中推荐", cls: "is-mid", rank: 2 };
    if (ratio <= 60) return { code: "warm", label: "竞争偏热", cls: "is-warm", rank: 3 };
    return { code: "hot", label: "百里挑一", cls: "is-hot", rank: 4 };
  }

  function isSuspiciousLowFinal(r) {
    if (r[22] == null || r[19] == null) return false;
    if (r[0] === 0) return r[19] >= 58 && r[22] < 50;
    return r[19] >= 120 && r[22] < 40;
  }

  function formatPenHiLoRange(s) {
    if (!s) return "";
    const parts = String(s).split("/").map((x) => parseFloat(x)).filter(Number.isFinite);
    if (parts.length === 2) return `${Math.min(parts[0], parts[1]).toFixed(1)}–${Math.max(parts[0], parts[1]).toFixed(1)}`;
    return esc(s);
  }

  function getScoreFit(r, mockObj) {
    if (!mockObj || r[19] == null || r[19] <= 30) return null;
    const diff = mockObj.val - r[19];
    if (FILTER.exam === "0") {
      if (diff >= 2.5) return { cls: "is-safe", label: `高于线 +${diff.toFixed(1)}`, diff };
      if (diff >= -2.0) return { cls: "is-warm", label: `贴近线 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`, diff };
      return { cls: "is-hot", label: `差线 ${diff.toFixed(1)}`, diff };
    }
    // 事业单位 300 分制
    if (diff >= 8) return { cls: "is-safe", label: `高于线 +${diff.toFixed(1)}`, diff };
    if (diff >= -6) return { cls: "is-warm", label: `贴近线 ${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`, diff };
    return { cls: "is-hot", label: `差线 ${diff.toFixed(1)}`, diff };
  }

  function buildDiagnosis(r, info, cityAvgRatio) {
    const parts = [];
    if (r[24] === "3") {
      parts.push("官方核实该岗取消开考，参考往年条件即可");
    } else if (r[24] === "4") {
      parts.push("暂未收录有效最终成绩，可重点看笔试名册与入面线");
    } else {
      if (r[7] >= 2) parts.push(`招 ${r[7]} 人容错较高`);
      else parts.push("仅招 1 人需稳笔试");
      if (info.ratio != null && cityAvgRatio > 0) {
        const delta = Math.round((1 - info.ratio / cityAvgRatio) * 100);
        if (delta >= 20) parts.push(`竞争比低于本地均值 ${delta}%`);
        else if (delta <= -40) parts.push(`热度高于本地均值 ${Math.abs(delta)}%`);
      }
      if (r[11] === 1) parts.push("限党员挡掉一批竞争者");
      else if (info.isThreeUnlim) parts.push("偏“三不限”，易扎堆需防冷门爆热");
      if ((r[10] & 2) && !(r[10] & 1)) parts.push("限应届，社会考生无法抢报");
    }
    return parts.slice(0, 3).join(" · ");
  }

  function matchesBase(r, info, skipCity, skipYear) {
    if (r[0] === 2) return false; // Only 安徽省考 (0) & 事业单位联考 (1)
    if (String(r[0]) !== FILTER.exam) return false;
    if (!skipYear && FILTER.year !== "all" && String(r[1]) !== FILTER.year) return false;
    if (!skipCity && FILTER.city && DATA.cities[r[2]] !== FILTER.city) return false;
    if (!skipCity && FILTER.dist && DATA.dists[r[3]] !== FILTER.dist) return false;

    if (FILTER.majorPreset === "不限专业") {
      if (!info.majUnlim) return false;
    } else if (FILTER.majorPreset) {
      const chip = MAJOR_CHIPS.find((c) => c.label === FILTER.majorPreset);
      if (chip) {
        const hit = chip.keys.some((k) => info.majLo.includes(k.toLowerCase()));
        if (!hit && !(FILTER.includeUnlimited && info.majUnlim)) return false;
      }
    } else if (FILTER.major.trim()) {
      const toks = FILTER.major.trim().toLowerCase().split(/[\s,，、/]+/).filter(Boolean);
      const hit = toks.some((t) => info.majLo.includes(t));
      if (!hit && !(FILTER.includeUnlimited && info.majUnlim)) return false;
    }

    if (FILTER.edu !== "all") {
      const uEdu = Number(FILTER.edu);
      if (r[9] !== 0) {
        if (FILTER.eduCompat ? r[9] > uEdu : r[9] !== uEdu) return false;
      }
    }
    if (FILTER.pol === "nonparty" && r[11] === 1) return false;
    if (FILTER.pol === "party" && r[11] !== 1) return false;
    if (FILTER.exp !== "all") {
      const ef = r[10];
      if (FILTER.exp === "unlimited" && !(ef & 1)) return false;
      if (FILTER.exp === "fresh" && !(ef & 2)) return false;
      if (FILTER.exp === "service" && !(ef & 4)) return false;
      if (FILTER.exp === "twoyr" && !(ef & 8)) return false;
      if (FILTER.exp === "village" && !(ef & 16)) return false;
      if (FILTER.exp === "vet" && !(ef & 32)) return false;
    }
    if (FILTER.sex === "male" && r[12] === 2) return false;
    if (FILTER.sex === "female" && r[12] === 1) return false;
    if (FILTER.sex === "unlim" && r[12] !== 0) return false;

    if (FILTER.tier !== "all" && DATA.tiers[r[14]] !== FILTER.tier) return false;
    if (FILTER.cat !== "all" && DATA.cats[r[15]] !== FILTER.cat) return false;
    if (FILTER.exam === "1" && FILTER.batch !== "all" && (r[27] || "上半年") !== FILTER.batch) return false;
    if (FILTER.hukou === "unlim" && r[13] === 1) return false;
    if (FILTER.hukou === "limited" && r[13] !== 1) return false;
    if (FILTER.onlyFinal && r[21] == null) return false;

    const kw = FILTER.kw.trim().toLowerCase();
    if (kw && !info.kwLo.includes(kw)) return false;
    return true;
  }

  function computeAll() {
    const rows = DATA.rows;
    const idx = DATA._idx;
    const cityStats = {};
    DATA.cities.forEach((c) => {
      cityStats[c] = { jobs: 0, headcnt: 0, paid: 0, rHc: 0, rSum: 0, lSum: 0, lCnt: 0, minLine: null, y24: 0, y26: 0, safeCnt: 0, pickTop: [] };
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
      // Only include valid positive paid/app snapshots in ratio averages (skip 0/canceled)
      const ap = (info.ratio != null && info.ratio >= 1 && r[24] !== "3") ? (r[18] != null && r[18] > 0 ? r[18] : r[17]) : null;

      // 3-year comparison respects city/dist & personal profile (ignores year pill!)
      const inCity = (!FILTER.city || cn === FILTER.city) && (!FILTER.dist || DATA.dists[r[3]] === FILTER.dist);
      if (inCity && yrCompare[r[1]]) {
        const yc = yrCompare[r[1]];
        yc.jobs += 1;
        yc.hc += r[7] || 1;
        if (ap != null) { yc.rSum += ap; yc.rHc += r[7] || 1; }
        if (r[19] != null && r[19] > 30) { yc.lSum += r[19]; yc.lCnt += 1; }
      }

      // Track city expansion/contraction across 2024->2026 before year filter
      const cs = cityStats[cn];
      if (r[1] === 2024) cs.y24 += r[7] || 1;
      if (r[1] === 2025) cs.y25 = (cs.y25 || 0) + (r[7] || 1);
      if (r[1] === 2026) cs.y26 += r[7] || 1;

      if (FILTER.year !== "all" && String(r[1]) !== FILTER.year) continue;

      cs.jobs += 1;
      cs.headcnt += r[7] || 1;
      if (ap != null) {
        cs.paid += ap; cs.rSum += ap; cs.rHc += r[7] || 1;
        pPaid += ap; pRHc += r[7] || 1;
      }
      if (r[19] != null && r[19] > 30) {
        cs.lSum += r[19]; cs.lCnt += 1;
        if (cs.minLine == null || r[19] < cs.minLine) cs.minLine = r[19];
        pLSum += r[19]; pLCnt += 1;
      }
      if (info.ratio != null && info.ratio >= 1 && info.ratio <= 15 && r[24] !== "3") cs.safeCnt += 1;
      if (r[24] !== "3" && info.ratio != null && info.ratio >= 1 && r[19] != null) {
        cs.pickTop.push({ r, info, score: info.ratio - (r[7] >= 2 ? 4 : 0) });
      }
      if (!inCity) continue;
      baseMatched.push({ r, info });
    }

    PROV_AVG_RATIO = pRHc > 0 ? pPaid / pRHc : 0;
    PROV_AVG_LINE = pLCnt > 0 ? pLSum / pLCnt : 0;

    // Ease index per city (0 = friendliest, 100 = toughest) using normalized ratio & avg line ranks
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

    // Bucket counts BEFORE quickMode filter
    const counts = { all: baseMatched.length, safe: 0, multi: 0, lowline: 0, fav: 0 };
    const lowThresh = FILTER.exam === "0" ? 64 : 192;
    for (let i = 0; i < baseMatched.length; i++) {
      const { r, info } = baseMatched[i];
      if (info.ratio != null && info.ratio >= 1 && info.ratio <= 15 && r[24] !== "3") counts.safe++;
      if (r[7] >= 2) counts.multi++;
      if (r[19] != null && r[19] > 30 && r[19] <= lowThresh) counts.lowline++;
      if (FAVS.has(info.id)) counts.fav++;
    }

    // Apply quickMode
    const matched = baseMatched.filter(({ r, info }) => {
      if (FILTER.quickMode === "safe") return info.ratio != null && info.ratio >= 1 && info.ratio <= 15 && r[24] !== "3";
      if (FILTER.quickMode === "multi") return r[7] >= 2;
      if (FILTER.quickMode === "lowline") return r[19] != null && r[19] > 30 && r[19] <= lowThresh;
      if (FILTER.quickMode === "fav") return FAVS.has(info.id);
      return true;
    });

    // Smart score for sorting (higher = better balance of newer year, lower ratio, more headcount)
    const mockObj = getMockScaleNormalized();
    const smartKey = (item) => {
      const r = item.r;
      if (r[24] === "3") return -999;
      let sc = 0;
      if (r[1] === 2026) sc += 25;
      else if (r[1] === 2025) sc += 15;
      else sc += 5;
      if (item.info.ratio != null) {
        if (item.info.ratio <= 10) sc += 32;
        else if (item.info.ratio <= 20) sc += 24;
        else if (item.info.ratio <= 40) sc += 12;
        else sc -= Math.min(20, (item.info.ratio - 40) / 8);
      }
      if (r[7] >= 3) sc += 16;
      else if (r[7] === 2) sc += 10;
      if (r[21] != null) sc += 6;
      if (mockObj && r[19] != null && r[19] > 30) {
        const fit = getScoreFit(r, mockObj);
        if (fit && fit.cls === "is-safe") sc += 18;
        else if (fit && fit.cls === "is-warm") sc += 10;
        else if (fit && fit.cls === "is-hot") sc -= 12;
      }
      return sc;
    };

    const sortKey = FILTER.sort;
    matched.sort((a, b) => {
      if (sortKey === "ratio_asc") return (a.info.ratio ?? 99999) - (b.info.ratio ?? 99999) || b.r[1] - a.r[1];
      if (sortKey === "ratio_desc") return (b.info.ratio ?? -1) - (a.info.ratio ?? -1) || b.r[1] - a.r[1];
      if (sortKey === "line_asc") return (a.r[19] ?? 9999) - (b.r[19] ?? 9999) || b.r[1] - a.r[1];
      if (sortKey === "hc_desc") return (b.r[7] - a.r[7]) || ((a.info.ratio ?? 9999) - (b.info.ratio ?? 9999));
      if (sortKey === "year_desc") return (b.r[1] - a.r[1]) || ((a.info.ratio ?? 9999) - (b.info.ratio ?? 9999));
      return smartKey(b) - smartKey(a);
    });

    CITY_STATS = cityStats;
    LAST_MATCHED = matched;
    return { cityStats, matched, counts, baseMatched, yrCompare };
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
        <g class="xg-city-g ${isActive ? "is-active" : ""} ${!cs || !cs.jobs ? "is-empty" : ""}" data-city="${esc(c.name)}" role="button" tabindex="0" aria-label="${esc(c.name)} ${cs ? cs.jobs : 0} 岗">
          <path class="xg-city-path" d="${c.d}" style="fill:${fill};" />
          <text class="xg-city-lbl" x="${c.lx}" y="${c.ly - 2}" style="fill:${lblColor};stroke:${halo};">${esc(c.short)}</text>
          ${cs && cs.jobs > 0 ? `<text class="xg-city-cnt" x="${c.lx}" y="${c.ly + 11}" style="fill:${subColor};stroke:${halo};">${fmtCityMetric(val, metric)}</text>` : ""}
        </g>`;
    }).join("");

    // Friendly vs Tough rankings (top 4 each)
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

  function renderTopControlDeck(yrCompare) {
    const skCnt = DATA.meta.byExam["安徽省考"] || 0;
    const syCnt = DATA.meta.byExam["事业单位联考"] || 0;
    const curYr = FILTER.year;
    const y26 = yrCompare[2026], y25 = yrCompare[2025], y24 = yrCompare[2024];
    const fmtAvgR = (y) => y.rHc > 0 ? `${(y.rSum / y.rHc).toFixed(1)}:1` : "—";
    const fmtAvgL = (y) => y.lCnt > 0 ? `${(y.lSum / y.lCnt).toFixed(1)}` : "—";
    const deltaChip = (cur, prev) => {
      if (!prev || prev <= 0) return "";
      const pct = Math.round(((cur - prev) / prev) * 100);
      if (pct === 0) return `<span class="xg-delta is-flat">持平</span>`;
      return `<span class="xg-delta ${pct > 0 ? "is-up" : "is-down"}">${pct > 0 ? "扩 +" : "缩 "}${pct}%</span>`;
    };

    return `
      <section class="xg-top-deck" aria-label="考试类型与年份切换">
        <div class="xg-deck-controls">
          <div class="xg-seg-exam" role="tablist" aria-label="选择考试类型">
            <button type="button" class="xg-seg-btn ${FILTER.exam === "0" ? "active" : ""}" data-xg-exam="0">
              <span>安徽省考</span>
              <small>${skCnt.toLocaleString()} 岗 · 百分制</small>
            </button>
            <button type="button" class="xg-seg-btn ${FILTER.exam === "1" ? "active" : ""}" data-xg-exam="1">
              <span>事业单位联考</span>
              <small>${syCnt.toLocaleString()} 岗 · 300分制</small>
            </button>
          </div>
          <div class="xg-seg-year" role="tablist" aria-label="选择年份">
            ${[["2026", "2026 年"], ["2025", "2025 年"], ["2024", "2024 年"], ["all", "三年合看"]].map(([v, lbl]) => `
              <button type="button" class="xg-yr-pill ${curYr === v ? "active" : ""}" data-xg-year="${v}">${lbl}</button>`).join("")}
          </div>
        </div>

        <div class="xg-yr-compare-grid" aria-label="2026 与往年招录对照">
          ${[
            { y: 2026, d: y26, tag: "最新", cmp: deltaChip(y26.hc, y25.hc), cmpLbl: "较 25 年" },
            { y: 2025, d: y25, tag: "对照", cmp: deltaChip(y25.hc, y24.hc), cmpLbl: "较 24 年" },
            { y: 2024, d: y24, tag: "基线", cmp: "", cmpLbl: "往年基准" },
          ].map((c) => `
            <button type="button" class="xg-yr-card ${curYr === String(c.y) ? "is-active" : ""}" data-xg-year="${c.y}">
              <div class="xg-yr-card-top">
                <span class="xg-yr-num">${c.y}</span>
                <span class="xg-yr-tag">${c.tag}</span>
                ${c.cmp ? `<span class="xg-yr-cmp">${c.cmpLbl} ${c.cmp}</span>` : `<span class="xg-yr-cmp">${c.cmpLbl}</span>`}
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

  function renderProfileCard(counts) {
    const scaleHint = FILTER.exam === "0"
      ? "省考填折合分（如 68）或行测+申论总分（如 136 自动÷2）"
      : "事业单位填职测+综应总分（如 205，满分 300）";
    const mockObj = getMockScaleNormalized();

    return `
      <section class="xg-filter-card" aria-label="个人选岗画像">
        <div class="xg-filter-head">
          <div>
            <h2>告诉我你的条件，帮你挑出值得报的岗位</h2>
            <p>${(!FILTER.major && !FILTER.majorPreset && FILTER.edu === "all") ? `<strong>快速上手：</strong>先选下方「专业 + 学历 + 政治面貌」，再点「冷门捡漏」，3 秒筛掉无关岗位。` : `默认展示 <b>${FILTER.year === "all" ? "三年全部" : FILTER.year + " 年"}</b>，上方卡片随时对照往年扩缩招与分数线。`}</p>
          </div>
          <button type="button" class="btn btn-sm" id="xgBtnReset">重置条件</button>
        </div>

        <div class="xg-frow is-stack">
          <span class="xg-flbl">我的专业</span>
          <div class="xg-major-input-row">
            <input type="search" id="xgMajorInput" value="${esc(FILTER.major)}" placeholder="输入专业关键词（如：计算机、法学、汉语言、会计）" />
            <label class="xg-inline-check"><input type="checkbox" id="xgChkUnlim" ${FILTER.includeUnlimited ? "checked" : ""} /> 含不限专业</label>
          </div>
          <div class="xg-chip-group is-compact">
            ${MAJOR_CHIPS.map((c) => `<button type="button" class="xg-chip is-sm ${FILTER.majorPreset === c.label ? "active" : ""}" data-xg-maj="${esc(c.label)}">${esc(c.label)}</button>`).join("")}
          </div>
        </div>

        <div class="xg-fgrid">
          <label class="xg-field">
            <span>学历</span>
            <select id="xgSelEdu">
              <option value="all" ${FILTER.edu === "all" ? "selected" : ""}>不限</option>
              <option value="4" ${FILTER.edu === "4" ? "selected" : ""}>研究生</option>
              <option value="3" ${FILTER.edu === "3" ? "selected" : ""}>本科</option>
              <option value="2" ${FILTER.edu === "2" ? "selected" : ""}>大专</option>
              <option value="1" ${FILTER.edu === "1" ? "selected" : ""}>高中/中专</option>
            </select>
          </label>
          <label class="xg-field">
            <span>政治面貌</span>
            <select id="xgSelPol">
              <option value="all" ${FILTER.pol === "all" ? "selected" : ""}>不限</option>
              <option value="nonparty" ${FILTER.pol === "nonparty" ? "selected" : ""}>非党员（群众/团员）</option>
              <option value="party" ${FILTER.pol === "party" ? "selected" : ""}>中共党员</option>
            </select>
          </label>
          <label class="xg-field">
            <span>身份 / 经历</span>
            <select id="xgSelExp">
              <option value="all" ${FILTER.exp === "all" ? "selected" : ""}>不限</option>
              <option value="unlimited" ${FILTER.exp === "unlimited" ? "selected" : ""}>无特殊经历限制</option>
              <option value="fresh" ${FILTER.exp === "fresh" ? "selected" : ""}>限应届毕业生</option>
              <option value="service" ${FILTER.exp === "service" ? "selected" : ""}>服务基层项目</option>
              <option value="twoyr" ${FILTER.exp === "twoyr" ? "selected" : ""}>2年以上基层经历</option>
              <option value="village" ${FILTER.exp === "village" ? "selected" : ""}>优秀村(社区)干部</option>
              <option value="vet" ${FILTER.exp === "vet" ? "selected" : ""}>退役军人</option>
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

        <div class="xg-mock-bar">
          <span class="xg-flbl" style="min-width:auto;">模考分对比</span>
          <input type="number" step="0.5" id="xgMockInput" value="${esc(FILTER.mockScore)}" placeholder="${FILTER.exam === "0" ? "如 68 或 136" : "如 205"}" />
          <span class="xg-mock-hint">${mockObj ? `✓ 已开启：${esc(mockObj.note)}` : scaleHint}</span>
        </div>

        <details class="xg-adv-box" id="xgAdvBox" ${FILTER.advOpen ? "open" : ""}>
          <summary>更多条件（层级 / 类别 / 户籍 / 单位关键词）</summary>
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
                ${DATA.cats.filter((c) => !["卫生类", "单独招考参考", "安徽税务局", "安徽粮食局"].includes(c)).map((c) => `<option value="${esc(c)}" ${FILTER.cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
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
                  <option value="待核" ${FILTER.batch === "待核" ? "selected" : ""}>待核</option>
                </select>
              </label>` : ""}
            <label class="xg-field">
              <span>搜单位 / 岗位 / 代码</span>
              <input type="search" id="xgKwInput" value="${esc(FILTER.kw)}" placeholder="如：税务、法院、010001" />
            </label>
            <label class="xg-inline-check" style="grid-column: span 2;"><input type="checkbox" id="xgChkEduCompat" ${FILTER.eduCompat ? "checked" : ""} /> 学历向下兼容可报</label>
            <label class="xg-inline-check" style="grid-column: span 2;"><input type="checkbox" id="xgChkOnlyFinal" ${FILTER.onlyFinal ? "checked" : ""} /> 仅看已有最终成绩</label>
          </div>
        </details>

        <div class="xg-summary-strip">
          <span>匹配 <b>${counts.all.toLocaleString()}</b> 岗${FILTER.city ? `（${esc(FILTER.city)}）` : "（全省）"}</span>
          <span class="xg-sep">·</span>
          <span>冷门稳妥 <b>${counts.safe}</b></span>
          <span class="xg-sep">·</span>
          <span>招≥2人 <b>${counts.multi}</b></span>
          <span class="xg-sep">·</span>
          <span>均比 <b>${PROV_AVG_RATIO ? PROV_AVG_RATIO.toFixed(1) + ":1" : "—"}</b></span>
          ${PROV_AVG_LINE ? `<span class="xg-sep">·</span><span>均线 <b>${PROV_AVG_LINE.toFixed(1)}</b></span>` : ""}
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
    const r = item.r;
    const id = item.info.id;
    const fav = FAVS.has(id);
    const inCmp = COMPARE_IDS.includes(id);
    const tier = getChanceTier(r, item.info);
    const fit = getScoreFit(r, mockObj);
    const city = DATA.cities[r[2]];
    const dist = r[3] >= 0 ? DATA.dists[r[3]] : "";
    const loc = dist && dist !== city ? `${city}·${dist.replace(city, "")}` : city;
    const ratioPct = item.info.ratio != null ? Math.min(100, Math.round((item.info.ratio / 80) * 100)) : 0;
    const ratioClr = tier.code === "safe" ? "#10B981" : (tier.code === "mid" ? "#007AFF" : (tier.code === "warm" ? "#F59E0B" : "#E11D48"));
    const diag = buildDiagnosis(r, item.info, cityAvgRatio);
    const histIdxs = DEPT_HISTORY[`${r[0]}|${r[2]}|${r[4]}`] || [];
    const histCnt = histIdxs.length;
    const prevYrRow = histIdxs
      .map((hi) => DATA.rows[hi])
      .filter((hr) => hr[1] < r[1] && hr[19] != null && hr[19] > 30)
      .sort((a, b) => b[1] - a[1] || ((a[5] === r[5] ? -1 : 1) - (b[5] === r[5] ? -1 : 1)))[0];

    const flags = [];
    if (r[7] >= 2) flags.push(`<span class="xg-mini-tag is-green">招 ${r[7]} 人</span>`);
    if (FILTER.exam === "1" && r[27] && r[27] !== "上半年") flags.push(`<span class="xg-mini-tag is-warn">${esc(r[27])}批次</span>`);
    if (FILTER.exam === "1" && r[29] != null) flags.push(`<span class="xg-mini-tag">${esc(r[28] || "名册")} ${r[29]}人</span>`);
    if (prevYrRow) flags.push(`<span class="xg-mini-tag is-blue">对照${String(prevYrRow[1]).slice(2)}：线${prevYrRow[19].toFixed(1)} · 招${prevYrRow[7]}</span>`);
    if (r[11] === 1) flags.push(`<span class="xg-mini-tag is-warn">限党员</span>`);
    if (r[12] === 1) flags.push(`<span class="xg-mini-tag">限男</span>`);
    else if (r[12] === 2) flags.push(`<span class="xg-mini-tag">限女</span>`);
    if ((r[10] & 2) && !(r[10] & 1)) flags.push(`<span class="xg-mini-tag is-blue">限应届</span>`);
    if (r[13] === 1) flags.push(`<span class="xg-mini-tag is-warn">户籍限制</span>`);
    if (item.info.isThreeUnlim) flags.push(`<span class="xg-mini-tag is-warn">⚠ 三不限</span>`);
    if (isSuspiciousLowFinal(r)) flags.push(`<span class="xg-mini-tag is-warn" title="最低分明显低于入面线，疑含面试缺考/0分未标注">⚠ 最低分异常</span>`);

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
            <button type="button" class="xg-fav-btn ${fav ? "is-on" : ""}" data-xg-fav="${esc(id)}" title="收藏">${fav ? "★" : "☆"}</button>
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
            <span class="xg-m-lbl">当年入面线</span>
            <strong class="xg-m-val">${r[19] != null ? r[19].toFixed(1) : "—"}</strong>
            <span class="xg-m-sub">${FILTER.exam === "0" ? "折合百分制" : "300分制"}</span>
          </div>
          <div>
            <span class="xg-m-lbl">${r[21] != null ? "进面考生有效分" : (r[30] ? "笔试名册区间" : "进面考生有效分")}</span>
            <strong class="xg-m-val">${r[21] != null ? `${r[22] != null ? r[22].toFixed(1) : "—"}–${r[21].toFixed(1)}` : (r[30] ? formatPenHiLoRange(r[30]) : (r[24] === "3" ? "无成绩" : "—"))}</strong>
            <span class="xg-m-sub">${r[21] != null ? (r[20] ? `共 ${r[20]} 人${r[26] ? `（剔${r[26]}弃）` : ""}${isSuspiciousLowFinal(r) ? " · 疑含0分" : ""}` : "不含弃考") : (r[30] ? `${esc(r[28] || "笔试")} · 点开看前6名` : (r[24] === "4" ? "暂缺最终成绩" : "不含弃考"))}</span>
          </div>
        </div>
        <div class="xg-jc-flags">${flags.join("")}</div>
        <div class="xg-jc-diag">
          <span>${esc(diag)}</span>
          <b class="xg-jc-more">详情与3年追踪 →</b>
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
            return `<tr class="xg-row" data-xg-idx="${start + i}"><td><div class="xg-cell-main"><div class="xg-row-tags"><span class="xg-chance-pill ${tier.cls}">${tier.label}</span><span class="xg-loc-tag">${r[1]} · ${esc(DATA.cities[r[2]])}</span></div><div class="xg-pos-title">${esc(DATA.depts[r[4]])} · <b>${esc(r[5])}</b></div><div class="xg-pos-sub">${esc(DATA.edu[r[9]])} · ${esc(r[8].slice(0, 38))}</div></div></td>
              <td class="xg-num"><b>${r[7]}</b><span class="xg-sub">人</span></td>
              <td class="xg-num"><b>${it.info.ratio != null ? it.info.ratio.toFixed(1) + ":1" : "—"}</b></td>
              <td class="xg-num"><b>${r[19] != null ? r[19].toFixed(1) : "—"}</b></td>
              <td class="xg-num"><b>${r[21] != null ? `${r[22]?.toFixed(1) ?? "—"}–${r[21].toFixed(1)}` : "—"}</b></td>
              <td class="xg-act" onclick="event.stopPropagation();"><button type="button" class="xg-fav-btn ${fav ? "is-on" : ""}" data-xg-fav="${esc(id)}">${fav ? "★" : "☆"}</button></td></tr>`;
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
            <button type="button" class="btn btn-sm" id="xgBtnExport">导出</button>
          </div>
        </div>
        ${bodyHtml}
        ${totalPages > 1 ? `
          <div class="xg-pager">
            <button type="button" class="btn btn-sm" id="xgPrev" ${FILTER.page <= 1 ? "disabled" : ""}>← 上一页</button>
            <span>第 <b>${FILTER.page}</b> / ${totalPages} 页 · 共 ${total.toLocaleString()} 岗</span>
            <button type="button" class="btn btn-sm" id="xgNext" ${FILTER.page >= totalPages ? "disabled" : ""}>下一页 →</button>
          </div>` : ""}
        <p class="xg-footnote">说明：基于 2024–2026 官方公告及<b>名册补录版</b>（事业单位剔除 407 条非联考/待核及 16 条重复，补录 2,224 岗笔试名册；省考补录 11,930 岗笔试前 10 名成绩）；有效最低分已剔除面试=0/弃考记录。部分年份报名/缴费为阶段性快照，仅适合<b>同年同考</b>横向比较，不预测 2027 岗位与分数。</p>
      </section>`;
  }

  function renderCompareFloatBar() {
    let bar = document.getElementById("xgCmpBar");
    if (!COMPARE_IDS.length) {
      if (bar) bar.remove();
      return;
    }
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

  function openCompareModal() {
    const items = COMPARE_IDS.map((id) => DATA._idx.find((x) => x.id === id)).filter(Boolean).map((info) => ({ info, r: DATA.rows[info.idx] }));
    if (items.length < 2) return;
    let ov = document.getElementById("xgCmpModal");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "xgCmpModal";
      ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal-card xg-modal-card" style="max-width:920px;" role="dialog" aria-modal="true" aria-label="岗位横排对比"><div class="modal-head"><h3>岗位横排 PK 对比（${items.length} 岗）</h3><button class="close-btn" id="xgCloseCmp" type="button">关闭 ✕</button></div><div class="xg-modal-body" id="xgCmpBody"></div></div>`;
      document.body.appendChild(ov);
      ov.addEventListener("click", (e) => { if (e.target === ov) ov.hidden = true; });
      ov.querySelector("#xgCloseCmp").onclick = () => { ov.hidden = true; };
    }
    const rows = [
      ["考试 / 年份", (it) => `${it.r[1]} ${DATA.exams[it.r[0]]}`],
      ["地市 / 区县", (it) => `${DATA.cities[it.r[2]]}${it.r[3] >= 0 ? " · " + DATA.dists[it.r[3]] : ""}`],
      ["招录人数", (it) => `<b>${it.r[7]} 人</b>`],
      ["竞争比（缴费/招）", (it) => it.info.ratio != null ? `<b>${it.info.ratio.toFixed(1)} : 1</b>` : "—"],
      ["历年入面线", (it) => it.r[19] != null ? `<b>${it.r[19].toFixed(2)}</b>` : "—"],
      ["最终有效区间", (it) => it.r[21] != null ? `${it.r[22]?.toFixed(2) ?? "—"} – ${it.r[21].toFixed(2)}${it.r[26] ? `（剔${it.r[26]}弃考）` : ""}` : "无"],
      ["学历 / 类别", (it) => `${DATA.edu[it.r[9]]} · ${DATA.cats[it.r[15]]}`],
      ["政治面貌", (it) => it.r[11] === 1 ? "限中共党员" : "非党员可报"],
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
  }

  function openDetailModal(item) {
    const r = item.r;
    const id = item.info.id;
    let overlay = document.getElementById("xgDetailModal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "xgDetailModal";
      overlay.className = "modal-overlay";
      overlay.innerHTML = `<div class="modal-card xg-modal-card" role="dialog" aria-modal="true" aria-label="岗位详情"><div class="modal-head"><h3 id="xgModalTitle">岗位详情</h3><button class="close-btn" id="xgCloseModal" type="button">关闭 ✕</button></div><div class="xg-modal-body" id="xgModalBody"></div></div>`;
      document.body.appendChild(overlay);
      overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.hidden = true; });
      overlay.querySelector("#xgCloseModal").onclick = () => { overlay.hidden = true; };
    }

    const exLbl = DATA.exams[r[0]];
    const city = DATA.cities[r[2]];
    const dist = r[3] >= 0 ? DATA.dists[r[3]] : "";
    const ratioTxt = item.info.ratio != null ? `${item.info.ratio.toFixed(1)} : 1` : "—";
    const topItems = (r[23] || "").split("|").filter(Boolean).map((seg, idx) => {
      const p = seg.split("/");
      return `<tr><td class="center">第 ${idx + 1} 名</td><td class="center">${esc(p[0] || "—")}</td><td class="center">${esc(p[1] || "—")}</td><td class="center"><b>${esc(p[2] || "—")}</b></td></tr>`;
    }).join("");

    // Multi-year same-department tracker!
    const histIdxs = DEPT_HISTORY[`${r[0]}|${r[2]}|${r[4]}`] || [];
    const histRows = histIdxs.map((hi) => ({ r: DATA.rows[hi], info: DATA._idx[hi] }))
      .sort((a, b) => b.r[1] - a.r[1] || ((a.r[5] === r[5] ? -1 : 1) - (b.r[5] === r[5] ? -1 : 1)))
      .slice(0, 10);

    overlay.querySelector("#xgModalTitle").textContent = `${r[1]} ${exLbl} · ${DATA.depts[r[4]]} · ${r[5]}`;
    overlay.querySelector("#xgModalBody").innerHTML = `
      <div class="xg-det-chips">
        <span class="xg-chance-pill ${getChanceTier(r, item.info).cls}">${getChanceTier(r, item.info).label}</span>
        <span class="xg-loc-tag">${esc(city)}${dist && dist !== city ? ` · ${esc(dist)}` : ""}</span>
        <span class="xg-mini-tag">${esc(DATA.tiers[r[14]])}</span>
        <span class="xg-mini-tag">${esc(DATA.cats[r[15]])}</span>
        <span class="xg-mini-tag">代码 ${esc(r[6] || "—")}</span>
        <button type="button" class="btn btn-sm ${FAVS.has(id) ? "btn-primary" : ""}" id="xgModalFavBtn">${FAVS.has(id) ? "★ 已收藏" : "☆ 收藏"}</button>
        <button type="button" class="btn btn-sm ${COMPARE_IDS.includes(id) ? "btn-primary" : ""}" id="xgModalCmpBtn">${COMPARE_IDS.includes(id) ? "✓ 已加对比" : "＋ 加入对比"}</button>
      </div>
      <div class="xg-det-kpis">
        <div><span>招录人数</span><b>${r[7]} 人</b></div>
        <div><span>报名 / 缴费</span><b>${r[17] ?? "—"} / ${r[18] ?? "—"}</b></div>
        <div><span>竞争比</span><b>${ratioTxt}</b></div>
        <div><span>入面线</span><b>${r[19] != null ? r[19].toFixed(2) : "—"}</b></div>
        <div><span>有效最高/最低</span><b>${r[21] != null ? `${r[21].toFixed(2)} / ${r[22]?.toFixed(2) ?? "—"}` : "无"}</b>${isSuspiciousLowFinal(r) ? `<small class="xg-m-sub" style="color:#D97706;">疑含未标注面试缺考/0分，请优先参考入面线</small>` : (r[26] ? `<small class="xg-m-sub">另含 ${r[26]} 人弃考/缺考</small>` : "")}</div>
      </div>
      <div class="xg-det-sec">
        <h4>报考条件与白话解读</h4>
        <p><b>专业要求：</b>${esc(r[8])}</p>
        <p><b>学历要求：</b>${esc(DATA.edu[r[9]])} · <b>政治面貌：</b>${r[11] === 1 ? "限中共党员" : "非党员可报"} · <b>性别：</b>${["不限", "限男", "限女", "适合男", "适合女"][r[12]] || "不限"}</p>
        <p><b>其他条件与备注：</b>${esc(r[25] || "按当年官方公告通用条件执行")}</p>
      </div>
      ${(r[29] != null || r[30] || r[31]) ? `
        <div class="xg-det-sec">
          <h4>笔试名册与得分概况（口径：${esc(r[28] || "官方公示")}）</h4>
          <p><b>名单人数：</b>${r[29] != null ? `${r[29]} 人` : "—"}${r[30] ? ` ｜ <b>笔试最高 / 最低：</b>${esc(r[30].replace("/", " / "))}` : ""}</p>
          ${r[31] ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;"><span class="xg-mini-tag">笔试前 ${r[31].split("|").length} 名成绩</span>${r[31].split("|").map((sc, k) => `<span class="xg-mini-tag is-blue">#${k + 1} ${esc(sc)}</span>`).join("")}</div>` : ""}
        </div>` : ""}
      ${topItems ? `
        <div class="xg-det-sec">
          <h4>官方最终成绩前 ${Math.min(6, r[23].split("|").length)} 名（笔试 / 面试 / 总成绩）</h4>
          <div class="table-scroll"><table class="mk-cmp-table"><thead><tr><th>名次</th><th>笔试</th><th>面试</th><th>总成绩</th></tr></thead><tbody>${topItems}</tbody></table></div>
        </div>` : ""}
      ${histRows.length >= 2 ? `
        <div class="xg-det-sec">
          <h4>同单位历年招录追踪（2024–2026 共 ${histIdxs.length} 条记录，展示最新 10 条）</h4>
          <div class="table-scroll">
            <table class="mk-cmp-table">
              <thead><tr><th>年份</th><th>岗位名称</th><th>招录</th><th>竞争比</th><th>入面线</th><th>最终分</th></tr></thead>
              <tbody>${histRows.map((h) => `<tr ${h.info.id === id ? 'style="background:var(--accent-soft);"' : ""}><td>${h.r[1]}</td><td>${esc(h.r[5])}</td><td>${h.r[7]}</td><td>${h.info.ratio != null ? h.info.ratio.toFixed(1) + ":1" : "—"}</td><td>${h.r[19] != null ? h.r[19].toFixed(1) : "—"}</td><td>${h.r[21] != null ? `${h.r[22]?.toFixed(1) ?? "—"}–${h.r[21].toFixed(1)}` : "—"}</td></tr>`).join("")}</tbody>
            </table>
          </div>
        </div>` : ""}`;
    overlay.hidden = false;
    overlay.querySelector("#xgModalFavBtn").onclick = (e) => {
      const willAdd = !FAVS.has(id);
      if (willAdd) FAVS.add(id); else FAVS.delete(id);
      saveFavs(id, willAdd);
      e.target.classList.toggle("btn-primary", FAVS.has(id));
      e.target.textContent = FAVS.has(id) ? "★ 已收藏" : "☆ 收藏";
      renderAll();
    };
    overlay.querySelector("#xgModalCmpBtn").onclick = (e) => {
      toggleCompare(id);
      e.target.classList.toggle("btn-primary", COMPARE_IDS.includes(id));
      e.target.textContent = COMPARE_IDS.includes(id) ? "✓ 已加对比" : "＋ 加入对比";
    };
  }

  function toggleCompare(id) {
    const i = COMPARE_IDS.indexOf(id);
    if (i >= 0) COMPARE_IDS.splice(i, 1);
    else if (COMPARE_IDS.length < 4) COMPARE_IDS.push(id);
    else notify("最多同时对比 4 个岗位，请先取消一个。");
    renderAll();
  }

  function renderAll() {
    if (!MOUNT_EL || !DATA) return;
    const { cityStats, matched, counts, yrCompare } = computeAll();
    MOUNT_EL.innerHTML = `
      <div class="xg-header">
        <div>
          <h1 class="view-title">安徽选岗决策台</h1>
          <p class="view-sub">默认展示 <b>安徽省考 · 2026</b>，可一键切换 <b>事业单位联考</b> 并直接对照 2025 / 2024 历年数据。</p>
        </div>
      </div>
      ${renderTopControlDeck(yrCompare)}
      <div class="xg-top-grid">
        <div class="card xg-map-card">${renderMapCard(cityStats)}</div>
        <div class="xg-side-col">
          ${renderProfileCard(counts)}
        </div>
      </div>
      ${renderCityDecisionBanner(cityStats)}
      <div id="xgResultsSlot">${renderResults(matched, counts)}</div>`;
    renderCompareFloatBar();
    bindEvents();
  }

  function refreshPartial(preserveId) {
    if (!MOUNT_EL || !DATA) return;
    const active = preserveId ? document.getElementById(preserveId) : null;
    const pos = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    renderAll();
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
    ACTIVE_TOOLTIP = tooltip;
    if (mapWrap && tooltip) {
      mapWrap.querySelectorAll(".xg-city-g").forEach((g) => {
        const cn = g.dataset.city;
        const showTip = (e) => {
          const cs = CITY_STATS[cn] || { jobs: 0, headcnt: 0, avgRatio: null, avgLine: null, minLine: null, safeCnt: 0 };
          tooltip.innerHTML = `<strong>${esc(cn)}${cs.jobs > 0 && cs.jobs < 30 ? ' <em style="color:#D97706;font-style:normal;font-size:10.5px;">(样本偏少)</em>' : ""}</strong><span>匹配 ${cs.jobs} 岗 / 招 ${cs.headcnt} 人（冷门 ${cs.safeCnt}）</span><span>均比 ${cs.avgRatio ? cs.avgRatio.toFixed(1) + ":1" : "—"} · 线 ${cs.avgLine ? cs.avgLine.toFixed(1) : "—"}</span>`;
          tooltip.hidden = false;
          const rect = mapWrap.getBoundingClientRect();
          const px = (e.clientX || rect.left + rect.width / 2) - rect.left;
          const py = (e.clientY || rect.top + rect.height / 2) - rect.top;
          tooltip.style.left = `${Math.min(rect.width - 180, Math.max(8, px + 14))}px`;
          tooltip.style.top = `${Math.max(8, py - 56)}px`;
        };
        g.addEventListener("pointerenter", showTip);
        g.addEventListener("pointermove", showTip);
        g.addEventListener("pointerleave", () => { tooltip.hidden = true; });
        g.addEventListener("click", () => { FILTER.city = FILTER.city === cn ? "" : cn; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); });
      });
    }

    MOUNT_EL.querySelectorAll("[data-xg-metric]").forEach((b) => { b.onclick = () => { FILTER.mapMetric = b.dataset.xgMetric; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-city]").forEach((b) => { b.onclick = () => { FILTER.city = b.dataset.xgCity; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-exam]").forEach((b) => { b.onclick = () => { FILTER.exam = b.dataset.xgExam; FILTER.cat = "all"; FILTER.mockScore = ""; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-year]").forEach((b) => { b.onclick = () => { FILTER.year = b.dataset.xgYear; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-maj]").forEach((b) => {
      b.onclick = () => {
        const lbl = b.dataset.xgMaj;
        FILTER.majorPreset = FILTER.majorPreset === lbl ? "" : lbl;
        if (FILTER.majorPreset) FILTER.major = "";
        FILTER.page = 1; refreshPartial();
      };
    });
    MOUNT_EL.querySelectorAll("[data-xg-qm]").forEach((b) => { b.onclick = () => { FILTER.quickMode = b.dataset.xgQm; FILTER.page = 1; refreshPartial(); }; });
    MOUNT_EL.querySelectorAll("[data-xg-vm]").forEach((b) => { b.onclick = () => { FILTER.viewMode = b.dataset.xgVm; refreshPartial(); }; });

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
    bindSel("xgSelYear", "year", true); bindSel("xgSelTier", "tier", true); bindSel("xgSelCat", "cat", true); bindSel("xgSelHukou", "hukou", true); bindSel("xgSelBatch", "batch", true);
    bindSel("xgSelSort", "sort", false);

    const bindChk = (id, key, adv) => { const el = document.getElementById(id); if (el) el.onchange = () => { FILTER[key] = el.checked; if (adv) FILTER.advOpen = true; FILTER.page = 1; refreshPartial(); }; };
    bindChk("xgChkUnlim", "includeUnlimited", false); bindChk("xgChkEduCompat", "eduCompat", true); bindChk("xgChkOnlyFinal", "onlyFinal", true);

    const advBox = document.getElementById("xgAdvBox");
    if (advBox) advBox.addEventListener("toggle", () => { FILTER.advOpen = advBox.open; });

    document.getElementById("xgBtnReset")?.addEventListener("click", () => { FILTER = { ...DEFAULT_FILTER }; refreshPartial(); });
    document.getElementById("xgClearCityTop")?.addEventListener("click", () => { FILTER.city = ""; FILTER.dist = ""; FILTER.page = 1; refreshPartial(); });
    document.getElementById("xgPrev")?.addEventListener("click", () => { if (FILTER.page > 1) { FILTER.page--; refreshPartial(); document.getElementById("xgResultsSlot")?.scrollIntoView({ behavior: "smooth" }); } });
    document.getElementById("xgNext")?.addEventListener("click", () => { FILTER.page++; refreshPartial(); document.getElementById("xgResultsSlot")?.scrollIntoView({ behavior: "smooth" }); });
    document.getElementById("xgBtnExport")?.addEventListener("click", exportCsv);

    MOUNT_EL.querySelectorAll(".xg-fav-btn").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.xgFav;
        const willAdd = !FAVS.has(id);
        if (willAdd) FAVS.add(id); else FAVS.delete(id);
        saveFavs(id, willAdd); refreshPartial();
      };
    });
    MOUNT_EL.querySelectorAll(".xg-cmp-btn").forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); toggleCompare(btn.dataset.xgCmp); };
    });
    MOUNT_EL.querySelectorAll(".xg-job-card, .xg-row").forEach((el) => {
      el.onclick = () => { const it = LAST_MATCHED[Number(el.dataset.xgIdx)]; if (it) openDetailModal(it); };
    });
    MOUNT_EL.querySelectorAll("[data-xg-direct-id]").forEach((btn) => {
      btn.onclick = () => {
        const info = DATA._idx.find((x) => x.id === btn.dataset.xgDirectId);
        if (info) openDetailModal({ info, r: DATA.rows[info.idx] });
      };
    });
  }

  function exportCsv() {
    const cap = Math.min(LAST_MATCHED.length, 2000);
    const header = ["年份", "考试类型", "地市", "区县", "单位", "岗位", "代码", "招录人数", "专业", "学历", "类别", "报名", "缴费", "竞争比", "入面线", "最终最高分", "最终最低分"];
    const cell = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [header.map(cell).join(",")];
    for (let i = 0; i < cap; i++) {
      const { r, info } = LAST_MATCHED[i];
      lines.push([r[1], DATA.exams[r[0]], DATA.cities[r[2]], r[3] >= 0 ? DATA.dists[r[3]] : "", DATA.depts[r[4]], r[5], r[6], r[7], r[8], DATA.edu[r[9]], DATA.cats[r[15]], r[17], r[18], info.ratio != null ? info.ratio.toFixed(1) : "", r[19], r[21], r[22]].map(cell).join(","));
    }
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `安徽选岗决策_${FILTER.city || "全省"}_${cap}条.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  window.KG_XUANGANG = {
    mount(el, opts) {
      MOUNT_EL = el;
      // Re-sync from cloud state cleanly if signed in
      FAVS = loadFavs();
      FILTER = loadProfile();
      if (opts && typeof opts.kw === "string" && opts.kw.trim()) {
        FILTER.kw = opts.kw.trim();
        FILTER.advOpen = true;
        FILTER.page = 1;
      }
      ensureDataLoaded().then(() => renderAll()).catch((err) => {
        if (MOUNT_EL) MOUNT_EL.innerHTML = `<div class="card" style="color:var(--crimson);padding:20px;">选岗数据加载失败（${esc(err.message)}），请刷新重试。</div>`;
      });
    },
    destroy() {
      if (ACTIVE_TOOLTIP) ACTIVE_TOOLTIP.hidden = true;
      document.getElementById("xgCmpBar")?.remove();
      MOUNT_EL = null;
    },
  };
})();
