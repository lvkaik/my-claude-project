/* ==========================================================================
   Tailwind 配置（全站共享）
   --------------------------------------------------------------------------
   颜色全部映射到 assets/css/tokens.css 的变量，写作
   `rgb(var(--token) / <alpha-value>)`，因此：
   - 透明度修饰符（bg-primary/10、border-outline-variant/30）正常工作
   - 深色模式不需要任何 `dark:` 工具类，切 data-theme 即整体换肤

   字号只保留 DESIGN.md 的语义命名（text-headline-lg 等），
   字体族由 base.css 的 body 统一设置，工具类里不再重复写 font-*。
   ========================================================================== */
(function () {
  /** 令牌名 → Tailwind 颜色值。保持与 tokens.css 一一对应。 */
  var color = function (name) {
    return 'rgb(var(--color-' + name + ') / <alpha-value>)';
  };

  window.tailwind = window.tailwind || {};
  window.tailwind.config = {
    /* 主题切换由脚本写 <html data-theme>，不走系统媒体查询 */
    darkMode: ['selector', '[data-theme="dark"]'],

    theme: {
      extend: {
        colors: {
          surface: color('surface'),
          'surface-dim': color('surface-dim'),
          'surface-bright': color('surface-bright'),
          'surface-container-lowest': color('surface-container-lowest'),
          'surface-container-low': color('surface-container-low'),
          'surface-container': color('surface-container'),
          'surface-container-high': color('surface-container-high'),
          'surface-container-highest': color('surface-container-highest'),
          'surface-variant': color('surface-variant'),
          'surface-tint': color('surface-tint'),
          background: color('background'),
          'on-background': color('on-background'),

          'on-surface': color('on-surface'),
          'on-surface-variant': color('on-surface-variant'),
          outline: color('outline'),
          'outline-variant': color('outline-variant'),
          'inverse-surface': color('inverse-surface'),
          'inverse-on-surface': color('inverse-on-surface'),

          primary: color('primary'),
          'on-primary': color('on-primary'),
          'primary-container': color('primary-container'),
          'on-primary-container': color('on-primary-container'),
          'inverse-primary': color('inverse-primary'),
          'primary-fixed': color('primary-fixed'),
          'primary-fixed-dim': color('primary-fixed-dim'),
          'on-primary-fixed': color('on-primary-fixed'),
          'on-primary-fixed-variant': color('on-primary-fixed-variant'),

          secondary: color('secondary'),
          'on-secondary': color('on-secondary'),
          'secondary-container': color('secondary-container'),
          'on-secondary-container': color('on-secondary-container'),
          'secondary-fixed': color('secondary-fixed'),
          'secondary-fixed-dim': color('secondary-fixed-dim'),
          'on-secondary-fixed': color('on-secondary-fixed'),
          'on-secondary-fixed-variant': color('on-secondary-fixed-variant'),

          tertiary: color('tertiary'),
          'on-tertiary': color('on-tertiary'),
          'tertiary-container': color('tertiary-container'),
          'on-tertiary-container': color('on-tertiary-container'),
          'tertiary-fixed': color('tertiary-fixed'),
          'tertiary-fixed-dim': color('tertiary-fixed-dim'),
          'on-tertiary-fixed': color('on-tertiary-fixed'),
          'on-tertiary-fixed-variant': color('on-tertiary-fixed-variant'),

          error: color('error'),
          'on-error': color('on-error'),
          'error-container': color('error-container'),
          'on-error-container': color('on-error-container'),

          /* 语义状态色 */
          'budget-normal': color('budget-normal'),
          'budget-warning': color('budget-warning'),
          'budget-over': color('budget-over')
        },

        /* 与 tokens.css 的 --radius-* 保持同一份值 */
        borderRadius: {
          sm: 'var(--radius-sm)',
          DEFAULT: 'var(--radius)',
          md: 'var(--radius-md)',
          lg: 'var(--radius-lg)',
          xl: 'var(--radius-xl)',
          full: 'var(--radius-full)'
        },

        spacing: {
          'space-xs': 'var(--space-xs)',
          'space-sm': 'var(--space-sm)',
          'space-md': 'var(--space-md)',
          'space-lg': 'var(--space-lg)',
          'space-xl': 'var(--space-xl)',
          gutter: 'var(--gutter)',
          margin: 'var(--margin)'
        },

        /* DESIGN.md §Typography 的语义字号 */
        fontSize: {
          'display-lg': ['36px', { lineHeight: '44px', letterSpacing: '-0.02em', fontWeight: '700' }],
          'display-lg-mobile': ['28px', { lineHeight: '36px', letterSpacing: '-0.02em', fontWeight: '700' }],
          'headline-lg': ['24px', { lineHeight: '32px', letterSpacing: '-0.01em', fontWeight: '600' }],
          'headline-md': ['20px', { lineHeight: '28px', fontWeight: '600' }],
          'headline-sm': ['18px', { lineHeight: '26px', fontWeight: '600' }],
          'title-lg': ['16px', { lineHeight: '24px', fontWeight: '600' }],
          'title-md': ['15px', { lineHeight: '22px', fontWeight: '500' }],
          'body-lg': ['16px', { lineHeight: '24px', fontWeight: '400' }],
          'body-md': ['14px', { lineHeight: '20px', fontWeight: '400' }],
          'body-sm': ['13px', { lineHeight: '18px', fontWeight: '400' }],
          'label-lg': ['14px', { lineHeight: '20px', fontWeight: '500' }],
          'label-md': ['12px', { lineHeight: '16px', fontWeight: '500' }],
          'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.02em', fontWeight: '500' }]
        },

        boxShadow: {
          overlay: 'var(--shadow-overlay)',
          card: 'var(--shadow-card)'
        },

        transitionDuration: {
          fast: 'var(--duration-fast)',
          base: 'var(--duration-base)',
          slow: 'var(--duration-slow)'
        }
      }
    }
  };
})();
