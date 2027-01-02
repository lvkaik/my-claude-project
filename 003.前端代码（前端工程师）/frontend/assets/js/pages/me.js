/* ==========================================================================
   我的与设置
   --------------------------------------------------------------------------
   PRD §6.6 数据备份与恢复 + §6.7 设置。

   本页已实现（真实可用）：
   FR-06.1  导出 JSON 备份（含全部账单/分类/支付方式/预算/设置 + 数据版本号）
   FR-06.2  导出 CSV（UTF-8 BOM，金额以元为单位保留 2 位小数，Excel 可直接求和）
   FR-06.3  CSV 支持按时间范围导出（全部 / 本月）
   FR-06.4  文件名含时间戳，避免覆盖
   FR-06.5  导出成功后更新并显示「上次备份时间」
   FR-06.7  导出完成后明确提示成功（含文件名）
   FR-06.18 常驻显示上次备份时间与数据量
   FR-07.1  货币符号切换后全站金额同步更新
   FR-07.2  主题：浅色 / 深色 / 跟随系统

   本页标注为「后续版本」（原型阶段不新增页面，因此不做死链）：
   P9 分类管理、P10 支付方式管理、P11 导入恢复、P12 使用统计、P13 首次引导、
   关于、清空全部数据
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;
  var money = JZ.money;
  var date = JZ.date;
  var stats = JZ.stats;
  var store = JZ.store;
  var download = JZ.download;

  var TODAY = JZ.mock.today;

  var CURRENCIES = [
    { symbol: '¥', name: '人民币 / 日元' },
    { symbol: '$', name: '美元' },
    { symbol: '€', name: '欧元' },
    { symbol: '£', name: '英镑' },
    { symbol: 'HK$', name: '港币' },
    { symbol: 'NT$', name: '新台币' }
  ];

  var THEME_OPTIONS = [
    { id: 'system', label: '跟随系统' },
    { id: 'light', label: '浅色' },
    { id: 'dark', label: '深色' }
  ];

  var els = {};

  function symbol() {
    return store.state.settings.currencySymbol;
  }

  /* ------------------------------------------------------------ 备份卡片 */

  function storageSizeText() {
    var bytes = new Blob([JSON.stringify(store.exportBackup())]).size;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return '约 ' + Math.round(bytes / 1024) + ' KB';
    return '约 ' + (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function renderBackup() {
    var settings = store.state.settings;
    dom.render(
      els.backup,
      '<div class="card">' +
        '<div class="backup__head">' +
          '<div class="backup__intro">' +
            '<span class="backup__icon">' + dom.icon('cloud_upload', { size: 24 }) + '</span>' +
            '<div>' +
              '<h2 class="backup__title">数据备份与恢复</h2>' +
              '<p class="backup__desc">' +
                '所有账单均存储于当前设备浏览器本地，建议定期导出备份以防数据丢失' +
              '</p>' +
            '</div>' +
          '</div>' +
          '<div class="backup__meta">' +
            '<div class="backup__meta-item">' +
              '<span class="backup__meta-label">上次备份时间</span>' +
              '<span class="backup__meta-value">' + dom.escape(download.dateTime(settings.lastBackupAt)) + '</span>' +
            '</div>' +
            '<div class="backup__meta-item">' +
              '<span class="backup__meta-label">当前本地账本</span>' +
              '<span class="backup__meta-value">' +
                store.state.transactions.length + ' 笔 · ' + storageSizeText() +
              '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="backup__actions">' +
          '<button class="btn btn--primary" type="button" data-export-json>' +
            dom.icon('download', { size: 18 }) + '<span>导出 JSON 备份</span>' +
          '</button>' +
          '<button class="btn btn--tonal" type="button" data-export-csv>' +
            dom.icon('table_view', { size: 18 }) + '<span>导出 CSV 账单</span>' +
          '</button>' +
          '<button class="btn btn--secondary" type="button" data-restore disabled aria-disabled="true">' +
            dom.icon('upload', { size: 18 }) + '<span>从备份恢复</span>' +
          '</button>' +
        '</div>' +

        '<div class="notice notice--info">' +
          dom.icon('shield', { size: 20, className: 'notice__icon' }) +
          '<div class="notice__body">' +
            '简账不会将你的任何财务数据上传至云端服务器。清理浏览器缓存或更换设备前，请务必先导出 JSON 备份。' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 导出 */

  function exportJson() {
    var filename = '简账备份_' + download.timestamp() + '.json';
    download.save(filename, JSON.stringify(store.exportBackup(), null, 2),
      'application/json;charset=utf-8');

    // FR-06.5：导出成功后更新「上次备份时间」
    store.state.settings.lastBackupAt = Date.now();
    render();

    JZ.toast.show({ message: '已导出 ' + filename, duration: 4000 });
  }

  /** PRD FR-06.2：表头固定，金额以「元」为单位保留 2 位小数 */
  function buildCsv(list) {
    var header = ['日期', '类型', '分类', '金额', '支付方式', '备注'];
    var rows = list
      .slice()
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : b.createdAt - a.createdAt; })
      .map(function (tx) {
        var category = JZ.mock.categoryMap[tx.categoryId];
        var payment = tx.paymentMethodId ? JZ.mock.paymentMethodMap[tx.paymentMethodId] : null;
        return [
          tx.date,
          tx.type === 'expense' ? '支出' : '收入',
          category ? category.name : '',
          money.format(tx.amount, { symbol: '', sign: 'never' }),
          payment ? payment.name : '',
          tx.note || ''
        ].map(download.csvCell).join(',');
      });

    // UTF-8 BOM：保证 Excel 打开中文不乱码
    return '﻿' + [header.join(',')].concat(rows).join('\r\n');
  }

  function openCsvRangePicker() {
    var period = date.periodOf(TODAY);

    JZ.overlay.open({
      size: 'sm',
      title: '导出 CSV 账单',
      subtitle: '选择导出范围',
      labelId: 'csv-range-title',
      body:
        '<div class="filter-panel__chips">' +
          '<button type="button" class="chip chip--button is-active" data-csv-range="all">全部账单</button>' +
          '<button type="button" class="chip chip--button" data-csv-range="month">仅本月（' +
            dom.escape(date.periodLabel(period)) + '）</button>' +
        '</div>',
      footer:
        '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>取消</button>' +
        '<button class="btn btn--primary" style="flex:1" type="button" data-csv-confirm>导出</button>',
      onMount: function (panel, close) {
        var range = 'all';
        panel.addEventListener('click', function (event) {
          var chip = event.target.closest('[data-csv-range]');
          if (chip) {
            range = chip.getAttribute('data-csv-range');
            Array.prototype.forEach.call(panel.querySelectorAll('[data-csv-range]'), function (node) {
              node.classList.toggle('is-active', node === chip);
            });
            return;
          }
          if (event.target.closest('[data-csv-confirm]')) {
            var list = range === 'month'
              ? stats.inPeriod(store.state.transactions, period)
              : store.state.transactions;

            var filename = range === 'month'
              ? '简账账单_' + period.replace('-', '') + '_' + download.timestamp() + '.csv'
              : '简账账单_全部_' + download.timestamp() + '.csv';

            download.save(filename, buildCsv(list), 'text/csv;charset=utf-8');
            close('exported');
            JZ.toast.show({ message: '已导出 ' + filename, duration: 4000 });
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------ 账本管理 */

  function disabledRow(icon, tint, title, desc) {
    return (
      '<div class="setting-row setting-row--disabled" aria-disabled="true" style="--tint:' + tint + '">' +
        '<span class="setting-row__icon">' + dom.icon(icon, { size: 20 }) + '</span>' +
        '<span class="setting-row__body">' +
          '<span class="setting-row__title">' + dom.escape(title) + '</span>' +
          '<span class="setting-row__desc">' + dom.escape(desc) + '</span>' +
        '</span>' +
        '<span class="badge">后续版本</span>' +
      '</div>'
    );
  }

  function renderLedger() {
    var expenseCount = JZ.mock.categories.filter(function (c) { return c.type === 'expense'; }).length;
    var incomeCount = JZ.mock.categories.filter(function (c) { return c.type === 'income'; }).length;

    dom.render(
      els.ledger,
      '<h2 class="me-group__title">' + dom.icon('menu_book', { size: 20 }) + '账本管理</h2>' +
      '<div class="me-group__list">' +
        disabledRow('category', 'rgb(var(--cat-food))', '分类管理',
          expenseCount + ' 个支出 / ' + incomeCount + ' 个收入') +
        disabledRow('credit_card', 'rgb(var(--color-budget-normal))', '支付方式管理',
          JZ.mock.paymentMethods.map(function (p) { return p.name; }).join('、')) +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 偏好设置 */

  function renderPreference() {
    var current = symbol();
    var currency = CURRENCIES.filter(function (c) { return c.symbol === current; })[0];
    var theme = JZ.theme.preference();

    dom.render(
      els.preference,
      '<h2 class="me-group__title">' + dom.icon('tune', { size: 20 }) + '偏好设置</h2>' +
      '<div class="me-group__list">' +
        '<button class="setting-row" type="button" data-open-currency style="--tint:rgb(var(--color-secondary))">' +
          '<span class="setting-row__icon">' + dom.icon('attach_money', { size: 20 }) + '</span>' +
          '<span class="setting-row__body">' +
            '<span class="setting-row__title">货币符号</span>' +
            '<span class="setting-row__desc">' +
              dom.escape(current + (currency ? ' · ' + currency.name : '')) +
            '</span>' +
          '</span>' +
          '<span class="setting-row__trail">' + dom.icon('chevron_right', { size: 20 }) + '</span>' +
        '</button>' +

        '<div class="setting-row" style="--tint:rgb(var(--color-secondary))">' +
          '<span class="setting-row__icon">' + dom.icon('palette', { size: 20 }) + '</span>' +
          '<span class="setting-row__body">' +
            '<span class="setting-row__title">主题外观</span>' +
            '<span class="setting-row__desc">跟随系统 / 浅色 / 深色</span>' +
          '</span>' +
          '<span class="segmented" role="group" aria-label="主题外观" data-theme-switch>' +
            THEME_OPTIONS.map(function (o) {
              var isActive = o.id === theme;
              return '<button type="button" class="segmented__item' + (isActive ? ' is-active' : '') + '"' +
                ' data-theme-option="' + o.id + '" aria-pressed="' + (isActive ? 'true' : 'false') + '">' +
                dom.escape(o.label) + '</button>';
            }).join('') +
          '</span>' +
        '</div>' +
      '</div>'
    );
  }

  function openCurrencyPicker() {
    JZ.overlay.open({
      size: 'sm',
      title: '货币符号',
      subtitle: '切换后全站金额显示同步更新，不影响已记录金额数值',
      labelId: 'currency-title',
      body:
        '<div class="me-group__list">' +
          CURRENCIES.map(function (c) {
            var isActive = c.symbol === symbol();
            return (
              '<button type="button" class="currency-option' + (isActive ? ' is-active' : '') + '"' +
              ' data-currency="' + dom.escape(c.symbol) + '">' +
                '<span class="currency-option__symbol">' + dom.escape(c.symbol) + '</span>' +
                '<span class="currency-option__name">' + dom.escape(c.name) + '</span>' +
                (isActive ? dom.icon('check', { size: 20 }) : '') +
              '</button>'
            );
          }).join('') +
        '</div>',
      onMount: function (panel, close) {
        panel.addEventListener('click', function (event) {
          var option = event.target.closest('[data-currency]');
          if (!option) return;
          // FR-07.1：只改显示符号，不改已记录金额数值；跨页面跳转后依然生效
          store.setCurrency(option.getAttribute('data-currency'));
          close('changed');
          render();
        });
      }
    });
  }

  /* ------------------------------------------------------------ 数据与隐私 */

  function renderPrivacy() {
    var tx = store.state.transactions;

    dom.render(
      els.privacy,
      '<h2 class="me-group__title">' + dom.icon('shield', { size: 20 }) + '数据与隐私</h2>' +
      '<div class="me-group__list me-group__list--grid">' +
        disabledRow('insights', 'rgb(var(--color-primary))', '使用统计',
          '累计 ' + stats.activeDays(tx) + ' 天 · 连续记账 ' + stats.streak(tx, TODAY) + ' 天') +
        disabledRow('flag', 'rgb(var(--color-primary))', '首次使用引导',
          '查看隐私说明、预算设置与备份提醒') +
        disabledRow('info', 'rgb(var(--color-secondary))', '关于简账',
          '纯本地存储，零服务器上传声明') +
        '<div class="setting-row setting-row--danger setting-row--disabled" aria-disabled="true">' +
          '<span class="setting-row__icon">' + dom.icon('delete_forever', { size: 20 }) + '</span>' +
          '<span class="setting-row__body">' +
            '<span class="setting-row__title">清空全部数据</span>' +
            '<span class="setting-row__desc">危险操作，不可恢复</span>' +
          '</span>' +
          '<span class="badge badge--over">后续版本</span>' +
        '</div>' +
      '</div>'
    );
  }


  /* ------------------------------------------------------------ 登录保护 */
  /* 本地应用锁：默认关闭，用户主动开启。不做账号体系，也不做数据加密。 */

  /** 弹出密码校验框；通过返回 true，取消返回 false */
  function passwordPrompt(opts) {
    return new Promise(function (resolve) {
      var settled = false;
      function settle(value) {
        if (settled) return;
        settled = true;
        resolve(value);
      }

      JZ.overlay.open({
        size: 'sm',
        title: opts.title,
        subtitle: opts.subtitle,
        labelId: 'lock-prompt-title',
        body:
          '<div>' +
            '<label class="auth__label" for="lock-prompt-password">' + dom.escape(opts.label) + '</label>' +
            '<div class="auth__password">' +
              '<div class="field">' +
                '<input id="lock-prompt-password" type="password" autocomplete="current-password"' +
                  ' placeholder="请输入密码" data-prompt-password data-autofocus>' +
              '</div>' +
              '<button class="auth__toggle" type="button" data-toggle-password="lock-prompt-password" aria-label="显示密码">' +
                dom.icon('visibility_off', { size: 20 }) +
              '</button>' +
            '</div>' +
          '</div>' +
          '<p class="auth__error" data-prompt-error hidden></p>',
        footer:
          '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>取消</button>' +
          '<button class="btn ' + (opts.danger ? 'btn--danger' : 'btn--primary') + '" style="flex:1"' +
            ' type="button" data-prompt-ok>' + dom.escape(opts.confirmLabel) + '</button>',
        onMount: function (panel, close) {
          JZ.authForm.bindPasswordToggles(panel);
          var input = panel.querySelector('[data-prompt-password]');
          var error = panel.querySelector('[data-prompt-error]');
          var ok = panel.querySelector('[data-prompt-ok]');

          function submit() {
            JZ.authForm.setError(error, null);
            ok.disabled = true;
            JZ.authGateway.verifyPassword(input.value).then(function (passed) {
              ok.disabled = false;
              if (!passed) {
                JZ.authForm.setError(error, '密码不正确');
                input.select();
                return;
              }
              close('ok');
              settle(true);
            });
          }

          ok.addEventListener('click', submit);
          input.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            submit();
          });
        },
        onClose: function (reason) {
          if (reason !== 'ok') settle(false);
        }
      });
    });
  }

  /** 展示一次性的恢复码，要求用户确认已保存 */
  function showRecoveryCode(code, title) {
    JZ.overlay.open({
      size: 'sm',
      title: title,
      labelId: 'recovery-dialog-title',
      body:
        JZ.authForm.recoveryPanelHtml(code) +
        '<label class="auth__checkbox">' +
          '<input type="checkbox" data-recovery-saved>' +
          '<span>我已保存恢复码</span>' +
        '</label>',
      footer:
        '<button class="btn btn--primary btn--block" type="button" data-recovery-done disabled>我知道了</button>',
      dismissible: false,
      onMount: function (panel, close) {
        var saved = panel.querySelector('[data-recovery-saved]');
        var done = panel.querySelector('[data-recovery-done]');
        saved.addEventListener('change', function () { done.disabled = !saved.checked; });
        done.addEventListener('click', function () { if (saved.checked) close('done'); });
      }
    });
  }

  function openChangePassword() {
    JZ.overlay.open({
      size: 'sm',
      title: '修改密码',
      subtitle: '修改后恢复码会重新生成',
      labelId: 'change-password-title',
      body:
        '<div>' +
          '<label class="auth__label" for="cp-current">当前密码</label>' +
          '<div class="auth__password">' +
            '<div class="field">' +
              '<input id="cp-current" type="password" autocomplete="current-password" data-cp-current data-autofocus>' +
            '</div>' +
            '<button class="auth__toggle" type="button" data-toggle-password="cp-current" aria-label="显示密码">' +
              dom.icon('visibility_off', { size: 20 }) +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<label class="auth__label" for="cp-next">新密码</label>' +
          '<div class="auth__password">' +
            '<div class="field">' +
              '<input id="cp-next" type="password" autocomplete="new-password" placeholder="至少 8 位" data-cp-next>' +
            '</div>' +
            '<button class="auth__toggle" type="button" data-toggle-password="cp-next" aria-label="显示密码">' +
              dom.icon('visibility_off', { size: 20 }) +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div>' +
          '<label class="auth__label" for="cp-confirm">确认新密码</label>' +
          '<div class="auth__password">' +
            '<div class="field">' +
              '<input id="cp-confirm" type="password" autocomplete="new-password" data-cp-confirm>' +
            '</div>' +
            '<button class="auth__toggle" type="button" data-toggle-password="cp-confirm" aria-label="显示密码">' +
              dom.icon('visibility_off', { size: 20 }) +
            '</button>' +
          '</div>' +
        '</div>' +
        '<p class="auth__error" data-cp-error hidden></p>',
      footer:
        '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>取消</button>' +
        '<button class="btn btn--primary" style="flex:1" type="button" data-cp-save>确认修改</button>',
      onMount: function (panel, close) {
        JZ.authForm.bindPasswordToggles(panel);
        var current = panel.querySelector('[data-cp-current]');
        var next = panel.querySelector('[data-cp-next]');
        var confirm = panel.querySelector('[data-cp-confirm]');
        var error = panel.querySelector('[data-cp-error]');
        var save = panel.querySelector('[data-cp-save]');

        save.addEventListener('click', function () {
          JZ.authForm.setError(error, null);

          var pwdError = JZ.authGateway.validatePassword(next.value);
          if (pwdError) {
            JZ.authForm.setError(error, pwdError);
            next.focus();
            return;
          }
          if (next.value !== confirm.value) {
            JZ.authForm.setError(error, '两次输入的密码不一致');
            confirm.focus();
            return;
          }

          save.disabled = true;
          JZ.authGateway.changePassword({
            currentPassword: current.value,
            password: next.value,
            confirm: confirm.value
          }).then(function (result) {
            save.disabled = false;
            if (!result.ok) {
              JZ.authForm.setError(error, result.error);
              return;
            }
            close('changed');
            render();
            showRecoveryCode(result.recoveryCode, '新的恢复码');
          });
        });
      }
    });
  }

  function renderLock() {
    var auth = JZ.authGateway;
    // 服务端模式：账号本来就必须密码登录，没有「开启/关闭保护」这回事
    var serverMode = auth.isServer();

    var head =
      '<div class="lock__head">' +
        '<span class="setting-row__icon" style="--tint:rgb(var(--color-primary))">' +
          dom.icon(auth.isEnabled() ? 'lock' : 'lock_open', { size: 22 }) +
        '</span>' +
        '<div class="lock__intro">' +
          '<h2 class="card__heading">登录保护</h2>' +
          '<p class="stat__hint">' +
            (serverMode
              ? '你的账号需要密码才能登录，密码经加密后存在服务端，浏览器里不留明文。'
              : '给这台设备上的账本加一道密码锁。默认关闭，开启后每次打开需要输入密码。') +
          '</p>' +
        '</div>' +
        '<span class="badge ' + (auth.isEnabled() ? 'badge--normal' : '') + '">' +
          (auth.hasAccount() ? (auth.isEnabled() ? '已开启' : '已关闭') : '未设置') +
        '</span>' +
      '</div>';

    var body;
    if (!auth.hasAccount()) {
      body =
        '<div class="lock__actions">' +
          '<a class="btn btn--primary" href="register.html">设置登录保护</a>' +
        '</div>';
    } else if (auth.isEnabled()) {
      body =
        '<div class="lock__meta">' +
          '<span class="stat__label">' + (serverMode ? '用户名' : '本机用户名') + '</span>' +
          '<span class="lock__username">' + dom.escape(auth.username()) + '</span>' +
        '</div>' +
        '<div class="lock__actions">' +
          '<button class="btn btn--tonal" type="button" data-lock-now>' +
            dom.icon('lock', { size: 18 }) + '<span>立即锁定</span>' +
          '</button>' +
          '<button class="btn btn--secondary" type="button" data-lock-change>修改密码</button>' +
          (serverMode ? '' :
            '<button class="btn btn--ghost" type="button" data-lock-disable>关闭登录保护</button>') +
        '</div>';
    } else {
      body =
        '<div class="lock__meta">' +
          '<span class="stat__label">本机用户名</span>' +
          '<span class="lock__username">' + dom.escape(auth.username()) + '</span>' +
        '</div>' +
        '<div class="lock__actions">' +
          '<button class="btn btn--primary" type="button" data-lock-enable>开启登录保护</button>' +
          '<button class="btn btn--secondary" type="button" data-lock-change>修改密码</button>' +
        '</div>';
    }

    dom.render(
      els.lock,
      '<div class="card">' + head + body +
        '<p class="lock__note">' +
          dom.icon('info', { size: 16 }) +
          '<span>' + (serverMode
            ? '密码用 bcrypt 加盐哈希后存在服务端，浏览器里不留明文。恢复码是忘记密码时唯一的找回途径。'
            : '这是访问锁，不是加密：密码只挡住直接拿到这台设备的人，账本数据仍以明文存在浏览器里。' +
              (auth.isSecure() ? '' : '当前环境不支持 Web Crypto，密码以弱哈希保存。')) +
          '</span>' +
        '</p>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 主渲染 */

  function render() {
    renderLock();
    renderBackup();
    renderLedger();
    renderPreference();
    renderPrivacy();
  }

  /* ------------------------------------------------------------ 事件 */

  function bind() {
    els.backup = document.querySelector('[data-backup-card]');
    els.ledger = document.querySelector('[data-ledger-card]');
    els.preference = document.querySelector('[data-preference-card]');
    els.privacy = document.querySelector('[data-privacy-card]');
    els.lock = document.querySelector('[data-lock-card]');

    document.addEventListener('click', function (event) {
      if (event.target.closest('[data-export-json]')) {
        exportJson();
        return;
      }
      if (event.target.closest('[data-export-csv]')) {
        openCsvRangePicker();
        return;
      }
      if (event.target.closest('[data-open-currency]')) {
        openCurrencyPicker();
        return;
      }

      var themeOption = event.target.closest('[data-theme-option]');
      if (themeOption) {
        JZ.theme.set(themeOption.getAttribute('data-theme-option'));
        render();
        return;
      }

      if (event.target.closest('[data-lock-now]')) {
        // 等服务端清掉会话 Cookie 再跳
        JZ.authGateway.signOut().then(function () {
          window.location.replace('login.html');
        });
        return;
      }

      if (event.target.closest('[data-lock-change]')) {
        openChangePassword();
        return;
      }

      if (event.target.closest('[data-lock-enable]')) {
        passwordPrompt({
          title: '开启登录保护',
          subtitle: '开启后每次打开应用都需要输入密码',
          label: '当前密码',
          confirmLabel: '开启'
        }).then(function (passed) {
          if (!passed) return;
          JZ.authGateway.enable();
          render();
          JZ.shell.init();
          JZ.toast.show({ message: '登录保护已开启', duration: 3000 });
        });
        return;
      }

      if (event.target.closest('[data-lock-disable]')) {
        passwordPrompt({
          title: '关闭登录保护',
          subtitle: '关闭后任何人拿到这台设备都能直接看到账本',
          label: '当前密码',
          confirmLabel: '关闭保护',
          danger: true
        }).then(function (passed) {
          if (!passed) return;
          JZ.authGateway.disable();
          render();
          JZ.shell.init();
          JZ.toast.show({ message: '登录保护已关闭', duration: 3000 });
        });
        return;
      }

      // 「从备份恢复」等未开放入口：给出明确说明，而不是静默无响应
      if (event.target.closest('[aria-disabled="true"]')) {
        JZ.toast.show({ message: '该功能在 MVP 原型中未包含', duration: 2600 });
      }
    });

    document.addEventListener('jz:data-changed', render);
  }

  /* ------------------------------------------------------------ 启动 */

  function init() {
    JZ.shell.init();
    bind();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
