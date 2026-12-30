/* ==========================================================================
   DOM 工具
   --------------------------------------------------------------------------
   极小的渲染辅助，不引入框架。两条硬规则：
   - FR-09.14：用户输入（备注、分类名）一律经 escape() 转义，禁止裸 innerHTML
   - 图标统一走 Material Symbols，避免各页面各写一套 SVG
   ========================================================================== */
(function (JZ) {
  'use strict';

  var ICON_CLASS = 'material-symbols-outlined';

  /**
   * HTML 转义。所有拼进模板字符串的用户数据都必须先过这里。
   * @param {*} value
   * @returns {string}
   */
  function escape(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Material Symbols 图标。
   * @param {string} name 图标名
   * @param {{size?:number|string, filled?:boolean, className?:string}} [opts]
   */
  function icon(name, opts) {
    var o = opts || {};
    var cls = ICON_CLASS + (o.filled ? ' is-filled' : '') + (o.className ? ' ' + o.className : '');
    var style = o.size ? ' style="font-size:' + (typeof o.size === 'number' ? o.size + 'px' : o.size) + '"' : '';
    return '<span class="' + cls + '"' + style + ' aria-hidden="true">' + escape(name) + '</span>';
  }

  /** 用 HTML 字符串替换容器内容 */
  function render(container, html) {
    if (container) container.innerHTML = html;
    return container;
  }

  /** 把 HTML 字符串变成 DocumentFragment，方便节点级操作 */
  function fragment(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html.trim();
    return tpl.content;
  }

  /** 事件委托：只在根节点上挂一个监听器 */
  function on(root, type, selector, handler) {
    root.addEventListener(type, function (event) {
      var target = event.target.closest(selector);
      if (target && root.contains(target)) handler(event, target);
    });
  }

  /** 创建元素 */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === 'class') node.className = attrs[key];
      else if (key === 'html') node.innerHTML = attrs[key];
      else if (key === 'text') node.textContent = attrs[key];
      else if (key.indexOf('data-') === 0 || key.indexOf('aria-') === 0) node.setAttribute(key, attrs[key]);
      else if (key in node) node[key] = attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) {
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  /** 分类色：返回可直接写进 style 的 CSS 变量引用 */
  function catColor(token) {
    return 'rgb(var(--cat-' + (token || 'other') + '))';
  }

  JZ.dom = {
    escape: escape,
    icon: icon,
    render: render,
    fragment: fragment,
    on: on,
    el: el,
    catColor: catColor
  };
})(window.JZ = window.JZ || {});
