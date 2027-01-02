/* ==========================================================================
   AppShell：侧边栏 + 顶部栏
   导航项来自 core/routes.js（唯一真源），页面只声明 data-page。
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;

  function navHtml(activeId) {
    return JZA.routes.pages.map(function (p) {
      var active = p.id === activeId;
      return '<a class="nav-item' + (active ? ' is-active' : '') + '" href="' + dom.escape(p.href) + '"' +
        (active ? ' aria-current="page"' : '') + '>' +
        dom.icon(p.icon, { size: 20, filled: active }) +
        '<span>' + dom.escape(p.label) + '</span>' +
        '</a>';
    }).join('');
  }

  function sidebarHtml(activeId) {
    return (
      '<div class="sidebar__top">' +
        '<a class="sidebar__brand" href="' + dom.escape(JZA.routes.byId.dashboard.href) + '">' +
          '<span class="sidebar__logo">' + dom.icon('account_balance_wallet', { size: 22, filled: true }) + '</span>' +
          '<span class="sidebar__brand-text">' +
            '<span class="sidebar__name">简账后台</span>' +
            '<span class="sidebar__tagline">运营数据管理</span>' +
          '</span>' +
        '</a>' +
        '<nav class="sidebar__nav" aria-label="主导航">' + navHtml(activeId) + '</nav>' +
      '</div>' +
      '<div class="sidebar__footer">' +
        '<div class="sidebar__status">' +
          dom.icon('visibility', { size: 18 }) +
          '<span>只读模式 · 不修改业务数据</span>' +
        '</div>' +
      '</div>'
    );
  }

  function roleLabel(role) {
    return role === 'admin' ? '管理员' : '运营专员';
  }

  function topbarHtml(admin, title) {
    return (
      '<div class="topbar__title">' + dom.escape(title) + '</div>' +
      '<div class="topbar__actions">' +
        '<span class="topbar__readonly">' + dom.icon('lock', { size: 16 }) + '只读后台</span>' +
        '<span class="topbar__user">' +
          '<span class="topbar__avatar">' + dom.escape((admin.username || '?').slice(0, 1).toUpperCase()) + '</span>' +
          '<span class="topbar__userinfo">' +
            '<span class="topbar__username">' + dom.escape(admin.username) + '</span>' +
            '<span class="topbar__role">' + dom.escape(roleLabel(admin.role)) + '</span>' +
          '</span>' +
        '</span>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-action="logout">' +
          dom.icon('logout', { size: 18 }) + '<span>退出</span>' +
        '</button>' +
      '</div>'
    );
  }

  function init(admin) {
    var activeId = document.body.getAttribute('data-page') || '';
    var title = document.body.getAttribute('data-title') || (JZA.routes.byId[activeId] ? JZA.routes.byId[activeId].title : '后台管理');
    var sidebar = document.getElementById('app-sidebar');
    var topbar = document.getElementById('app-topbar');
    if (sidebar) dom.render(sidebar, sidebarHtml(activeId));
    if (topbar) dom.render(topbar, topbarHtml(admin, title));

    dom.on(document, 'click', '[data-action="logout"]', function (event) {
      event.preventDefault();
      JZA.session.signOut();
    });

    dom.on(document, 'click', '[data-action="copy"]', function (event) {
      var text = event.currentTarget.getAttribute('data-copy-text') || '';
      dom.copyText(text).then(function (ok) {
        if (JZA.ui && JZA.ui.toast) JZA.ui.toast(ok ? '已复制' : '复制失败，请手动复制', ok ? 'success' : 'error');
      });
    });
  }

  JZA.shell = { init: init };
})(window.JZA = window.JZA || {});
