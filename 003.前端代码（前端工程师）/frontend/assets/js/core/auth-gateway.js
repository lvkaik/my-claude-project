/* ==========================================================================
   认证网关
   --------------------------------------------------------------------------
   决定这次用「本机应用锁」还是「服务端账号」，并给三页提供统一接口。

   ── 模式判定（全部同步，不发网络请求）──────────────────────────────
     1. localStorage['jz.api.base'] 有值 → 服务端模式，API 指向那个地址
     2. Cookie 'jz_backend=1' 存在        → 服务端模式，API 同源
        （这个 Cookie 由后端在返回页面时种下，见 backend/src/app.js）
     3. 否则                                → 本地模式，沿用 core/auth.js

   为什么不用「先请求一下再判断」：那会让每次打开页面都多一次网络往返，
   守卫就没法在 <head> 里同步决定跳不跳转，账本内容会先闪一下——
   core/auth.js 里 requireUnlock 的注释讲的就是这件事。

   ── 会话状态 ──────────────────────────────────────────────────────
     'jz_auth_state=1' 这个可读 Cookie 表示「有会话」。它**不是凭证**
     （凭证是 HttpOnly 的 jz_session，JS 读不到），只是存在性提示：
     让守卫不用等网络请求就能判断要不要跳登录页。

   ── 与 core/auth.js 的关系 ────────────────────────────────────────
     core/auth.js 原样保留，本机应用锁照旧能用（后端没开、或前端用
     独立的静态服务器跑）。网关只是在它前面加一层分流。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var SERVER = 'server';
  var LOCAL = 'local';

  /** 后端种下的「这里有后端」标记 Cookie */
  var BACKEND_MARKER = 'jz_backend';
  /** 后端种下的「有会话」提示 Cookie */
  var STATE_COOKIE = 'jz_auth_state';
  /** localStorage 里手动指定 API 地址的键 */
  var API_BASE_KEY = 'jz.api.base';

  /** 服务端模式下缓存的当前用户，避免每页都去问一遍 */
  var currentUser = null;

  /* ------------------------------------------------------------ 基础工具 */

  function readCookie(name) {
    var parts = String(document.cookie || '').split(';');
    for (var i = 0; i < parts.length; i++) {
      var pair = parts[i].trim();
      var eq = pair.indexOf('=');
      if (eq > 0 && pair.slice(0, eq) === name) {
        return decodeURIComponent(pair.slice(eq + 1));
      }
    }
    return null;
  }

  function readLocal(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  /* ------------------------------------------------------------ 模式判定 */

  /**
   * @returns {'server'|'local'}
   */
  function mode() {
    if (readLocal(API_BASE_KEY)) return SERVER;
    if (readCookie(BACKEND_MARKER) === '1') return SERVER;
    return LOCAL;
  }

  function isServer() {
    return mode() === SERVER;
  }

  /** 服务端模式下「有会话」的判断依据 */
  function hasSessionHint() {
    return readCookie(STATE_COOKIE) === '1';
  }

  /* ------------------------------------------------------------ 状态查询 */

  /**
   * 服务端模式下「本机有没有账号」没有意义——账号在服务端。
   * 一律返回 true，让三页正常显示表单而不是「这台设备还没有设置登录保护」。
   */
  function hasAccount() {
    if (isServer()) return true;
    return JZ.auth.hasAccount();
  }

  function isEnabled() {
    if (isServer()) return true;
    return JZ.auth.isEnabled();
  }

  function isUnlocked() {
    if (isServer()) return hasSessionHint();
    return JZ.auth.isUnlocked();
  }

  function username() {
    if (isServer()) return currentUser ? currentUser.username : '';
    return JZ.auth.username();
  }

  /* ------------------------------------------------------------ 写操作 */

  function register(input) {
    if (!isServer()) return JZ.auth.register(input);

    return JZ.authServer.register(input).then(function (result) {
      if (result.ok) currentUser = result.user;
      return result;
    });
  }

  function signIn(input) {
    if (!isServer()) return JZ.auth.signIn(input);

    return JZ.authServer.signIn(input).then(function (result) {
      if (result.ok) currentUser = result.user;
      return result;
    });
  }

  function signOut() {
    if (!isServer()) return JZ.auth.signOut();

    return JZ.authServer.signOut().then(function (result) {
      currentUser = null;
      return result;
    });
  }

  function resetPassword(input) {
    if (!isServer()) return JZ.auth.resetPassword(input);

    return JZ.authServer.resetPassword(input).then(function (result) {
      if (result.ok) currentUser = result.user;
      return result;
    });
  }

  function changePassword(input) {
    if (!isServer()) return JZ.auth.changePassword(input);

    // 本地实现用的是 input.current，服务端用的是 input.currentPassword，这里统一一下
    return JZ.authServer.changePassword({
      currentPassword: input.currentPassword || input.current || '',
      password: input.password,
      confirm: input.confirm
    }).then(function (result) {
      if (result.ok) currentUser = result.user;
      return result;
    });
  }

  /**
   * 校验当前密码。用于「关闭登录保护」「修改密码」这类敏感操作前的确认。
   * @returns {Promise<boolean>}
   */
  function verifyPassword(password) {
    if (!isServer()) return JZ.auth.verifyPassword(password);

    return JZ.authServer.verifyPassword(password).then(function (result) {
      return result.ok;
    });
  }

  /**
   * 开启 / 关闭登录保护。
   *
   * 服务端模式下**不支持关闭**：账号本身就要密码才能登录，
   * 再加一个「关闭保护」开关只会让守卫的同步判断变复杂（守卫在 <head> 里
   * 同步执行，拿不到 lock_enabled）。这里明确拒绝，而不是给一个半吊子的实现。
   */
  function enable() {
    if (!isServer()) return JZ.auth.enable();
    return Promise.resolve({ ok: false, error: '服务端账号默认就需要登录，无需单独开启' });
  }

  function disable() {
    if (!isServer()) return JZ.auth.disable();
    return Promise.resolve({ ok: false, error: '服务端账号不支持关闭登录保护' });
  }

  /**
   * 密码是不是用真正的密码学哈希保存的。
   * 服务端一律用 bcrypt，所以恒为 true。
   */
  function isSecure() {
    if (!isServer()) return JZ.auth.isSecure();
    return true;
  }

  /**
   * 服务端模式下问一次「我现在是不是登录着」，顺便把用户名缓存下来。
   * @returns {Promise<{ok: boolean, user?: object, error?: string}>}
   */
  function me() {
    if (!isServer()) {
      return Promise.resolve({
        ok: JZ.auth.isUnlocked(),
        user: JZ.auth.isUnlocked() ? { username: JZ.auth.username() } : null
      });
    }

    return JZ.authServer.me().then(function (result) {
      currentUser = result.ok ? result.user : null;
      return result;
    });
  }

  /* ------------------------------------------------------------ 页面守卫 */

  function hidePage() {
    document.documentElement.style.visibility = 'hidden';
  }

  function redirectToLogin(loginHref) {
    var back = window.location.pathname.split('/').pop() + window.location.search;
    window.location.replace((loginHref || 'login.html') + '?redirect=' + encodeURIComponent(back));
  }

  /**
   * 页面守卫。**必须放在 <head> 里同步执行**，否则会先闪一下正文再跳转。
   *
   * - 本地模式：直接沿用 core/auth.js.requireUnlock 的同步逻辑
   * - 服务端模式：
   *   · 没有会话提示 Cookie → 同步跳转登录页（不用等网络）
   *   · 有会话提示 → 先放行页面，同时后台核对；令牌过期或被撤销再跳
   *
   * @param {string} [loginHref] 登录页相对当前目录的地址
   * @returns {boolean} 是否放行本页
   */
  function guard(loginHref) {
    if (!isServer()) {
      return JZ.auth.requireUnlock(loginHref);
    }

    if (!hasSessionHint()) {
      hidePage();
      redirectToLogin(loginHref);
      return false;
    }

    // 有提示但可能是过期的：放行页面，后台核对。核对失败再跳转。
    JZ.authServer.me().then(function (result) {
      currentUser = result.ok ? result.user : null;
      if (!result.ok) {
        hidePage();
        redirectToLogin(loginHref);
      }
    });

    return true;
  }

  /* ------------------------------------------------------------ 校验规则 */

  function validateUsername(value) {
    return JZ.auth.validateUsername(value);
  }

  function validatePassword(value) {
    return JZ.auth.validatePassword(value);
  }

  function normalizeRecoveryCode(value) {
    return JZ.auth.normalizeRecoveryCode(value);
  }

  JZ.authGateway = {
    SERVER: SERVER,
    LOCAL: LOCAL,
    mode: mode,
    isServer: isServer,
    hasSessionHint: hasSessionHint,
    hasAccount: hasAccount,
    isEnabled: isEnabled,
    isUnlocked: isUnlocked,
    username: username,
    register: register,
    signIn: signIn,
    signOut: signOut,
    resetPassword: resetPassword,
    changePassword: changePassword,
    verifyPassword: verifyPassword,
    enable: enable,
    disable: disable,
    isSecure: isSecure,
    me: me,
    guard: guard,
    // 别名：让 <head> 里的调用习惯和 core/auth.js 保持一致
    requireUnlock: guard,
    validateUsername: validateUsername,
    validatePassword: validatePassword,
    normalizeRecoveryCode: normalizeRecoveryCode
  };
})(window.JZ = window.JZ || {});
