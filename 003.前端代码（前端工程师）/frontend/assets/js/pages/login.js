/* ==========================================================================
   登录
   --------------------------------------------------------------------------
   两种模式共用一套界面，差别只在于「谁在验证密码」：
   - 本地模式（后端没开，前端用独立静态服务器跑）：本机应用锁。
     用户名只是展示，不参与校验——忘了用户名也能进。
   - 服务端模式（页面由后端托管）：真实账号，用户名 + 密码交给服务端校验。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var auth = JZ.authGateway;
  var form = JZ.authForm;

  function init() {
    var query = JZ.routes.query();
    var target = form.safeRedirect(query.redirect, 'home.html');

    var el = {
      form: document.querySelector('[data-login-form]'),
      account: document.querySelector('[data-account]'),
      accountLabel: document.querySelector('[data-account-label]'),
      password: document.querySelector('[data-password]'),
      remember: document.querySelector('[data-remember]'),
      error: document.querySelector('[data-error]'),
      submit: document.querySelector('[data-submit]'),
      divider: document.querySelector('.auth__divider')
    };

    form.bindPasswordToggles(document);

    if (auth.isServer()) {
      applyServerCopy(el);
      // 服务端模式下问一次：已经登录就直接回原处，顺便把用户名填上
      auth.me().then(function (result) {
        if (result.ok) {
          window.location.replace(target);
          return;
        }
        if (result.user && result.user.username) el.account.value = result.user.username;
      });
    } else {
      /* 本地模式：还没有设置过登录保护，把表单换成引导 */
      if (!auth.hasAccount()) {
        form.setError(el.error, '这台设备还没有设置登录保护，无需登录');
        el.submit.disabled = true;
        el.account.disabled = true;
        el.password.disabled = true;
        el.divider.innerHTML =
          '想给账本加一道密码锁？<a class="auth__link" href="register.html">设置登录保护</a>';
        return;
      }

      /* 已经解锁（例如刷新或直接访问本页）：直接回到原处 */
      if (auth.isUnlocked()) {
        window.location.replace(target);
        return;
      }

      el.account.value = auth.username();
    }

    el.form.addEventListener('submit', function (event) {
      event.preventDefault();
      form.setError(el.error, null);

      var password = el.password.value;
      if (!password) {
        form.setError(el.error, '请输入密码');
        el.password.focus();
        return;
      }

      form.setBusy(el.submit, true, '登录中…');

      auth.signIn({
        username: el.account.value,
        password: password,
        remember: el.remember.checked
      }).then(function (result) {
        form.setBusy(el.submit, false);
        if (!result.ok) {
          form.setError(el.error, result.error);
          el.password.select();
          return;
        }
        window.location.replace(target);
      });
    });
  }

  /** 服务端模式下的文案：不再是「本机用户名」，而是真正的账号 */
  function applyServerCopy(el) {
    if (el.accountLabel) el.accountLabel.textContent = '用户名';
    if (el.account) el.account.placeholder = '请输入用户名';
    if (el.divider) {
      el.divider.innerHTML =
        '还没有账号？<a class="auth__link" href="register.html">创建一个</a>';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
