/* ==========================================================================
   收支统计页（PRD A05）
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var state = {
    user: '',
    month: fmt.currentMonth(),
    type: 'expense',
    trendMonths: '12',
    rangeMode: 'trans'
  };
  var els = {};
  var dictionary = null;
  var dictView = 'categories';

  function params() {
    return {
      user: state.user,
      month: state.month,
      type: state.type,
      trendMonths: state.trendMonths,
      rangeMode: state.rangeMode
    };
  }

  function deltaCard(label, valuePct, isExpense, currentRange, prevRange) {
    var cls = 'metric-card__delta metric-card__delta--flat';
    var text = '—';
    if (valuePct !== null && valuePct !== undefined) {
      text = fmt.signedPercent(valuePct);
      if (valuePct > 0) cls = 'metric-card__delta metric-card__delta--up';
      else if (valuePct < 0) cls = 'metric-card__delta metric-card__delta--down';
    }
    var hint = '对比 ' + prevRange.period + ' 同期（' + prevRange.start.slice(5) + ' 至 ' + prevRange.end.slice(5) + '）';
    void currentRange;
    void isExpense;
    return '<article class="card metric-card">' +
      '<div class="metric-card__label">' + dom.escape(label) + '</div>' +
      '<div class="metric-card__value tabular-nums"><span class="' + cls + '">' + text + '</span></div>' +
      '<div class="metric-card__hint">' + dom.escape(hint) + '</div>' +
      '</article>';
  }

  function renderScope(data) {
    var scopeText = data.scope.userId
      ? '当前统计范围：用户 <strong>' + dom.escape(data.scope.username) + '</strong>' +
        '<span class="mono muted">（' + dom.escape(data.scope.userId) + '）</span>'
      : '当前统计范围：<strong>全平台</strong>';
    dom.render(els.scope, '<div class="summary-strip">' +
      '<span>' + scopeText + '</span>' +
      '<span>月份：<strong>' + dom.escape(fmt.periodLabel(data.month)) + '</strong></span>' +
      '<span>日期口径：<strong>' + dom.escape(data.rangeModeLabel) + '</strong></span>' +
      '<span>已过天数：<strong>' + fmt.int(data.overview.elapsedDays) + '</strong> 天</span>' +
      '</div>');
  }

  function renderOverview(data) {
    var o = data.overview;
    var cards = [
      ui.metricCard('月份支出合计', fmt.money(o.expenseCents), '支出笔数 ' + fmt.int(o.expenseCount) + ' 笔', 'expense'),
      ui.metricCard('月份收入合计', fmt.money(o.incomeCents), '收入笔数 ' + fmt.int(o.incomeCount) + ' 笔', 'income'),
      ui.metricCard('月份结余', fmt.money(o.balanceCents), '收入 − 支出', 'primary'),
      ui.metricCard('交易笔数', fmt.int(o.txnCount), '支出与收入合计'),
      ui.metricCard('日均支出', fmt.money(o.dailyAverageCents), '月份支出 ÷ 已过天数（' + fmt.int(o.elapsedDays) + ' 天）'),
      deltaCard('支出环比', o.expenseDeltaPct, true, o.currentRange, o.prevRange),
      deltaCard('收入环比', o.incomeDeltaPct, false, o.currentRange, o.prevRange)
    ];
    dom.render(els.overview, cards.join(''));
  }

  function renderMonthlyChart(data) {
    var months = data.monthlyTrend || [];
    els.trendDesc.textContent = data.rangeModeLabel + ' · 近 ' + data.trendMonths + ' 个月（' +
      (months.length ? months[0].period + ' 至 ' + months[months.length - 1].period : '—') + '）';
    dom.render(els.monthlyChart, JZA.chart.groupedBar(
      months.map(function (m) { return m.period.slice(2); }),
      [
        { name: '支出', color: 'rgb(var(--color-budget-over))', values: months.map(function (m) { return m.expenseCents; }) },
        { name: '收入', color: 'rgb(var(--color-budget-normal))', values: months.map(function (m) { return m.incomeCents; }) }
      ],
      { money: true, tooltip: fmt.money, emptyText: '所选范围暂无收支数据' }
    ));
  }

  function buildDonutItems(items) {
    var top = items.slice(0, 8).map(function (item, idx) {
      return {
        label: item.categoryName,
        value: item.amountCents,
        color: JZA.chart.colorOf({ categoryToken: item.categoryToken, color: item.categoryColor }, idx)
      };
    });
    var rest = items.slice(8);
    if (rest.length) {
      var restValue = rest.reduce(function (sum, item) { return sum + item.amountCents; }, 0);
      if (restValue > 0) top.push({ label: '其他（' + rest.length + ' 个分类）', value: restValue, color: '#94A3B8' });
    }
    return top;
  }

  function renderCategoryShare(data) {
    var share = data.categoryShare;
    var typeLabel = fmt.typeLabel(share.type);
    els.categoryTitle.textContent = fmt.periodLabel(data.month) + ' ' + typeLabel + '分类占比';

    if (!share.items.length || share.totalCents <= 0) {
      dom.render(els.categoryDonut, '<div class="chart-empty">所选范围暂无' + typeLabel + '数据</div>');
      dom.render(els.categoryTable, '');
      return;
    }

    var donutItems = buildDonutItems(share.items);
    var donutHtml = '<div class="donut-layout">' +
      JZA.chart.donutSvg(donutItems, {
        size: 176,
        centerTitle: typeLabel + '合计',
        centerValue: fmt.money(share.totalCents)
      }) +
      JZA.chart.donutLegend(donutItems, { format: fmt.money }) +
      '</div>';
    dom.render(els.categoryDonut, donutHtml);

    var rows = share.items.map(function (item) {
      var color = JZA.chart.colorOf({ categoryToken: item.categoryToken, color: item.categoryColor }, 0);
      return '<tr>' +
        '<td><span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
          (item.categoryIcon ? '<span class="cat-emoji">' + dom.escape(item.categoryIcon) + '</span>' : '') +
          dom.escape(item.categoryName) +
          (item.categoryArchived ? ' <span class="chip">已停用</span>' : '') +
        '</span></td>' +
        '<td class="num ' + (share.type === 'expense' ? 'amount-expense' : 'amount-income') + '">' + fmt.money(item.amountCents) + '</td>' +
        '<td class="num">' + fmt.int(item.txnCount) + '</td>' +
        '<td class="num">' + fmt.percent(item.percent) + '</td>' +
        '<td style="width:160px">' + ui.progressHtml(item.percent || 0, 'normal', true) + '</td>' +
        '</tr>';
    }).join('');
    dom.render(els.categoryTable,
      '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
      '<thead><tr><th>分类</th><th class="num">金额</th><th class="num">笔数</th><th class="num">占比</th><th>占比条</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }

  function renderDailyChart(data) {
    var days = data.dailyTrend || [];
    els.dailyDesc.textContent = fmt.periodLabel(data.month) + '每日支出与收入（' + data.rangeModeLabel + '），未记账日期补 0';
    dom.render(els.dailyChart, JZA.chart.groupedBar(
      days.map(function (d) { return String(d.day); }),
      [
        { name: '支出', color: 'rgb(var(--color-budget-over))', values: days.map(function (d) { return d.expenseCents; }) },
        { name: '收入', color: 'rgb(var(--color-budget-normal))', values: days.map(function (d) { return d.incomeCents; }) }
      ],
      { money: true, tooltip: fmt.money, height: 220, emptyText: '所选月份暂无收支数据' }
    ));
  }

  function renderPaymentShare(data) {
    var share = data.paymentShare;
    var typeLabel = fmt.typeLabel(share.type);
    els.paymentTitle.textContent = fmt.periodLabel(data.month) + ' ' + typeLabel + '支付方式分布';
    if (!share.items.length) {
      dom.render(els.paymentShare, '<div class="chart-empty">所选范围暂无支付方式数据</div>');
      return;
    }
    dom.render(els.paymentShare, JZA.chart.barList(share.items.map(function (item, idx) {
      return {
        label: (item.icon ? item.icon + ' ' : '') + item.name,
        value: item.amountCents,
        color: JZA.chart.colorOf({ color: JZA.chart.PALETTE[idx % JZA.chart.PALETTE.length] }, idx),
        sub: fmt.percent(item.percent) + ' · ' + item.txnCount + ' 笔'
      };
    }), { format: fmt.money }));
  }

  function renderError(message) {
    dom.render(els.scope, ui.notice(dom.escape(message), 'warning'));
    els.overview.innerHTML = '';
    els.monthlyChart.innerHTML = '';
    els.categoryDonut.innerHTML = '';
    els.categoryTable.innerHTML = '';
    els.dailyChart.innerHTML = '';
    els.paymentShare.innerHTML = '';
  }

  function load() {
    ui.loading(els.overview, '加载统计数据…');
    JZA.api.get('/api/admin/statistics', params()).then(function (result) {
      if (!result.ok) {
        renderError(result.error || '加载统计数据失败');
        return;
      }
      var data = result.data;
      renderScope(data);
      renderOverview(data);
      renderMonthlyChart(data);
      renderCategoryShare(data);
      renderDailyChart(data);
      renderPaymentShare(data);
    });
  }

  function renderDictionary() {
    if (!dictionary) {
      dom.render(els.dictionary, '<div class="loading"><span class="material-symbols-outlined loading__icon" aria-hidden="true">progress_activity</span><span>加载字典…</span></div>');
      JZA.api.get('/api/admin/dictionary').then(function (result) {
        if (!result.ok) {
          dom.render(els.dictionary, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
          return;
        }
        dictionary = result.data;
        renderDictionary();
      });
      return;
    }

    if (dictView === 'categories') {
      var cats = dictionary.categories.slice().sort(function (a, b) { return b.amountCents - a.amountCents; });
      if (!cats.length) {
        dom.render(els.dictionary, ui.emptyState('暂无分类数据', '数据库中还没有分类记录'));
        return;
      }
      dom.render(els.dictionary,
        '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
        '<thead><tr><th>分类</th><th>类型</th><th>来源</th><th class="num">涉及用户</th><th class="num">停用人数</th><th class="num">使用笔数</th><th class="num">使用金额</th><th class="num">金额占比</th></tr></thead><tbody>' +
        cats.map(function (c) {
          var color = JZA.chart.colorOf({ categoryToken: c.token, color: c.color }, 0);
          return '<tr>' +
            '<td><span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
              (c.icon ? '<span class="cat-emoji">' + dom.escape(c.icon) + '</span>' : '') +
              dom.escape(c.name) + '</span><span class="cell-sub mono">' + dom.escape(c.id) + '</span></td>' +
            '<td>' + dom.escape(c.type === 'expense' ? '支出' : '收入') + '</td>' +
            '<td>' + (c.isPreset ? '预设' : '自定义') + '</td>' +
            '<td class="num">' + fmt.int(c.userCount) + '</td>' +
            '<td class="num">' + fmt.int(c.archivedUsers) + '</td>' +
            '<td class="num">' + fmt.int(c.txnCount) + '</td>' +
            '<td class="num">' + fmt.money(c.amountCents) + '</td>' +
            '<td class="num">' + fmt.percent(c.percent) + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>');
    } else {
      var methods = dictionary.paymentMethods.slice().sort(function (a, b) { return b.amountCents - a.amountCents; });
      if (!methods.length) {
        dom.render(els.dictionary, ui.emptyState('暂无支付方式数据', '数据库中还没有支付方式记录'));
        return;
      }
      dom.render(els.dictionary,
        '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
        '<thead><tr><th>支付方式</th><th class="num">涉及用户</th><th class="num">停用人数</th><th class="num">使用笔数</th><th class="num">使用金额</th></tr></thead><tbody>' +
        methods.map(function (m) {
          return '<tr>' +
            '<td>' + (m.icon ? '<span class="cat-emoji">' + dom.escape(m.icon) + '</span> ' : '') + dom.escape(m.name) +
              '<span class="cell-sub mono">' + dom.escape(m.id) + '</span></td>' +
            '<td class="num">' + fmt.int(m.userCount) + '</td>' +
            '<td class="num">' + fmt.int(m.archivedUsers) + '</td>' +
            '<td class="num">' + fmt.int(m.txnCount) + '</td>' +
            '<td class="num">' + fmt.money(m.amountCents) + '</td>' +
            '</tr>';
        }).join('') + '</tbody></table></div>');
    }
  }

  function syncControls() {
    els.form.elements.user.value = state.user;
    els.form.elements.month.value = state.month;
    els.form.elements.trendMonths.value = state.trendMonths;
    els.form.elements.rangeMode.value = state.rangeMode;
    els.typeTabs.querySelectorAll('[data-type]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-type') === state.type);
    });
  }

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      form: document.querySelector('[data-filter-form]'),
      typeTabs: document.querySelector('[data-type-tabs]'),
      dictTabs: document.querySelector('[data-dict-tabs]'),
      scope: document.getElementById('st-scope'),
      overview: document.getElementById('st-overview'),
      monthlyChart: document.getElementById('st-monthly-chart'),
      trendDesc: document.querySelector('[data-trend-desc]'),
      categoryTitle: document.querySelector('[data-category-title]'),
      categoryDonut: document.getElementById('st-category-donut'),
      categoryTable: document.getElementById('st-category-table'),
      dailyChart: document.getElementById('st-daily-chart'),
      dailyDesc: document.querySelector('[data-daily-desc]'),
      paymentTitle: document.querySelector('[data-payment-title]'),
      paymentShare: document.getElementById('st-payment-share'),
      dictionary: document.getElementById('st-dictionary'),
      exportBtn: document.querySelector('[data-export-categories]')
    };

    state.month = fmt.currentMonth();
    syncControls();

    if (els.exportBtn) {
      els.exportBtn.hidden = !JZA.session.isAdmin();
      els.exportBtn.addEventListener('click', function () {
        els.exportBtn.disabled = true;
        ui.downloadExport('categories', params()).then(function () { els.exportBtn.disabled = false; });
      });
    }

    els.form.addEventListener('submit', function (event) {
      event.preventDefault();
      var v = dom.formValues(els.form);
      state.user = v.user;
      state.month = v.month || fmt.currentMonth();
      state.trendMonths = v.trendMonths;
      state.rangeMode = v.rangeMode;
      load();
    });

    els.typeTabs.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-type]');
      if (!btn) return;
      state.type = btn.getAttribute('data-type');
      syncControls();
      load();
    });

    els.form.elements.trendMonths.addEventListener('change', function () {
      state.trendMonths = els.form.elements.trendMonths.value;
      load();
    });
    els.form.elements.rangeMode.addEventListener('change', function () {
      state.rangeMode = els.form.elements.rangeMode.value;
      load();
    });

    els.dictTabs.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-dict]');
      if (!btn) return;
      dictView = btn.getAttribute('data-dict');
      els.dictTabs.querySelectorAll('[data-dict]').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-dict') === dictView);
      });
      renderDictionary();
    });

    load();
    renderDictionary();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      JZA.session.ready().then(init).catch(function () {});
    });
  } else {
    JZA.session.ready().then(init).catch(function () {});
  }
})(window.JZA = window.JZA || {});
