/* ==========================================================================
   注册 / 设置登录保护
   --------------------------------------------------------------------------
   两种模式共用一套界面：
   - 本地模式：不是创建账号，而是给这台设备设一个密码锁。用户名只用于展示，
     恢复码取代短信验证码，是找回密码的唯一途径（PRD §4.1 应用锁，P1）。
   - 服务端模式：创建真实账号。用户名唯一，密码交给服务端做 bcrypt 哈希，
     恢复码仍然保留，作为忘记密码时唯一的找回途径。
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
      form: document.querySelector('[data-register-form]'),
      account: document.querySelector('[data-account]'),
      accountLabel: document.querySelector('[data-account-label]'),
      password: document.querySelector('[data-password]'),
      confirm: document.querySelector('[data-confirm]'),
      error: document.querySelector('[data-error]'),
      submit: document.querySelector('[data-submit]'),
      panel: document.querySelector('[data-recovery-panel]'),
      divider: document.querySelector('[data-divider]'),
      title: document.querySelector('[data-page-title]'),
      subtitle: document.querySelector('[data-page-subtitle]'),
      notice: document.querySelector('[data-mode-notice]')
    };

    form.bindPasswordToggles(document);

    if (auth.isServer()) {
      applyServerCopy(el);

      // 已经登录了就别重复创建
      auth.me().then(function (result) {
        if (result.ok) {
          form.setError(el.error, '你已经登录了，直接进入就好');
          el.submit.disabled = true;
          [el.account, el.password, el.confirm].forEach(function (input) { input.disabled = true; });
          el.divider.innerHTML = '已经登录？<a class="auth__link" href="home.html">进入简账</a>';
        }
      });
    } else if (auth.hasAccount()) {
      /* 本地模式：已经设置过，不重复创建，引导去登录或先去关闭 */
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

      form.setBusy(el.submit, true, auth.isServer() ? '创建中…' : '设置中…');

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
          '<div class="notice__body">' +
            (auth.isServer() ? '账号已创建。下面这串恢复码请务必保存好。' : '登录保护已开启。下面这串恢复码请务必保存好。') +
          '</div>' +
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

  /** 服务端模式下的文案 */
  function applyServerCopy(el) {
    if (el.title) el.title.textContent = '创建账号';
    if (el.subtitle) el.subtitle.textContent = '用用户名和密码创建你的简账账号';
    if (el.accountLabel) el.accountLabel.textContent = '用户名';
    if (el.account) el.account.placeholder = '例如「我的账本」';
    if (el.submit) el.submit.textContent = '创建账号';
    if (el.notice) {
      el.notice.innerHTML =
        '密码会经加密后存到服务器，浏览器里不留明文。' +
        '下面这串<strong>恢复码</strong>是忘记密码时唯一的找回途径，务必保存好。';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
