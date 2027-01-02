/* ==========================================================================
   管理员登录页
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;

  function safeRedirect(raw) {
    var value = String(raw || '');
    if (!value) return 'dashboard.html';
    // 仅允许本站页面文件名，禁止外链与协议相对地址
    if (!/^[a-zA-Z0-9_-]+\.html(?:\?.*)?$/.test(value)) return 'dashboard.html';
    if (value.indexOf('login.html') === 0) return 'dashboard.html';
    return value;
  }

  function setError(el, message) {
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.innerHTML = dom.icon('error', { size: 18 }) + '<span>' + dom.escape(message) + '</span>';
  }

  function setBusy(button, busy, text) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? (text || '处理中…') : '登录';
  }

  function init() {
    var target = safeRedirect(JZA.routes.query().redirect);
    var form = document.querySelector('[data-login-form]');
    var username = document.querySelector('[data-username]');
    var password = document.querySelector('[data-password]');
    var error = document.querySelector('[data-error]');
    var submit = document.querySelector('[data-submit]');
    var toggle = document.querySelector('[data-toggle-password]');

    // 已有会话状态时才探测登录态，避免未登录访问 /me 产生 401 控制台报错
    var hasMarker = document.cookie.split(';').some(function (item) {
      return item.trim() === 'jz_admin_state=1';
    });
    if (hasMarker) {
      JZA.api.get('/api/admin/me', null, { noAuthRedirect: true }).then(function (result) {
        if (result.ok) window.location.replace(target);
      });
    }

    if (toggle) {
      toggle.addEventListener('click', function () {
        var showing = password.type === 'text';
        password.type = showing ? 'password' : 'text';
        toggle.setAttribute('aria-label', showing ? '显示密码' : '隐藏密码');
        toggle.querySelector('.material-symbols-outlined').textContent = showing ? 'visibility_off' : 'visibility';
        password.focus();
      });
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      setError(error, '');

      var u = username.value.trim();
      var p = password.value;
      if (!u) {
        setError(error, '请输入管理员账号');
        username.focus();
        return;
      }
      if (!p) {
        setError(error, '请输入密码');
        password.focus();
        return;
      }

      setBusy(submit, true, '登录中…');
      JZA.api.post('/api/admin/login', { username: u, password: p }, { noAuthRedirect: true }).then(function (result) {
        if (!result.ok) {
          setBusy(submit, false);
          setError(error, result.error || '登录失败，请重试');
          password.select();
          return;
        }
        window.location.replace(target);
      });
    });

    if (username.value === '') username.focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZA = window.JZA || {});
