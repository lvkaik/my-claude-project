/* ==========================================================================
   登录
   --------------------------------------------------------------------------
   本地应用锁的解锁入口，不是账号登录：
   - 「本机用户名」只用于展示，**不参与校验**（忘了用户名也能进）
   - 密码只用来挡住拿到这台设备的人，数据本身没有加密
   - 登录保护未开启时本页不存在意义，直接跳回首页
   ========================================================================== */
(function (JZ) {
  'use strict';

  var auth = JZ.auth;
  var form = JZ.authForm;

  function init() {
    var query = JZ.routes.query();
    var target = form.safeRedirect(query.redirect, 'home.html');

    var el = {
      form: document.querySelector('[data-login-form]'),
      account: document.querySelector('[data-account]'),
      password: document.querySelector('[data-password]'),
      remember: document.querySelector('[data-remember]'),
      error: document.querySelector('[data-error]'),
      submit: document.querySelector('[data-submit]'),
      divider: document.querySelector('.auth__divider')
    };

    form.bindPasswordToggles(document);

    /* 还没有设置过登录保护：把表单换成引导，而不是让人对着空表单发呆 */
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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
