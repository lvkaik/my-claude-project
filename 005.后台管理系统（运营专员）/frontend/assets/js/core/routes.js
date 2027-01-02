/* ==========================================================================
   路由表（Routes）—— 后台导航的唯一真源
   --------------------------------------------------------------------------
   侧边栏与页面内跳转都从这里生成；页面只声明 <body data-page="...">。
   ========================================================================== */
(function (JZA) {
  'use strict';

  var PAGES = [
    { id: 'dashboard',    label: '数据总览', icon: 'dashboard',              href: 'dashboard.html',    title: '数据总览' },
    { id: 'users',        label: '用户管理', icon: 'group',                  href: 'users.html',        title: '用户管理' },
    { id: 'transactions', label: '账单流水', icon: 'receipt_long',           href: 'transactions.html', title: '账单流水' },
    { id: 'statistics',   label: '收支统计', icon: 'insert_chart',           href: 'statistics.html',   title: '收支统计' },
    { id: 'budgets',      label: '预算执行', icon: 'account_balance_wallet', href: 'budgets.html',      title: '预算执行' },
    { id: 'data',         label: '数据运营', icon: 'database',               href: 'data.html',         title: '数据运营' }
  ];

  var BY_ID = {};
  PAGES.forEach(function (p) { BY_ID[p.id] = p; });

  var AUTH_PAGES = [
    { id: 'login', label: '后台登录', href: 'login.html', nav: false }
  ];
  AUTH_PAGES.forEach(function (p) { BY_ID[p.id] = p; });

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

  function query() {
    var out = {};
    var search = window.location.search.replace(/^\?/, '');
    if (!search) return out;
    search.split('&').forEach(function (pair) {
      if (!pair) return;
      var idx = pair.indexOf('=');
      var key = idx === -1 ? pair : pair.slice(0, idx);
      var val = idx === -1 ? '' : pair.slice(idx + 1);
      try {
        out[decodeURIComponent(key)] = decodeURIComponent(val.replace(/\+/g, ' '));
      } catch (e) {
        out[key] = val;
      }
    });
    return out;
  }

  JZA.routes = {
    pages: PAGES,
    authPages: AUTH_PAGES,
    byId: BY_ID,
    build: build,
    query: query
  };
})(window.JZA = window.JZA || {});
