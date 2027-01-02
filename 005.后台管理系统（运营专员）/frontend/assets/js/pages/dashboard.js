/* ==========================================================================
   数据总览页
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var state = { preset: 'month', from: '', to: '' };
  var els = {};

  function presetRange(preset) {
    var today = fmt.today();
    var month = today.slice(0, 7);
    if (preset === 'today') return { from: today, to: today };
    if (preset === '7d') return { from: fmt.addDays(today, -6), to: today };
    if (preset === 'lastMonth') {
      var prev = fmt.shiftPeriod(month, -1);
      var r = fmt.monthRange(prev);
      return { from: r.start, to: r.end };
    }
    var cur = fmt.monthRange(month);
    return { from: cur.start, to: today };
  }

  function applyPreset(preset) {
    state.preset = preset;
    els.presets.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-preset') === preset);
    });
    if (preset !== 'custom') {
      var range = presetRange(preset);
      state.from = range.from;
      state.to = range.to;
      els.from.value = range.from;
      els.to.value = range.to;
    }
  }

  function renderMetrics(data) {
    var m = data.metrics;
    var cards = [
      ui.metricCard('注册用户总数', fmt.int(m.totalUsers), '服务端注册账号'),
      ui.metricCard('区间新增注册', fmt.int(m.newUsers), '注册时间落在所选区间'),
      ui.metricCard('区间最后登录用户', fmt.int(m.lastLoginUsers), '按最后登录时间统计'),
      ui.metricCard('区间记账活跃用户', fmt.int(m.activeUsers), '区间内至少一笔账单'),
      ui.metricCard('区间交易笔数', fmt.int(m.txnCount), '支出与收入合计'),
      ui.metricCard('区间支出合计', fmt.money(m.expenseCents), '按记账日期', 'expense'),
      ui.metricCard('区间收入合计', fmt.money(m.incomeCents), '按记账日期', 'income'),
      ui.metricCard('区间结余', fmt.money(m.balanceCents), '收入 − 支出', 'primary')
    ];
    els.metrics.innerHTML = cards.join('');
  }

  function renderNotice(data) {
    var c = data.coverage || {};
    var html = '';
    if (c.totalUsers > 0 && (c.totalTransactions === 0 || c.demoOnly)) {
      html = ui.notice(
        '<strong>数据覆盖提示：</strong>当前只有服务端注册用户数据，账单表暂无真实用户数据' +
        (c.demoOnly ? '（现有账单仅为演示种子数据）' : '（账单表为空）') +
        '。统计结果仅代表数据库已有数据，不代表全部 C 端用户的真实收支；后台不负责同步记账端数据。',
        'warning'
      );
    }
    dom.render(els.notice, html);
  }

  function renderCharts(data) {
    var months = data.monthlyTrend || [];
    dom.render(els.monthlyChart, JZA.chart.groupedBar(
      months.map(function (m) { return fmt.monthShort(m.period); }),
      [
        { name: '支出', color: 'rgb(var(--color-budget-over))', values: months.map(function (m) { return m.expenseCents; }) },
        { name: '收入', color: 'rgb(var(--color-budget-normal))', values: months.map(function (m) { return m.incomeCents; }) }
      ],
      { money: true, tooltip: fmt.money, emptyText: '近 12 个月暂无收支数据' }
    ));

    var reg = data.registration || { series: [] };
    var regSeries = reg.series || [];
    els.regDesc.textContent = reg.granularity === 'month'
      ? '所选区间超过 92 天，按月份聚合新增注册用户'
      : '所选区间内每日新增注册用户';
    dom.render(els.regChart, JZA.chart.groupedBar(
      regSeries.map(function (item) { return item.label; }),
      [{ name: '新增注册', color: 'rgb(var(--color-primary))', values: regSeries.map(function (item) { return item.count; }) }],
      { tooltip: fmt.int, emptyText: '所选区间暂无新增注册用户' }
    ));

    var tops = data.topCategories || [];
    if (!tops.length) {
      dom.render(els.topCategories, '<div class="chart-empty">所选区间暂无支出账单</div>');
    } else {
      dom.render(els.topCategories, JZA.chart.barList(tops.map(function (item) {
        return {
          label: (item.categoryIcon ? item.categoryIcon + ' ' : '') + item.categoryName,
          value: item.amountCents,
          color: JZA.chart.colorOf({ categoryToken: item.categoryToken, color: item.categoryColor }, 0),
          sub: fmt.percent(item.percent) + ' · ' + item.txnCount + ' 笔'
        };
      }), { format: fmt.money }));
    }
  }

  function renderRecent(data) {
    var rows = data.recentUsers || [];
    if (!rows.length) {
      dom.render(els.recentUsers, ui.emptyState('暂无注册用户', '还没有服务端注册用户'));
      return;
    }
    var html = '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
      '<thead><tr><th>用户</th><th>注册与登录</th><th class="num">交易</th></tr></thead><tbody>' +
      rows.map(function (u) {
        return '<tr>' +
          '<td><a class="link" href="user-detail.html?id=' + encodeURIComponent(u.id) + '">' + dom.escape(u.username) + '</a>' +
          '<span class="cell-sub mono">' + dom.escape(fmt.shortId(u.id)) + '</span></td>' +
          '<td><span class="cell-main" style="font-weight:400">注册 ' + dom.escape(fmt.dateTime(u.createdAt)) + '</span>' +
          '<span class="cell-sub">最后登录：' + dom.escape(u.lastLoginAt ? fmt.dateTime(u.lastLoginAt) : '从未登录') + '</span></td>' +
          '<td class="num">' + (u.txCount > 0 ? '<span class="badge badge--normal">' + fmt.int(u.txCount) + ' 笔</span>' : '<span class="chip">暂无</span>') + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div>';
    dom.render(els.recentUsers, html);
  }

  function load() {
    ui.loading(els.metrics, '加载总览数据…');
    JZA.api.get('/api/admin/overview', { from: state.from, to: state.to }).then(function (result) {
      if (!result.ok) {
        dom.render(els.metrics, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        els.monthlyChart.innerHTML = '';
        els.regChart.innerHTML = '';
        els.topCategories.innerHTML = '';
        els.recentUsers.innerHTML = '';
        return;
      }
      var data = result.data;
      state.from = data.range.from;
      state.to = data.range.to;
      els.from.value = state.from;
      els.to.value = state.to;
      renderNotice(data);
      renderMetrics(data);
      renderCharts(data);
      renderRecent(data);
    });
  }

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      notice: document.getElementById('dash-notice'),
      presets: document.querySelector('[data-presets]'),
      from: document.querySelector('[data-from]'),
      to: document.querySelector('[data-to]'),
      metrics: document.getElementById('dash-metrics'),
      monthlyChart: document.getElementById('dash-monthly-chart'),
      regChart: document.getElementById('dash-reg-chart'),
      regDesc: document.querySelector('[data-reg-desc]'),
      topCategories: document.getElementById('dash-top-categories'),
      recentUsers: document.getElementById('dash-recent-users')
    };

    els.presets.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-preset]');
      if (!btn) return;
      applyPreset(btn.getAttribute('data-preset'));
      if (state.preset !== 'custom') load();
    });

    [els.from, els.to].forEach(function (input) {
      input.addEventListener('change', function () {
        state.from = els.from.value;
        state.to = els.to.value;
        state.preset = 'custom';
        els.presets.querySelectorAll('[data-preset]').forEach(function (btn) {
          btn.classList.toggle('is-active', btn.getAttribute('data-preset') === 'custom');
        });
      });
    });

    document.querySelector('[data-apply]').addEventListener('click', function () {
      var from = els.from.value;
      var to = els.to.value;
      if (!from || !to) {
        ui.toast('请选择开始和结束日期', 'error');
        return;
      }
      if (from > to) {
        ui.toast('开始日期不能晚于结束日期', 'error');
        return;
      }
      state.from = from;
      state.to = to;
      state.preset = 'custom';
      load();
    });

    applyPreset('month');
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
