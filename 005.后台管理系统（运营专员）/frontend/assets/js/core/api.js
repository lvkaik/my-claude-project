/* ==========================================================================
   后台 API 客户端
   --------------------------------------------------------------------------
   与 003 前端 core/api.js 同一套思路：
   - 统一返回形态：永远 resolve
       成功 → { ok: true, status, data }
       失败 → { ok: false, status, data, error, code }
   - 带 credentials 以携带 HttpOnly 会话 Cookie
   - 401 统一交给 session 跳转登录页
   ========================================================================== */
(function (JZA) {
  'use strict';

  var DEFAULT_TIMEOUT = 15000;

  function buildQuery(params) {
    return Object.keys(params || {})
      .filter(function (k) {
        var v = params[k];
        return v !== undefined && v !== null && v !== '';
      })
      .map(function (k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
      })
      .join('&');
  }

  function request(method, path, body, options) {
    options = options || {};
    var timeout = options.timeout || DEFAULT_TIMEOUT;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeout) : null;

    var init = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller ? controller.signal : undefined
    };

    if (body !== undefined && body !== null) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    return fetch(path, init)
      .then(function (response) {
        return response.text().then(function (text) {
          var data = null;
          if (text) {
            try { data = JSON.parse(text); } catch (e) { data = text; }
          }
          if (response.ok) return { ok: true, status: response.status, data: data };

          var result = {
            ok: false,
            status: response.status,
            data: data,
            error: (data && data.error) || ('请求失败（HTTP ' + response.status + '）'),
            code: (data && data.code) || 'HTTP_ERROR'
          };

          if (response.status === 401 && !options.noAuthRedirect) {
            if (JZA.session && JZA.session.handleUnauthorized) JZA.session.handleUnauthorized();
          }
          return result;
        });
      })
      .catch(function (err) {
        var aborted = err && err.name === 'AbortError';
        return {
          ok: false,
          status: 0,
          data: null,
          error: aborted ? '请求超时，请确认后台服务是否在运行' : '无法连接服务器',
          code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR'
        };
      })
      .finally(function () {
        if (timer) clearTimeout(timer);
      });
  }

  JZA.api = {
    buildQuery: buildQuery,
    request: request,
    get: function (path, params, options) {
      var qs = params ? buildQuery(params) : '';
      return request('GET', qs ? path + '?' + qs : path, undefined, options);
    },
    getRaw: function (path, options) { return request('GET', path, undefined, options); },
    post: function (path, body, options) { return request('POST', path, body, options); }
  };
})(window.JZA = window.JZA || {});
