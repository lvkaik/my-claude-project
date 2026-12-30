/* ==========================================================================
   登录保护三页共用的表单辅助
   --------------------------------------------------------------------------
   只放三页都用得到的小工具：密码显隐切换、表单级错误、跳转目标校验。
   真正的认证逻辑在 core/auth.js。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;

  /** 绑定所有 [data-toggle-password] 按钮：切换对应输入框的 type 与图标 */
  function bindPasswordToggles(root) {
    (root || document).querySelectorAll('[data-toggle-password]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var input = document.getElementById(btn.getAttribute('data-toggle-password'));
        if (!input) return;

        var hidden = input.type === 'password';
        input.type = hidden ? 'text' : 'password';
        btn.setAttribute('aria-label', hidden ? '隐藏密码' : '显示密码');
        btn.innerHTML = dom.icon(hidden ? 'visibility' : 'visibility_off', { size: 20 });
      });
    });
  }

  /** 表单级错误提示；传 null 清除 */
  function setError(node, message) {
    if (!node) return;
    if (!message) {
      node.hidden = true;
      node.textContent = '';
      return;
    }
    node.hidden = false;
    node.innerHTML = dom.icon('error', { size: 18 }) + '<span>' + dom.escape(message) + '</span>';
  }

  /** 提交中禁用按钮，避免重复提交 */
  function setBusy(button, busy, busyLabel) {
    if (!button) return;
    if (busy) {
      button.dataset.idleLabel = button.textContent;
      button.textContent = busyLabel || '处理中…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.idleLabel || button.textContent;
      button.disabled = false;
    }
  }

  /**
   * 校验跳转目标：只接受同目录下的 xxx.html，避免开放重定向。
   * @param {string} target 来自 ?redirect=
   * @param {string} [fallback]
   */
  function safeRedirect(target, fallback) {
    var value = String(target || '');
    if (/^[a-z0-9_-]+\.html(\?[^\s]*)?$/i.test(value)) return value;
    return fallback || 'home.html';
  }

  /** 渲染恢复码面板（注册成功 / 重置成功后展示） */
  function recoveryPanelHtml(code) {
    return (
      '<div class="recovery">' +
        '<p class="recovery__title">' + dom.icon('key', { size: 18 }) + '恢复码</p>' +
        '<p class="recovery__code">' + dom.escape(code) + '</p>' +
        '<p class="recovery__hint">' +
          '这是找回密码的唯一途径。请截图或抄写保存——丢失后无法找回，只能清空登录保护。' +
        '</p>' +
      '</div>'
    );
  }

  JZ.authForm = {
    bindPasswordToggles: bindPasswordToggles,
    setError: setError,
    setBusy: setBusy,
    safeRedirect: safeRedirect,
    recoveryPanelHtml: recoveryPanelHtml
  };
})(window.JZ = window.JZ || {});
