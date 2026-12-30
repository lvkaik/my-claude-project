/* ==========================================================================
   预算
   --------------------------------------------------------------------------
   PRD §6.4 模块 04。进度、日均可用、三档配色全部由 core/stats.js 计算，
   与首页预算卡片共用同一口径（FR-04.1 / FR-04.2）。

   覆盖的需求：
   FR-04.1  总预算进度条：已用 / 预算 / 使用百分比
   FR-04.2  剩余日均可用 = 剩余预算 ÷ 剩余天数（含今天）
   FR-04.3  三档配色 + 文字说明，不只靠颜色
   FR-04.4  超支时显示「已超支 ¥X」，日均可用替换为「超支 ¥X」
   FR-04.5  未设置总预算时显示空状态与设置入口
   FR-04.6  分类预算仅针对支出分类
   FR-04.7  分类预算可修改、删除
   FR-04.8  分类预算进度按该分类本月实际支出计算
   FR-04.9  支持切换月份查看历史预算
   FR-04.12 调整后进度与日均可用立即重算
   FR-04.13 分类预算之和大于总预算时给出提示（不强制限制）

   深链参数：?period=2026-11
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

  var state = { period: CURRENT_PERIOD };

  var els = {};

  var STATE_LABEL = { normal: '进度正常', warning: '接近超支', over: '已超支' };
  var STATE_BADGE = { normal: 'badge--normal', warning: 'badge--warning', over: 'badge--over' };
  var STATE_BAR = { normal: '', warning: 'progress__bar--warning', over: 'progress__bar--over' };
  var STATE_TEXT = { normal: 'text-state-normal', warning: 'text-state-warning', over: 'text-state-over' };

  /* ------------------------------------------------------------ 计算 */

  function periodTransactions() {
    return stats.inPeriod(store.state.transactions, state.period);
  }

  function totalSpent() {
    return stats.summary(periodTransactions()).expense;
  }

  /* ------------------------------------------------------------ 渲染：总预算 */

  function renderTotal() {
    var budget = store.getBudget(state.period, null);

    if (!budget) {
      // PRD FR-04.5：未设置总预算时显示空状态与设置入口
      dom.render(
        els.total,
        '<div class="card empty">' +
          dom.icon('savings', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">' + dom.escape(date.periodLabel(state.period)) + '还没有设置月度预算</p>' +
          '<p class="empty__desc">给自己定个每月的花钱上限，超支时会提醒你</p>' +
          '<button class="btn btn--primary" type="button" data-edit-total>设置月度预算</button>' +
        '</div>'
      );
      return;
    }

    var p = stats.budgetProgress({
      amount: budget.amount,
      spent: totalSpent(),
      period: state.period,
      today: TODAY
    });

    var statusText = p.state === 'over'
      ? STATE_LABEL.over + ' ' + money.format(p.over, { symbol: SYMBOL })
      : STATE_LABEL[p.state];

    dom.render(
      els.total,
      '<div class="card">' +
        '<div class="budget-total__head">' +
          '<div>' +
            '<p class="card__title mb-1">月度总预算</p>' +
            '<p class="budget-total__amount">' + money.format(p.budget, { symbol: SYMBOL }) + '</p>' +
          '</div>' +
          '<button class="btn btn--tonal" type="button" data-edit-total>' +
            dom.icon('edit', { size: 18 }) + '<span>编辑</span>' +
          '</button>' +
        '</div>' +

        '<div class="budget-total__progress-head">' +
          '<span class="text-body-md text-on-surface-variant">预算执行进度</span>' +
          '<span class="text-title-md font-semibold tabular-nums ' + STATE_TEXT[p.state] + '">' +
            p.percent + '%' +
          '</span>' +
        '</div>' +
        '<div class="progress" role="progressbar" aria-valuenow="' + p.percent + '"' +
          ' aria-valuemin="0" aria-valuemax="100" aria-label="预算使用率 ' + p.percent + '%">' +
          '<div class="progress__bar ' + STATE_BAR[p.state] + '" style="width:' + Math.min(p.percent, 100) + '%"></div>' +
        '</div>' +

        '<div class="budget-total__foot">' +
          '<span class="tabular-nums">' +
            '已用 <strong class="text-on-surface font-semibold">' + money.format(p.spent, { symbol: SYMBOL }) + '</strong>' +
            '<span class="mx-2" aria-hidden="true">·</span>' +
            // FR-04.4：超支时「剩余」没有意义，改为直接给出超支金额
            (p.state === 'over'
              ? '超支 <strong class="text-state-over font-semibold">' +
                  money.format(p.over, { symbol: SYMBOL }) + '</strong>'
              : '剩余 <strong class="text-on-surface font-semibold">' +
                  money.format(p.remaining, { symbol: SYMBOL }) + '</strong>') +
            '<span class="badge ml-2 ' + STATE_BADGE[p.state] + '">' + dom.escape(statusText) + '</span>' +
          '</span>' +
          '<span class="budget-daily' + (p.state === 'over' ? ' budget-daily--over' : '') + '">' +
            dom.icon(p.state === 'over' ? 'warning' : 'calendar_today', { size: 18 }) +
            // FR-04.4：超支时不再显示日均可用；已结束的月份也没有「剩余天数」可言
            (p.state === 'over'
              ? '超支 ' + money.format(p.over, { symbol: SYMBOL })
              : p.daysRemaining === 0
                ? '该月已结束'
                : '剩余 ' + p.daysRemaining + ' 天 · 日均可用 ' + money.format(p.dailyAllowance, { symbol: SYMBOL })) +
          '</span>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：分类预算 */

  function categoryBudgets() {
    return stats.categoryBudgets({
      transactions: periodTransactions(),
      budgets: store.budgetsOf(state.period),
      period: state.period,
      today: TODAY,
      categoryMap: JZ.mock.categoryMap
    });
  }

  function renderCategories() {
    var items = categoryBudgets();
    els.count.textContent = items.length ? '共 ' + items.length + ' 个分类' : '';

    // FR-04.13：分类预算之和大于总预算时提示，但不强制限制
    var totalBudget = store.getBudget(state.period, null);
    var sum = money.sum(store.budgetsOf(state.period).filter(function (b) { return b.categoryId; }));
    var overAllocated = totalBudget && sum > totalBudget.amount;

    var notice = overAllocated
      ? '<div class="notice notice--warning mb-4">' +
          dom.icon('info', { size: 20, className: 'notice__icon' }) +
          '<div class="notice__body">' +
            '分类预算合计 ' + money.format(sum, { symbol: SYMBOL }) +
            '，已超过月度总预算 ' + money.format(totalBudget.amount, { symbol: SYMBOL }) +
            '。不强制限制，但请确认这是你的预期。' +
          '</div>' +
        '</div>'
      : '';

    if (!items.length) {
      dom.render(
        els.grid,
        notice +
        '<div class="card empty" style="grid-column:1 / -1">' +
          dom.icon('category', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">还没有分类预算</p>' +
          '<p class="empty__desc">给重点分类单独设个上限，超支时更早发现</p>' +
        '</div>'
      );
      return;
    }

    dom.render(
      els.grid,
      notice +
      items.map(function (item) {
        var category = item.category || { name: '未分类', icon: '❓', token: 'other' };
        return (
          '<article class="card card--compact card--interactive">' +
            '<div class="budget-item__head">' +
              '<div class="budget-item__name">' +
                '<span class="row__icon" style="--cat:var(--cat-' + dom.escape(category.token) + ')" aria-hidden="true">' +
                  dom.escape(category.icon) +
                '</span>' +
                '<div>' +
                  '<h3 class="budget-item__title">' + dom.escape(category.name) + '</h3>' +
                  '<p class="budget-item__figures">' +
                    money.format(item.spent, { symbol: SYMBOL }) + ' / ' + money.format(item.budget, { symbol: SYMBOL }) +
                  '</p>' +
                '</div>' +
              '</div>' +
              '<div class="budget-item__actions">' +
                '<button class="icon-btn" type="button" data-edit-category="' +
                  dom.escape(item.categoryId) + '" aria-label="编辑' + dom.escape(category.name) + '预算">' +
                  dom.icon('edit', { size: 18 }) +
                '</button>' +
                '<button class="icon-btn icon-btn--danger" type="button" data-delete-category="' +
                  dom.escape(item.categoryId) + '" aria-label="删除' + dom.escape(category.name) + '预算">' +
                  dom.icon('delete', { size: 18 }) +
                '</button>' +
              '</div>' +
            '</div>' +

            '<div class="budget-item__rate">' +
              '<span class="stat__label">使用率</span>' +
              // FR-04.3：状态必须同时有文字说明，不能只靠颜色传达
              '<span class="budget-item__rate-value ' + STATE_TEXT[item.state] + '">' +
                item.percent + '%' +
                (item.state === 'normal' ? '' : ' · ' + STATE_LABEL[item.state]) +
              '</span>' +
            '</div>' +
            '<div class="progress" role="progressbar" aria-valuenow="' + item.percent + '"' +
              ' aria-valuemin="0" aria-valuemax="100"' +
              ' aria-label="' + dom.escape(category.name) + '预算使用率 ' + item.percent + '%">' +
              '<div class="progress__bar ' + STATE_BAR[item.state] + '" style="width:' + Math.min(item.percent, 100) + '%"></div>' +
            '</div>' +

            (item.state === 'over'
              ? '<p class="budget-item__over">' + dom.icon('warning', { size: 14 }) +
                  '超支 ' + money.format(item.over, { symbol: SYMBOL }) + '</p>'
              : '') +
          '</article>'
        );
      }).join('')
    );
  }

  /* ------------------------------------------------------------ 主渲染 */

  function render() {
    // 货币符号可能被「我的」页切换过，每次渲染重新读取（FR-07.1）
    SYMBOL = store.state.settings.currencySymbol;
    els.monthLabel.textContent = date.periodLabel(state.period) + ' 预算';
    els.periodRange.textContent = '预算周期：' + date.periodRangeLabel(state.period);

    // 「新增分类预算」没有可选分类时置灰（FR-04.6：仅支出分类，且不重复设置）
    els.addButton.disabled = JZ.budgetModal.availableCategories(state.period).length === 0;

    renderTotal();
    renderCategories();
  }

  /* ------------------------------------------------------------ 事件 */

  function bind() {
    els.total = document.querySelector('[data-total-budget]');
    els.grid = document.querySelector('[data-category-grid]');
    els.count = document.querySelector('[data-category-count]');
    els.monthLabel = document.querySelector('[data-month-label]');
    els.periodRange = document.querySelector('[data-period-range]');
    els.addButton = document.querySelector('[data-add-category-budget]');

    document.addEventListener('click', function (event) {
      var nav = event.target.closest('[data-month-nav]');
      if (nav) {
        state.period = date.shiftPeriod(state.period, parseInt(nav.getAttribute('data-month-nav'), 10));
        render();
        return;
      }

      if (event.target.closest('[data-edit-total]')) {
        JZ.budgetModal.open({ period: state.period });
        return;
      }

      if (event.target.closest('[data-add-category-budget]')) {
        JZ.budgetModal.open({ period: state.period, isNew: true });
        return;
      }

      var editBtn = event.target.closest('[data-edit-category]');
      if (editBtn) {
        JZ.budgetModal.open({
          period: state.period,
          categoryId: editBtn.getAttribute('data-edit-category')
        });
        return;
      }

      var deleteBtn = event.target.closest('[data-delete-category]');
      if (deleteBtn) {
        deleteCategoryBudget(deleteBtn.getAttribute('data-delete-category'));
      }
    });

    document.addEventListener('jz:data-changed', render);
  }

  /** FR-04.7：删除分类预算走撤销机制，与账单删除保持一致 */
  function deleteCategoryBudget(categoryId) {
    var category = JZ.mock.categoryMap[categoryId];
    var removed = store.getBudget(state.period, categoryId);
    if (!removed) return;

    store.removeBudget(state.period, categoryId);

    JZ.toast.show({
      message: '已删除「' + (category ? category.name : '分类') + '」预算 · 撤销',
      actionLabel: '撤销',
      duration: 5000,
      onAction: function () {
        store.setBudget(state.period, categoryId, removed.amount);
      }
    });
  }

  /* ------------------------------------------------------------ 启动 */

  function init() {
    var query = JZ.routes.query();
    if (query.period && /^\d{4}-\d{2}$/.test(query.period)) state.period = query.period;

    JZ.shell.init();
    bind();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
