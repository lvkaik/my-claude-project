/* ==========================================================================
   明细（首页）
   --------------------------------------------------------------------------
   PRD §6.2 账单管理 + §6.4 预算首页卡片。

   覆盖的需求：
   FR-02.1  列表按日期倒序，组内按创建时间倒序
   FR-02.2  按日分组，组头显示日期 + 星期 + 当日收支合计
   FR-02.3  单条展示分类图标 / 分类名 / 备注 / 金额，收入为绿色并带 +
   FR-02.4  今天、昨天用相对标签
   FR-02.7  空状态：首次使用 / 筛选无结果 / 当月无账单
   FR-02.8~02.14  关键词搜索、类型、分类（多选）、支付方式（多选）、日期范围
   FR-02.15 筛选状态持久化到当前会话
   FR-02.16 点击记录打开详情并可编辑（复用记一笔抽屉）
   FR-01.10 新保存的账单在列表顶部高亮 3 秒
   FR-04.1 / FR-04.2 / FR-04.14  预算进度、日均可用、点击进入预算页

   深链参数（报表页跳转过来时使用）：
   ?period=2026-11   ?type=expense   ?q=咖啡   ?category=exp_food   ?date=2026-12-20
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
  var FILTER_KEY = 'jz.home.filters';

  /* ------------------------------------------------------------ 状态 */

  var filters = {
    period: CURRENT_PERIOD,
    q: '',
    type: 'all',
    categories: [],
    payments: [],
    range: 'month',      // month | last-month | last-3-months | custom
    start: '',
    end: ''
  };

  /** 刚保存的账单 ID，用于 3 秒高亮（FR-01.10） */
  var highlightId = null;

  var els = {};

  /* ------------------------------------------------------------ 状态读写 */

  /** 深链参数（报表页跳转过来）会覆盖会话里的筛选状态 */
  var DEEPLINK_KEYS = ['period', 'type', 'q', 'category', 'payment', 'date', 'range'];

  function applyQuery() {
    var query = JZ.routes.query();

    // 只要 URL 带了筛选参数，就从默认状态重新开始。否则报表页跳过来的
    // ?date=2026-12-20 会和会话里残留的「分类 = 居住」求交集，结果为空。
    var isDeepLink = DEEPLINK_KEYS.some(function (key) { return query[key] !== undefined; });
    if (isDeepLink) resetFilters();

    if (query.period && /^\d{4}-\d{2}$/.test(query.period)) filters.period = query.period;
    if (query.type && ['all', 'expense', 'income'].indexOf(query.type) !== -1) filters.type = query.type;
    if (query.q) filters.q = query.q;
    if (query.category) filters.categories = [query.category];
    if (query.payment) filters.payments = [query.payment];
    if (query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
      filters.range = 'custom';
      filters.start = query.date;
      filters.end = query.date;
    }
    if (query.range) filters.range = query.range;
  }

  function loadFilters() {
    try {
      var saved = JSON.parse(sessionStorage.getItem(FILTER_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        Object.keys(filters).forEach(function (key) {
          if (saved[key] !== undefined) filters[key] = saved[key];
        });
      }
    } catch (e) { /* 隐私模式下 sessionStorage 可能不可用 */ }
  }

  function saveFilters() {
    try {
      sessionStorage.setItem(FILTER_KEY, JSON.stringify(filters));
    } catch (e) { /* 忽略 */ }
  }

  function hasActiveFilters() {
    return Boolean(
      filters.q ||
      filters.type !== 'all' ||
      filters.categories.length ||
      filters.payments.length ||
      filters.range !== 'month'
    );
  }

  function resetFilters() {
    filters.q = '';
    filters.type = 'all';
    filters.categories = [];
    filters.payments = [];
    filters.range = 'month';
    filters.start = '';
    filters.end = '';
    saveFilters();
  }

  /* ------------------------------------------------------------ 区间与筛选 */

  function effectiveRange() {
    switch (filters.range) {
      case 'last-month':
        return date.monthRange(date.shiftPeriod(CURRENT_PERIOD, -1));
      case 'last-3-months':
        return {
          start: date.shiftPeriod(CURRENT_PERIOD, -2) + '-01',
          end: date.monthRange(CURRENT_PERIOD).end
        };
      case 'custom':
        if (filters.start && filters.end) return { start: filters.start, end: filters.end };
        return date.monthRange(filters.period);
      default:
        return date.monthRange(filters.period);
    }
  }

  function rangeLabel() {
    if (filters.range === 'month') return date.periodLabel(filters.period);
    var r = effectiveRange();
    return date.shortDate(r.start) + ' - ' + date.shortDate(r.end);
  }

  function isCurrentPeriod() {
    return filters.range === 'month' && filters.period === CURRENT_PERIOD;
  }

  function filteredTransactions() {
    var range = effectiveRange();
    var keyword = filters.q.trim().toLowerCase();

    return store.state.transactions.filter(function (t) {
      if (t.date < range.start || t.date > range.end) return false;
      if (filters.type !== 'all' && t.type !== filters.type) return false;
      if (filters.categories.length && filters.categories.indexOf(t.categoryId) === -1) return false;
      if (filters.payments.length && filters.payments.indexOf(t.paymentMethodId) === -1) return false;

      if (keyword) {
        var category = JZ.mock.categoryMap[t.categoryId];
        var haystack = ((t.note || '') + ' ' + (category ? category.name : '')).toLowerCase();
        if (haystack.indexOf(keyword) === -1) return false;
      }
      return true;
    });
  }

  /* ------------------------------------------------------------ 渲染：概览 */

  function renderOverview() {
    var range = effectiveRange();
    var list = stats.inRange(store.state.transactions, range.start, range.end);
    var s = stats.summary(list);
    var prefix = isCurrentPeriod() ? '本月' : '';

    dom.render(
      els.overview,
      '<div class="overview__head">' +
        '<span class="card__title">' + dom.escape(prefix + '收支概览') + '</span>' +
        '<span class="badge tabular-nums">' +
          dom.escape(prefix || rangeLabel()) + '结余 ' +
          money.format(s.balance, { symbol: SYMBOL, sign: 'always' }) +
        '</span>' +
      '</div>' +
      '<div class="overview__grid">' +
        '<div>' +
          '<p class="stat__label">' + dom.escape(prefix || rangeLabel()) + '支出</p>' +
          '<p class="stat__value">' + money.format(s.expense, { symbol: SYMBOL }) + '</p>' +
        '</div>' +
        '<div>' +
          '<p class="stat__label">' + dom.escape(prefix || rangeLabel()) + '收入</p>' +
          '<p class="stat__value stat__value--income">' + money.format(s.income, { symbol: SYMBOL }) + '</p>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：预算卡片 */

  /** 预算卡片文案前缀：当月用「本月」，其余用具体月份 */
  function budgetTitlePrefix() {
    return filters.period === CURRENT_PERIOD ? '本月' : date.periodLabel(filters.period);
  }

  var STATE_LABEL = { normal: '进度正常', warning: '接近超支', over: '已超支' };
  var STATE_BADGE = { normal: 'badge--normal', warning: 'badge--warning', over: 'badge--over' };
  var STATE_BAR = { normal: '', warning: 'progress__bar--warning', over: 'progress__bar--over' };

  function renderBudgetCard() {
    var budget = store.getBudget(filters.period, null);
    var href = JZ.routes.build('budget', { period: filters.period });
    els.budgetCard.setAttribute('href', href);

    if (!budget) {
      // PRD FR-04.5：未设置总预算时显示空状态与设置入口
      dom.render(
        els.budgetCard,
        '<div class="budget-card__head">' +
          '<span class="card__title">' + dom.escape(budgetTitlePrefix() + '预算') + '</span>' +
        '</div>' +
        '<div class="empty">' +
          dom.icon('savings', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">还没有设置月度预算</p>' +
          '<p class="empty__desc">给自己定个每月的花钱上限，超支时会提醒你</p>' +
          '<span class="btn btn--primary btn--sm">前往设置</span>' +
        '</div>'
      );
      return;
    }

    var spent = stats.summary(stats.inPeriod(store.state.transactions, filters.period)).expense;
    var p = stats.budgetProgress({
      amount: budget.amount,
      spent: spent,
      period: filters.period,
      today: TODAY
    });

    // FR-04.3：状态必须同时有文字说明，不能只靠颜色
    var statusText = p.state === 'over'
      ? STATE_LABEL.over + ' ' + money.format(p.over, { symbol: SYMBOL })
      : STATE_LABEL[p.state];

    dom.render(
      els.budgetCard,
      '<div class="budget-card__head">' +
        '<span class="card__title">' + dom.escape(budgetTitlePrefix() + '预算进度') + '</span>' +
        '<span class="stat__label tabular-nums">总预算 ' + money.format(p.budget, { symbol: SYMBOL }) + '</span>' +
      '</div>' +
      '<div>' +
        '<div class="budget-card__row">' +
          '<div class="flex items-baseline gap-2">' +
            '<span class="budget-card__percent">' + p.percent + '%</span>' +
            '<span class="badge ' + STATE_BADGE[p.state] + '">' + dom.escape(statusText) + '</span>' +
          '</div>' +
          '<span class="text-body-sm text-on-surface-variant tabular-nums">' +
            '已用 ' + money.format(p.spent, { symbol: SYMBOL }) +
            // FR-04.4：超支时「剩余」没有意义，改为直接给出超支金额
            (p.state === 'over'
              ? ' · 超支 ' + money.format(p.over, { symbol: SYMBOL })
              : ' · 剩余 ' + money.format(p.remaining, { symbol: SYMBOL })) +
          '</span>' +
        '</div>' +
        '<div class="progress mt-2" role="progressbar" aria-valuenow="' + p.percent + '"' +
          ' aria-valuemin="0" aria-valuemax="100" aria-label="预算使用率 ' + p.percent + '%">' +
          '<div class="progress__bar ' + STATE_BAR[p.state] + '" style="width:' + Math.min(p.percent, 100) + '%"></div>' +
        '</div>' +
      '</div>' +
      '<div class="budget-card__foot">' +
        '<span>' + dom.escape(budgetTitlePrefix()) +
          (p.daysRemaining === 0 ? '已结束' : '剩余 ' + p.daysRemaining + ' 天') +
        '</span>' +
        '<span class="tabular-nums">' +
          (p.state === 'over'
            ? '超支 <strong class="text-on-surface font-semibold">' + money.format(p.over, { symbol: SYMBOL }) + '</strong>'
            : p.daysRemaining === 0
              ? '已用 <strong class="text-on-surface font-semibold">' + money.format(p.spent, { symbol: SYMBOL }) + '</strong>'
              : '日均可用 <strong class="text-on-surface font-semibold">' + money.format(p.dailyAllowance, { symbol: SYMBOL }) + '</strong>') +
        '</span>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 渲染：筛选汇总 */

  function renderFilterSummary() {
    if (!hasActiveFilters()) {
      els.filterSummary.hidden = true;
      return;
    }
    var s = stats.summary(filteredTransactions());
    els.filterSummary.hidden = false;
    dom.render(
      els.filterSummary,
      '<span class="flex items-center gap-2 tabular-nums">' +
        dom.icon('filter_list', { size: 18 }) +
        '共 ' + s.count + ' 笔 · 支出合计 ' + money.format(s.expense, { symbol: SYMBOL }) +
        ' · 收入合计 ' + money.format(s.income, { symbol: SYMBOL }) +
      '</span>' +
      '<button class="btn btn--secondary btn--sm" type="button" data-clear-filters>清除筛选</button>'
    );
  }

  /* ------------------------------------------------------------ 渲染：列表 */

  function transactionRowHtml(tx) {
    var category = JZ.mock.categoryMap[tx.categoryId] || { name: '未分类', icon: '❓', token: 'other' };
    var payment = tx.paymentMethodId ? JZ.mock.paymentMethodMap[tx.paymentMethodId] : null;
    var isIncome = tx.type === 'income';

    return (
      '<button class="row' + (tx.id === highlightId ? ' is-highlight' : '') + '" type="button"' +
      ' data-tx-id="' + dom.escape(tx.id) + '"' +
      ' aria-label="' + dom.escape(category.name + ' ' + (tx.note || '') + ' ' +
        money.format(isIncome ? tx.amount : -tx.amount, { symbol: SYMBOL, sign: 'always' })) + '">' +
        '<span class="row__main">' +
          '<span class="row__icon" style="--cat:var(--cat-' + dom.escape(category.token) + ')" aria-hidden="true">' +
            dom.escape(category.icon) +
          '</span>' +
          '<span class="row__text">' +
            '<span class="row__title">' +
              '<span>' + dom.escape(category.name) + '</span>' +
              (payment ? '<span class="chip">' + dom.escape(payment.name) + '</span>' : '') +
            '</span>' +
            (tx.note ? '<span class="row__meta">' + dom.escape(tx.note) + '</span>' : '') +
          '</span>' +
        '</span>' +
        '<span class="row__amount' + (isIncome ? ' row__amount--income' : '') + '">' +
          // FR-02.3：支出显示 -¥32.00，收入显示 +¥5,000.00 并用绿色区分
          money.format(isIncome ? tx.amount : -tx.amount, { symbol: SYMBOL, sign: 'always' }) +
        '</span>' +
      '</button>'
    );
  }

  function groupHtml(group) {
    var parts = [];
    if (group.income) parts.push('收入 ' + money.format(group.income, { symbol: SYMBOL }));
    if (group.expense) parts.push('支出 ' + money.format(group.expense, { symbol: SYMBOL }));

    return (
      '<div class="list">' +
        '<div class="list__group-header">' +
          '<span>' + dom.escape(date.dayGroupLabel(group.date, TODAY)) + '</span>' +
          '<span class="list__group-total">' + dom.escape(parts.join(' · ')) + '</span>' +
        '</div>' +
        '<div class="list__items">' +
          group.items.map(transactionRowHtml).join('') +
        '</div>' +
      '</div>'
    );
  }

  function emptyStateHtml() {
    // PRD FR-02.7：区分「首次使用」「筛选无结果」「当月无账单」
    if (!store.state.transactions.length) {
      return (
        '<div class="card empty">' +
          '<span class="empty__icon" aria-hidden="true">📒</span>' +
          '<p class="empty__title">还没有记过账</p>' +
          '<p class="empty__desc">记下第一笔，开始看清钱花在哪了</p>' +
          '<button class="btn btn--primary" type="button" data-action="open-record">记第一笔</button>' +
        '</div>'
      );
    }
    if (hasActiveFilters()) {
      return (
        '<div class="card empty">' +
          dom.icon('search_off', { size: 40, className: 'empty__icon' }) +
          '<p class="empty__title">没有符合条件的账单</p>' +
          '<p class="empty__desc">试试放宽筛选条件，或换一个关键词</p>' +
          '<button class="btn btn--secondary" type="button" data-clear-filters>清除筛选</button>' +
        '</div>'
      );
    }
    return (
      '<div class="card empty">' +
        dom.icon('event_busy', { size: 40, className: 'empty__icon' }) +
        '<p class="empty__title">' + dom.escape(rangeLabel()) + '还没有记账</p>' +
        '<p class="empty__desc">换个月份看看，或者现在就记一笔</p>' +
        '<button class="btn btn--primary" type="button" data-action="open-record">记一笔</button>' +
      '</div>'
    );
  }

  function renderGroups() {
    var groups = stats.groupByDay(filteredTransactions());
    dom.render(els.groups, groups.length ? groups.map(groupHtml).join('') : emptyStateHtml());
  }

  /* ------------------------------------------------------------ 渲染：控件状态 */

  function syncControls() {
    els.monthLabel.textContent = rangeLabel();

    Array.prototype.forEach.call(els.typeButtons, function (btn) {
      var isActive = btn.getAttribute('data-type') === filters.type;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    if (els.search.value !== filters.q) els.search.value = filters.q;

    var count = filters.categories.length + filters.payments.length +
      (filters.range !== 'month' ? 1 : 0);
    els.filterCount.hidden = count === 0;
    els.filterCount.textContent = String(count);
  }

  function render() {
    // 货币符号可能被「我的」页切换过，每次渲染重新读取（FR-07.1）
    SYMBOL = store.state.settings.currencySymbol;
    syncControls();
    renderOverview();
    renderBudgetCard();
    renderFilterSummary();
    renderGroups();
  }

  /* ------------------------------------------------------------ 筛选面板 */

  function toggleChip(list, id) {
    var idx = list.indexOf(id);
    if (idx === -1) list.push(id);
    else list.splice(idx, 1);
  }

  function openFilterPanel() {
    var draft = {
      categories: filters.categories.slice(),
      payments: filters.payments.slice(),
      range: filters.range,
      start: filters.start,
      end: filters.end
    };

    var RANGE_OPTIONS = [
      { id: 'month', label: '本月' },
      { id: 'last-month', label: '上月' },
      { id: 'last-3-months', label: '近 3 个月' },
      { id: 'custom', label: '自定义' }
    ];

    function chipGroupHtml(title, options, selected, attr) {
      return (
        '<div class="filter-panel__group">' +
          '<p class="filter-panel__title">' + dom.escape(title) + '</p>' +
          '<div class="filter-panel__chips">' +
            options.map(function (o) {
              var on = selected.indexOf(o.id) !== -1;
              return '<button type="button" class="chip chip--button' + (on ? ' is-active' : '') + '"' +
                ' ' + attr + '="' + dom.escape(o.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                dom.escape(o.icon ? o.icon + ' ' + o.name : o.name) +
                '</button>';
            }).join('') +
          '</div>' +
        '</div>'
      );
    }

    function bodyHtml() {
      return (
        chipGroupHtml('分类（可多选）', JZ.mock.categories, draft.categories, 'data-draft-category') +
        chipGroupHtml('支付方式（可多选）', JZ.mock.paymentMethods, draft.payments, 'data-draft-payment') +
        '<div class="filter-panel__group">' +
          '<p class="filter-panel__title">日期范围</p>' +
          '<div class="filter-panel__chips">' +
            RANGE_OPTIONS.map(function (o) {
              var on = draft.range === o.id;
              return '<button type="button" class="chip chip--button' + (on ? ' is-active' : '') + '"' +
                ' data-draft-range="' + o.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                dom.escape(o.label) + '</button>';
            }).join('') +
          '</div>' +
          '<div class="filter-panel__dates mt-3" data-custom-dates' + (draft.range === 'custom' ? '' : ' hidden') + '>' +
            '<label class="field"><input type="date" data-draft-start value="' + dom.escape(draft.start || TODAY) + '" aria-label="开始日期"></label>' +
            '<label class="field"><input type="date" data-draft-end value="' + dom.escape(draft.end || TODAY) + '" aria-label="结束日期"></label>' +
          '</div>' +
        '</div>'
      );
    }

    JZ.overlay.open({
      size: 'sm',
      title: '筛选账单',
      labelId: 'filter-panel-title',
      body: '<div data-filter-body>' + bodyHtml() + '</div>',
      footer:
        '<button class="btn btn--ghost" type="button" data-filter-reset>重置</button>' +
        '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>取消</button>' +
        '<button class="btn btn--primary" style="flex:1" type="button" data-filter-apply>应用</button>',
      onMount: function (panel, close) {
        var body = panel.querySelector('[data-filter-body]');

        function rerender() {
          dom.render(body, bodyHtml());
        }

        panel.addEventListener('click', function (event) {
          var categoryChip = event.target.closest('[data-draft-category]');
          if (categoryChip) {
            toggleChip(draft.categories, categoryChip.getAttribute('data-draft-category'));
            rerender();
            return;
          }
          var paymentChip = event.target.closest('[data-draft-payment]');
          if (paymentChip) {
            toggleChip(draft.payments, paymentChip.getAttribute('data-draft-payment'));
            rerender();
            return;
          }
          var rangeChip = event.target.closest('[data-draft-range]');
          if (rangeChip) {
            draft.range = rangeChip.getAttribute('data-draft-range');
            rerender();
            return;
          }
          if (event.target.closest('[data-filter-reset]')) {
            draft.categories = [];
            draft.payments = [];
            draft.range = 'month';
            rerender();
            return;
          }
          if (event.target.closest('[data-filter-apply]')) {
            filters.categories = draft.categories;
            filters.payments = draft.payments;
            filters.range = draft.range;
            var startInput = panel.querySelector('[data-draft-start]');
            var endInput = panel.querySelector('[data-draft-end]');
            if (draft.range === 'custom' && startInput && endInput) {
              filters.start = startInput.value;
              filters.end = endInput.value > startInput.value ? endInput.value : startInput.value;
            }
            saveFilters();
            close('apply');
            render();
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------ 事件 */

  function shiftMonth(delta) {
    filters.period = date.shiftPeriod(filters.period, delta);
    filters.range = 'month';
    saveFilters();
    render();
  }

  function bind() {
    els.overview = document.querySelector('[data-overview]');
    els.budgetCard = document.querySelector('[data-budget-card]');
    els.filterSummary = document.querySelector('[data-filter-summary]');
    els.groups = document.querySelector('[data-groups]');
    els.monthLabel = document.querySelector('[data-month-label]');
    els.search = document.querySelector('[data-search]');
    els.typeButtons = document.querySelectorAll('[data-type-filter] [data-type]');
    els.filterCount = document.querySelector('[data-filter-count]');

    document.addEventListener('click', function (event) {
      var nav = event.target.closest('[data-month-nav]');
      if (nav) {
        shiftMonth(parseInt(nav.getAttribute('data-month-nav'), 10));
        return;
      }

      var typeBtn = event.target.closest('[data-type-filter] [data-type]');
      if (typeBtn) {
        filters.type = typeBtn.getAttribute('data-type');
        saveFilters();
        render();
        return;
      }

      if (event.target.closest('[data-open-filter]')) {
        openFilterPanel();
        return;
      }

      if (event.target.closest('[data-clear-filters]')) {
        resetFilters();
        render();
        return;
      }

      var row = event.target.closest('[data-tx-id]');
      if (row) {
        // FR-02.16 / FR-02.17：点击记录进详情并可编辑，复用记一笔抽屉
        JZ.recordDrawer.openById(row.getAttribute('data-tx-id'));
      }
    });

    els.search.addEventListener('input', function () {
      filters.q = els.search.value;
      saveFilters();
      renderFilterSummary();
      renderGroups();
    });

    document.addEventListener('jz:data-changed', render);

    document.addEventListener('jz:record-saved', function (event) {
      var tx = event.detail.transaction;
      if (!tx) return;

      // 跳到该账单所在月份并高亮（FR-01.10 / FR-02.22）
      filters.period = date.periodOf(tx.date);
      filters.range = 'month';
      highlightId = tx.id;
      render();

      var row = els.groups.querySelector('[data-tx-id="' + tx.id + '"]');
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(function () {
        highlightId = null;
        var current = els.groups.querySelector('.row.is-highlight');
        if (current) current.classList.remove('is-highlight');
      }, 3000);
    });
  }

  /* ------------------------------------------------------------ 启动 */

  function init() {
    loadFilters();
    applyQuery();     // URL 参数优先级最高（报表页深链过来时）
    saveFilters();
    // 深链进入时把 URL 里的筛选清掉，避免刷新后再次被当成深链重置
    if (DEEPLINK_KEYS.some(function (k) { return JZ.routes.query()[k] !== undefined; })) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    JZ.shell.init();
    bind();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.JZ = window.JZ || {});
