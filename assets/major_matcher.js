/* 安徽选岗 · 官方专业目录树匹配器（UMD：浏览器与 Node 共用同一套纯逻辑）
 * 原则：绝不裸 includes 子串匹配专业；按学历切段 -> 切条款 -> 目录层级判定。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.KG_MAJOR_MATCHER = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MEN_NAMES = ["哲学", "经济学", "法学", "教育学", "文学", "历史学", "理学", "工学", "农学", "医学", "管理学", "艺术学"];
  const MEN_SET = new Set(MEN_NAMES);
  const MAJ_SHIELD = "⟦D1⟧";
  const MAJ_SHIELD2 = "⟦D2⟧";
  const MAJ_SHIELD3 = "⟦D3⟧";
  const MAJ_SHIELD4 = "⟦D4⟧";
  const MAJ_SHIELD5 = "⟦D5⟧";
  const MAJ_SHIELD6 = "⟦D6⟧";
  const MAJ_SHIELD7 = "⟦D7⟧";
  const MAJ_SHIELD8 = "⟦D8⟧";
  const MAJ_SHIELD9 = "⟦D9⟧";

  // 官方新旧/简繁一一等价专业名（仅限无歧义对照，不扩大范围）
  const EQUIV_NAMES = {
    "会计": ["会计学"],
    "会计学": ["会计"],
    "汉语国际教育": ["国际中文教育"],
    "国际中文教育": ["汉语国际教育"],
    "城市规划": ["城乡规划"],
    "城乡规划": ["城市规划"],
  };

  const EDU_LABEL_RE = /(\d+\s*[.、]\s*)?(本\s*科\s*专业|专\s*科\s*专业|大\s*专\s*专业|研\s*究\s*生\s*专业|博\s*士\s*研\s*究\s*生\s*专业|硕\s*士\s*研\s*究\s*生|本\s*科|专\s*科|大\s*专|硕\s*士|博\s*士|博\s*士\s*研\s*究\s*生|研\s*究\s*生)(?:[（(][^）)]{0,14}[）)]|\x00P\d+\x00)?\s*[：:]/g;

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function escapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // 12 个方向分类片：classes 为标准专业类名精确集合，majors 为类成员之外补充的同方向具体专业全称；
  // 不含任何裸关键词子串（不用“网络/软件/公安”等去误配），门类条款与纯不限条款不计入方向匹配。
  const MAJOR_CHIP_DEFS = [
    {
      key: "jsj", label: "计算机",
      classes: ["计算机类"],
      majors: ["计算机科学与技术", "软件工程", "网络工程", "信息安全", "物联网工程", "数字媒体技术", "人工智能", "智能科学与技术", "数据科学与大数据技术", "网络空间安全", "区块链工程", "空间信息与数字技术", "电子与计算机工程", "计算机应用技术", "计算机应用工程", "网络工程技术", "软件工程技术"],
    },
    {
      key: "faxue", label: "法学",
      classes: ["法学类"],
      majors: ["法学", "知识产权", "监狱学", "国际法", "纪检监察", "纪检监察学", "信用风险管理与法律防控", "国际经贸规则", "司法鉴定学", "司法警察学", "社区矫正"],
    },
    {
      key: "caikuai", label: "财会审计",
      classes: ["财务会计类", "财政税务类"],
      majors: ["会计学", "财务管理", "审计学", "财政学", "税收学", "大数据与会计", "大数据与财务管理", "大数据与审计", "会计信息管理", "资产评估与管理", "会计"],
    },
    {
      key: "zhongwen", label: "中文新闻",
      classes: ["中国语言文学类", "新闻传播学类"],
      majors: ["汉语言文学", "汉语言", "秘书学", "新闻学", "传播学", "网络与新媒体", "广播电视学", "广告学", "编辑出版学", "汉语国际教育", "中国语言与文化", "应用语言学", "古典文献学", "数字人文", "网络新闻与传播"],
    },
    {
      key: "jingji", label: "经济金融",
      classes: ["经济学类", "金融学类", "经济与贸易类", "金融类", "经济贸易类", "应用统计类"],
      majors: ["经济学", "国民经济管理", "经济统计学", "商务经济学", "金融学", "金融工程", "保险学", "投资学", "国际经济与贸易", "贸易经济", "国际商务", "经济与金融", "金融数学", "数字经济"],
    },
    {
      key: "guanli", label: "管理行政",
      classes: ["公共管理类", "工商管理类", "管理科学与工程类", "电子商务类", "物流类", "旅游类", "公共事业类"],
      majors: ["行政管理", "公共事业管理", "社会工作", "人力资源管理", "市场营销", "工商企业管理", "旅游管理", "物流管理", "工程管理", "工程造价", "信息管理与信息系统", "土地资源管理", "公共事务管理", "现代文秘"],
    },
    {
      key: "jixie", label: "机械电子",
      classes: ["机械类", "自动化类", "电气类", "机电设备类", "电子信息类", "通信类", "仪器类", "材料类", "能源动力类", "机械设计制造类"],
      majors: ["机械工程", "机械设计制造及其自动化", "机械电子工程", "车辆工程", "电气工程及其自动化", "自动化", "电子信息工程", "通信工程", "测控技术与仪器", "材料科学与工程", "智能制造工程", "机器人工程", "材料成型及控制工程", "能源与动力工程", "光电信息科学与工程", "工业设计"],
    },
    {
      key: "tujian", label: "土建水利",
      classes: ["土木类", "建筑类", "水利类", "水利工程与管理类", "测绘类", "测绘地理信息类", "交通运输类", "道路运输类", "建筑设计类", "土建施工类", "建设工程管理类", "市政工程类"],
      majors: ["土木工程", "建筑学", "城乡规划", "水利水电工程", "水文与水资源工程", "给排水科学与工程", "测绘工程", "交通工程", "道路桥梁与渡河工程", "工程管理", "工程造价", "风景园林", "港口航道与海岸工程", "建筑环境与能源应用工程", "建筑电气与智能化", "城市地下空间工程", "工程地质勘查", "水文与工程地质"],
    },
    {
      key: "yixue", label: "医学药学",
      classes: ["临床医学类", "医学技术类", "护理类", "护理学类", "药学类", "中医药类", "公共卫生与卫生管理类", "口腔医学类", "基础医学类", "中西医结合类", "康复治疗类"],
      majors: ["临床医学", "护理学", "护理", "药学", "中药学", "预防医学", "医学影像学", "口腔医学", "麻醉学", "医学检验技术", "医学影像技术", "卫生检验与检疫", "康复治疗学", "中医学", "针灸推拿学", "中西医临床医学", "临床药学", "眼视光医学", "儿科学", "助产学"],
    },
    {
      key: "jiaoyu", label: "教育体育",
      classes: ["教育学类", "体育学类", "教育类", "心理学类"],
      majors: ["教育学", "学前教育", "小学教育", "教育技术学", "体育教育", "运动训练", "社会体育指导与管理", "心理学", "应用心理学", "汉语国际教育", "科学教育", "特殊教育", "职业技术教育", "运动人体科学", "运动康复"],
    },
    {
      key: "nonglin", label: "农林食品",
      classes: ["植物生产类", "林学类", "动物生产类", "动物医学类", "自然保护与环境生态类", "水产类", "草学类", "农业类", "畜牧业类", "林业类", "渔业类", "食品科学与工程类", "食品类", "农业工程类"],
      majors: ["农学", "园艺", "植物保护", "动物医学", "动物科学", "林学", "园林", "水产养殖学", "食品科学与工程", "食品质量与安全", "生态学", "农业资源与环境", "动植物检疫", "森林保护", "水土保持与荒漠化防治", "茶学", "畜牧兽医", "现代农业技术", "园艺技术", "林业技术", "食品营养与健康"],
    },
    {
      key: "unlimited", label: "不限专业", unlim: true, classes: [], majors: [],
    },
  ];

  function splitTopLevel(input, mode) {
    const s = String(input == null ? "" : input)
      .replace(/土木、水利与交通工程/g, MAJ_SHIELD)
      .replace(/土木、水利与海洋工程/g, MAJ_SHIELD2)
      .replace(/矿物学、岩石学、矿床学/g, MAJ_SHIELD3)
      .replace(/供热、供燃气、通风及空调工程/g, MAJ_SHIELD4)
      .replace(/港口、海岸及近海工程/g, MAJ_SHIELD5)
      .replace(/导航、制导与控制/g, MAJ_SHIELD6)
      .replace(/人口、资源与环境经济学/g, MAJ_SHIELD7)
      .replace(/粮食、油脂及植物蛋白工程/g, MAJ_SHIELD8)
      .replace(/图书馆、情报与档案管理/g, MAJ_SHIELD9);
    const out = [];
    let buf = "";
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "（" || ch === "(") depth++;
      else if (ch === "）" || ch === ")") depth = Math.max(0, depth - 1);
      const isSep = mode === "|" ? ch === "|" : (depth === 0 && (ch === "、" || ch === "," || ch === "，" || ch === ";" || ch === "；"));
      if (isSep) {
        if (buf.trim()) out.push(buf.trim());
        buf = "";
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out.map((x) => x
      .replace(new RegExp(MAJ_SHIELD, "g"), "土木、水利与交通工程")
      .replace(new RegExp(MAJ_SHIELD2, "g"), "土木、水利与海洋工程")
      .replace(new RegExp(MAJ_SHIELD3, "g"), "矿物学、岩石学、矿床学")
      .replace(new RegExp(MAJ_SHIELD4, "g"), "供热、供燃气、通风及空调工程")
      .replace(new RegExp(MAJ_SHIELD5, "g"), "港口、海岸及近海工程")
      .replace(new RegExp(MAJ_SHIELD6, "g"), "导航、制导与控制")
      .replace(new RegExp(MAJ_SHIELD7, "g"), "人口、资源与环境经济学")
      .replace(new RegExp(MAJ_SHIELD8, "g"), "粮食、油脂及植物蛋白工程")
      .replace(new RegExp(MAJ_SHIELD9, "g"), "图书馆、情报与档案管理"));
  }

  function normSpaces(s) {
    return String(s == null ? "" : s).replace(/[\u00a0\s]+/g, " ").trim();
  }

  // 括号外的空格视为条款分隔（部分岗位条款用空格/换行而非顿号分隔）；括号内空格保留。
  function splitSpaceTokens(piece) {
    const out = [];
    let buf = "";
    let depth = 0;
    for (let i = 0; i < piece.length; i++) {
      const ch = piece[i];
      if (ch === "（" || ch === "(") depth++;
      else if (ch === "）" || ch === ")") depth = Math.max(0, depth - 1);
      if ((ch === " " || ch === "\t" || ch === "\u3000") && depth === 0) {
        if (buf.trim()) out.push(buf.trim());
        buf = "";
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  function stripParens(s) {
    let t = String(s || "");
    let prev = "";
    // 迭代剥离（含嵌套括号），直到不再变化；残留括号字符一并清除
    while (t !== prev) {
      prev = t;
      t = t.replace(/[（(][^（）()]*[）)]/g, " ");
    }
    t = t.replace(/[（）()]/g, " ");
    return t;
  }

  function normMajorToken(s) {
    return String(s || "").replace(/\s+/g, "").replace(/[。.,，、;；]+$/, "");
  }

  function detectCondType(text) {
    const t = String(text || "");
    if (/退役/.test(t)) return "retire";
    if (/法律职业资格|法律职业资格证|A证|A类证书/.test(t)) return "certA";
    if (/研究生|硕士/.test(t) && /不限专业|专业不限/.test(t)) return "grad";
    return "other";
  }

  function createMatcher(dict) {
    if (!dict) throw new Error("KAOGONG_MAJOR_DICT is required");
    const pureMen = new Set(dict.pureMen || []);
    const menAliasClasses = dict.menAliasClasses || {};
    const codes = dict.codes || {};
    const clauseCache = new Map();
    const LEVEL_LABELS = new Set([
      "本科", "专科", "大专", "研究生", "硕士", "博士", "硕士研究生", "博士研究生",
      "本科专业", "专科专业", "大专专业", "研究生专业", "大专本科研究生",
    ]);

    const codeByMajor = {};
    Object.keys(codes).forEach((c) => {
      const it = codes[c];
      if (it.k === "m" && !codeByMajor[it.n]) codeByMajor[it.n] = c;
    });

    function classifyClause(rawClause) {
      const keyRaw = String(rawClause == null ? "" : rawClause).trim();
      if (clauseCache.has(keyRaw)) return clauseCache.get(keyRaw);
      let obj;
      const cleaned = keyRaw
        .replace(/^\s*\d+\s*[.、]\s*/, "")
        .replace(/^[;；、,，\s]+/, "")
        .replace(/[。.,，、;；\s]+$/, "")
        .trim();

      if (!cleaned || cleaned.length > 120) {
        obj = { raw: keyRaw, norm: cleaned, kind: "unknown", key: cleaned };
      } else if (LEVEL_LABELS.has(cleaned.replace(/\s+/g, ""))) {
        obj = { raw: keyRaw, norm: cleaned, kind: "label", key: cleaned };
      } else if (/上述专业|相近专业|本科专业为|研究生专业为|所学专业|为上述|^含法律$/.test(cleaned)) {
        obj = { raw: keyRaw, norm: cleaned, kind: "note", key: cleaned };
      } else if (/^(专业不限|不限专业|不限)$/.test(cleaned)) {
        obj = { raw: keyRaw, norm: cleaned, kind: "unlim", key: cleaned };
      } else if (/不限专业|专业不限/.test(cleaned) && cleaned.length > 5) {
        // 括号外仍可能保留主专业（如“人民武装专业（退役军人可不限）”）：生成独立 baseClause 供非放宽者按原专业匹配
        const outside = stripParens(cleaned).replace(/，.*$/, "").replace(/具有.*$/, "").trim();
        const outsideNorm = outside.replace(/专业$/, "");
        let baseClause = null;
        if (outsideNorm.length >= 2 && outsideNorm.length <= 24 && !/不限/.test(outsideNorm)) {
          const bc = classifyClause(outside + (outside.endsWith("专业") ? "" : ""));
          if (bc.kind === "exact" || bc.kind === "class" || bc.kind === "men") baseClause = bc;
        }
        obj = { raw: keyRaw, norm: normMajorToken(stripParens(cleaned)), kind: "cond_unlim", condType: detectCondType(cleaned), key: cleaned, baseClause };
      } else {
        const parenMatch = keyRaw.match(/[（(][^（）()]*[）)]/g) || [];
        const parenText = parenMatch.join(" ");
        const excludeT = /不含特设/.test(parenText) || /不含特设/.test(keyRaw);
        // 纯代码条款（如 080901 或 0809）
        const codeOnly = cleaned.replace(/[\s专业]/g, "").match(/^(\d{6}K?|\d{4})$/i);
        if (codeOnly) {
          const code = codeOnly[1].toUpperCase();
          const hit = codes[code] || codes[code.slice(0, 4)];
          if (hit) {
            obj = hit.k === "m"
              ? { raw: keyRaw, norm: hit.n, kind: "exact", key: hit.n, code, excludeT }
              : (hit.k === "c" ? { raw: keyRaw, norm: hit.n, kind: "class", key: hit.n, code, memberSet: new Set((dict.classes[hit.n] || {}).members || []), excludeT } : { raw: keyRaw, norm: hit.n, kind: "disc", key: hit.n, code });
          } else {
            obj = { raw: keyRaw, norm: code, kind: "unknown", key: code };
          }
        } else {
          let body = stripParens(cleaned).replace(/\s+/g, "").replace(/^(一级学科|二级学科|学科门类)[:：]/, "").replace(/\d{4,6}K?/gi, "");
          body = body.replace(/(门类)\d{2}$/, "$1");
          // 门类名 + 2 位门类代码（如“经济学02”“农学09”“管理学12”），以及前缀代码“02经济学”
          body = body.replace(new RegExp("(" + MEN_NAMES.join("|") + ")类?\\s*\\d{2}$"), "$1");
          body = body.replace(new RegExp("^\\d{2}\\s*(" + MEN_NAMES.join("|") + ")"), "$1");
          body = body.replace(/[。.,，、;；]+$/, "");
          if (body === "法学法律") body = "法学";
          let norm = body;
          while (norm.endsWith("专业")) {
            const coreP = norm.slice(0, -2);
            if (dict.majors[coreP] || dict.classes[coreP] || dict.aliases[coreP] || dict.disciplines[coreP] || coreP === "人民武装") {
              norm = coreP;
            } else break;
          }
          if (norm.endsWith("专业硕士")) {
            const core = norm.slice(0, -4);
            if (dict.majors[core] || dict.classes[core]) norm = core;
          } else if (norm.endsWith("硕士")) {
            const core = norm.slice(0, -2);
            if (dict.majors[core]) norm = core;
          }
          const bodyCode = (cleaned.match(/\d{6}K?/) || [])[0];
          const codeHit = bodyCode ? (codes[bodyCode.toUpperCase()] || codes[bodyCode.slice(0, 4)]) : null;
          if (norm in menAliasClasses) {
            obj = { raw: keyRaw, norm, kind: "men", key: menAliasClasses[norm], excludeT };
          } else if (norm.endsWith("门类") && MEN_SET.has(norm.slice(0, -2))) {
            obj = { raw: keyRaw, norm, kind: "men", key: norm.slice(0, -2), excludeT };
          } else if (pureMen.has(norm)) {
            obj = { raw: keyRaw, norm, kind: "men", key: norm, excludeT };
          } else if (Object.prototype.hasOwnProperty.call(dict.classes, norm)) {
            obj = { raw: keyRaw, norm, kind: "class", key: norm, memberSet: new Set(dict.classes[norm].members || []), excludeT };
          } else if (codeHit && codeHit.k === "c" && !Object.prototype.hasOwnProperty.call(dict.majors, norm)) {
            obj = { raw: keyRaw, norm: codeHit.n, kind: "class", key: codeHit.n, memberSet: new Set((dict.classes[codeHit.n] || {}).members || []), excludeT };
          } else if (Object.prototype.hasOwnProperty.call(dict.aliases, norm)) {
            const an = dict.aliases[norm] || [];
            obj = { raw: keyRaw, norm, kind: "exact", key: an[0] || norm, altKeys: an.slice(1), excludeT };
          } else if (Object.prototype.hasOwnProperty.call(dict.majors, norm)) {
            const ds = (dict.majors[norm] && dict.majors[norm].d) || [];
            obj = { raw: keyRaw, norm, kind: "exact", key: norm, alsoDisc: ds[0] || null, excludeT };
          } else if (Object.prototype.hasOwnProperty.call(dict.disciplines, norm)) {
            obj = { raw: keyRaw, norm, kind: "disc", key: norm };
          } else if (norm.length > 1 && norm.endsWith("类") && Object.prototype.hasOwnProperty.call(dict.disciplines, norm.slice(0, -1))) {
            obj = { raw: keyRaw, norm, kind: "disc", key: norm.slice(0, -1), excludeT };
          } else if (MEN_SET.has(norm)) {
            obj = { raw: keyRaw, norm, kind: "men", key: norm, excludeT };
          } else if (codeHit) {
            obj = codeHit.k === "m"
              ? { raw: keyRaw, norm: codeHit.n, kind: "exact", key: codeHit.n, excludeT }
              : (codeHit.k === "c" ? { raw: keyRaw, norm: codeHit.n, kind: "class", key: codeHit.n, memberSet: new Set((dict.classes[codeHit.n] || {}).members || []), excludeT } : { raw: keyRaw, norm: codeHit.n, kind: "disc", key: codeHit.n });
          } else {
            obj = { raw: keyRaw, norm, kind: "unknown", key: norm };
          }
        }
      }
      clauseCache.set(keyRaw, obj);
      return obj;
    }

    function parseMajorRequirement(maj) {
      const raw = normSpaces(maj || "不限");
      // 先遮蔽括号内容再识别学历标签，避免括号内冒号误判
      const parens = [];
      const masked = raw.replace(/[（(][^（）()]*[）)]/g, (m) => {
        parens.push(m);
        return `\x00P${parens.length - 1}\x00`;
      });
      const tagged = masked.replace(EDU_LABEL_RE, (_m, _n, label) => {
        let lv = "any";
        const lab = String(label || "").replace(/\s+/g, "");
        if (lab === "本科" || lab === "本科专业") lv = "ben";
        else if (lab === "专科" || lab === "大专" || lab === "专科专业" || lab === "大专专业") lv = "zhuan";
        else if (lab === "博士研究生" || lab === "博士研究生专业") lv = "bo";
        else lv = "yan";
        return `|\x01${lv}\x01|`;
      });
      const parts = tagged.split("|").filter((p) => p.trim() !== "");
      const segs = [];
      let curLevels = ["any"];
      let curBuf = "";
      let hasLabels = false;

      const flush = () => {
        const restore = curBuf.replace(/\x00P(\d+)\x00/g, (_m, i) => parens[Number(i)] || "");
        const t = restore.replace(/^\s*[、,，;；:：]+\s*/, "").replace(/\s+$/g, "").trim();
        if (!t) return;
        const rawPieces = splitTopLevel(t, "SEP").flatMap((p) => splitSpaceTokens(p));
        const clauses = [];
        let kindUnlim = null;
        const condTypes = [];
        for (const rp of rawPieces) {
          const c = classifyClause(rp);
          clauses.push(c);
          if (c.kind === "unlim") kindUnlim = "pure";
          else if (c.kind === "cond_unlim") {
            condTypes.push(c.condType);
            if (!kindUnlim) kindUnlim = c.condType;
          }
        }
        // 括号内若含“退役…不限专业”（如 人民武装专业（退役军人报考可不限专业））
        const parensCond = (restore.match(/[（(][^（）()]*[）)]/g) || []).join(" ");
        if (!kindUnlim && parensCond && /不限专业|专业不限/.test(parensCond)) {
          kindUnlim = detectCondType(parensCond);
        }
        if (kindUnlim && kindUnlim !== "pure") condTypes.push(kindUnlim);
        segs.push({ levels: curLevels.slice(), text: t, clauses, kindUnlim, condTypes });
      };

      for (const part of parts) {
        const m = part.trim().match(/^\x01(ben|zhuan|yan|bo)\x01$/);
        if (m) {
          flush();
          hasLabels = true;
          curLevels = [m[1]];
          curBuf = "";
        } else {
          curBuf += (curBuf ? " " : "") + part;
        }
      }
      flush();

      const allCondTypes = [];
      for (const sg of segs) {
        if (sg.kindUnlim && sg.kindUnlim !== "pure" && sg.kindUnlim !== "grad" && !allCondTypes.includes(sg.kindUnlim)) allCondTypes.push(sg.kindUnlim);
        else if (sg.kindUnlim === "grad" && !allCondTypes.includes("grad")) allCondTypes.push("grad");
      }
      const condType = allCondTypes.includes("retire") ? "retire" : (allCondTypes.includes("certA") ? "certA" : (allCondTypes[0] || null));
      const allPureUnlim = segs.some((s) => s.kindUnlim === "pure");
      return {
        raw,
        hasLabels,
        segs,
        hasPureUnlim: allPureUnlim,
        condType,
        isPureUnlimOnly: segs.length > 0 && segs.every((s) => s.kindUnlim === "pure"),
      };
    }

    function getEligibleSegments(parsed, uEdu) {
      const lv = (uEdu === undefined || uEdu === null || uEdu === "all") ? "all" : Number(uEdu);
      const out = [];
      for (const sg of parsed.segs) {
        const L = sg.levels;
        let ok = true;
        if (lv === "all") {
          // 未选学历时，对所有非纯博士段做匹配（主学历兼容已由 r[9] edu 过滤保证）
          ok = !L.includes("bo") || L.includes("ben") || L.includes("yan") || L.includes("zhuan") || L.includes("any");
        } else if (lv === 5) {
          ok = L.includes("yan") || L.includes("any");
        } else if (lv === 3 || lv === 4) {
          ok = L.includes("ben") || L.includes("any");
        } else if (lv === 1) {
          ok = L.includes("zhuan") || L.includes("any");
        } else if (lv === 0) {
          ok = L.includes("any");
        } else if (lv === 6) {
          ok = L.includes("bo") || L.includes("yan") || L.includes("any");
        }
        if (ok) out.push(sg);
      }
      return out;
    }

    function resolveUserMajor(term) {
      const rawInput = String(term == null ? "" : term).trim();
      let clean = rawInput.replace(/\s+/g, "");
      // 代码输入支持
      const codeM = clean.match(/^(\d{6}K?|\d{4})$/i);
      if (codeM) {
        const code = codeM[1].toUpperCase();
        const hit = codes[code] || codes[code.slice(0, 4)];
        if (hit && hit.k === "m") clean = hit.n;
        else if (hit && (hit.k === "c" || hit.k === "d")) clean = hit.n;
      }
      let usedAlias = false;
      let names = [];
      if (Object.prototype.hasOwnProperty.call(dict.majors, clean)) {
        names = [clean];
      } else if (clean.endsWith("专业") && Object.prototype.hasOwnProperty.call(dict.majors, clean.slice(0, -2))) {
        names = [clean.slice(0, -2)];
        clean = clean.slice(0, -2);
      } else if (Object.prototype.hasOwnProperty.call(dict.aliases, clean)) {
        names = dict.aliases[clean].slice();
        usedAlias = true;
      } else if (Object.prototype.hasOwnProperty.call(dict.aliases, clean + "专业")) {
        names = dict.aliases[clean + "专业"].slice();
        usedAlias = true;
      }

      if (names.length) {
        const exactTerms = new Set();
        const classLabels = new Set();
        const menNames = new Set();
        const discNames = new Set();
        for (const n of names) {
          exactTerms.add(n);
          (EQUIV_NAMES[n] || []).forEach((e) => exactTerms.add(e));
          const info = dict.majors[n] || {};
          (info.c || []).forEach((c) => { if (dict.classes[c]) classLabels.add(c); });
          (info.m || []).forEach((m) => menNames.add(m));
          (info.d || []).forEach((d) => discNames.add(d));
        }
        return {
          raw: rawInput, clean, known: true, usedAlias,
          exactTerms, classLabels, menNames, discNames,
          isClassOnly: false,
          note: usedAlias ? `已按同义/简写映射到：${names.join("、")}` : "",
        };
      }

      // 专业类输入（用户直接输入“计算机类”）
      const clsName = clean.endsWith("类") ? clean : "";
      if (clsName && Object.prototype.hasOwnProperty.call(dict.classes, clsName)) {
        const c = dict.classes[clsName];
        return {
          raw: rawInput, clean, known: true, usedAlias: false,
          exactTerms: new Set(c.members || []),
          classLabels: new Set([clsName]),
          menNames: new Set(c.m ? [c.m] : []),
          discNames: new Set(),
          isClassOnly: true,
          note: "您输入的是专业类名称，匹配结果包含该类下各具体专业条款；输入具体专业全称（如“计算机科学与技术”）可获得“精确专业”优先排序。",
        };
      }

      // 门类输入
      const menName = clean.endsWith("门类") ? clean.slice(0, -2) : (pureMen.has(clean) ? clean : "");
      if (menName && MEN_SET.has(menName)) {
        return {
          raw: rawInput, clean, known: true, usedAlias: false,
          exactTerms: new Set(), classLabels: new Set(), menNames: new Set([menName]), discNames: new Set(),
          isClassOnly: true, menOnly: true,
          note: `按「${menName}门类」匹配。`,
        };
      }

      // 研究生学科名称（如 民商法学 已在 majors 中；未收录的学科名兜底）
      const normClean = clean.replace(/[。]+$/, "");
      return {
        raw: rawInput, clean: normClean, known: false, usedAlias: false,
        exactTerms: new Set([normClean]),
        classLabels: new Set(), menNames: new Set(), discNames: new Set(dict.disciplines[normClean] ? [normClean] : []),
        isClassOnly: false,
        note: "未在目录中匹配到该专业的门类归属，已按精确专业名匹配；请核对当年官方专业指导目录。",
      };
    }

    function isTeShe(name) {
      const code = codeByMajor[name];
      return !!(code && /T$/i.test(code));
    }

    function matchSingleClause(cl, u, isGradContext) {
      if (cl.kind === "label" || cl.kind === "note") return null;
      if (cl.kind === "unlim") return { tier: 4, label: "专业不限" };
      if (cl.kind === "cond_unlim") {
        return cl.baseClause ? matchSingleClause(cl.baseClause, u, isGradContext) : null;
      }
      if (cl.kind === "exact") {
        if (u.exactTerms.has(cl.key) || (cl.altKeys || []).some((k) => u.exactTerms.has(k))) return { tier: 0, label: `精确：${cl.key}` };
        if (cl.alsoDisc && isGradContext && u.discNames.has(cl.alsoDisc)) return { tier: 2, label: `一级学科：${cl.alsoDisc}` };
        return null;
      }
      if (cl.kind === "class") {
        if (u.isClassOnly && u.classLabels.has(cl.key)) return { tier: 1, label: `专业类：${cl.key}` };
        for (const t of u.exactTerms) {
          if (cl.memberSet.has(t)) {
            if (cl.excludeT && isTeShe(t)) continue;
            return { tier: 1, label: `专业类：${cl.key}` };
          }
        }
        return null;
      }
      if (cl.kind === "men") {
        return u.menNames.has(cl.key) ? { tier: 3, label: `${cl.key}门类` } : null;
      }
      if (cl.kind === "disc") {
        if (isGradContext && (u.discNames.has(cl.key) || u.exactTerms.has(cl.key))) return { tier: 2, label: `学科：${cl.key}` };
        return null;
      }
      // unknown：严格全词相等（含或不含“专业”后缀），杜绝子串误配
      if (cl.key && (u.clean === cl.key || `${u.clean}专业` === cl.key || `${cl.key}专业` === u.clean || u.raw.replace(/\s+/g, "") === cl.key)) {
        return { tier: 0, label: `精确：${cl.key}` };
      }
      return null;
    }

    /**
     * 匹配单个专业词 profile 对岗位专业要求的命中情况
     * opts: { uEdu, includeUnlimited, condQual: {retire, certA}, condAllowOther }
     */
    function matchProfileToParsed(parsed, u, opts) {
      const segs = getEligibleSegments(parsed, opts.uEdu);
      let best = null;
      for (const sg of segs) {
        // 该学历段专属纯不限
        if (sg.kindUnlim === "pure") {
          if (opts.includeUnlimited !== false) {
            const cand = { tier: 4, tierKey: "unlim", label: "专业不限", raw: sg.text.slice(0, 40) };
            if (!best || cand.tier < best.tier) best = cand;
          }
          continue; // 纯不限段不再叠具体专业
        }
        // 条件性不限：按用户声明资格判断
        if (sg.kindUnlim) {
          let qualOk = false;
          if (sg.kindUnlim === "retire" && opts.condQual && opts.condQual.retire) qualOk = true;
          else if (sg.kindUnlim === "certA" && opts.condQual && opts.condQual.certA) qualOk = true;
          else if (sg.kindUnlim === "other" && opts.condAllowOther) qualOk = true;
          if (qualOk && opts.includeUnlimited !== false) {
            const lbl = sg.kindUnlim === "retire" ? "退役身份放宽不限" : (sg.kindUnlim === "certA" ? "法考A证放宽不限" : "条件性不限");
            const cand = { tier: 4, tierKey: "cond", label: lbl, raw: sg.text.slice(0, 40) };
            if (!best || cand.tier < best.tier) best = cand;
          }
        }
        const isGradCtx = sg.levels.includes("yan") || sg.levels.includes("bo") || Number(opts.uEdu) === 5;
        for (const cl of sg.clauses) {
          const hit = matchSingleClause(cl, u, isGradCtx);
          if (hit) {
            const tk = hit.tier === 0 ? "exact" : (hit.tier === 1 ? "class" : (hit.tier === 4 ? "unlim" : "men"));
            const cand = { tier: hit.tier, tierKey: tk, label: hit.label, raw: cl.raw.replace(/\s+/g, " ").trim() };
            if (!best || cand.tier < best.tier) best = cand;
          }
        }
      }
      return best;
    }

    /**
     * 对岗位计算专业匹配：支持多关键词 AND/OR、学历段隔离、条件性不限资格、方向分类片
     * filterMajor: 原始输入字符串（按空格/逗号/顿号分词）
     */
    function matchMajorQuery(maj, filterMajor, opts) {
      const parsed = maj && maj._parsed ? maj : parseMajorRequirement(typeof maj === "string" ? maj : maj && maj.raw || "");
      const query = String(filterMajor || "").trim();
      const logic = opts.majorLogic || "and";
      const tokStrs = query.split(/[\s,，、/]+/).map((s) => s.trim()).filter(Boolean);
      if (!tokStrs.length) return null;
      const profiles = tokStrs.map(resolveUserMajor);
      const results = profiles.map((u) => matchProfileToParsed(parsed, u, opts));
      let ok;
      if (logic === "and") ok = results.every(Boolean);
      else ok = results.some(Boolean);
      if (!ok) return { hit: false };
      const hits = results.filter(Boolean);
      const best = hits.reduce((a, b) => (b.tier < a.tier ? b : a), hits[0]);
      const notes = profiles.map((p) => p.note).filter(Boolean);
      return {
        hit: true,
        tier: best.tier, // 0 exact, 1 class, 2 disc, 3 men, 4 unlim/cond
        tierKey: best.tierKey,
        label: best.label,
        matchedRaw: best.raw,
        allLabels: Array.from(new Set(hits.map((h) => h.label))),
        note: notes[0] || "",
      };
    }

    // 用户专业 -> 普通普通对象（纯数组，供 UI 展示所属专业类/门类）
    function getUserMajorInfo(term) {
      const u = resolveUserMajor(term);
      const classes = [...u.classLabels].filter((c) => !/大类$/.test(c));
      return {
        known: u.known,
        names: [...u.exactTerms],
        classes,
        men: [...u.menNames],
        disc: [...u.discNames],
        isClassOnly: !!u.isClassOnly,
        note: u.note || "",
      };
    }

    // 方向片匹配：仅命中该方向的具体专业类条款或具体专业条款；
    // 门类(men)/一级学科(disc)条款、纯不限条款、学历标签/说明性条款均不计入。
    function matchChipToParsed(parsed, chipDef, uEdu) {
      if (!parsed || !chipDef || typeof chipDef !== "object") return false;
      if (chipDef.unlim) return !!(parsed.hasPureUnlim);
      const segs = getEligibleSegments(parsed, uEdu);
      const clsSet = new Set(chipDef.classes || []);
      const majSet = new Set(chipDef.majors || []);
      const belongsToChipClass = (name) => (chipDef.classes || []).some((c) => {
        const cl = dict.classes[c];
        return cl && (cl.members || []).includes(name);
      });
      for (const sg of segs) {
        if (sg.kindUnlim === "pure") continue;
        for (const cl0 of sg.clauses) {
          const cl = cl0.kind === "cond_unlim" && cl0.baseClause ? cl0.baseClause : cl0;
          if (!cl || cl.kind === "label" || cl.kind === "note" || cl.kind === "unlim" || cl.kind === "cond_unlim") continue;
          if (cl.kind === "class") {
            if (clsSet.has(cl.key)) return true;
          } else if (cl.kind === "exact") {
            if (majSet.has(cl.key) || belongsToChipClass(cl.key)) return true;
          }
          // kind: disc / men 不视为方向片命中
        }
      }
      return false;
    }

    // 安全高亮：转义全部文本，仅把命中片段包进 <mark class="xg-maj-mark">；找不到定位时返回纯转义前 120 字。
    function highlightClause(rawText, hitInfo) {
      const text = normSpaces(rawText);
      if (!text) return "";
      let frags = [];
      if (hitInfo && typeof hitInfo === "object") {
        if (hitInfo.matchedRaw != null) {
          const rawF = String(hitInfo.matchedRaw).trim();
          if (rawF) {
            const before = rawF.match(/^[^（(]+/);
            const cleanedF = stripParens(rawF).trim();
            if (before && before[0].trim()) frags.push(before[0].trim());
            if (cleanedF) frags.push(cleanedF);
          }
        }
        if (hitInfo.label) {
          const after = String(hitInfo.label).split(/[:：]/).pop();
          if (after && after.trim()) frags.push(after.trim());
        }
      }
      frags = [...new Set(frags.filter((f) => f && f.length >= 2))].sort((a, b) => b.length - a.length);
      let hitFrag = "";
      for (const f of frags) {
        if (new RegExp(fragReSource(f)).test(text)) { hitFrag = f; break; }
      }
      if (!hitFrag) return escapeHtml(text.slice(0, 120));
      const fragRe = new RegExp(fragReSource(hitFrag));
      const idx = text.search(fragRe);
      const WIN = 120;
      let start = Math.max(0, idx - Math.floor((WIN - hitFrag.length) / 2));
      let end = Math.min(text.length, start + WIN);
      start = Math.max(0, end - WIN);
      const window = text.slice(start, end);
      const parts = window.split(fragRe);
      let html = (start > 0 ? "…" : "");
      parts.forEach((seg, i) => {
        html += escapeHtml(seg);
        if (i < parts.length - 1) html += `<mark class="xg-maj-mark">${escapeHtml(hitFrag)}</mark>`;
      });
      html += (end < text.length ? "…" : "");
      return html;
    }

    function fragReSource(f) {
      return f.split("").map(escapeRe).join("\\s*");
    }

    return {
      classifyClause,
      parseMajorRequirement,
      getEligibleSegments,
      resolveUserMajor,
      matchProfileToParsed,
      matchMajorQuery,
      getUserMajorInfo,
      matchChipToParsed,
      highlightClause,
      MAJOR_CHIP_DEFS,
      splitTopLevel,
      _dict: dict,
    };
  }

  let _default = null;
  function defaultApi() {
    if (!_default) {
      const d = (typeof window !== "undefined" && window.KAOGONG_MAJOR_DICT) || (typeof globalThis !== "undefined" && globalThis.KAOGONG_MAJOR_DICT);
      if (!d) throw new Error("KAOGONG_MAJOR_DICT not loaded");
      _default = createMatcher(d);
    }
    return _default;
  }

  return {
    createMatcher,
    MAJOR_CHIP_DEFS,
    get classifyClause() { return defaultApi().classifyClause; },
    get parseMajorRequirement() { return defaultApi().parseMajorRequirement; },
    get getEligibleSegments() { return defaultApi().getEligibleSegments; },
    get resolveUserMajor() { return defaultApi().resolveUserMajor; },
    get matchProfileToParsed() { return defaultApi().matchProfileToParsed; },
    get matchMajorQuery() { return defaultApi().matchMajorQuery; },
    get getUserMajorInfo() { return defaultApi().getUserMajorInfo; },
    get matchChipToParsed() { return defaultApi().matchChipToParsed; },
    get highlightClause() { return defaultApi().highlightClause; },
    get splitTopLevel() { return defaultApi().splitTopLevel; },
  };
});
