/* ==========================================================================
   AppShell：侧边栏 + 底部 Tab 栏
   --------------------------------------------------------------------------
   导航结构只在这里生成一次，四个页面各自只声明「我是哪个页面」
   （<body data-page="home">）。这样：
   - 新增/改名导航项只改 core/routes.js 一处
   - 页面间用真实 <a href> 跳转，不依赖 JS，浏览器后退/直达都正常
   - 当前页由 aria-current 标记，屏幕阅读器可识别

   「记一笔」是全局覆盖层（PRD §5.2），因此这里只派发一个
   `jz:open-record` 事件，由 ui/record-drawer.js 接管，页面无需各自实现。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;

  function navItemHtml(page, activeId) {
    var isActive = page.id === activeId;
    return (
      '<a class="nav-item' + (isActive ? ' is-active' : '') + '"' +
      ' href="' + dom.escape(page.href) + '"' +
      (isActive ? ' aria-current="page"' : '') + '>' +
      dom.icon(page.icon, { size: 20, filled: isActive }) +
      '<span>' + dom.escape(page.label) + '</span>' +
      '</a>'
    );
  }

  function sidebarHtml(activeId) {
    var pages = JZ.routes.pages;
    return (
      '<div class="sidebar__top">' +
        '<a class="sidebar__brand" href="' + dom.escape(JZ.routes.byId.home.href) + '">' +
          '<span class="sidebar__logo">' + dom.icon('account_balance_wallet', { size: 22, filled: true }) + '</span>' +
          '<span class="sidebar__brand-text">' +
            '<span class="sidebar__name">简账</span>' +
            '<span class="sidebar__tagline">个人日常记账</span>' +
          '</span>' +
        '</a>' +
        '<button class="btn btn--primary btn--block" type="button" data-action="open-record">' +
          dom.icon('add', { size: 20 }) + '<span>记一笔</span>' +
        '</button>' +
        '<nav class="sidebar__nav" aria-label="主导航">' +
          pages.map(function (p) { return navItemHtml(p, activeId); }).join('') +
        '</nav>' +
      '</div>' +
      '<div class="sidebar__footer">' +
        '<div class="sidebar__status">' +
          dom.icon('devices', { size: 18 }) +
          '<span>数据仅存于本机</span>' +
        '</div>' +
        // 登录保护开启且当前已解锁时，任何页面都能一键锁上
        (JZ.authGateway && JZ.authGateway.isEnabled() && JZ.authGateway.isUnlocked()
          ? '<button class="sidebar__lock" type="button" data-action="lock-now">' +
              dom.icon('lock', { size: 18 }) + '<span>锁定账本</span>' +
            '</button>'
          : '') +
      '</div>'
    );
  }

  function tabbarHtml(activeId) {
    return JZ.routes.tabbar.map(function (id) {
      if (id === '__fab__') {
        return (
          '<button class="tabbar__fab" type="button" aria-label="记一笔" data-action="open-record">' +
            dom.icon('add', { size: 26 }) +
          '</button>'
        );
      }
      var page = JZ.routes.byId[id];
      var isActive = page.id === activeId;
      return (
        '<a class="tabbar__item' + (isActive ? ' is-active' : '') + '"' +
        ' href="' + dom.escape(page.href) + '"' +
        (isActive ? ' aria-current="page"' : '') + '>' +
        dom.icon(page.icon, { size: 22, filled: isActive }) +
        '<span>' + dom.escape(page.label) + '</span>' +
        '</a>'
      );
    }).join('');
  }

  /** 触发全局「记一笔」抽屉。页面里的其它入口也调用它。 */
  function openRecord() {
    document.dispatchEvent(new CustomEvent('jz:open-record'));
  }

  function init() {
    var activeId = document.body.getAttribute('data-page') || '';
    var sidebar = document.getElementById('app-sidebar');
    var tabbar = document.getElementById('app-tabbar');

    if (sidebar) dom.render(sidebar, sidebarHtml(activeId));
    if (tabbar) dom.render(tabbar, tabbarHtml(activeId));

    // 侧边栏 CTA、Tab 栏 FAB 共用一个委托监听
    dom.on(document, 'click', '[data-action="open-record"]', function (event) {
      event.preventDefault();
      openRecord();
    });

    dom.on(document, 'click', '[data-action="lock-now"]', function (event) {
      event.preventDefault();
      // 等服务端把会话 Cookie 清掉再跳，否则跳转可能比请求先到，会话还在
      JZ.authGateway.signOut().then(function () {
        window.location.replace('login.html');
      });
    });
  }

  JZ.shell = { init: init, openRecord: openRecord };
})(window.JZ = window.JZ || {});
