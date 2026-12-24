/*!
 * SA-06 内容加载器：window.KG_CONTENT_LOADER（纯函数部分兼容 Node require）。
 * 契约：docs/CONTRACT_12AGENTS.md 第 2.6 节。
 *
 * 提供：
 *  - getSlLectureHtml(sl, qid)            严格按键取安徽真题精讲 HTML，无模糊/前缀回退。
 *  - getExternalLecturesHtml(sl)          渲染外省/江苏方法论借鉴折叠区。
 *  - getSlAbcView(sl, catLabel)           A/B/C 卷定位与近三年大作文口径视图。
 */
'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (typeof root === 'object' && root !== null) {
    root.KG_CONTENT_LOADER = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {

  var OFFICIAL_ROLE_DESC = {
    'A类': '省市级机关单位职位（不含行政执法类职位）考 A 卷',
    'B类': '县乡级机关单位职位（不含行政执法类职位）考 B 卷',
    'C类': '行政执法类职位考 C 卷',
  };

  var DEFAULT_NOTE = '2024–2026 近 3 年本卷第 4 题均为议论文大作文，满分 40 分（样本 100%）；表中历史均值为长周期期望分，非满分。';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 严格返回安徽真题精讲 HTML：仅当 sl.lectures 自有该键时返回，否则空串。
   * 不做任何前缀/模糊/默认回退，避免外省精讲错挂到本题卡片。
   */
  function getSlLectureHtml(sl, qid) {
    if (!sl || !sl.lectures || typeof qid !== 'string' || qid === '') return '';
    return Object.prototype.hasOwnProperty.call(sl.lectures, qid) ? sl.lectures[qid] : '';
  }

  /**
   * 查找 abcStats 记录：兼容数组（按 pt 匹配）与对象（按 catLabel 键）两种结构。
   */
  function findAbcRecord(sl, catLabel) {
    if (!sl || !sl.abcStats) return null;
    const stats = sl.abcStats;
    if (Array.isArray(stats)) {
      return stats.find(function (r) { return r && r.pt === catLabel; }) || null;
    }
    if (typeof stats === 'object') {
      return stats[catLabel] || null;
    }
    return null;
  }

  /**
   * 渲染外省/江苏方法论借鉴折叠区。externalLectures 为空返回空串。
   * @param {object} sl 申论平台子对象
   * @returns {string} HTML
   */
  function getExternalLecturesHtml(sl) {
    const list = sl && Array.isArray(sl.externalLectures) ? sl.externalLectures : [];
    if (!list.length) return '';

    const items = list.map(function (entry, i) {
      const label = escapeHtml(entry.label || ('参考精讲 ' + (i + 1)));
      const sourceLabel = entry.sourceLabel ? `<p class="sl-ext-src">${escapeHtml(entry.sourceLabel)}</p>` : '';
      const html = entry.html || '';
      return (
        '<details class="sl-ext-item">' +
        `<summary><span class="sl-ext-item-label">${label}</span></summary>` +
        sourceLabel +
        `<div class="sl-ext-body">${html}</div>` +
        '</details>'
      );
    }).join('');

    return (
      '<details class="sl-ext-lectures">' +
      `<summary>外省联考 / 江苏方法论借鉴（共 ${list.length} 篇 · 非本题原题解析）</summary>` +
      '<p class="sl-ext-hint">以下为外省精选申论解析思路，仅供方法借鉴，非本卷本题官方解析，不在本题名师精讲标注范围内。</p>' +
      '<div class="sl-ext-list">' + items + '</div>' +
      '</details>'
    );
  }

  /**
   * A/B/C 卷视图。
   * @param {object} sl 申论平台子对象
   * @param {string} catLabel 'A类' | 'B类' | 'C类'
   * @returns {{roleDesc:string, essayFull:number, recent3EssayRate:number,
   *            longTermEssayRate:(number|null), essayNote:string, sourceStats:(object|null)}}
   */
  function getSlAbcView(sl, catLabel) {
    const record = findAbcRecord(sl, catLabel);
    const roleDesc = (record && record.roleDesc) || OFFICIAL_ROLE_DESC[catLabel] || '';
    const longTermEssayRate = record
      ? (typeof record.longTermEssayRate === 'number' ? record.longTermEssayRate
        : (typeof record.essayRate === 'number' ? record.essayRate : null))
      : null;
    const essayNote = (record && record.recent3Note) || DEFAULT_NOTE;
    return {
      roleDesc: roleDesc,
      essayFull: 40,
      recent3EssayRate: 100,
      longTermEssayRate: longTermEssayRate,
      essayNote: essayNote,
      sourceStats: record || null,
    };
  }

  return {
    getSlLectureHtml: getSlLectureHtml,
    getExternalLecturesHtml: getExternalLecturesHtml,
    getSlAbcView: getSlAbcView,
    // 供测试/排障使用的内部工具（非冻结接口，可按需扩展）。
    _findAbcRecord: findAbcRecord,
    _escapeHtml: escapeHtml,
  };
});
