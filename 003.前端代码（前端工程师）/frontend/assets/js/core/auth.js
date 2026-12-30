/* ==========================================================================
   登录保护（本地应用锁）
   --------------------------------------------------------------------------
   ⚠️ 这是**访问锁**，不是加密：
   - 密码只用来在打开应用时挡住别人，账本数据仍以明文存在浏览器里
   - 有 DevTools 的人可以直接读到数据，所以它挡不住技术手段
   - 真正的数据加密（Web Crypto + 密钥派生）本期不做，见 README「已知限制」

   因此这里不做「账号体系」：
   - 没有服务器，「账号」退化为**本机用户名**，只用于展示
   - 没有短信/邮件，「验证码」退化为**恢复码**：注册时生成，用户自己保存
   - 密码与恢复码只存**加盐哈希**，不存明文

   存储位置：
   - localStorage  jz.auth.*        账号与开关状态，跨会话保留
   - sessionStorage jz.auth.unlocked 本次打开是否已解锁，关掉标签页即失效
   ========================================================================== */
(function (JZ) {
  'use strict';

  var LS = {
    enabled: 'jz.auth.enabled',
    username: 'jz.auth.username',
    salt: 'jz.auth.salt',
    passwordHash: 'jz.auth.passwordHash',
    recoveryHash: 'jz.auth.recoveryHash',
    remember: 'jz.auth.remember'
  };
  var SS_UNLOCKED = 'jz.auth.unlocked';

  /** 「记住我」的有效期：30 天 */
  var REMEMBER_DAYS = 30;

  /* ------------------------------------------------------------ 存储读写 */

  function read(key, session) {
    try {
      return (session ? sessionStorage : localStorage).getItem(key);
    } catch (e) {
      return null;   // 隐私模式下存储可能不可用
    }
  }

  function write(key, value, session) {
    try {
      (session ? sessionStorage : localStorage).setItem(key, value);
    } catch (e) { /* 忽略写入失败 */ }
  }

  function remove(key, session) {
    try {
      (session ? sessionStorage : localStorage).removeItem(key);
    } catch (e) { /* 忽略 */ }
  }

  /* ------------------------------------------------------------ 哈希 */

  var HAS_WEBCRYPTO = !!(window.crypto && window.crypto.subtle && window.TextEncoder);

  function toHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    }
    return out;
  }

  /**
   * 非安全上下文（部分浏览器的 file://）下没有 crypto.subtle，
   * 降级为双路 FNV-1a。它不是密码学哈希，只保证「不存明文」。
   */
  function fallbackHash(text) {
    function fnv1a(str, seed) {
      var h = seed;
      for (var i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
      }
      return h;
    }
    var a = fnv1a(text, 2166136261);
    var b = fnv1a(text.split('').reverse().join(''), 16777619);
    return ('00000000' + a.toString(16)).slice(-8) + ('00000000' + b.toString(16)).slice(-8);
  }

  /** @returns {Promise<string>} */
  function hash(text, salt) {
    var input = salt + '|' + text;
    if (HAS_WEBCRYPTO) {
      return window.crypto.subtle
        .digest('SHA-256', new TextEncoder().encode(input))
        .then(toHex);
    }
    return Promise.resolve(fallbackHash(input));
  }

  function randomHex(byteLength) {
    var bytes = new Uint8Array(byteLength);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < byteLength; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return toHex(bytes.buffer);
  }

  /* ------------------------------------------------------------ 恢复码 */

  /* 去掉 0 / O / 1 / I / L 等易混字符，避免手抄出错 */
  var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function generateRecoveryCode() {
    var raw = '';
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    for (var j = 0; j < 16; j++) raw += CODE_ALPHABET[bytes[j] % CODE_ALPHABET.length];

    return raw.match(/.{4}/g).join('-');
  }

  /** 把用户输入的恢复码规范化：忽略大小写、空白与连字符 */
  function normalizeRecoveryCode(input) {
    return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /* ------------------------------------------------------------ 状态查询 */

  function hasAccount() {
    return Boolean(read(LS.passwordHash));
  }

  function isEnabled() {
    return read(LS.enabled) === '1';
  }

  function username() {
    return read(LS.username) || '';
  }

  /** 是否使用了真正的密码学哈希（否则是降级实现） */
  function isSecure() {
    return HAS_WEBCRYPTO;
  }

  function isUnlocked() {
    if (!isEnabled()) return true;
    if (read(SS_UNLOCKED, true) === '1') return true;

    var until = parseInt(read(LS.remember), 10);
    return Boolean(until && until > Date.now());
  }

  /* ------------------------------------------------------------ 校验规则 */

  var RULES = {
    usernameMax: 20,
    passwordMin: 8,
    passwordMax: 64
  };

  function validateUsername(value) {
    var v = String(value || '').trim();
    if (!v) return '请输入本机用户名';
    if (v.length > RULES.usernameMax) return '用户名最多 ' + RULES.usernameMax + ' 个字符';
    return null;
  }

  function validatePassword(value) {
    var v = String(value || '');
    if (v.length < RULES.passwordMin) return '密码至少 ' + RULES.passwordMin + ' 位';
    if (v.length > RULES.passwordMax) return '密码最多 ' + RULES.passwordMax + ' 位';
    return null;
  }

  /* ------------------------------------------------------------ 写操作 */

  /**
   * 首次设置登录保护。
   * @returns {Promise<{ok:boolean, error?:string, recoveryCode?:string}>}
   */
  function register(input) {
    if (hasAccount()) {
      return Promise.resolve({ ok: false, error: '已经设置过登录保护，请直接登录或先关闭' });
    }
    var nameError = validateUsername(input.username);
    if (nameError) return Promise.resolve({ ok: false, error: nameError });

    var pwdError = validatePassword(input.password);
    if (pwdError) return Promise.resolve({ ok: false, error: pwdError });

    if (input.password !== input.confirm) {
      return Promise.resolve({ ok: false, error: '两次输入的密码不一致' });
    }

    var salt = randomHex(16);
    var recoveryCode = generateRecoveryCode();

    return Promise.all([
      hash(input.password, salt),
      hash(normalizeRecoveryCode(recoveryCode), salt)
    ]).then(function (pair) {
      write(LS.username, String(input.username).trim());
      write(LS.salt, salt);
      write(LS.passwordHash, pair[0]);
      write(LS.recoveryHash, pair[1]);
      write(LS.enabled, '1');
      unlock(input.remember);
      return { ok: true, recoveryCode: recoveryCode };
    });
  }

  /**
   * @returns {Promise<{ok:boolean, error?:string}>}
   */
  function signIn(input) {
    if (!hasAccount()) return Promise.resolve({ ok: false, error: '还没有设置登录保护' });

    var name = String(input.username || '').trim();
    var salt = read(LS.salt) || '';

    return hash(String(input.password || ''), salt).then(function (candidate) {
      if (candidate !== read(LS.passwordHash)) {
        return { ok: false, error: '用户名或密码不正确' };
      }
      // 用户名只用于展示，不参与校验，避免「忘了用户名就进不去」
      unlock(input.remember);
      return { ok: true };
    });
  }

  function unlock(remember) {
    write(SS_UNLOCKED, '1', true);
    if (remember) {
      write(LS.remember, String(Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000));
    } else {
      remove(LS.remember);
    }
  }

  /** 锁定：清掉解锁状态，下次打开需要重新输入密码 */
  function signOut() {
    remove(SS_UNLOCKED, true);
    remove(LS.remember);
  }

  /**
   * 用恢复码重置密码。重置后恢复码会重新生成（旧码已暴露过）。
   * `skipRecoveryCheck` 供 changePassword 使用：已通过当前密码校验过，
   * 不必再要求恢复码。
   * @returns {Promise<{ok:boolean, error?:string, recoveryCode?:string}>}
   */
  function resetPassword(input) {
    if (!hasAccount()) return Promise.resolve({ ok: false, error: '还没有设置登录保护' });

    var pwdError = validatePassword(input.password);
    if (pwdError) return Promise.resolve({ ok: false, error: pwdError });

    if (input.password !== input.confirm) {
      return Promise.resolve({ ok: false, error: '两次输入的密码不一致' });
    }

    var skipCheck = input.skipRecoveryCheck === true;
    var salt = read(LS.salt) || '';

    var verified;
    if (skipCheck) {
      verified = Promise.resolve(true);
    } else {
      var code = normalizeRecoveryCode(input.recoveryCode);
      if (code.length !== 16) {
        return Promise.resolve({ ok: false, error: '恢复码应为 16 位，请检查是否抄全' });
      }
      verified = hash(code, salt).then(function (candidate) {
        return candidate === read(LS.recoveryHash);
      });
    }

    return verified.then(function (passed) {
      if (!passed) return { ok: false, error: '恢复码不正确' };

      var nextSalt = randomHex(16);
      var nextCode = generateRecoveryCode();
      return Promise.all([
        hash(input.password, nextSalt),
        hash(normalizeRecoveryCode(nextCode), nextSalt)
      ]).then(function (pair) {
        write(LS.salt, nextSalt);
        write(LS.passwordHash, pair[0]);
        write(LS.recoveryHash, pair[1]);
        unlock(false);
        return { ok: true, recoveryCode: nextCode };
      });
    });
  }

  /**
   * 修改密码（需要当前密码）。修改后恢复码重新生成。
   * @returns {Promise<{ok:boolean, error?:string, recoveryCode?:string}>}
   */
  function changePassword(input) {
    if (!hasAccount()) return Promise.resolve({ ok: false, error: '还没有设置登录保护' });

    return verifyPassword(input.current).then(function (passed) {
      if (!passed) return { ok: false, error: '当前密码不正确' };
      return resetPassword({
        password: input.password,
        confirm: input.confirm,
        skipRecoveryCheck: true
      });
    });
  }

  /** 验证当前密码，用于「关闭登录保护」这类敏感操作 */
  function verifyPassword(password) {
    if (!hasAccount()) return Promise.resolve(false);
    return hash(String(password || ''), read(LS.salt) || '')
      .then(function (candidate) { return candidate === read(LS.passwordHash); });
  }

  function enable() {
    write(LS.enabled, '1');
    unlock(false);
  }

  function disable() {
    write(LS.enabled, '0');
    remove(SS_UNLOCKED, true);
    remove(LS.remember);
  }

  /**
   * 页面守卫：登录保护已开启且当前未解锁时，跳到登录页。
   * 必须放在 <head> 里同步执行，否则会先闪一下正文再跳转。
   * @param {string} [loginHref] 登录页相对当前目录的地址
   */
  function requireUnlock(loginHref) {
    if (isEnabled() && !isUnlocked()) {
      // 先隐藏正文，避免跳转前闪一下账本内容
      document.documentElement.style.visibility = 'hidden';
      var back = window.location.pathname.split('/').pop() + window.location.search;
      window.location.replace((loginHref || 'login.html') + '?redirect=' + encodeURIComponent(back));
      return false;
    }
    return true;
  }

  JZ.auth = {
    RULES: RULES,
    hasAccount: hasAccount,
    isEnabled: isEnabled,
    isUnlocked: isUnlocked,
    isSecure: isSecure,
    username: username,
    register: register,
    signIn: signIn,
    signOut: signOut,
    resetPassword: resetPassword,
    changePassword: changePassword,
    verifyPassword: verifyPassword,
    enable: enable,
    disable: disable,
    requireUnlock: requireUnlock,
    generateRecoveryCode: generateRecoveryCode,
    normalizeRecoveryCode: normalizeRecoveryCode,
    validateUsername: validateUsername,
    validatePassword: validatePassword
  };
})(window.JZ = window.JZ || {});
