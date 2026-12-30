/* ==========================================================================
   报表
   --------------------------------------------------------------------------
   PRD §6.5 模块 05。口径全部来自 core/stats.js，与首页、预算页共用同一套聚合，
   因此不会出现「首页说 6,210、报表说 6,100」这类页面间数据打架。

   覆盖的需求：
   FR-05.1  支出 / 收入 / 结余
   FR-05.2  日均支出 = 支出 ÷ 当月已过天数（不整月按 30 算）
   FR-05.3  环比；上月为 0 时显示「—」而不是 ∞
   FR-05.4  环比按上月同期对比
   FR-05.5  支持左右切换月份
   FR-05.6  环形图，中心显示合计
   FR-05.7  分类排行榜：图标、名称、占比、金额，金额降序
   FR-05.8  支持切换支出 / 收入
   FR-05.9  点击分类下钻 → 跳到明细页按该分类筛选（原型阶段不新增独立页面）
   FR-05.10 分类数 > 8 时把占比 < 2% 的合并为「其他」
   FR-05.11 无数据时显示空状态，不渲染空图表
   FR-05.12 图表配色与分类颜色一致（读 tokens.css 的 --cat-*）
   FR-05.13 柱状图展示当月每日金额，未记账日期为 0
   FR-05.15 日均支出参考线
   FR-05.17 数据不足 3 天时不展示趋势图
   FR-05.18 TOP 5 支出，点击进入详情

   深链参数：?period=2026-11   ?type=income
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;
  var money = JZ.money;
  var date = JZ.date;
  var stats = JZ.stats;
  var store = JZ.store;

  var TODAY = JZ.mock.today;
  var CURRENT_PERIOD = date.periodOf(TODAY);
  var SYMBOL = store.state.settings.currencySymbol;   // 每次 render() 重新读取

  var state = {
    period: CURRENT_PERIOD,
    type: 'expense'      // expense | income
  };

  var els = {};

  /* ------------------------------------------------------------ 计算 */

  function periodTransactions() {
    return stats.inPeriod(store.state.transactions, state.period);
  }

  function isCurrentPeriod() {
    return state.period === CURRENT_PERIOD;
  }

  function periodTitle() {
    return (isCurrentPeriod() ? '本月' : date.periodLabel(state.period));
  }

  /* ------------------------------------------------------------ 环比徽章 */

  /**
   * 环比徽章。方向 + 颜色 + 文字三重表达（FR-09.18：状态不只靠颜色）。
   * @param {number|null} delta 百分比；null 表示上月同期为 0
   * @param {boolean} inverse   true 表示「增加是坏事」（支出）
   */
  function deltaBadge(delta, inverse) {
    if (delta === null) return '<span class="badge">—</span>';
    if (delta === 0) return '<span class="badge tabular-nums">持平</span>';

    var up = delta > 0;
    var good = inverse ? !up : up;
    return (
      '<span class="badge ' + (good ? 'badge--normal' : 'badge--over') + ' tabular-nums">' +
        (up ? '↑' : '↓') + Math.abs(delta) + '%' +
      '</span>'
    );
  }

  /* ------------------------------------------------------------ 渲染：概览 */

  function renderStats() {
    var list = periodTransactions();
    var s = stats.summary(list);
    var compare = stats.compareWithPrev(store.state.transactions, state.period, TODAY);
    var elapsed = date.elapsedDays(state.period, TODAY);
    var title = periodTitle();

    var savingRate = s.income ? money.percent(s.balance, s.income) : null;

    function card(head, badge, value, hint, valueClass) {
      return (
        '<article class="card report-stat">' +
          '<div class="report-stat__head">' +
            '<span class="stat__label">' + dom.escape(head) + '</span>' +
            badge +
          '</div>' +
          '<p class="stat__value stat__value--sm ' + (valueClass || '') + '">' + value + '</p>' +
          '<p class="stat__hint">' + dom.escape(hint) + '</p>' +
        '</article>'
      );
    }

    dom.render(
      els.stats,
      card(
        title + '支出',
        deltaBadge(compare.expense.delta, true),
        money.format(s.expense, { symbol: SYMBOL }),
        '较上月同期 ' + money.format(compare.expense.previous, { symbol: SYMBOL })
      ) +
      card(
        title + '收入',
        deltaBadge(compare.income.delta, false),
        money.format(s.income, { symbol: SYMBOL }),
        '较上月同期 ' + money.format(compare.income.previous, { symbol: SYMBOL }),
        'stat__value--income'
      ) +
      card(
        title + '结余',
        '<span class="badge tabular-nums">' +
          (savingRate === null ? '—' : '储蓄率 ' + savingRate + '%') +
        '</span>',
        money.format(s.balance, { symbol: SYMBOL }),
        '收入 − 支出'
      ) +
      card(
        '日均支出',
        '<span class="badge tabular-nums">支出 ' + s.expenseCount + ' 笔</span>',
        elapsed ? money.format(stats.dailyAverage(list, state.period, TODAY), { symbol: SYMBOL }) : '—',
        elapsed ? '按' + title + '已过 ' + elapsed + ' 天计算' : '该月尚未开始'
      )
    );
  }

  /* ------------------------------------------------------------ 渲染：环形图 + 排行榜 */

  function donutSvg(entries, total) {
    var r = 76;
    var width = 22;
    var circumference = 2 * Math.PI * r;
    var offset = 0;

    var segments = entries.map(function (entry) {
      var token = entry.category ? entry.category.token : 'other';
      var length = total ? (entry.amount / total) * circumference : 0;
      var html =
        '<circle class="donut__segment" cx="100" cy="100" r="' + r + '" fill="none"' +
        ' style="stroke:' + dom.catColor(token) + ';stroke-width:' + width + ';' +
        'stroke-dasharray:' + length.toFixed(2) + ' ' + circumference.toFixed(2) + ';' +
        'stroke-dashoffset:-' + offset.toFixed(2) + '"' +
        ' data-category-id="' + dom.escape(entry.categoryId) + '" />';
      offset += length;
      return html;
    }).join('');

    return (
      '<svg class="donut__svg" viewBox="0 0 200 200" role="img"' +
      ' aria-label="分类占比环形图，合计 ' + money.format(total, { symbol: SYMBOL }) + '">' +
        '<circle cx="100" cy="100" r="' + r + '" fill="none"' +
          ' style="stroke:rgb(var(--color-surface-container-low));stroke-width:' + width + '" />' +
        segments +
      '</svg>'
    );
  }

  function renderCategory() {
    var list = periodTransactions();
    var result = stats.byCategory(list, JZ.mock.categoryMap, {
      type: state.type,
      mergeSmall: true
    });
    var label = state.type === 'expense' ? '支出' : '收入';

    if (!result.total) {
      // PRD §6.5.4：支出为 0 但有收入时，环形图区显示空状态，其余正常
      var emptyHtml =
        '<div class="empty">' +
          dom.icon('donut_large', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">' + dom.escape(periodTitle() + '没有' + label + '记录') + '</p>' +
          '<p class="empty__desc">换个口径或月份看看</p>' +
        '</div>';
      dom.render(els.donut, '<h2 class="card__heading mb-2">分类占比</h2>' + emptyHtml);
      dom.render(els.ranking, '<h2 class="card__heading mb-2">分类排行榜</h2>' + emptyHtml);
      return;
    }

    dom.render(
      els.donut,
      '<div class="flex items-center justify-between gap-2">' +
        '<h2 class="card__heading">分类占比</h2>' +
        '<span class="stat__label tabular-nums">' + result.entries.length + ' 个分类</span>' +
      '</div>' +
      '<div class="donut">' +
        donutSvg(result.entries, result.total) +
        '<div class="donut__center">' +
          '<span class="donut__center-label">' + dom.escape(label + '合计') + '</span>' +
          '<span class="donut__center-value">' + money.format(result.total, { symbol: SYMBOL }) + '</span>' +
        '</div>' +
      '</div>'
    );

    dom.render(
      els.ranking,
      '<div class="flex items-center justify-between gap-2 mb-4">' +
        '<h2 class="card__heading">分类排行榜</h2>' +
        '<span class="stat__label">点击分类查看明细</span>' +
      '</div>' +
      '<div class="ranking">' +
        result.entries.map(function (entry) {
          var category = entry.category || { name: '未分类', icon: '❓', token: 'other' };
          // 合并出来的「其他」没有单一分类可下钻，只按口径跳到明细页
          var href = JZ.routes.build('home', entry.mergedFrom
            ? { period: state.period, type: state.type }
            : { period: state.period, category: entry.categoryId, type: state.type });
          return (
            '<a class="ranking__item" href="' + dom.escape(href) + '">' +
              '<div class="ranking__head">' +
                '<span class="ranking__name">' +
                  '<span class="ranking__dot" style="background:' + dom.catColor(category.token) + '"></span>' +
                  '<span aria-hidden="true">' + dom.escape(category.icon) + '</span>' +
                  '<span>' + dom.escape(category.name) + '</span>' +
                '</span>' +
                '<span class="ranking__figures">' +
                  '<span class="ranking__percent">' + entry.percent + '%</span>' +
                  '<span class="ranking__amount">' + money.format(entry.amount, { symbol: SYMBOL }) + '</span>' +
                '</span>' +
              '</div>' +
              '<div class="progress progress--thin">' +
                '<div class="progress__bar" style="width:' + entry.percent + '%;' +
                  'background:' + dom.catColor(category.token) + '"></div>' +
              '</div>' +
            '</a>'
          );
        }).join('') +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：每日趋势 */

  function renderTrend() {
    var list = periodTransactions();
    var series = stats.dailySeries(list, state.period, state.type);
    var activeDays = series.filter(function (d) { return d.amount > 0; }).length;
    var label = state.type === 'expense' ? '支出' : '收入';

    // PRD FR-05.17：数据不足 3 天时趋势图没有参考价值
    if (activeDays < 3) {
      dom.render(
        els.trend,
        '<div class="trend__head">' +
          '<div>' +
            '<h2 class="card__heading">每日' + dom.escape(label) + '趋势</h2>' +
            '<p class="stat__hint">' + dom.escape(date.periodRangeLabel(state.period)) + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="empty">' +
          dom.icon('show_chart', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">记账天数不足 3 天</p>' +
          '<p class="empty__desc">多记几天再回来看趋势，更有参考价值</p>' +
        '</div>'
      );
      return;
    }

    var max = Math.max.apply(null, series.map(function (d) { return d.amount; })) || 1;
    var avg = stats.dailyAverage(list, state.period, TODAY);
    var avgRatio = Math.min(avg / max, 1) * 100;

    var axisMarks = [1, 5, 10, 15, 20, 25, series.length];

    dom.render(
      els.trend,
      '<div class="trend__head">' +
        '<div>' +
          '<h2 class="card__heading">每日' + dom.escape(label) + '趋势</h2>' +
          '<p class="stat__hint">' + dom.escape(date.periodRangeLabel(state.period)) + '</p>' +
        '</div>' +
        '<span class="trend__legend">' +
          '<span class="trend__legend-line"></span>' +
          '日均' + dom.escape(label) + ' ' + money.format(avg, { symbol: SYMBOL }) +
        '</span>' +
      '</div>' +
      '<div class="trend__plot">' +
        '<div class="trend__canvas">' +
          '<div class="trend__bars">' +
            series.map(function (d) {
              var ratio = (d.amount / max) * 100;
              var isPeak = d.amount > avg;
              return (
                '<button type="button" class="trend__bar' + (isPeak ? ' is-peak' : '') + '"' +
                ' style="--h:' + ratio.toFixed(2) + '%"' +
                ' data-date="' + dom.escape(d.date) + '"' +
                ' data-empty="' + (d.amount ? 'false' : 'true') + '"' +
                ' aria-label="' + dom.escape(date.shortDate(d.date) + ' ' + label + ' ' +
                  money.format(d.amount, { symbol: SYMBOL })) + '">' +
                  '<span class="trend__fill" style="height:' + ratio.toFixed(2) + '%"></span>' +
                  '<span class="trend__tip">' + dom.escape(date.shortDate(d.date)) + ' · ' +
                    money.format(d.amount, { symbol: SYMBOL }) + '</span>' +
                '</button>'
              );
            }).join('') +
          '</div>' +
          '<div class="trend__avg" style="bottom:' + avgRatio.toFixed(2) + '%">' +
            '<span class="trend__avg-label">日均 ' + money.format(avg, { symbol: SYMBOL }) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="trend__axis">' +
        axisMarks.map(function (day) { return '<span>' + day + '日</span>'; }).join('') +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：TOP 支出 */

  function renderTop() {
    var list = periodTransactions();
    var items = stats.top(list, 5, 'expense');

    if (!items.length) {
      dom.render(
        els.top,
        '<h2 class="card__heading mb-2">TOP 5 支出</h2>' +
        '<div class="empty">' +
          dom.icon('receipt_long', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">' + dom.escape(periodTitle() + '没有支出记录') + '</p>' +
        '</div>'
      );
      return;
    }

    dom.render(
      els.top,
      '<div class="flex items-center justify-between gap-2 mb-2">' +
        '<h2 class="card__heading">TOP 5 支出</h2>' +
        '<span class="stat__label">单笔最高 · 点击查看详情</span>' +
      '</div>' +
      '<div class="top-list">' +
        items.map(function (tx, index) {
          var category = JZ.mock.categoryMap[tx.categoryId] || { name: '未分类', icon: '❓', token: 'other' };
          return (
            '<button type="button" class="top-list__item" data-tx-id="' + dom.escape(tx.id) + '">' +
              '<span class="top-list__rank">' + (index + 1) + '</span>' +
              '<span class="row__icon" style="--cat:var(--cat-' + dom.escape(category.token) + ')" aria-hidden="true">' +
                dom.escape(category.icon) +
              '</span>' +
              '<span class="row__text flex-1">' +
                '<span class="row__title"><span>' + dom.escape(tx.note || category.name) + '</span></span>' +
                '<span class="row__meta">' + dom.escape(date.slashDate(tx.date) + ' · ' + category.name) + '</span>' +
              '</span>' +
              '<span class="row__amount">' + money.format(-tx.amount, { symbol: SYMBOL }) + '</span>' +
            '</button>'
          );
        }).join('') +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：空页面 */

  function renderEmptyPage() {
    var html =
      '<div class="card empty" style="grid-column:1 / -1">' +
        '<span class="empty__icon" aria-hidden="true">📊</span>' +
        '<p class="empty__title">' + dom.escape(date.periodLabel(state.period) + '还没有任何账单') + '</p>' +
        '<p class="empty__desc">记一笔之后，这里会出现分类占比、每日趋势与 TOP 支出</p>' +
        '<button class="btn btn--primary" type="button" data-action="open-record">记一笔</button>' +
      '</div>';

    dom.render(els.stats, html);
    els.donut.hidden = true;
    els.ranking.hidden = true;
    els.trend.hidden = true;
    els.top.hidden = true;
  }

  /* ------------------------------------------------------------ 主渲染 */

  function syncControls() {
    els.monthLabel.textContent = date.periodLabel(state.period);
    Array.prototype.forEach.call(els.typeButtons, function (btn) {
      var isActive = btn.getAttribute('data-type') === state.type;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function render() {
    // 货币符号可能被「我的」页切换过，每次渲染重新读取（FR-07.1）
    SYMBOL = store.state.settings.currencySymbol;
    syncControls();

    // PRD §6.5.4：当月无任何账单时全页空状态，不显示图表与 0 值卡片
    if (!periodTransactions().length) {
      renderEmptyPage();
      return;
    }

    els.donut.hidden = false;
    els.ranking.hidden = false;
    els.trend.hidden = false;
    els.top.hidden = false;

    renderStats();
    renderCategory();
    renderTrend();
    renderTop();
  }

  /* ------------------------------------------------------------ 事件 */

  function bind() {
    els.stats = document.querySelector('[data-report-stats]');
    els.donut = document.querySelector('[data-donut-card]');
    els.ranking = document.querySelector('[data-ranking-card]');
    els.trend = document.querySelector('[data-trend-card]');
    els.top = document.querySelector('[data-top-card]');
    els.monthLabel = document.querySelector('[data-month-label]');
    els.typeButtons = document.querySelectorAll('[data-report-type] [data-type]');

    document.addEventListener('click', function (event) {
      var nav = event.target.closest('[data-month-nav]');
      if (nav) {
        state.period = date.shiftPeriod(state.period, parseInt(nav.getAttribute('data-month-nav'), 10));
        render();
        return;
      }

      var typeBtn = event.target.closest('[data-report-type] [data-type]');
      if (typeBtn) {
        state.type = typeBtn.getAttribute('data-type');
        render();
        return;
      }

      // FR-05.16：点击某根柱子查看当日明细
      var bar = event.target.closest('.trend__bar');
      if (bar) {
        window.location.href = JZ.routes.build('home', { date: bar.getAttribute('data-date') });
        return;
      }

      // FR-05.18：点击 TOP 支出进入详情（复用记一笔抽屉的编辑模式）
      var txRow = event.target.closest('[data-tx-id]');
      if (txRow) {
        JZ.recordDrawer.openById(txRow.getAttribute('data-tx-id'));
      }
    });

    document.addEventListener('jz:data-changed', render);
  }

  /* ------------------------------------------------------------ 启动 */

  function init() {
    var query = JZ.routes.query();
    if (query.period && /^\d{4}-\d{2}$/.test(query.period)) state.period = query.period;
    if (query.type === 'expense' || query.type === 'income') state.type = query.type;

    JZ.shell.init();
    bind();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
