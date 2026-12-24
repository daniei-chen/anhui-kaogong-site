/* 安徽选岗 · 纯函数工具库（SA-03 / KG_XG_UTILS）
 * 契约：docs/CONTRACT_12AGENTS.md 第 2.3 节（10 个冻结方法，签名不得改动）。
 * UMD：浏览器挂 window.KG_XG_UTILS，Node 走 module.exports。
 * 行结构（xg_core.json rows）索引见契约 1.4 节：
 *   r[0] ex 考试类型 0=省考 1=事业单位；r[1] 年份；r[2] 城市索引；r[3] 区县索引；
 *   r[4] 部门/单位索引；r[5] 职位名；r[6] 职位代码；r[7] 招录人数；
 *   r[15] 类别索引；r[17] 报名人数；r[18] 缴费人数；r[19] 入面线；
 *   r[21] fHi 最终总成绩上限；r[22] fLo 最终总成绩下限；r[23] 状态码；r[28] 标志位掩码。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.KG_XG_UTILS = factory();
  }
})(typeof self !== "undefined" ? self : (typeof window !== "undefined" ? window : this), function () {
  "use strict";

  const FL_SCALE_WARN = 32;

  function toNum(v) {
    if (v == null) return NaN;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function round2(v) {
    if (!Number.isFinite(v)) return null;
    return Math.round((v + Number.EPSILON) * 100) / 100;
  }

  function cleanText(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  }

  // 类别名等中文标签：换行/多空格/内部空格一律清除（"综合\n管理" 与 "综合 管理" 归并）。
  function compactText(s) {
    return String(s == null ? "" : s).replace(/\s+/g, "").trim();
  }

  /* ------------------------------------------------------------------ *
   * 1. hasValidFinal(r, FL_SCALE_WARN)
   * 当且仅当 fHi/fLo 均为有限正数（fLo > 0）且未置 FL_SCALE_WARN 时为 true。
   * 注意：入面线 r[19] 是否可比由 hasValidLine 单独判断，FL_SCALE_WARN 不屏蔽入面线。
   * ------------------------------------------------------------------ */
  function hasValidFinal(r, FL_SCALE_WARN) {
    if (!Array.isArray(r)) return false;
    if (r[21] == null || r[22] == null) return false;
    const hi = toNum(r[21]);
    const lo = toNum(r[22]);
    if (!Number.isFinite(hi) || !Number.isFinite(lo)) return false;
    if (!(lo > 0)) return false;
    const warn = FL_SCALE_WARN == null ? 32 : FL_SCALE_WARN;
    if (Number(r[28] || 0) & warn) return false;
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 2. hasValidLine(r) —— 入面线可信：r[19] 为有限正数。
   * 不看 FL_SCALE_WARN：口径待核岗位的入面线仍可单独展示与对照。
   * ------------------------------------------------------------------ */
  function hasValidLine(r) {
    if (!Array.isArray(r)) return false;
    if (r[19] == null) return false;
    const v = toNum(r[19]);
    return Number.isFinite(v) && v > 0;
  }

  /* ------------------------------------------------------------------ *
   * 3. getScaleMeta(r) —— 分制元信息。
   * 省考：入面线 /100，总成绩 /100；事业：入面线 /300，总成绩 /100。
   * ------------------------------------------------------------------ */
  function getScaleMeta(r) {
    const isSk = Array.isArray(r) ? r[0] === 0 : false;
    if (isSk) {
      return {
        exam: "sk",
        lineUnit: "/100",
        lineFullText: "折合百分制 /100",
        finalUnit: "/100",
        finalFullText: "总成绩百分制 /100",
        lineMax: 100,
        penUnitNote: "省考笔试折合百分制"
      };
    }
    return {
      exam: "sy",
      lineUnit: "/300",
      lineFullText: "职测+综应满分300",
      finalUnit: "/100",
      finalFullText: "总成绩百分制 /100",
      lineMax: 300,
      penUnitNote: "事业单位入面线为300分制，总成绩为百分制"
    };
  }

  /* ------------------------------------------------------------------ *
   * 4. formatFinalRange(r, FL_SCALE_WARN) —— 最终总成绩区间文案。
   * 不可信返回 "口径待核"；可信返回 "lo–hi"（两位小数，无浮点长尾）。
   * ------------------------------------------------------------------ */
  function formatFinalRange(r, FL_SCALE_WARN) {
    if (!hasValidFinal(r, FL_SCALE_WARN)) return "口径待核";
    const lo = toNum(r[22]);
    const hi = toNum(r[21]);
    return lo.toFixed(2) + "–" + hi.toFixed(2);
  }

  /* ------------------------------------------------------------------ *
   * 5. getChanceTier(r, meta) —— 几率牌分级。
   * 状态码："3" 已取消 / "2" 未达开考无进面（灰牌，不进冷门推荐）/
   *         "5" 部分成绩待核（琥珀牌）。
   * 其余按缴费比（优先 meta.ratio，其次 r[18]/r[7]，再退 r[17]/r[7]）分级。
   * 返回 { code, label, badgeClass, isColdEligible, isSafeEligible, note, ratio }。
   * ------------------------------------------------------------------ */
  function getChanceTier(r, meta) {
    meta = meta || {};
    const stat = Array.isArray(r) ? String(r[23]) : "";

    if (stat === "3") {
      return { code: "cancel", label: "已取消", badgeClass: "is-cancel",
        isColdEligible: false, isSafeEligible: false, note: "", ratio: null };
    }
    if (stat === "2") {
      return { code: "no_entry", label: "未达开考/无进面", badgeClass: "is-none",
        isColdEligible: false, isSafeEligible: false, note: "官方已核无进面/未达开考", ratio: null };
    }
    if (stat === "5") {
      return { code: "partial", label: "部分成绩待核", badgeClass: "is-warn",
        isColdEligible: false, isSafeEligible: false, note: "部分成绩待核，暂不纳入推荐", ratio: null };
    }

    const hc = Array.isArray(r) ? toNum(r[7]) : NaN;
    let ratio = NaN;
    let note = "";

    if (Number.isFinite(toNum(meta.ratio))) {
      ratio = toNum(meta.ratio);
      note = "按传入竞争比";
    } else if (Number.isFinite(hc) && hc > 0) {
      const paid = Array.isArray(r) ? toNum(r[18]) : NaN;
      if (Number.isFinite(paid) && paid >= 0) {
        ratio = paid / hc;
        note = "按缴费人数/招录人数";
      } else {
        const sign = Array.isArray(r) ? toNum(r[17]) : NaN;
        if (Number.isFinite(sign) && sign >= 0) {
          ratio = sign / hc;
          note = "按报名人数估算（缴费人数缺失）";
        }
      }
    }

    if (!Number.isFinite(ratio) || ratio < 1) {
      return { code: "unknown", label: "暂无竞争数据", badgeClass: "is-muted",
        isColdEligible: false, isSafeEligible: false, note: "缺少缴费/报名快照，竞争比不可估",
        ratio: Number.isFinite(ratio) ? round2(ratio) : null };
    }

    let code, label, badgeClass;
    if (ratio <= 10) { code = "cold"; label = "低竞争"; badgeClass = "is-cold"; }
    else if (ratio <= 20) { code = "safe"; label = "稳妥"; badgeClass = "is-safe"; }
    else if (ratio <= 40) { code = "normal"; label = "适中"; badgeClass = "is-normal"; }
    else { code = "hot"; label = "激烈"; badgeClass = "is-hot"; }

    const eligible = stat === "1";
    return {
      code,
      label,
      badgeClass,
      isColdEligible: code === "cold" && eligible,
      isSafeEligible: ["cold", "safe", "normal"].indexOf(code) >= 0 && eligible,
      note,
      ratio: round2(ratio)
    };
  }

  /* 全省分考试类型×年份的有效入面线均值（供净热度校正）。
   * 优先用 ctx.provAvg 传入的 { "0_2025": 68.2, ... }；缺失时内部从 allRows 计算。 */
  function buildProvAvg(allRows, ctx) {
    const avg = {};
    if (ctx && ctx.provAvg && typeof ctx.provAvg === "object") {
      Object.keys(ctx.provAvg).forEach(function (k) { avg[k] = toNum(ctx.provAvg[k]); });
    }
    const agg = {};
    (Array.isArray(allRows) ? allRows : []).forEach(function (r) {
      if (!Array.isArray(r) || !hasValidLine(r)) return;
      const key = r[0] + "_" + r[1];
      if (!agg[key]) agg[key] = { sum: 0, cnt: 0 };
      agg[key].sum += toNum(r[19]);
      agg[key].cnt += 1;
    });
    Object.keys(agg).forEach(function (k) {
      if (!Number.isFinite(avg[k]) && agg[k].cnt > 0) avg[k] = agg[k].sum / agg[k].cnt;
    });
    return avg;
  }

  /* ------------------------------------------------------------------ *
   * 6. buildRefCapsules(allRows, targetRow, ctx) —— 跨年对照胶囊（最多 3 条）。
   * 池：同考试类型、同城市、年份更早、未取消、入面线可信、同单位。
   * 优先级：same_code 同码 > similar 同名同类 > unit_cat 同单位同类 > unit_mean 单位整体均参。
   * 绝不跨单位乱回退；找不到合格往年岗返回 []。
   * ctx: { depts: DATA.depts, cities: DATA.cities, provAvg: { "0_2025": 68.2 } }
   * ------------------------------------------------------------------ */
  function buildRefCapsules(allRows, targetRow, ctx) {
    ctx = ctx || {};
    if (!Array.isArray(allRows) || !Array.isArray(targetRow)) return [];

    const tEx = targetRow[0];
    const tCi = targetRow[2];
    const tDp = targetRow[4];
    const tYear = toNum(targetRow[1]);
    const tCode = targetRow[6];
    const tPos = targetRow[5];
    const tCat = targetRow[15];
    const tLine = toNum(targetRow[19]);
    const depts = ctx.depts;
    const cities = ctx.cities;
    const provAvg = buildProvAvg(allRows, ctx);

    function sameUnit(r) {
      if (Number.isFinite(toNum(tDp)) && toNum(tDp) >= 0) {
        return toNum(r[4]) === toNum(tDp);
      }
      if (depts && depts[r[4]] != null && depts[tDp] != null) {
        return cleanText(depts[r[4]]) === cleanText(depts[tDp]);
      }
      return false;
    }

    const pool = allRows.filter(function (r) {
      if (!Array.isArray(r)) return false;
      if (r[0] !== tEx || r[2] !== tCi) return false;
      if (!Number.isFinite(toNum(r[1])) || toNum(r[1]) >= tYear) return false;
      if (r[23] === "3") return false;
      if (!hasValidLine(r)) return false;
      return sameUnit(r);
    });

    function classify(r) {
      if (r[6] != null && String(r[6]) === String(tCode)) return "same_code";
      if (r[5] === tPos && r[15] === tCat) return "similar";
      if (r[15] === tCat) return "unit_cat";
      return "unit_mean";
    }

    const KIND_LABEL = {
      same_code: "同码参考",
      similar: "相似岗",
      unit_cat: "单位同类参考",
      unit_mean: "单位整体均参"
    };
    const PRIORITY = ["same_code", "similar", "unit_cat", "unit_mean"];
    const groups = { same_code: [], similar: [], unit_cat: [], unit_mean: [] };
    pool.forEach(function (r) { groups[classify(r)].push(r); });

    function lineOf(r) { return toNum(r[19]); }

    function medianOf(list) {
      if (list.length === 0) return null;
      const sorted = list.slice().sort(function (a, b) { return lineOf(a) - lineOf(b); });
      return sorted[Math.floor((sorted.length - 1) / 2)];
    }

    // 每组挑代表：同码/相似岗取最新年份；同类/整体均参取中位线代表岗。
    const reps = [];
    const seen = new Set();
    function pushRep(r) {
      if (!r) return;
      const key = r[1] + "|" + r[6];
      if (seen.has(key)) return;
      seen.add(key);
      reps.push(r);
    }

    PRIORITY.forEach(function (kind) {
      const list = groups[kind];
      if (kind === "unit_cat" || kind === "unit_mean") {
        pushRep(medianOf(list));
      } else {
        list.slice().sort(function (a, b) {
          return toNum(b[1]) - toNum(a[1]) || lineOf(b) - lineOf(a);
        }).forEach(pushRep);
      }
    });

    const capsules = [];
    reps.slice(0, 3).forEach(function (r) {
      const line = lineOf(r);
      const avgKey = r[0] + "_" + r[1];
      const avg = provAvg[avgKey];
      const netDelta = Number.isFinite(avg) ? round2(line - avg) : null;
      capsules.push({
        kind: classify(r),
        kindLabel: KIND_LABEL[classify(r)],
        year: toNum(r[1]),
        code: r[6] == null ? "" : String(r[6]),
        title: cleanText(r[5]),
        line: round2(line),
        netDelta: netDelta,
        cityName: cities && cities[r[2]] != null ? cities[r[2]] : "",
        deltaVsTarget: Number.isFinite(tLine) ? round2(tLine - line) : null
      });
    });
    return capsules;
  }

  /* ------------------------------------------------------------------ *
   * 7. buildHistoryTrace(allRows, targetRow, ctx) —— 同单位历年追踪。
   * 池：同考试类型、同单位、未取消（含 targetRow 自身）。
   * primary 最多 5 条：第 1 条为目标岗；按年份覆盖优先（2025/2024 优先，
   * 同年内 同代码 > 同名 > 同类），保证往年年份不被 2026 记录挤掉。
   * extra：剩余同单位记录，按年份降序。
   * ------------------------------------------------------------------ */
  function buildHistoryTrace(allRows, targetRow, ctx) {
    if (!Array.isArray(allRows) || !Array.isArray(targetRow)) {
      return { primary: [], extra: [], sameUnitTotal: 0 };
    }
    const tEx = targetRow[0];
    const tDp = targetRow[4];
    const tCode = targetRow[6];
    const tPos = targetRow[5];
    const tCat = targetRow[15];

    const pool = allRows.filter(function (r) {
      return Array.isArray(r) && r[0] === tEx && r[4] === tDp && r[23] !== "3";
    });

    const score = function (r) {
      let s = 0;
      if (r[6] != null && String(r[6]) === String(tCode)) s += 3;
      if (r[5] === tPos) s += 2;
      if (r[15] === tCat) s += 1;
      return s;
    };

    const chosen = new Set([targetRow]);
    const primary = [targetRow];
    const rest = pool.filter(function (r) { return r !== targetRow; });

    const byYear = new Map();
    rest.forEach(function (r) {
      const y = toNum(r[1]);
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(r);
    });

    function yearRank(y) {
      if (y === 2025) return 0;
      if (y === 2024) return 1;
      if (y === 2026) return 2;
      return 3;
    }
    const years = Array.from(byYear.keys()).sort(function (a, b) {
      return yearRank(a) - yearRank(b) || b - a;
    });

    // 第一轮：每个往年年份先选一条最佳代表，保证年份覆盖。
    years.forEach(function (y) {
      if (primary.length >= 5) return;
      const best = byYear.get(y).slice().sort(function (a, b) {
        return score(b) - score(a) || toNum(b[1]) - toNum(a[1]);
      })[0];
      if (best && !chosen.has(best)) {
        chosen.add(best);
        primary.push(best);
      }
    });

    // 第二轮：剩余名额按综合相似度补满。
    if (primary.length < 5) {
      rest.filter(function (r) { return !chosen.has(r); })
        .sort(function (a, b) {
          return score(b) - score(a) || toNum(b[1]) - toNum(a[1]);
        })
        .forEach(function (r) {
          if (primary.length >= 5) return;
          chosen.add(r);
          primary.push(r);
        });
    }

    const extra = pool.filter(function (r) { return !chosen.has(r); })
      .sort(function (a, b) { return toNum(b[1]) - toNum(a[1]); });

    return { primary: primary, extra: extra, sameUnitTotal: pool.length };
  }

  /* ------------------------------------------------------------------ *
   * 8. computeCityQuantiles(rows, metricFn) —— 城市竞争指标分位映射 0–100。
   * 输入：[{ ci, value }] 数组；若传 metricFn，则 metricFn(row) 取指标值。
   * n 个城市按值均匀铺开到 0..100（最低 0、最高 100），消除极值压缩。
   * 返回 Map<ci, { q, value }>。
   * ------------------------------------------------------------------ */
  function computeCityQuantiles(rows, metricFn) {
    const map = new Map();
    const agg = new Map();
    (Array.isArray(rows) ? rows : []).forEach(function (o) {
      if (o == null) return;
      const ci = o.ci;
      const value = metricFn ? metricFn(o) : o.value;
      const v = toNum(value);
      if (ci == null || !Number.isFinite(v)) return;
      if (!agg.has(ci)) agg.set(ci, { sum: 0, cnt: 0 });
      const it = agg.get(ci);
      it.sum += v;
      it.cnt += 1;
    });

    const entries = Array.from(agg.entries()).map(function ([ci, it]) {
      return { ci: ci, value: it.cnt > 0 ? it.sum / it.cnt : NaN };
    }).filter(function (e) { return Number.isFinite(e.value); });

    entries.sort(function (a, b) { return a.value - b.value; });
    const n = entries.length;
    entries.forEach(function (e, i) {
      const q = n <= 1 ? 50 : Math.round((i / (n - 1)) * 100);
      map.set(e.ci, { q: q, value: round2(e.value) });
    });
    return map;
  }

  /* ------------------------------------------------------------------ *
   * 9. pickContrastText(bgColor) —— WCAG 对比度选字色。
   * 解析 #rgb / #rrggbb / rgb(...)，分别算与 #18181B、#FFFFFF 的对比度，
   * 返回对比度更高者；两者都 <4.5 时仍返回较高者。
   * ------------------------------------------------------------------ */
  function parseColor(bg) {
    if (typeof bg !== "string") return null;
    let s = bg.trim();
    let m = s.match(/^#([0-9a-fA-F]{3})$/);
    if (m) {
      const h = m[1];
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    m = s.match(/^#([0-9a-fA-F]{6})$/);
    if (m) {
      const h = m[1];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    m = s.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/);
    if (m) {
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    }
    return null;
  }

  function relLuminance(r, g, b) {
    function chan(v) {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
  }

  function contrast(L1, L2) {
    const hi = Math.max(L1, L2);
    const lo = Math.min(L1, L2);
    return (hi + 0.05) / (lo + 0.05);
  }

  function pickContrastText(bgColor) {
    const rgb = parseColor(bgColor);
    if (!rgb) return "#18181B";
    const Lbg = relLuminance(rgb[0], rgb[1], rgb[2]);
    const Ldark = relLuminance(0x18, 0x18, 0x1b);
    const Lwhite = relLuminance(255, 255, 255);
    const darkCr = contrast(Lbg, Ldark);
    const whiteCr = contrast(Lbg, Lwhite);
    return darkCr >= whiteCr ? "#18181B" : "#FFFFFF";
  }

  /* ------------------------------------------------------------------ *
   * 10a. cleanCatOptions(cats) —— 类别下拉合并清洗。
   * 返回 [{ value, label, values }]：value 为首个原始索引，values 为同显示名全部索引。
   * ------------------------------------------------------------------ */
  function cleanCatOptions(cats) {
    const arr = Array.isArray(cats) ? cats : [];
    const groups = new Map();
    arr.forEach(function (raw, i) {
      const label = compactText(raw);
      if (!label) return;
      if (!groups.has(label)) groups.set(label, { value: i, label: label, values: [] });
      groups.get(label).values.push(i);
    });
    return Array.from(groups.values()).sort(function (a, b) {
      return a.label.localeCompare(b.label, "zh");
    });
  }

  /* ------------------------------------------------------------------ *
   * 10b. cleanDistOptions(dists, selectedCityIdx, rows, cities) —— 区县下拉清洗。
   * 选具体市时只列该市 rows 中出现过的区县；剥离市名前缀（"淮南市田家庵区"→"田家庵区"），
   * 同显示名合并 values。selectedCityIdx 为 'all'/空时返回全部非空区县。
   * ------------------------------------------------------------------ */
  function cleanDistOptions(dists, selectedCityIdx, rows, cities) {
    const distsArr = Array.isArray(dists) ? dists : [];
    const all = selectedCityIdx == null || selectedCityIdx === "" || selectedCityIdx === "all";
    const cityIdx = all ? null : Number(selectedCityIdx);

    let indices;
    if (all || !Number.isFinite(cityIdx)) {
      indices = distsArr.map(function (_, i) { return i; });
    } else {
      indices = [];
      const seen = new Set();
      (Array.isArray(rows) ? rows : []).forEach(function (r) {
        if (Array.isArray(r) && r[2] === cityIdx && toNum(r[3]) >= 0 && !seen.has(r[3])) {
          seen.add(r[3]);
          indices.push(r[3]);
        }
      });
    }

    const cityName = cities && Number.isFinite(cityIdx) ? cleanText(cities[cityIdx]) : null;

    const groups = new Map();
    indices.forEach(function (di) {
      const raw = distsArr[di];
      if (raw == null) return;
      let label = cleanText(raw);
      if (cityName && label.startsWith(cityName)) label = label.slice(cityName.length).trim();
      if (!label) return;
      if (!groups.has(label)) groups.set(label, { label: label, values: [] });
      groups.get(label).values.push(di);
    });

    return Array.from(groups.values()).sort(function (a, b) {
      return a.label.localeCompare(b.label, "zh");
    });
  }

  return {
    FL_SCALE_WARN: FL_SCALE_WARN,
    hasValidFinal: hasValidFinal,
    hasValidLine: hasValidLine,
    getScaleMeta: getScaleMeta,
    formatFinalRange: formatFinalRange,
    getChanceTier: getChanceTier,
    buildRefCapsules: buildRefCapsules,
    buildHistoryTrace: buildHistoryTrace,
    computeCityQuantiles: computeCityQuantiles,
    pickContrastText: pickContrastText,
    cleanCatOptions: cleanCatOptions,
    cleanDistOptions: cleanDistOptions
  };
});
