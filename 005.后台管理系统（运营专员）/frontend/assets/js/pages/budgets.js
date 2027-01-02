/* ==========================================================================
   预算执行页（PRD A06）
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var state = {
    period: fmt.currentMonth(),
    q: '',
    budgetType: '',
    state: '',
    page: 1,
    pageSize: 20
  };
  var els = {};

  function filterParams() {
    return {
      period: state.period,
      q: state.q,
      budgetType: state.budgetType,
      state: state.state
    };
  }

  function fillForm() {
    var f = els.form.elements;
    f.period.value = state.period;
    f.q.value = state.q;
    f.budgetType.value = state.budgetType;
    f.state.value = state.state;
    if (els.exportBtn) els.exportBtn.hidden = !JZA.session.isAdmin();
  }

  function renderSummary(summary) {
    var rateTone = summary.overallPercent !== null && summary.overallPercent > 100 ? '--over' : '';
    void rateTone;
    dom.render(els.summary,
      ui.metricCard('设置预算用户数', fmt.int(summary.budgetUserCount), '预算项 ' + fmt.int(summary.itemCount) + ' 项') +
      ui.metricCard('月度总预算合计', fmt.money(summary.totalBudgetCents), '仅统计月度总预算', 'primary') +
      ui.metricCard('总预算已花费', fmt.money(summary.totalSpentCents), '对应月度总预算已花费', 'expense') +
      ui.metricCard('整体执行率', fmt.percent(summary.overallPercent), '总花费 ÷ 总预算') +
      ui.metricCard('已超支用户', fmt.int(summary.overUsers), '任一预算项超过 100%') +
      ui.metricCard('接近超支用户', fmt.int(summary.warningUsers), '任一预算项在 80%–100%') +
      ui.metricCard('有交易但无预算用户', fmt.int(summary.noBudgetTxUsers), '当月有账单但未设置预算')
    );
  }

  function rowHtml(item) {
    var isTotal = !item.categoryId;
    var color = JZA.chart.colorOf({ categoryToken: item.categoryToken, color: item.categoryColor }, 0);
    var budgetItem = isTotal
      ? '<span class="badge badge--primary">月度总预算</span>'
      : '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
        (item.categoryIcon ? '<span class="cat-emoji">' + dom.escape(item.categoryIcon) + '</span>' : '') +
        dom.escape(item.categoryName || '未知分类') + '</span>';
    var overExtra = item.budgetState === 'over'
      ? '<span class="cell-sub">已超支 ' + fmt.money(Math.max(0, item.spentCents - item.budgetCents)) + '</span>'
      : '';
    var remain = item.remainingCents < 0
      ? '<span class="amount-expense">' + fmt.money(item.remainingCents) + '</span>'
      : '<span>' + fmt.money(item.remainingCents) + '</span>';

    return '<tr>' +
      '<td><a class="link" href="user-detail.html?id=' + encodeURIComponent(item.userId) + '">' + dom.escape(item.username) + '</a>' +
        '<span class="cell-sub mono">' + dom.escape(fmt.shortId(item.userId)) + '</span></td>' +
      '<td class="nowrap">' + dom.escape(item.period) + '</td>' +
      '<td>' + budgetItem + '</td>' +
      '<td class="num">' + fmt.money(item.budgetCents) + '</td>' +
      '<td class="num">' + fmt.money(item.spentCents) + '</td>' +
      '<td class="num">' + remain + '</td>' +
      '<td><div class="progress-cell">' + ui.progressHtml(item.percent, item.budgetState, true) +
        '<span class="progress-cell__value">' + fmt.percent(item.percent) + '</span></div></td>' +
      '<td>' + ui.stateBadge(item.budgetState) + overExtra + '</td>' +
      '</tr>';
  }

  function renderTable(result) {
    if (!result.items.length) {
      dom.render(els.table, '<div class="card">' + ui.emptyState('该月份没有符合条件的预算记录', '可切换月份、状态或清空筛选条件') + '</div>');
      return;
    }
    var html = '<div class="table-wrap"><table class="data-table">' +
      '<thead><tr>' +
        '<th>用户</th><th>月份</th><th>预算项</th><th class="num">预算金额</th><th class="num">已花费</th>' +
        '<th class="num">剩余</th><th>执行进度</th><th>状态</th>' +
      '</tr></thead><tbody>' + result.items.map(rowHtml).join('') + '</tbody></table></div>';
    dom.render(els.table, html);
  }

  function load() {
    ui.loading(els.table, '加载预算执行数据…');
    JZA.api.get('/api/admin/budgets', Object.assign(filterParams(), { page: state.page, pageSize: state.pageSize })).then(function (result) {
      if (!result.ok) {
        dom.render(els.table, '<div class="card">' + ui.notice(dom.escape(result.error || '加载失败'), 'danger') + '</div>');
        els.summary.innerHTML = '';
        els.pagination.innerHTML = '';
        return;
      }
      renderSummary(result.data.summary);
      renderTable(result.data);
      ui.pagination(els.pagination, { page: result.data.page, pageSize: result.data.pageSize, total: result.data.total }, {
        onPage: function (page) { state.page = page; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
        onSizeChange: function (size) { state.pageSize = size; state.page = 1; load(); }
      });
    });
  }

  function readForm() {
    var v = dom.formValues(els.form);
    state.period = v.period || fmt.currentMonth();
    state.q = v.q;
    state.budgetType = v.budgetType;
    state.state = v.state;
    state.page = 1;
  }

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      form: document.querySelector('[data-filter-form]'),
      summary: document.getElementById('bd-summary'),
      table: document.getElementById('bd-table'),
      pagination: document.getElementById('bd-pagination'),
      exportBtn: document.querySelector('[data-export]')
    };

    fillForm();
    if (els.exportBtn) {
      els.exportBtn.hidden = !JZA.session.isAdmin();
      els.exportBtn.addEventListener('click', function () {
        els.exportBtn.disabled = true;
        ui.downloadExport('budgets', filterParams()).then(function () { els.exportBtn.disabled = false; });
      });
    }

    els.form.addEventListener('submit', function (event) {
      event.preventDefault();
      readForm();
      fillForm();
      load();
    });

    ['period', 'budgetType', 'state'].forEach(function (name) {
      els.form.elements[name].addEventListener('change', function () {
        readForm();
        load();
      });
    });

    document.querySelector('[data-reset]').addEventListener('click', function () {
      state = { period: fmt.currentMonth(), q: '', budgetType: '', state: '', page: 1, pageSize: state.pageSize };
      fillForm();
      load();
    });

    load();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      JZA.session.ready().then(init).catch(function () {});
    });
  } else {
    JZA.session.ready().then(init).catch(function () {});
  }
})(window.JZA = window.JZA || {});
