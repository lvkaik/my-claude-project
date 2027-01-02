/* ==========================================================================
   后台会话守卫与当前管理员信息
   --------------------------------------------------------------------------
   - 页面 <head> 同步调用 JZA.session.guard()：
       没有状态 Cookie 立刻跳登录页，避免首屏闪出后台内容
   - 页面脚本调用 JZA.session.ready() 拿到当前管理员（username / role）
   - 会话令牌本身是 HttpOnly，JS 读不到；这里只读存在性提示 Cookie
   ========================================================================== */
(function (JZA) {
  'use strict';

  var admin = null;
  var pending = null;

  function hasMarker() {
    return document.cookie.split(';').some(function (item) {
      return item.trim() === 'jz_admin_state=1';
    });
  }

  function redirectLogin() {
    document.documentElement.style.visibility = 'hidden';
    var target = window.location.pathname.split('/').pop() || 'dashboard.html';
    var query = window.location.search || '';
    var next = target + query;
    window.location.replace('login.html?redirect=' + encodeURIComponent(next));
  }

  /** 必须在 <head> 中同步调用 */
  function guard() {
    document.documentElement.classList.add('auth-pending');
    if (!hasMarker()) {
      redirectLogin();
      return false;
    }
    return true;
  }

  function loadMe() {
    if (pending) return pending;
    pending = JZA.api.get('/api/admin/me', null, { noAuthRedirect: true }).then(function (result) {
      if (!result.ok) {
        pending = null;
        redirectLogin();
        return Promise.reject(new Error('未登录'));
      }
      admin = result.data.user;
      document.documentElement.classList.remove('auth-pending');
      document.documentElement.classList.add('is-authed');
      return admin;
    });
    return pending;
  }

  function ready() {
    if (admin) return Promise.resolve(admin);
    return loadMe();
  }

  function current() {
    return admin;
  }

  function isAdmin() {
    return !!admin && admin.role === 'admin';
  }

  function signOut() {
    return JZA.api.post('/api/admin/logout', {}, { noAuthRedirect: true }).then(function () {
      admin = null;
      pending = null;
      window.location.replace('login.html');
    });
  }

  function handleUnauthorized() {
    if (window.location.pathname.indexOf('login.html') !== -1) return;
    admin = null;
    pending = null;
    redirectLogin();
  }

  JZA.session = {
    guard: guard,
    ready: ready,
    current: current,
    isAdmin: isAdmin,
    signOut: signOut,
    handleUnauthorized: handleUnauthorized,
    redirectLogin: redirectLogin
  };
})(window.JZA = window.JZA || {});
