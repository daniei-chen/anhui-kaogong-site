# 安徽公考备考

面向安徽省考（兼顾国考与事业单位联考）的纯静态、零构建、离线友好的备考知识平台。线上站点：**[https://anhui.kaogong.art/](https://anhui.kaogong.art/)**

## 当前版本：`V25.3`（2026-12-24）

| 模块 | 说明 |
| --- | --- |
| **考情分析** | 行测 125 题新制分值与动态 ROI 测算、难度分布条、历年趋势；申论 A/B/C 三卷官方定位、近三年 `15/20/25/40` 满分口径与 150 分钟配速 |
| **模块讲义** | 政治理论（含 **92 篇**唯一编号时政专题至 2026.12 与 18 组定语速背）、常识判断（含 **26 篇**新修法规公基精编，覆盖 2026.08.15 施行《生态环境法典》及 10 部废止单行法）、数量关系、言语理解、判断推理、资料分析（42 篇系统教材 + 58 幅矢量图解 + 84 张懒加载深讲速查卡）；申论 62 类公文/应用文范文与 400 组规范词（54 篇吻合精讲 + 28 篇外省借鉴折叠区） |
| **避坑指南** | 行测 **305 条**（36 条高频深坑 + 269 条教材避坑，资料分析 48 条已清洗并精准分章）与申论 **30 条**高危扣分坑点，支持筛选、搜索与排雷打勾 |
| **安徽选岗决策台** | 2024–2026 安徽省考与事业单位联考全量 **21,685 条**招录数据（`25.3-clean`：剔除 2,292 条脏成绩段、标记 740 岗 `FL_SCALE_WARN` 与 108 个退役岗）、**64 个按需分桶详情（`assets/xg_details/b_00..63.json`）**、官方专业目录分级匹配器、16 地市 SVG 交互地图、三年对照、4 岗横排 PK 与 CSV 导出 |
| **计划打卡** | 按时间段自定义学习日程，重叠时段提示、专注计时与 14 天打卡热力图 |
| **全站检索（`Ctrl+K`）** | 跨讲义、时政、公基、图解、避坑、申论规范词/公文及选岗直跳，空态内嵌个人收藏夹 |
| **SEO 与 PWA** | 67 个静态预渲染教材/真题/避坑落地页（`seo-pages/`）、`robots.txt`、`sitemap.xml`、旧版 `.html` 301/跳转 stub、Service Worker `anhui-kaogong-v253` |

> 云同步账号接口（`/api/`）由独立后端服务提供；未登录时所有进度、收藏、已读标记与日程均保存在浏览器本地（`localStorage`），支持坏 JSON 自动备份恢复与 JSON 导入/导出（经 `state_core.js` 严格校验）。

## 目录结构

```text
.
├── index.html                  # 主入口（PWA + SEO 首屏兜底 + 液态玻璃导航）
├── manifest.json / sw.js       # Web App 清单与 Service Worker（v253）
├── robots.txt / sitemap.xml    # 爬虫规则与站点地图（67 URL）
├── academy/kaoqing/drill/lab/plan.html, shenlun/index.html  # 旧站跳转 stub
├── seo-pages/                  # scripts/build_seo_pages.js 生成的 67 个静态页
├── scripts/                    # SEO 预渲染构建与性能预算脚本
├── assets/
│   ├── redesign.css            # 统一设计系统（浅/深色、WCAG AA、移动端与打印样式）
│   ├── app.js / state_core.js / ui_layer.js / content_loader.js
│   ├── xuangang.js / xg_map.js / xg_score_utils.js / major_dict.js / major_matcher.js
│   ├── xg_core.json            # 2024–2026 清洗后招录主库（21,685 条）
│   ├── xg_details/b_00..63.json# 64 个按需懒加载详情分桶
│   ├── knowledge_data.js / legacy_core.js / platform_bundle.js
│   ├── shizheng_data.js        # 92 篇权威时政（2025.10–2026.12）
│   ├── changshi_extra_data.js  # 26 篇新修法规与公基（含《生态环境法典》与 15 类法定公文）
│   ├── shenlun_docs_data.js    # 62 类申论公文/应用文
│   └── ref_*.js                # 6 模块按需懒加载速查卡包
└── docs/handbooks-v3/          # 7 卷 V3 权威教材终版 Markdown 源码
```

## 本地预览

站点为纯静态资源，无需构建步骤。由于选岗模块使用 `fetch` 读取 `assets/xg_core.json` 与 `assets/xg_details/b_*.json`，请通过本地 HTTP 服务打开：

```bash
python -m http.server 8080
# 或 npx serve -l 8080 .
```

然后访问 `http://localhost:8080/`。

## 重新生成 SEO 静态页

```bash
node scripts/build_seo_pages.js
```
