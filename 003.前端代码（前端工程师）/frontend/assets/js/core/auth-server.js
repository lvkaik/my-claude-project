/* ==========================================================================
   服务端认证
   --------------------------------------------------------------------------
   把后端 /api/auth/* 的返回统一成 core/auth.js 那套 { ok, error } 的形态，
   这样三页的逻辑在「本地应用锁」和「服务端账号」两种模式下可以共用一套写法。

   ⚠ 密码明文提交给后端，由后端做 bcrypt 哈希后入库。
     本地开发走 http://127.0.0.1:3000 是明文传输的——生产环境必须上 HTTPS，
     并且前端要从 file:// 或纯 http 部署切过来。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var api = JZ.api;

  function fail(res) {
    return { ok: false, error: res.error, code: res.code };
  }

  function register(input) {
    return api.post('/api/auth/register', {
      username: input.username,
      password: input.password,
      confirm: input.confirm,
      remember: input.remember === true
    }).then(function (res) {
      if (!res.ok) return fail(res);
      return {
        ok: true,
        user: res.data.user,
        // 恢复码只在这一次返回，之后服务端也拿不出来了
        recoveryCode: res.data.recoveryCode
      };
    });
  }

  function signIn(input) {
    return api.post('/api/auth/login', {
      username: input.username,
      password: input.password,
      remember: input.remember === true
    }).then(function (res) {
      if (!res.ok) return fail(res);
      return { ok: true, user: res.data.user };
    });
  }

  function signOut() {
    return api.post('/api/auth/logout', {}).then(function (res) {
      if (!res.ok) return fail(res);
      return { ok: true };
    });
  }

  /** 查当前登录用户。未登录返回 { ok: false, error: '未登录或会话已过期' } */
  function me() {
    return api.get('/api/auth/me').then(function (res) {
      if (!res.ok) return fail(res);
      return { ok: true, user: res.data.user };
    });
  }

  function resetPassword(input) {
    return api.post('/api/auth/reset-password', {
      username: input.username,
      recoveryCode: input.recoveryCode,
      password: input.password,
      confirm: input.confirm
    }).then(function (res) {
      if (!res.ok) return fail(res);
      return { ok: true, user: res.data.user, recoveryCode: res.data.recoveryCode };
    });
  }

  function changePassword(input) {
    return api.post('/api/auth/change-password', {
      currentPassword: input.currentPassword,
      password: input.password,
      confirm: input.confirm
    }).then(function (res) {
      if (!res.ok) return fail(res);
      return { ok: true, user: res.data.user, recoveryCode: res.data.recoveryCode };
    });
  }

  /** 校验当前密码（敏感操作前的确认） */
  function verifyPassword(currentPassword) {
    return api.post('/api/auth/verify-password', { currentPassword: currentPassword })
      .then(function (res) {
        if (!res.ok) return fail(res);
        return { ok: true };
      });
  }

  JZ.authServer = {
    register: register,
    signIn: signIn,
    signOut: signOut,
    me: me,
    resetPassword: resetPassword,
    changePassword: changePassword,
    verifyPassword: verifyPassword
  };
})(window.JZ = window.JZ || {});
