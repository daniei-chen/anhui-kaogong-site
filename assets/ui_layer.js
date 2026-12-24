/* 安徽公考备考 · 全局弹窗栈 / Toast / 无障碍层（SA-05）
 * 冻结接口：window.KG_UI（UMD，Node require 亦可获取同一套 API；DOM 行为以 Playwright 自测为准）。
 * 契约依据：docs/CONTRACT_12AGENTS.md 2.5 节。
 * 本文件为 SA-05 独占写文件，不依赖 redesign.css，CSS 全部由本模块自注入。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.KG_UI = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // 可聚焦元素选择器（与常见弹窗实现保持一致）
  var FOCUSABLE_SEL =
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
    'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="button"]:not([disabled])';

  // Toast 自注入 CSS（不依赖 redesign.css）
  var TOAST_CSS =
    "#kgToastStack{position:fixed;right:16px;bottom:88px;z-index:3000;display:flex;" +
    "flex-direction:column;gap:8px;max-width:min(92vw,460px);pointer-events:none;" +
    "font-family:inherit;} " +
    "#kgToastStack .kg-toast{pointer-events:auto;display:flex;align-items:center;gap:10px;" +
    "background:#18181B;color:#FFFFFF;border-radius:10px;padding:12px 14px;" +
    "box-shadow:0 8px 24px rgba(0,0,0,.28);font-size:14px;line-height:1.5;} " +
    "#kgToastStack .kg-toast-error{background:#B91C1C;color:#FFFFFF;} " +
    "#kgToastStack .kg-toast-msg{flex:1 1 auto;min-width:0;word-break:break-word;} " +
    "#kgToastStack .kg-toast button{font:inherit;cursor:pointer;border:0;border-radius:8px;" +
    "padding:6px 12px;background:rgba(255,255,255,.16);color:#FFFFFF;white-space:nowrap;} " +
    "#kgToastStack .kg-toast button:hover{background:rgba(255,255,255,.28);} " +
    "#kgToastStack .kg-toast-close{padding:2px 8px;font-size:16px;line-height:1;background:transparent;} " +
    "#kgToastStack .kg-toast-close:hover{background:rgba(255,255,255,.22);}";

  function createLayer() {
    var state = {
      stack: [],            // 当前打开的 DOM 元素（栈底 → 栈顶）
      bodyOverflow: null,   // 打开弹窗前保存的 body.style.overflow
      inertTargets: [],     // 本模块加了 inert / aria-hidden 的背景节点
      restoredFocus: null, // 首次打开弹窗前记录的触发元素
      observer: null,       // MutationObserver 自动接管
      a11yObserver: null,   // 防抖无障碍扫描
      bound: false,
      initDone: false,
      toastStyleInjected: false,
      toastItems: [],
      syncing: false,       // 防递归标志：本模块自改属性时 observer 不再回灌
      a11yTimer: null
    };

    /* ---------- 内部工具 ---------- */

    function resolveTarget(target) {
      if (target == null) return null;
      if (typeof target === "string") {
        var byId = document.getElementById(target);
        if (byId) return byId;
        if (target.charAt(0) === "#") {
          var byId2 = document.getElementById(target.slice(1));
          if (byId2) return byId2;
        }
        var q = document.querySelector(target);
        return q || null;
      }
      if (target.nodeType === 1) return target;
      return null;
    }

    // 可见性：未 hidden 且 computed display 不为 none（与契约 2.5 接管判定一致）
    function isVisible(el) {
      if (!el || el.hidden) return false;
      var st = getComputedStyle(el);
      if (st.display === "none") return false;
      if (st.visibility === "hidden") return false;
      return true;
    }

    function isModalCandidate(el) {
      if (!el || el.nodeType !== 1) return false;
      return el.classList.contains("modal-overlay") || el.hasAttribute("data-kg-modal");
    }

    // 找到弹窗内对话卡片；若弹窗自身就是卡片则处理自身
    function dialogCard(el) {
      var card = el.querySelector('[role="dialog"]') || el.querySelector(".modal-card");
      return card || el;
    }

    function ensureDialogSemantics(el) {
      var card = dialogCard(el);
      if (!card.hasAttribute("role")) card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      if (!card.getAttribute("aria-label") && !card.getAttribute("aria-labelledby")) {
        card.setAttribute("aria-label", "对话框");
      }
      // 卡片自身需要可聚焦（弹窗内无可聚焦元素时兜底焦点落卡片）
      if (card.getAttribute("tabindex") == null) card.setAttribute("tabindex", "-1");
    }

    function getFocusable(scope) {
      var nodes = Array.prototype.slice.call(scope.querySelectorAll(FOCUSABLE_SEL));
      return nodes.filter(function (el) {
        var st = getComputedStyle(el);
        return st.display !== "none" && st.visibility !== "hidden";
      });
    }

    function focusTopDialog() {
      var top = state.stack[state.stack.length - 1];
      if (!top) return;
      var f = getFocusable(top);
      if (f.length) {
        try { f[0].focus({ preventScroll: true }); } catch (e) { f[0].focus(); }
      } else {
        var card = dialogCard(top);
        try { card.focus({ preventScroll: true }); } catch (e) { card.focus(); }
      }
    }

    /* ---------- 滚动锁 / 背景 inert ---------- */

    function applyScrollLock() {
      if (state.stack.length > 0) {
        if (state.bodyOverflow == null) state.bodyOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = state.bodyOverflow == null ? "" : state.bodyOverflow;
        state.bodyOverflow = null;
      }
    }

    function releaseBackgroundInert() {
      for (var i = 0; i < state.inertTargets.length; i++) {
        var rec = state.inertTargets[i];
        state.syncing = true;
        try {
          rec.el.removeAttribute("inert");
          if (rec.hadAriaHidden) rec.el.setAttribute("aria-hidden", rec.oldAriaHidden);
          else rec.el.removeAttribute("aria-hidden");
        } finally {
          state.syncing = false;
        }
      }
      state.inertTargets = [];
    }

    function inStackOrAncestor(el) {
      for (var i = 0; i < state.stack.length; i++) {
        var m = state.stack[i];
        if (el === m || el.contains(m)) return true;
      }
      return false;
    }

    function applyBackgroundInert() {
      releaseBackgroundInert();
      if (state.stack.length === 0) return;
      var kids = document.body.children;
      for (var i = 0; i < kids.length; i++) {
        var kid = kids[i];
        if (/^(SCRIPT|STYLE|LINK|META|TITLE|NOSCRIPT|COLGROUP)$/.test(kid.tagName)) continue;
        // 下层弹窗（栈内 .modal-overlay）及其祖先不设 inert，避免浏览器兼容问题
        if (inStackOrAncestor(kid)) continue;
        state.syncing = true;
        try {
          var had = kid.hasAttribute("aria-hidden");
          var old = kid.getAttribute("aria-hidden");
          kid.setAttribute("inert", "");
          kid.setAttribute("aria-hidden", "true");
          state.inertTargets.push({ el: kid, hadAriaHidden: had, oldAriaHidden: old });
        } finally {
          state.syncing = false;
        }
      }
    }

    function applyStackArtifacts() {
      // z-index 按栈顺序：1000 + 栈下标 * 2（修复 A11Y-03：后开弹窗层级更高）
      for (var i = 0; i < state.stack.length; i++) {
        state.stack[i].style.zIndex = String(1000 + i * 2);
      }
      applyScrollLock();
      applyBackgroundInert();
    }

    function restoreFocusIfNeeded() {
      if (state.stack.length > 0) return;
      if (state.restoredFocus && document.body.contains(state.restoredFocus)) {
        try { state.restoredFocus.focus({ preventScroll: true }); } catch (e) { state.restoredFocus.focus(); }
      }
      state.restoredFocus = null;
    }

    /* ---------- 冻结 API ---------- */

    // open(target, opts)：推入栈；已存在则移到栈顶，不重复入栈。
    function open(target, opts) {
      opts = opts || {};
      var el = resolveTarget(target);
      if (!el) return false;

      var idx = state.stack.indexOf(el);
      if (idx >= 0) {
        state.stack.splice(idx, 1); // 已在栈中：移到栈顶
      } else {
        // 首次由本模块打开：记录初始是否带 hidden（关闭时据此还原），并记录触发焦点
        if (el.__kgOpenedOnce == null) {
          el.__kgHadHidden = el.hasAttribute("hidden");
          el.__kgOpenedOnce = true;
        }
        if (!state.restoredFocus) state.restoredFocus = document.activeElement;
      }
      state.stack.push(el);

      state.syncing = true;
      try {
        el.hidden = false;
        if (el.style.display === "none") el.style.display = "";
        ensureDialogSemantics(el);
      } finally {
        state.syncing = false;
      }

      applyStackArtifacts();
      focusTopDialog();
      return true;
    }

    function finalizeClose(el, opts) {
      state.syncing = true;
      try {
        // 原元素初始带 hidden 属性则还原 hidden；否则清回默认
        el.hidden = !!(el.__kgHadHidden != null ? el.__kgHadHidden : true);
        el.style.display = "";
        el.style.zIndex = "";
      } finally {
        state.syncing = false;
      }
      el.dispatchEvent(new CustomEvent("kg:modal-closed", {
        detail: { reason: (opts && opts.reason) || "api" },
        bubbles: true
      }));
    }

    // close(target, opts)：从栈移除并关闭。
    function close(target, opts) {
      opts = opts || {};
      var el = resolveTarget(target);
      if (!el) return false;
      var idx = state.stack.indexOf(el);
      if (idx < 0) return false;
      state.stack.splice(idx, 1);
      finalizeClose(el, opts);
      applyStackArtifacts();
      restoreFocusIfNeeded();
      return true;
    }

    // closeTop()：只关栈顶，返回是否关了一个。
    function closeTop() {
      var top = state.stack[state.stack.length - 1];
      if (!top) return false;
      return close(top);
    }

    function closeAll() {
      while (state.stack.length) closeTop();
    }

    function isOpen(target) {
      var el = resolveTarget(target);
      return el ? state.stack.indexOf(el) >= 0 : false;
    }

    function getStack() {
      return state.stack.slice();
    }

    // 当前滚动锁应锁的弹窗数（= 栈长度）
    function getLockCount() {
      return state.stack.length;
    }

    /* ---------- Toast ---------- */

    function ensureToastContainer() {
      var box = document.getElementById("kgToastStack");
      if (!box) {
        box = document.createElement("div");
        box.id = "kgToastStack";
        box.setAttribute("role", "status");
        box.setAttribute("aria-live", "polite");
        document.body.appendChild(box);
      }
      if (!state.toastStyleInjected) {
        var st = document.createElement("style");
        st.id = "kg-toast-style";
        st.textContent = TOAST_CSS;
        document.head.appendChild(st);
        state.toastStyleInjected = true;
      }
      return box;
    }

    function toast(msg, opts) {
      opts = opts || {};
      var box = ensureToastContainer();
      var type = opts.type || "info";

      var duration;
      if (opts.duration != null) duration = Number(opts.duration);
      else if (opts.durationMs != null) duration = Number(opts.durationMs);
      else duration = 3800;

      // duration 0 常驻；error 未显式指定时长时常驻
      var persistent = duration === 0 ||
        (type === "error" && opts.duration == null && opts.durationMs == null);

      var item = document.createElement("div");
      item.className = "kg-toast kg-toast-" + type;
      item.setAttribute("role", type === "error" ? "alert" : "status");

      var msgEl = document.createElement("span");
      msgEl.className = "kg-toast-msg";
      msgEl.textContent = String(msg == null ? "" : msg);
      item.appendChild(msgEl);

      var handle = { close: function () {}, update: function () {} };

      function makeActionButton(label, fn) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "kg-toast-action";
        btn.textContent = String(label == null ? "" : label);
        btn.addEventListener("click", function () {
          try { fn(); } catch (e) { /* 回调异常不影响 toast 关闭 */ }
          handle.close();
        });
        return btn;
      }

      // 兼容 undoLabel/onUndo 与 actionText/onAction 两套命名
      if (opts.undoLabel && typeof opts.onUndo === "function") {
        item.appendChild(makeActionButton(opts.undoLabel, opts.onUndo));
      } else if (opts.actionText && typeof opts.onAction === "function") {
        item.appendChild(makeActionButton(opts.actionText, opts.onAction));
      }

      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "kg-toast-close";
      closeBtn.setAttribute("aria-label", "关闭提示");
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", function () { handle.close(); });
      item.appendChild(closeBtn);

      box.appendChild(item);
      // 同屏最多 4 条，超出移除最旧
      while (box.children.length > 4) box.removeChild(box.firstChild);

      var timer = null;
      handle.close = function () {
        if (timer) { clearTimeout(timer); timer = null; }
        if (item.parentNode) item.parentNode.removeChild(item);
      };
      handle.update = function (newMsg) { msgEl.textContent = String(newMsg == null ? "" : newMsg); };

      if (!persistent) {
        timer = setTimeout(function () { handle.close(); }, Math.max(0, duration));
      }
      return handle;
    }

    /* ---------- 无障碍增强 ---------- */

    function enhanceA11y(root) {
      root = root || document;
      var count = 0;
      var groups = root.querySelectorAll(
        ".xg-seg-exam, .xg-seg-year, .xg-map-metric-bar, [data-kg-seg]"
      );
      groups.forEach(function (g) {
        if (g.getAttribute("role") === "tablist") {
          g.setAttribute("role", "group");
          count++;
        }
        var btns = g.querySelectorAll("button");
        btns.forEach(function (btn) {
          var pressed = btn.classList.contains("active") ||
            btn.classList.contains("on") ||
            btn.getAttribute("aria-selected") === "true";
          btn.setAttribute("aria-pressed", pressed ? "true" : "false");
          btn.removeAttribute("aria-selected"); // 分段按钮不使用 tab 语义
          count++;
        });
      });
      var cards = root.querySelectorAll(".modal-card");
      cards.forEach(function (card) {
        if (!card.hasAttribute("role")) { card.setAttribute("role", "dialog"); count++; }
        card.setAttribute("aria-modal", "true");
      });
      return count;
    }

    /* ---------- 全局监听与自动接管 ---------- */

    function onKeydown(e) {
      if (!state.stack.length) return;
      var top = state.stack[state.stack.length - 1];
      if (e.key === "Escape") {
        // ESC 只关栈顶并阻止冒泡，避免底层弹窗/页面监听连带关闭
        e.preventDefault();
        e.stopPropagation();
        closeTop();
        return;
      }
      if (e.key === "Tab") {
        var focusables = getFocusable(top);
        if (!focusables.length) {
          e.preventDefault();
          var card = dialogCard(top);
          try { card.focus({ preventScroll: true }); } catch (err) { card.focus(); }
          return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        var active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !top.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !top.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    }

    // MutationObserver 自动接管：外部直接改 hidden/style/class 或新插入弹窗时同步栈
    function maybeAutoOpen(el) {
      if (!isVisible(el) || state.stack.indexOf(el) >= 0) return;
      if (!state.restoredFocus) state.restoredFocus = document.activeElement;
      state.stack.push(el);
      ensureDialogSemantics(el);
      applyStackArtifacts();
    }

    function maybeAutoClose(el) {
      var idx = state.stack.indexOf(el);
      if (idx < 0) return;
      state.stack.splice(idx, 1);
      el.style.zIndex = "";
      applyStackArtifacts();
      restoreFocusIfNeeded();
    }

    function startObserver() {
      if (state.observer || typeof MutationObserver === "undefined") return;
      state.observer = new MutationObserver(function (muts) {
        if (state.syncing) return; // 防递归
        for (var i = 0; i < muts.length; i++) {
          var m = muts[i];
          if (m.type === "childList") {
            var added = m.addedNodes;
            for (var j = 0; j < added.length; j++) {
              if (isModalCandidate(added[j])) maybeAutoOpen(added[j]);
            }
            var removed = m.removedNodes;
            for (var k = 0; k < removed.length; k++) {
              if (isModalCandidate(removed[k])) maybeAutoClose(removed[k]);
            }
          } else if (m.type === "attributes") {
            var el = m.target;
            if (!isModalCandidate(el)) continue;
            if (isVisible(el)) maybeAutoOpen(el);
            else maybeAutoClose(el);
          }
        }
      });
      state.observer.observe(document.body, {
        attributes: true,
        attributeFilter: ["hidden", "style", "class"],
        childList: true,
        subtree: true
      });
    }

    // 新增节点触发防抖无障碍扫描（300ms），只针对新增节点
    function scheduleA11y() {
      if (state.a11yTimer) clearTimeout(state.a11yTimer);
      state.a11yTimer = setTimeout(function () {
        state.a11yTimer = null;
        enhanceA11y(document);
      }, 300);
    }

    function startA11yObserver() {
      if (state.a11yObserver || typeof MutationObserver === "undefined") return;
      state.a11yObserver = new MutationObserver(function (muts) {
        var hasAdded = false;
        for (var i = 0; i < muts.length; i++) {
          if (muts[i].addedNodes && muts[i].addedNodes.length) { hasAdded = true; break; }
        }
        if (hasAdded) scheduleA11y();
      });
      state.a11yObserver.observe(document.body, { childList: true, subtree: true });
    }

    // init() 幂等：可重复调用，只挂载一次全局监听
    function init() {
      if (state.initDone) return;
      state.initDone = true;
      if (!state.bound) {
        document.addEventListener("keydown", onKeydown, true);
        state.bound = true;
      }
      startObserver();
      startA11yObserver();
      ensureToastContainer();
      enhanceA11y(document);
    }

    // 浏览器环境：DOM 就绪后自动初始化一次
    if (typeof document !== "undefined") {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
      } else {
        init();
      }
    }

    return {
      open: open,
      close: close,
      closeTop: closeTop,
      closeAll: closeAll,
      isOpen: isOpen,
      getStack: getStack,
      getLockCount: getLockCount,
      toast: toast,
      enhanceA11y: enhanceA11y,
      init: init,
      // 内部句柄（供自测与集成排查，契约消费方不应依赖）
      _internal: { state: state }
    };
  }

  var KG_UI = createLayer();
  return KG_UI;
});
