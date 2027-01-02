/* ==========================================================================
   用户详情页（PRD A03.2）
   页签：账单明细 / 月度统计 / 预算 / 分类与支付方式 / 设置 / 备份记录 / 埋点事件
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var userId = '';
  var detail = null;
  var lookups = { categories: [], paymentMethods: [] };
  var activeTab = 'transactions';
  var loadedTabs = {};
  var els = {};

  var txState = {
    type: '', categoryId: '', paymentMethodId: '',
    dateFrom: '', dateTo: '', amountMinCents: '', amountMaxCents: '',
    sortBy: 'transDate', sortDir: 'desc',
    page: 1, pageSize: 20
  };
  var eventState = { page: 1, pageSize: 20 };

  function kv(label, valueHtml, mono) {
    return '<div><div class="kv__label">' + dom.escape(label) + '</div>' +
      '<div class="kv__value' + (mono ? ' kv__value--mono' : '') + '">' + valueHtml + '</div></div>';
  }

  function safeBack() {
    var back = JZA.routes.query().back || '';
    if (!/^[a-zA-Z0-9_-]+\.html(?:\?.*)?$/.test(back)) return 'users.html';
    if (back.indexOf('login.html') === 0) return 'users.html';
    return back;
  }

  function renderHeader() {
    var u = detail.user;
    var s = detail.summary;
    var idCell = '<span class="id-cell"><span class="mono" title="' + dom.escape(u.id) + '">' + dom.escape(u.id) + '</span>' +
      '<button class="copy-btn" type="button" data-action="copy" data-copy-text="' + dom.escape(u.id) + '" title="复制用户 ID" aria-label="复制用户 ID">' +
      dom.icon('content_copy', { size: 15 }) + '</button></span>';

    dom.render(els.header,
      '<div class="card detail-banner">' +
        '<div class="detail-banner__main">' +
          '<span class="detail-avatar">' + dom.escape((u.username || '?').slice(0, 1).toUpperCase()) + '</span>' +
          '<div>' +
            '<div class="detail-name">' + dom.escape(u.username) + '</div>' +
            '<div class="cell-sub" style="margin-top:4px">用户 ID：' + idCell + '</div>' +
          '</div>' +
          (u.lockEnabled ? '<span class="badge badge--primary">登录保护已开启</span>' : '<span class="chip">登录保护未开启</span>') +
          (s.txCount > 0 ? '<span class="badge badge--normal">有交易记录</span>' : '<span class="chip">暂无交易</span>') +
        '</div>' +
        '<div class="cell-sub" style="margin-top:0">注册于 ' + dom.escape(fmt.dateTime(u.createdAt)) + '</div>' +
      '</div>');

    dom.render(els.summary,
      ui.metricCard('累计支出', fmt.money(s.expenseCents), '支出 ' + fmt.int(s.expenseCount) + ' 笔', 'expense') +
      ui.metricCard('累计收入', fmt.money(s.incomeCents), '收入 ' + fmt.int(s.incomeCount) + ' 笔', 'income') +
      ui.metricCard('累计结余', fmt.money(s.balanceCents), '收入 − 支出', 'primary') +
      ui.metricCard('收支总笔数', fmt.int(s.txCount), '全部时间') +
      ui.metricCard('记账天数', fmt.int(s.activeDays), '有账单的不同日期') +
      ui.metricCard('记账月数', fmt.int(s.activeMonths), '有账单的不同月份') +
      ui.metricCard('最近记账日期', s.lastTxDate ? dom.escape(s.lastTxDate) : '—', s.firstTxDate ? '首次 ' + s.firstTxDate : '暂无记账') +
      ui.metricCard('最近记账创建时间', s.lastTxCreatedAt ? dom.escape(fmt.dateTime(s.lastTxCreatedAt)) : '—', 'created_at 最大值')
    );

    var basicHtml = '<div class="kv-grid">' +
      kv('用户 ID', dom.escape(u.id), true) +
      kv('用户名', dom.escape(u.username)) +
      kv('注册时间', dom.escape(fmt.dateTime(u.createdAt))) +
      kv('更新时间', dom.escape(fmt.dateTime(u.updatedAt))) +
      kv('最后登录时间', u.lastLoginAt ? dom.escape(fmt.dateTime(u.lastLoginAt)) : '从未登录') +
      kv('登录保护（应用锁）', u.lockEnabled ? '已开启' : '未开启') +
      kv('连续登录失败次数', fmt.int(u.failedAttempts)) +
      kv('记住我到期时间', u.rememberUntil ? dom.escape(fmt.dateTime(u.rememberUntil)) : '—') +
      kv('首次记账日期', s.firstTxDate || '—') +
      kv('最近记账日期', s.lastTxDate || '—') +
      '</div>';
    dom.render(els.basic, basicHtml);
  }

  function renderSettings() {
    var s = detail.settings;
    if (!s) {
      dom.render(els.settings, ui.emptyState('暂无用户设置记录', 'user_settings 表中没有该用户的设置行'));
      return;
    }
    var html = '<div class="kv-grid">' +
      kv('货币符号', dom.escape(s.currencySymbol || '—')) +
      kv('主题', dom.escape(s.theme || '—')) +
      kv('是否完成新手引导', s.onboarded ? '是' : '否') +
      kv('上次备份时间', s.lastBackupAt ? dom.escape(fmt.dateTime(s.lastBackupAt)) : '—') +
      kv('备份提醒关闭时间', s.backupRemindDismissedAt ? dom.escape(fmt.dateTime(s.backupRemindDismissedAt)) : '—') +
      kv('上次使用支出分类', dom.escape(s.lastUsedCategoryId || '—'), true) +
      kv('上次使用收入分类', dom.escape(s.lastUsedIncomeCategoryId || '—'), true) +
      kv('上次使用支付方式', dom.escape(s.lastUsedPaymentMethodId || '—'), true) +
      kv('预算提醒展示月份', dom.escape(s.budgetAlertShownPeriod || '—')) +
      kv('匿名统计开关', s.anonymousStatsEnabled ? '已开启' : '未开启') +
      kv('数据版本号', fmt.int(s.schemaVersion)) +
      kv('设置创建时间', dom.escape(fmt.dateTime(s.createdAt))) +
      kv('设置更新时间', dom.escape(fmt.dateTime(s.updatedAt))) +
      '</div>';
    dom.render(els.settings, html);
  }

  /* ====================================================================== 账单明细 */
  function txParams() {
    return {
      type: txState.type,
      categoryId: txState.categoryId,
      paymentMethodId: txState.paymentMethodId,
      dateFrom: txState.dateFrom,
      dateTo: txState.dateTo,
      amountMinCents: txState.amountMinCents,
      amountMaxCents: txState.amountMaxCents,
      sortBy: txState.sortBy,
      sortDir: txState.sortDir,
      page: txState.page,
      pageSize: txState.pageSize
    };
  }

  function renderTxCategoryOptions() {
    var form = els.txForm;
    var list = lookups.categories.filter(function (c) { return !txState.type || c.type === txState.type; })
      .map(function (c) {
        return { value: c.id, label: (c.type === 'expense' ? '[支出] ' : '[收入] ') + (c.icon ? c.icon + ' ' : '') + c.name + (c.archived ? '（已停用）' : '') };
      });
    form.elements.categoryId.innerHTML = ui.optionsHtml(list, txState.categoryId, '全部分类');
  }

  function fillTxLookups() {
    var form = els.txForm;
    var list = lookups.paymentMethods.map(function (p) {
      return { value: p.id, label: (p.icon ? p.icon + ' ' : '') + p.name + (p.archived ? '（已停用）' : '') };
    });
    form.elements.paymentMethodId.innerHTML = '<option value="">全部</option><option value="none">未指定</option>' + ui.optionsHtml(list, txState.paymentMethodId);
    renderTxCategoryOptions();
  }

  function txSummaryHtml(s) {
    return '<span>账单 <strong>' + fmt.int(s.txCount) + '</strong> 笔</span>' +
      '<span>支出合计 <strong class="expense">' + fmt.money(s.expenseCents) + '</strong></span>' +
      '<span>收入合计 <strong class="income">' + fmt.money(s.incomeCents) + '</strong></span>' +
      '<span>结余 <strong>' + fmt.money(s.balanceCents) + '</strong></span>';
  }

  function txRowHtml(tx) {
    var catColor = JZA.chart.colorOf({ categoryToken: tx.categoryToken, color: tx.categoryColor }, 0);
    var note = tx.note
      ? '<span class="cell-ellipsis muted" title="' + dom.escape(tx.note) + '">' + dom.escape(tx.note) + '</span>'
      : '<span class="muted">—</span>';
    return '<tr data-tx-id="' + dom.escape(tx.id) + '" style="cursor:pointer">' +
      '<td><span class="mono" title="' + dom.escape(tx.id) + '">' + dom.escape(fmt.shortId(tx.id)) + '</span></td>' +
      '<td><span class="type-tag type-tag--' + tx.type + '">' + dom.escape(fmt.typeLabel(tx.type)) + '</span></td>' +
      '<td class="num ' + (tx.type === 'expense' ? 'amount-expense' : 'amount-income') + '">' + fmt.money(tx.amountCents) + '</td>' +
      '<td><span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(catColor) + '"></span>' +
        (tx.categoryIcon ? '<span class="cat-emoji">' + dom.escape(tx.categoryIcon) + '</span>' : '') + dom.escape(tx.categoryName) + '</span></td>' +
      '<td class="nowrap">' + dom.escape(tx.transDate) + '</td>' +
      '<td class="nowrap">' + dom.escape(tx.paymentMethodName) + '</td>' +
      '<td>' + note + '</td>' +
      '<td class="nowrap muted">' + dom.escape(fmt.dateTime(tx.createdAt)) + '</td>' +
      '</tr>';
  }

  function openTxDetail(id) {
    JZA.api.get('/api/admin/transactions/' + encodeURIComponent(id)).then(function (result) {
      if (!result.ok) {
        ui.toast(result.error || '加载账单详情失败', 'error');
        return;
      }
      var tx = result.data;
      var color = JZA.chart.colorOf({ categoryToken: tx.categoryToken, color: tx.categoryColor }, 0);
      var html = '<div class="kv-grid">' +
        kv('交易 ID', dom.escape(tx.id), true) +
        kv('用户', dom.escape(tx.username) + '<span class="cell-sub mono">' + dom.escape(tx.userId) + '</span>') +
        kv('类型', fmt.typeLabel(tx.type)) +
        kv('金额', fmt.money(tx.amountCents) + '<span class="cell-sub">原始整数分：' + fmt.int(tx.amountCents) + '</span>') +
        kv('分类', '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
          (tx.categoryIcon ? '<span class="cat-emoji">' + dom.escape(tx.categoryIcon) + '</span>' : '') + dom.escape(tx.categoryName) + '</span>' +
          '<span class="cell-sub mono">分类 ID：' + dom.escape(tx.categoryId) + '</span>') +
        kv('记账日期', dom.escape(tx.transDate)) +
        kv('支付方式', dom.escape(tx.paymentMethodName)) +
        kv('创建时间', dom.escape(fmt.dateTime(tx.createdAt))) +
        kv('更新时间', dom.escape(fmt.dateTime(tx.updatedAt))) +
        '</div><div class="divider" style="margin:14px 0"></div>' +
        '<div class="kv__label">备注全文</div>' +
        '<div class="kv__value" style="margin-top:6px;white-space:pre-wrap">' + (tx.note ? dom.escape(tx.note) : '<span class="muted">无备注</span>') + '</div>';
      ui.openModal({ title: '账单详情', subtitle: fmt.typeLabel(tx.type) + ' · ' + fmt.money(tx.amountCents), bodyHtml: html });
    });
  }

  function loadTransactions() {
    ui.loading(els.txTable, '加载账单明细…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/transactions', txParams()).then(function (result) {
      if (!result.ok) {
        dom.render(els.txTable, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        els.txSummary.innerHTML = '';
        els.txPagination.innerHTML = '';
        return;
      }
      var data = result.data;
      els.txSummary.innerHTML = txSummaryHtml(data.summary);
      if (!data.items.length) {
        dom.render(els.txTable, ui.emptyState('该用户没有符合条件的账单', '可清空筛选条件或切换用户'));
      } else {
        dom.render(els.txTable,
          '<div class="table-wrap"><table class="data-table">' +
          '<thead><tr><th>交易 ID</th><th>类型</th><th class="num">金额</th><th>分类</th><th>记账日期</th><th>支付方式</th><th>备注</th><th>创建时间</th></tr></thead>' +
          '<tbody>' + data.items.map(txRowHtml).join('') + '</tbody></table></div>');
      }
      ui.pagination(els.txPagination, { page: data.page, pageSize: data.pageSize, total: data.total }, {
        onPage: function (page) { txState.page = page; loadTransactions(); },
        onSizeChange: function (size) { txState.pageSize = size; txState.page = 1; loadTransactions(); }
      });
    });
  }

  /* ====================================================================== 月度统计 */
  function loadMonthly() {
    ui.loading(els.monthly, '加载月度统计…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/monthly').then(function (result) {
      if (!result.ok) {
        dom.render(els.monthly, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        return;
      }
      var items = result.data.items;
      if (!items.length) {
        dom.render(els.monthly, ui.emptyState('暂无月度统计', '该用户还没有账单记录'));
        return;
      }
      dom.render(els.monthly,
        '<div class="table-wrap table-wrap--flat"><table class="data-table">' +
        '<thead><tr><th>月份</th><th class="num">支出</th><th class="num">收入</th><th class="num">结余</th><th class="num">支出笔数</th><th class="num">收入笔数</th><th class="num">总笔数</th><th class="num">日均支出</th></tr></thead><tbody>' +
        items.map(function (m) {
          return '<tr>' +
            '<td class="nowrap">' + dom.escape(m.period) + '</td>' +
            '<td class="num amount-expense">' + fmt.money(m.expenseCents) + '</td>' +
            '<td class="num amount-income">' + fmt.money(m.incomeCents) + '</td>' +
            '<td class="num">' + fmt.money(m.balanceCents) + '</td>' +
            '<td class="num">' + fmt.int(m.expenseCount) + '</td>' +
            '<td class="num">' + fmt.int(m.incomeCount) + '</td>' +
            '<td class="num">' + fmt.int(m.txnCount) + '</td>' +
            '<td class="num">' + fmt.money(m.dailyAverageCents) + '<span class="cell-sub">已过 ' + fmt.int(m.elapsedDays) + ' 天</span></td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>');
    });
  }

  /* ====================================================================== 预算 */
  function loadBudgets() {
    ui.loading(els.budgets, '加载预算数据…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/budgets').then(function (result) {
      if (!result.ok) {
        dom.render(els.budgets, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        return;
      }
      var items = result.data.items;
      if (!items.length) {
        dom.render(els.budgets, ui.emptyState('暂无预算记录', '该用户还没有设置过预算'));
        return;
      }
      dom.render(els.budgets,
        '<div class="table-wrap table-wrap--flat"><table class="data-table">' +
        '<thead><tr><th>月份</th><th>预算项</th><th class="num">预算金额</th><th class="num">已花费</th><th class="num">剩余</th><th>执行进度</th><th>状态</th></tr></thead><tbody>' +
        items.map(function (m) {
          var isTotal = !m.categoryId;
          var color = JZA.chart.colorOf({ categoryToken: m.categoryToken, color: m.categoryColor }, 0);
          var item = isTotal ? '<span class="badge badge--primary">月度总预算</span>'
            : '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
              (m.categoryIcon ? '<span class="cat-emoji">' + dom.escape(m.categoryIcon) + '</span>' : '') +
              dom.escape(m.categoryName || '未知分类') + '</span>';
          return '<tr>' +
            '<td class="nowrap">' + dom.escape(m.period) + '</td>' +
            '<td>' + item + '</td>' +
            '<td class="num">' + fmt.money(m.budgetCents) + '</td>' +
            '<td class="num">' + fmt.money(m.spentCents) + '</td>' +
            '<td class="num">' + fmt.money(m.remainingCents) + '</td>' +
            '<td><div class="progress-cell">' + ui.progressHtml(m.percent, m.budgetState, true) +
              '<span class="progress-cell__value">' + fmt.percent(m.percent) + '</span></div></td>' +
            '<td>' + ui.stateBadge(m.budgetState) + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>');
    });
  }

  /* ====================================================================== 分类与支付方式 */
  function loadCategories() {
    ui.loading(els.categories, '加载分类与支付方式…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/categories').then(function (result) {
      if (!result.ok) {
        dom.render(els.categories, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        return;
      }
      var cats = result.data.categories;
      var methods = result.data.paymentMethods;

      var catTable = !cats.length
        ? ui.emptyState('暂无分类', '')
        : '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
          '<thead><tr><th>分类</th><th>类型</th><th>来源</th><th>状态</th><th class="num">排序</th><th class="num">使用笔数</th><th class="num">使用金额</th></tr></thead><tbody>' +
          cats.map(function (c) {
            var color = JZA.chart.colorOf({ categoryToken: c.token, color: c.color }, 0);
            return '<tr>' +
              '<td><span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
                (c.icon ? '<span class="cat-emoji">' + dom.escape(c.icon) + '</span>' : '') + dom.escape(c.name) + '</span>' +
                '<span class="cell-sub mono">' + dom.escape(c.id) + '</span></td>' +
              '<td>' + dom.escape(c.type === 'expense' ? '支出' : '收入') + '</td>' +
              '<td>' + (c.isPreset ? '预设' : '自定义') + '</td>' +
              '<td>' + (c.archived ? '<span class="chip">已停用</span>' : '<span class="badge badge--normal">启用</span>') + '</td>' +
              '<td class="num">' + fmt.int(c.sortOrder) + '</td>' +
              '<td class="num">' + fmt.int(c.txCount) + '</td>' +
              '<td class="num">' + fmt.money(c.amountCents) + '</td>' +
              '</tr>';
          }).join('') + '</tbody></table></div>';

      var methodTable = !methods.length
        ? ui.emptyState('暂无支付方式', '')
        : '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
          '<thead><tr><th>支付方式</th><th>状态</th><th class="num">排序</th><th class="num">使用笔数</th><th class="num">使用金额</th></tr></thead><tbody>' +
          methods.map(function (m) {
            return '<tr>' +
              '<td>' + (m.icon ? '<span class="cat-emoji">' + dom.escape(m.icon) + '</span> ' : '') + dom.escape(m.name) +
                '<span class="cell-sub mono">' + dom.escape(m.id) + '</span></td>' +
              '<td>' + (m.archived ? '<span class="chip">已停用</span>' : '<span class="badge badge--normal">启用</span>') + '</td>' +
              '<td class="num">' + fmt.int(m.sortOrder) + '</td>' +
              '<td class="num">' + fmt.int(m.txCount) + '</td>' +
              '<td class="num">' + fmt.money(m.amountCents) + '</td>' +
              '</tr>';
          }).join('') + '</tbody></table></div>';

      dom.render(els.categories,
        '<div class="section-title">分类 <span class="section-title__hint">共 ' + fmt.int(cats.length) + ' 个</span></div>' + catTable +
        '<div class="section-title" style="margin-top:18px">支付方式 <span class="section-title__hint">共 ' + fmt.int(methods.length) + ' 个</span></div>' + methodTable);
    });
  }

  /* ====================================================================== 备份记录 */
  function loadBackups() {
    ui.loading(els.backups, '加载备份记录…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/backups').then(function (result) {
      if (!result.ok) {
        dom.render(els.backups, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        return;
      }
      var items = result.data.items;
      if (!items.length) {
        dom.render(els.backups, ui.emptyState('暂无备份记录', '该用户还没有导出过备份'));
        return;
      }
      dom.render(els.backups,
        '<div class="table-wrap table-wrap--flat"><table class="data-table">' +
        '<thead><tr><th>格式</th><th>文件名</th><th>导出时间范围</th><th class="num">账单笔数</th><th class="num">文件大小</th><th>导出时间</th></tr></thead><tbody>' +
        items.map(function (b) {
          var range = b.rangeStart || b.rangeEnd ? (b.rangeStart || '—') + ' 至 ' + (b.rangeEnd || '—') : '全量';
          return '<tr>' +
            '<td><span class="badge ' + (b.backupFormat === 'csv' ? 'badge--info' : 'badge--primary') + '">' + dom.escape(String(b.backupFormat || '').toUpperCase()) + '</span></td>' +
            '<td class="mono">' + dom.escape(b.fileName) + '</td>' +
            '<td class="nowrap">' + dom.escape(range) + '</td>' +
            '<td class="num">' + fmt.int(b.transactionCount) + '</td>' +
            '<td class="num">' + fmt.bytes(b.sizeBytes) + '</td>' +
            '<td class="nowrap">' + dom.escape(fmt.dateTime(b.createdAt)) + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>');
    });
  }

  /* ====================================================================== 埋点事件 */
  function loadEvents() {
    ui.loading(els.events, '加载埋点事件…');
    JZA.api.get('/api/admin/users/' + encodeURIComponent(userId) + '/events', eventState).then(function (result) {
      if (!result.ok) {
        dom.render(els.events, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        els.eventsDistribution.innerHTML = '';
        els.eventsPagination.innerHTML = '';
        return;
      }
      var data = result.data;
      if (!data.total) {
        dom.render(els.eventsDistribution, '');
        dom.render(els.events, ui.emptyState('暂无埋点事件', '该用户未开启匿名统计，或暂无事件上报'));
        els.eventsPagination.innerHTML = '';
        return;
      }
      dom.render(els.eventsDistribution,
        '<div class="section-title">事件分布 <span class="section-title__hint">共 ' + fmt.int(data.total) + ' 条</span></div>' +
        JZA.chart.barList(data.distribution.map(function (d, idx) {
          return {
            label: (EVENT_LABEL[d.eventName] ? EVENT_LABEL[d.eventName] + ' · ' : '') + d.eventName,
            value: d.count,
            color: JZA.chart.PALETTE[idx % JZA.chart.PALETTE.length]
          };
        }), { format: fmt.int }));

      var rows = data.items.map(function (ev) {
        var info = [];
        if (ev.platform) info.push(ev.platform);
        if (ev.appVersion) info.push('v' + ev.appVersion);
        return '<tr>' +
          '<td class="nowrap">' + dom.escape(fmt.dateTime(ev.eventTime)) + '</td>' +
          '<td>' + (ev.eventName === 'error' ? '<span class="badge badge--over">' + dom.escape(ev.eventName) + '</span>' : '<span class="chip">' + dom.escape(ev.eventName) + '</span>') + '</td>' +
          '<td class="nowrap">' + dom.escape(info.join(' · ') || '—') + '</td>' +
          '<td class="num">' + (ev.durationMs === null ? '—' : fmt.int(ev.durationMs) + ' ms') + '</td>' +
          '<td class="num">' + (ev.clickCount === null ? '—' : fmt.int(ev.clickCount)) + '</td>' +
          '<td>' + (ev.hasNote === null ? '—' : (ev.hasNote ? '有' : '无')) + '</td>' +
          '<td>' + (ev.isUndo === null ? '—' : (ev.isUndo ? '已撤销' : '未撤销')) + '</td>' +
          '<td>' + (ev.errorType ? dom.escape(ev.errorType + (ev.errorCode ? ' / ' + ev.errorCode : '')) : '—') + '</td>' +
          '</tr>';
      }).join('');
      dom.render(els.events,
        '<div class="table-wrap table-wrap--flat"><table class="data-table">' +
        '<thead><tr><th>时间</th><th>事件</th><th>平台/版本</th><th class="num">耗时</th><th class="num">点击次数</th><th>备注</th><th>撤销</th><th>错误</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>');
      ui.pagination(els.eventsPagination, { page: data.page, pageSize: data.pageSize, total: data.total }, {
        onPage: function (page) { eventState.page = page; loadEvents(); },
        onSizeChange: function (size) { eventState.pageSize = size; eventState.page = 1; loadEvents(); }
      });
    });
  }

  var EVENT_LABEL = {
    app_launch: '启动应用', record_open: '打开记账', record_saved: '保存账单',
    record_edited: '编辑账单', record_deleted: '删除账单', budget_set: '设置预算',
    report_viewed: '查看报表', backup_exported: '导出备份', error: '异常错误'
  };

  /* ====================================================================== 页签加载与初始化 */
  var TAB_LOADERS = {
    transactions: loadTransactions,
    monthly: loadMonthly,
    budgets: loadBudgets,
    categories: loadCategories,
    settings: renderSettings,
    backups: loadBackups,
    events: loadEvents
  };

  function openTab(tab) {
    activeTab = tab;
    els.tabs.querySelectorAll('[data-ud-tab]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-ud-tab') === tab);
    });
    document.querySelectorAll('[data-ud-panel]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-ud-panel') !== tab;
    });
    if (!loadedTabs[tab]) {
      loadedTabs[tab] = true;
      TAB_LOADERS[tab]();
    }
  }

  function showError(message) {
    dom.render(els.header, '');
    dom.render(els.error, '<div class="card">' + ui.emptyState('用户不存在', message || '无法找到该用户，可能链接有误') +
      '<div style="text-align:center"><a class="btn btn--primary" href="users.html">返回用户列表</a></div></div>');
    els.content.hidden = true;
  }

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      backLink: document.querySelector('[data-back-link]'),
      header: document.getElementById('ud-header'),
      error: document.getElementById('ud-error'),
      content: document.getElementById('ud-content'),
      summary: document.getElementById('ud-summary'),
      basic: document.getElementById('ud-basic'),
      tabs: document.querySelector('[data-ud-tabs]'),
      txForm: document.querySelector('[data-ud-tx-form]'),
      txSummary: document.getElementById('ud-tx-summary'),
      txTable: document.getElementById('ud-tx-table'),
      txPagination: document.getElementById('ud-tx-pagination'),
      monthly: document.getElementById('ud-monthly'),
      budgets: document.getElementById('ud-budgets'),
      categories: document.getElementById('ud-categories'),
      settings: document.getElementById('ud-settings'),
      backups: document.getElementById('ud-backups'),
      events: document.getElementById('ud-events'),
      eventsDistribution: document.getElementById('ud-events-distribution'),
      eventsPagination: document.getElementById('ud-events-pagination')
    };

    els.backLink.setAttribute('href', safeBack());
    userId = (JZA.routes.query().id || '').trim();
    if (!userId) {
      showError('缺少用户 ID 参数');
      return;
    }

    els.tabs.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-ud-tab]');
      if (btn) openTab(btn.getAttribute('data-ud-tab'));
    });

    els.txForm.elements.type.addEventListener('change', function () {
      txState.type = els.txForm.elements.type.value;
      txState.categoryId = '';
      renderTxCategoryOptions();
    });

    els.txForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var v = dom.formValues(els.txForm);
      var minCents = '';
      var maxCents = '';
      if (v.amountMin !== '') {
        minCents = fmt.yuanToCents(v.amountMin);
        if (minCents === null) { ui.toast('最小金额格式不正确', 'error'); return; }
      }
      if (v.amountMax !== '') {
        maxCents = fmt.yuanToCents(v.amountMax);
        if (maxCents === null) { ui.toast('最大金额格式不正确', 'error'); return; }
      }
      if (minCents !== '' && maxCents !== '' && minCents > maxCents) {
        ui.toast('最小金额不能大于最大金额', 'error');
        return;
      }
      if (v.dateFrom && v.dateTo && v.dateFrom > v.dateTo) {
        ui.toast('开始日期不能晚于结束日期', 'error');
        return;
      }
      txState.type = v.type;
      txState.categoryId = v.categoryId;
      txState.paymentMethodId = v.paymentMethodId;
      txState.dateFrom = v.dateFrom;
      txState.dateTo = v.dateTo;
      txState.amountMinCents = minCents;
      txState.amountMaxCents = maxCents;
      txState.page = 1;
      loadTransactions();
    });

    document.querySelector('[data-ud-tx-reset]').addEventListener('click', function () {
      txState = {
        type: '', categoryId: '', paymentMethodId: '',
        dateFrom: '', dateTo: '', amountMinCents: '', amountMaxCents: '',
        sortBy: 'transDate', sortDir: 'desc',
        page: 1, pageSize: txState.pageSize
      };
      els.txForm.reset();
      renderTxCategoryOptions();
      els.txForm.elements.paymentMethodId.value = '';
      loadTransactions();
    });

    dom.on(els.txTable, 'click', 'tr[data-tx-id]', function (event, row) {
      if (event.target.closest('a, button')) return;
      openTxDetail(row.getAttribute('data-tx-id'));
    });

    Promise.all([
      JZA.api.get('/api/admin/users/' + encodeURIComponent(userId)),
      JZA.api.get('/api/admin/lookups')
    ]).then(function (results) {
      var detailRes = results[0];
      var lookRes = results[1];

      if (!detailRes.ok) {
        if (detailRes.status === 404) {
          showError(detailRes.error || '用户不存在');
        } else {
          showError(detailRes.error || '加载用户信息失败');
        }
        return;
      }

      detail = detailRes.data;
      if (lookRes.ok) {
        lookups = lookRes.data;
        fillTxLookups();
      }
      renderHeader();
      renderSettings();
      els.content.hidden = false;
      loadedTabs.transactions = true;
      loadTransactions();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      JZA.session.ready().then(init).catch(function () {});
    });
  } else {
    JZA.session.ready().then(init).catch(function () {});
  }
})(window.JZA = window.JZA || {});
