/* ==========================================================================
   路由表（Routes）
   --------------------------------------------------------------------------
   导航的**唯一真源**：侧边栏、底部 Tab 栏、页面内跳转全部从这里生成，
   因此新增一个页面只需要改这一个文件，不会再出现「四个页面各写一份菜单」。

   PRD §5.2：全站最多 2 层深度，「记一笔」是全局覆盖层，不占独立路由。
   文件名与 PRD §5.3 的路径一一对应：
     /            → home.html     明细（首页）
     /reports     → reports.html  报表
     /budget      → budget.html   预算
     /me          → me.html       我的
   ========================================================================== */
(function (JZ) {
  'use strict';

  var PAGES = [
    { id: 'home',    label: '明细', icon: 'receipt_long',         href: 'home.html',    prdPath: '/',        prdId: 'P1' },
    { id: 'reports', label: '报表', icon: 'pie_chart',            href: 'reports.html', prdPath: '/reports', prdId: 'P4' },
    { id: 'budget',  label: '预算', icon: 'account_balance_wallet', href: 'budget.html',  prdPath: '/budget',  prdId: 'P6' },
    { id: 'me',      label: '我的', icon: 'person',               href: 'me.html',      prdPath: '/me',      prdId: 'P8' }
  ];

  var BY_ID = {};
  PAGES.forEach(function (p) { BY_ID[p.id] = p; });

  /**
   * 登录保护相关页面（本地应用锁，非账号体系）。
   * **不进导航**：只有登录保护开启且未解锁时才会被守卫跳进来。
   */
  var AUTH_PAGES = [
    { id: 'login',    label: '登录',     href: 'login.html',           nav: false },
    { id: 'register', label: '设置登录保护', href: 'register.html',     nav: false },
    { id: 'forgot',   label: '找回密码', href: 'forgot-password.html', nav: false }
  ];
  AUTH_PAGES.forEach(function (p) { BY_ID[p.id] = p; });

  /**
   * 底部 Tab 栏顺序（PRD §5.2）：明细 · 报表 · [+] · 预算 · 我的
   * '__fab__' 是凸起的「记一笔」按钮，不是页面。
   */
  var TABBAR = ['home', 'reports', '__fab__', 'budget', 'me'];

  /** 生成带查询参数的页面地址（相对当前页面所在目录） */
  function build(pageId, params) {
    var page = BY_ID[pageId];
    if (!page) throw new Error('未知页面：' + pageId);

    var query = Object.keys(params || {})
      .filter(function (k) {
        var v = params[k];
        return v !== undefined && v !== null && v !== '';
      })
      .map(function (k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
      })
      .join('&');

    return query ? page.href + '?' + query : page.href;
  }

  /** 读取当前页面的查询参数 */
  function query() {
    var out = {};
    var search = window.location.search.replace(/^\?/, '');
    if (!search) return out;
    search.split('&').forEach(function (pair) {
      if (!pair) return;
      var idx = pair.indexOf('=');
      var key = idx === -1 ? pair : pair.slice(0, idx);
      var val = idx === -1 ? '' : pair.slice(idx + 1);
      out[decodeURIComponent(key)] = decodeURIComponent(val);
    });
    return out;
  }

  JZ.routes = {
    pages: PAGES,
    authPages: AUTH_PAGES,
    tabbar: TABBAR,
    byId: BY_ID,
    build: build,
    query: query
  };
})(window.JZ = window.JZ || {});
