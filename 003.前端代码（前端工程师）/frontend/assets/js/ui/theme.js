/* ==========================================================================
   主题（Theme）
   --------------------------------------------------------------------------
   PRD FR-07.2：浅色 / 深色 / 跟随系统，默认跟随系统。
   深色模式完全由 tokens.css 的 [data-theme="dark"] 覆盖实现，
   因此这里只需要切换 <html data-theme>，组件、图表、SVG 全部自动跟随，
   页面里不出现任何 `dark:` 工具类。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var STORAGE_KEY = 'jz.theme';
  var media = window.matchMedia('(prefers-color-scheme: dark)');

  /** @returns {'light'|'dark'|'system'} */
  function preference() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch (e) { /* 隐私模式下 localStorage 可能不可用 */ }
    return JZ.mock && JZ.mock.settings ? JZ.mock.settings.theme : 'system';
  }

  /** 偏好 → 实际生效的明暗 */
  function resolve(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return media.matches ? 'dark' : 'light';
  }

  function apply(pref) {
    var resolved = resolve(pref);
    document.documentElement.setAttribute('data-theme', resolved);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'dark' ? '#0f141b' : '#f8f9ff');
    }
    return resolved;
  }

  function set(pref) {
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch (e) { /* 忽略写入失败 */ }
    if (JZ.mock && JZ.mock.settings) JZ.mock.settings.theme = pref;
    return apply(pref);
  }

  /** 在首帧之前调用，避免深色模式闪白 */
  function bootstrap() {
    apply(preference());
    var onChange = function () {
      if (preference() === 'system') apply('system');
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  JZ.theme = {
    preference: preference,
    resolve: resolve,
    apply: apply,
    set: set,
    bootstrap: bootstrap
  };
})(window.JZ = window.JZ || {});
