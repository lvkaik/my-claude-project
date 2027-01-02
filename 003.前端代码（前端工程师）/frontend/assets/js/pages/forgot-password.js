/* ==========================================================================
   找回密码
   --------------------------------------------------------------------------
   没有服务器就发不出短信/邮件验证码，所以「验证码」这一步用**恢复码**取代：
   设置登录保护/创建账号时展示一次，用户自己保存。重置密码后恢复码会重新生成
   （旧码已经暴露过），同样只展示一次。

   服务端模式下还要填用户名——服务端有多份账本，得知道是哪一份。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var auth = JZ.authGateway;
  var form = JZ.authForm;
  var dom = JZ.dom;

  function init() {
    var query = JZ.routes.query();
    var target = form.safeRedirect(query.redirect, 'home.html');

    var el = {
      form: document.querySelector('[data-reset-form]'),
      serverOnly: document.querySelector('[data-server-only]'),
      account: document.querySelector('[data-account]'),
      recovery: document.querySelector('[data-recovery]'),
      password: document.querySelector('[data-password]'),
      confirm: document.querySelector('[data-confirm]'),
      error: document.querySelector('[data-error]'),
      submit: document.querySelector('[data-submit]'),
      panel: document.querySelector('[data-recovery-panel]'),
      divider: document.querySelector('[data-divider]')
    };

    form.bindPasswordToggles(document);

    if (auth.isServer()) {
      // 服务端模式：要填用户名
      if (el.serverOnly) el.serverOnly.hidden = false;
    } else if (!auth.hasAccount()) {
      form.setError(el.error, '这台设备还没有设置登录保护，没有密码需要找回');
      el.submit.disabled = true;
      [el.recovery, el.password, el.confirm].forEach(function (input) { input.disabled = true; });
      el.divider.innerHTML =
        '想给账本加一道密码锁？<a class="auth__link" href="register.html">设置登录保护</a>';
      return;
    }

    el.form.addEventListener('submit', function (event) {
      event.preventDefault();
      form.setError(el.error, null);

      var username = auth.isServer() ? String(el.account.value || '').trim() : '';
      if (auth.isServer() && !username) {
        form.setError(el.error, '请输入用户名');
        el.account.focus();
        return;
      }

      var code = auth.normalizeRecoveryCode(el.recovery.value);
      if (code.length !== 16) {
        form.setError(el.error, '恢复码应为 16 位，请检查是否抄全');
        el.recovery.focus();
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

      form.setBusy(el.submit, true, '重置中…');

      auth.resetPassword({
        username: username,
        recoveryCode: el.recovery.value,
        password: el.password.value,
        confirm: el.confirm.value
      }).then(function (result) {
        form.setBusy(el.submit, false);
        if (!result.ok) {
          form.setError(el.error, result.error);
          return;
        }
        showNewRecoveryCode(result.recoveryCode);
      });
    });

    function showNewRecoveryCode(code) {
      el.form.hidden = true;
      el.divider.hidden = true;
      el.panel.hidden = false;

      dom.render(
        el.panel,
        '<div class="notice notice--warning">' +
          dom.icon('check_circle', { size: 20, className: 'notice__icon' }) +
          '<div class="notice__body">密码已重置。旧恢复码已失效，请保存新的这一串。</div>' +
        '</div>' +
        form.recoveryPanelHtml(code) +
        '<label class="auth__checkbox">' +
          '<input type="checkbox" data-saved>' +
          '<span>我已保存新的恢复码</span>' +
        '</label>' +
        '<button class="btn btn--primary btn--block btn--lg" type="button" data-continue disabled>进入简账</button>'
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
