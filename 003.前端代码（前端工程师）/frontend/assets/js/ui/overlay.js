/* ==========================================================================
   浮层基础设施：模态框 / 抽屉 / Toast
   --------------------------------------------------------------------------
   记一笔、账单编辑、预算编辑都是「全局覆盖层」（PRD §5.3 P2/P3/P7），
   因此页面不需要为它们准备路由，任何页面都能唤起。

   统一处理：
   - Esc 关闭、点击遮罩关闭（FR-09.19）
   - 焦点移入浮层并在内部循环，关闭后归还给触发元素
   - Android 虚拟返回键关闭浮层（PRD §8.2：pushState + popstate）
   - 打开时锁定页面滚动
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;

  var stack = [];
  var toastRoot = null;

  var FOCUSABLE =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]),' +
    ' textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /* ------------------------------------------------------------ 浮层 */

  function open(options) {
    var opts = options || {};
    var previousFocus = document.activeElement;

    var root = dom.el('div', { class: 'overlay-root' });
    root.innerHTML =
      '<div class="overlay-backdrop" data-overlay-dismiss></div>' +
      '<div class="overlay-panel overlay-panel--' + (opts.size || 'md') + '"' +
        ' role="dialog" aria-modal="true"' +
        (opts.labelId ? ' aria-labelledby="' + dom.escape(opts.labelId) + '"' : '') +
        '>' +
        (opts.header === false ? '' :
          '<div class="overlay-panel__header">' +
            '<div>' +
              '<h2 class="overlay-panel__title" id="' + dom.escape(opts.labelId || 'overlay-title') + '">' +
                dom.escape(opts.title || '') +
              '</h2>' +
              (opts.subtitle
                ? '<p class="overlay-panel__subtitle">' + dom.escape(opts.subtitle) + '</p>'
                : '') +
            '</div>' +
            '<button class="icon-btn" type="button" aria-label="关闭" data-overlay-dismiss>' +
              dom.icon('close', { size: 22 }) +
            '</button>' +
          '</div>') +
        '<div class="overlay-panel__body">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="overlay-panel__footer">' + opts.footer + '</div>' : '') +
      '</div>';

    document.body.appendChild(root);
    document.body.classList.add('has-overlay');

    var panel = root.querySelector('.overlay-panel');
    var entry = {
      root: root,
      panel: panel,
      previousFocus: previousFocus,
      pushedHistory: false,
      onClose: opts.onClose,
      dismissible: opts.dismissible !== false,
      closed: false
    };

    function close(reason) {
      if (entry.closed) return;
      entry.closed = true;

      var idx = stack.indexOf(entry);
      if (idx !== -1) stack.splice(idx, 1);

      root.remove();
      if (!stack.length) document.body.classList.remove('has-overlay');
      if (entry.previousFocus && entry.previousFocus.focus) entry.previousFocus.focus();
      if (entry.onClose) entry.onClose(reason);

      // 若是用户主动关闭（不是返回键触发的），把 pushState 退掉
      if (entry.pushedHistory && reason !== 'popstate') history.back();
    }

    entry.close = close;

    root.addEventListener('click', function (event) {
      if (!entry.dismissible) return;
      if (event.target.hasAttribute('data-overlay-dismiss')) close('dismiss');
    });

    // 首次打开时接管返回键
    if (!stack.length) {
      history.pushState({ jzOverlay: true }, '');
      entry.pushedHistory = true;
    }
    stack.push(entry);

    if (opts.onMount) opts.onMount(panel, close);

    // 焦点移入浮层
    var first = panel.querySelector('[data-autofocus]') || panel.querySelector(FOCUSABLE);
    if (first) first.focus();

    return entry;
  }

  /* 键盘：Esc 关闭 + Tab 焦点循环 */
  document.addEventListener('keydown', function (event) {
    var entry = stack[stack.length - 1];
    if (!entry) return;

    if (event.key === 'Escape') {
      if (entry.dismissible) {
        event.preventDefault();
        entry.close('esc');
      }
      return;
    }

    if (event.key !== 'Tab') return;

    var focusables = Array.prototype.slice
      .call(entry.panel.querySelectorAll(FOCUSABLE))
      .filter(function (node) { return node.offsetParent !== null; });
    if (!focusables.length) return;

    var first = focusables[0];
    var last = focusables[focusables.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  /* Android 虚拟返回键 */
  window.addEventListener('popstate', function () {
    var entry = stack[stack.length - 1];
    if (entry) {
      entry.pushedHistory = false;
      entry.close('popstate');
    }
  });

  /* ------------------------------------------------------------ 确认框 */

  function confirm(options) {
    var opts = options || {};
    return open({
      size: 'sm',
      title: opts.title || '确认操作',
      subtitle: opts.subtitle,
      labelId: 'confirm-title',
      body: '<p class="text-body-md text-on-surface-variant">' + dom.escape(opts.message || '') + '</p>',
      footer:
        '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>' +
          dom.escape(opts.cancelLabel || '取消') +
        '</button>' +
        '<button class="btn ' + (opts.danger ? 'btn--danger' : 'btn--primary') + '" style="flex:1"' +
        ' type="button" data-confirm-ok>' + dom.escape(opts.confirmLabel || '确认') + '</button>',
      onMount: function (panel, close) {
        panel.querySelector('[data-confirm-ok]').addEventListener('click', function () {
          close('confirm');
          if (opts.onConfirm) opts.onConfirm();
        });
      }
    });
  }

  /* ------------------------------------------------------------ Toast */

  function ensureToastRoot() {
    if (!toastRoot) {
      toastRoot = dom.el('div', { class: 'toast-root', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(toastRoot);
    }
    return toastRoot;
  }

  /**
   * @param {{message:string, actionLabel?:string, onAction?:Function,
   *          duration?:number, replace?:boolean}} opts
   *        replace：替换掉当前 Toast（PRD FR-02.19：新提示顶掉旧提示）
   */
  function toast(opts) {
    var root = ensureToastRoot();

    if (opts.replace !== false) {
      Array.prototype.slice.call(root.children).forEach(function (node) {
        if (node._jzTimer) clearTimeout(node._jzTimer);
        if (node._jzOnExpire) node._jzOnExpire();
        node.remove();
      });
    }

    var node = dom.el('div', { class: 'toast' });
    node.innerHTML =
      '<span>' + dom.escape(opts.message) + '</span>' +
      (opts.actionLabel
        ? '<button class="toast__action" type="button">' + dom.escape(opts.actionLabel) + '</button>'
        : '');

    function dismiss() {
      if (node._jzTimer) clearTimeout(node._jzTimer);
      node.classList.add('toast--leaving');
      setTimeout(function () { node.remove(); }, 200);
    }

    node._jzOnExpire = opts.onExpire;

    var action = node.querySelector('.toast__action');
    if (action) {
      action.addEventListener('click', function () {
        if (node._jzTimer) clearTimeout(node._jzTimer);
        node._jzOnExpire = null;
        node.remove();
        if (opts.onAction) opts.onAction();
      });
    }

    root.appendChild(node);
    node._jzTimer = setTimeout(function () {
      if (node._jzOnExpire) node._jzOnExpire();
      node._jzOnExpire = null;
      dismiss();
    }, opts.duration || 5000);

    return { dismiss: dismiss };
  }

  JZ.overlay = { open: open, confirm: confirm };
  JZ.toast = { show: toast };
})(window.JZ = window.JZ || {});
