/* ==========================================================================
   DOM 工具（与 003 前端 ui/dom.js 同一套写法）
   - 所有用户数据拼进 HTML 前必须经 escape()
   - 图标统一走 Material Symbols
   ========================================================================== */
(function (JZA) {
  'use strict';

  var ICON_CLASS = 'material-symbols-outlined';

  function escape(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function icon(name, opts) {
    var o = opts || {};
    var cls = ICON_CLASS + (o.filled ? ' is-filled' : '') + (o.className ? ' ' + o.className : '');
    var size = o.size ? ' style="font-size:' + (typeof o.size === 'number' ? o.size + 'px' : o.size) + '"' : '';
    return '<span class="' + cls + '"' + size + ' aria-hidden="true">' + escape(name) + '</span>';
  }

  function render(container, html) {
    if (container) container.innerHTML = html;
    return container;
  }

  function on(root, type, selector, handler) {
    if (!root) return;
    root.addEventListener(type, function (event) {
      var target = event.target.closest(selector);
      if (target && root.contains(target)) handler(event, target);
    });
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, wait || 250);
    };
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Promise.resolve(ok);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function formValues(form) {
    var out = {};
    if (!form) return out;
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') {
        out[el.name] = el.checked ? '1' : '';
      } else {
        out[el.name] = el.value.trim();
      }
    });
    return out;
  }

  JZA.dom = {
    escape: escape,
    icon: icon,
    render: render,
    on: on,
    debounce: debounce,
    copyText: copyText,
    formValues: formValues
  };
})(window.JZA = window.JZA || {});
