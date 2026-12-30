/* ==========================================================================
   设置登录保护
   --------------------------------------------------------------------------
   「注册」在本产品里不是创建账号，而是**给这台设备设置一个密码锁**：
   - 没有服务器，所以没有账号、没有手机号、没有邮箱
   - 「本机用户名」只用于展示，不参与登录校验
   - 恢复码取代「短信验证码」，是找回密码的唯一途径，注册时展示一次

   PRD §4.2 明确不做账号体系；本页面对应的是 PRD §12 Q4 的「应用锁」（P1）。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var auth = JZ.auth;
  var form = JZ.authForm;
  var dom = JZ.dom;

  function init() {
    var query = JZ.routes.query();
    var target = form.safeRedirect(query.redirect, 'home.html');

    var el = {
      form: document.querySelector('[data-register-form]'),
      account: document.querySelector('[data-account]'),
      password: document.querySelector('[data-password]'),
      confirm: document.querySelector('[data-confirm]'),
      error: document.querySelector('[data-error]'),
      submit: document.querySelector('[data-submit]'),
      panel: document.querySelector('[data-recovery-panel]'),
      divider: document.querySelector('[data-divider]')
    };

    form.bindPasswordToggles(document);

    /* 已经设置过：不重复创建，引导去登录或先去关闭 */
    if (auth.hasAccount()) {
      form.setError(el.error, '这台设备已经设置过登录保护');
      el.submit.disabled = true;
      [el.account, el.password, el.confirm].forEach(function (input) { input.disabled = true; });
      el.divider.innerHTML =
        '已经设置过了？<a class="auth__link" href="login.html">去登录</a>';
      return;
    }

    el.form.addEventListener('submit', function (event) {
      event.preventDefault();
      form.setError(el.error, null);

      var usernameError = auth.validateUsername(el.account.value);
      if (usernameError) {
        form.setError(el.error, usernameError);
        el.account.focus();
        return;
      }

      var passwordError = auth.validatePassword(el.password.value);
      if (passwordError) {
        form.setError(el.error, passwordError);
        el.password.focus();
        return;
      }

      if (el.password.value !== el.confirm.value) {
        form.setError(el.error, '两次输入的密码不一致');
        el.confirm.focus();
        return;
      }

      form.setBusy(el.submit, true, '设置中…');

      auth.register({
        username: el.account.value,
        password: el.password.value,
        confirm: el.confirm.value
      }).then(function (result) {
        form.setBusy(el.submit, false);
        if (!result.ok) {
          form.setError(el.error, result.error);
          return;
        }
        showRecoveryCode(result.recoveryCode);
      });
    });

    /**
     * 恢复码只在内存里存在这一次。用户必须确认已保存才允许继续，
     * 否则关掉页面就再也找不回来了。
     */
    function showRecoveryCode(code) {
      el.form.hidden = true;
      el.divider.hidden = true;
      el.panel.hidden = false;

      dom.render(
        el.panel,
        '<div class="notice notice--warning">' +
          dom.icon('check_circle', { size: 20, className: 'notice__icon' }) +
          '<div class="notice__body">登录保护已开启。下面这串恢复码请务必保存好。</div>' +
        '</div>' +
        form.recoveryPanelHtml(code) +
        '<label class="auth__checkbox">' +
          '<input type="checkbox" data-saved>' +
          '<span>我已保存恢复码</span>' +
        '</label>' +
        '<button class="btn btn--primary btn--block btn--lg" type="button" data-continue disabled>继续</button>'
      );

      var saved = el.panel.querySelector('[data-saved]');
      var next = el.panel.querySelector('[data-continue]');
      saved.addEventListener('change', function () { next.disabled = !saved.checked; });
      next.addEventListener('click', function () {
        if (!saved.checked) return;
        window.location.replace(target);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
