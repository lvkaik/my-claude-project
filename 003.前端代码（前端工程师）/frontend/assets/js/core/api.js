/* ==========================================================================
   后端 API 客户端
   --------------------------------------------------------------------------
   薄薄一层 fetch 封装，做四件事：
   - 统一 JSON 编解码
   - 统一返回形态：永远 resolve，不 reject
       成功 → { ok: true,  status, data }
       失败 → { ok: false, status, data, error, code }
   - 统一超时（AbortController）
   - 带 credentials，保证 HttpOnly 的会话 Cookie 会被发出去

   同源部署（后端同时托管前端页面）时 base 是空串；
   想让 4173 端口的静态服务器也走后端，在 localStorage 里设 jz.api.base。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var DEFAULT_TIMEOUT = 10000;

  /** localStorage 里手动指定 API 地址的键 */
  var BASE_KEY = 'jz.api.base';

  function readBase() {
    try {
      return localStorage.getItem(BASE_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {object} [body]
   * @param {{timeout?: number, credentials?: string}} [options]
   * @returns {Promise<{ok: boolean, status: number, data: *, error?: string, code?: string}>}
   */
  function request(method, path, body, options) {
    options = options || {};

    var timeout = options.timeout || DEFAULT_TIMEOUT;
    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeout) : null;

    var init = {
      method: method,
      // 同源时默认就会带上 Cookie；跨源时需要显式指定
      credentials: options.credentials || 'same-origin',
      headers: { 'Accept': 'application/json' },
      signal: controller ? controller.signal : undefined
    };

    if (body !== undefined && body !== null) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    var url = readBase() + path;

    return fetch(url, init)
      .then(function (response) {
        return response.text().then(function (text) {
          var data = null;
          if (text) {
            try { data = JSON.parse(text); } catch (e) { data = text; }
          }

          if (response.ok) {
            return { ok: true, status: response.status, data: data };
          }

          return {
            ok: false,
            status: response.status,
            data: data,
            error: (data && data.error) || ('请求失败（HTTP ' + response.status + '）'),
            code: (data && data.code) || 'HTTP_ERROR'
          };
        });
      })
      .catch(function (err) {
        var aborted = err && err.name === 'AbortError';
        return {
          ok: false,
          status: 0,
          data: null,
          error: aborted ? '请求超时，请确认后端是否在运行' : '无法连接服务器',
          code: aborted ? 'TIMEOUT' : 'NETWORK_ERROR'
        };
      })
      .finally(function () {
        if (timer) clearTimeout(timer);
      });
  }

  JZ.api = {
    BASE_KEY: BASE_KEY,
    request: request,
    get: function (path, options) { return request('GET', path, undefined, options); },
    post: function (path, body, options) { return request('POST', path, body, options); }
  };
})(window.JZ = window.JZ || {});
