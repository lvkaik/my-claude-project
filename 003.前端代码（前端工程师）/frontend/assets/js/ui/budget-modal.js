/* ==========================================================================
   预算编辑（全局模态框）
   --------------------------------------------------------------------------
   PRD §5.3 P7「预算编辑：全局覆盖层」，一个组件覆盖三种场景：
   - 编辑月度总预算      JZ.budgetModal.open({ period })
   - 编辑某个分类预算    JZ.budgetModal.open({ period, categoryId })
   - 新增分类预算        JZ.budgetModal.open({ period, isNew: true })

   覆盖的需求：
   FR-04.6  仅为支出分类设置分类预算
   FR-04.7  分类预算可修改、删除
   FR-04.10 修改仅影响当月，下月自动沿用
   FR-04.12 调整后进度与日均可用立即重算（写库后派发 jz:data-changed）
   §6.4.5   预算金额最小 1 元，不允许为 0
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;
  var money = JZ.money;
  var store = JZ.store;
  var date = JZ.date;

  var TOTAL_CHIPS = ['3000', '5000', '8000', '10000'];
  var CATEGORY_CHIPS = ['500', '1000', '1500', '2000', '3000'];

  /** 本月已用金额：用于在弹窗里提示「调整后日均可用将实时重算」 */
  function spentOf(period, categoryId) {
    var list = JZ.stats.inPeriod(store.state.transactions, period)
      .filter(function (t) { return t.type === 'expense'; });
    if (categoryId) {
      list = list.filter(function (t) { return t.categoryId === categoryId; });
    }
    return money.sum(list);
  }

  /** 还能新增预算的支出分类 */
  function availableCategories(period) {
    var taken = {};
    store.budgetsOf(period).forEach(function (b) {
      if (b.categoryId) taken[b.categoryId] = true;
    });
    return JZ.mock.categories.filter(function (c) {
      return c.type === 'expense' && !c.archived && !taken[c.id];
    });
  }

  /**
   * @param {{period:string, categoryId?:string, isNew?:boolean}} options
   */
  function open(options) {
    var opts = options || {};
    var period = opts.period;
    var isNew = !!opts.isNew;
    var categoryId = isNew ? null : (opts.categoryId || null);
    var isTotal = !categoryId && !isNew;

    var existing = isNew ? null : store.getBudget(period, categoryId);
    var symbol = store.state.settings.currencySymbol;
    var spent = spentOf(period, categoryId);

    var title = isTotal
      ? '编辑月度总预算'
      : isNew ? '新增分类预算' : '编辑分类预算';

    JZ.overlay.open({
      size: 'sm',
      title: title,
      subtitle: date.periodLabel(period) + (isTotal ? '' : ' · 分类预算'),
      labelId: 'budget-modal-title',
      body:
        (isNew
          ? '<label class="field">' +
              '<span class="field__icon" aria-hidden="true">🏷️</span>' +
              '<select data-budget-category aria-label="选择分类">' +
                availableCategories(period).map(function (c) {
                  return '<option value="' + dom.escape(c.id) + '">' +
                    dom.escape(c.icon + ' ' + c.name) + '</option>';
                }).join('') +
              '</select>' +
            '</label>'
          : '') +

        '<div>' +
          '<div class="amount-field" data-amount-field>' +
            '<span class="amount-field__symbol">' + dom.escape(symbol) + '</span>' +
            '<input class="amount-field__input" data-amount-input type="text" inputmode="decimal"' +
              ' autocomplete="off" placeholder="0.00" data-autofocus aria-label="预算金额">' +
          '</div>' +
          '<p class="record-amount-hint">' +
            '<span class="text-label-sm text-on-surface-variant" data-budget-hint></span>' +
            '<span class="record-amount-preview tabular-nums" data-amount-preview></span>' +
          '</p>' +
        '</div>' +

        '<div class="budget-chips" data-chips>' +
          (isTotal ? TOTAL_CHIPS : CATEGORY_CHIPS).map(function (amount) {
            return '<button type="button" class="chip chip--button tabular-nums" data-chip="' +
              amount + '">' + dom.escape(symbol + money.groupDigits(+amount)) + '</button>';
          }).join('') +
        '</div>' +

        '<div class="notice notice--info">' +
          dom.icon('info', { size: 18, className: 'notice__icon' }) +
          '<div class="notice__body">' +
            '修改仅影响 ' + dom.escape(date.periodLabel(period)) +
            ' 预算，下月将自动沿用此金额' +
          '</div>' +
        '</div>',

      footer:
        (!isTotal && !isNew
          ? '<button class="btn btn--danger" type="button" data-budget-delete>' +
              dom.icon('delete', { size: 18 }) + '<span>删除</span>' +
            '</button>'
          : '') +
        '<button class="btn btn--secondary" style="flex:1" type="button" data-overlay-dismiss>取消</button>' +
        '<button class="btn btn--primary" style="flex:1" type="button" data-budget-save>保存预算</button>',

      onMount: function (panel, close) {
        var amountInput = panel.querySelector('[data-amount-input]');
        var amountField = panel.querySelector('[data-amount-field]');
        var preview = panel.querySelector('[data-amount-preview]');
        var hint = panel.querySelector('[data-budget-hint]');
        var saveBtn = panel.querySelector('[data-budget-save]');
        var categorySelect = panel.querySelector('[data-budget-category]');

        var raw = existing ? money.format(existing.amount, { symbol: '' }).replace(/,/g, '') : '';

        function refresh() {
          var result = money.evaluate(amountInput.value);
          var message = '';
          var tone = 'is-muted';
          var canSave = false;

          if (result.empty) {
            message = '';
          } else if (result.error) {
            message = result.error === 'too-large' ? '超出金额上限' : '金额格式不正确';
            tone = 'is-error';
          } else if (result.negative) {
            message = '金额不能为负';
            tone = 'is-error';
          } else if (result.cents === 0) {
            message = '预算最小为 ' + money.format(100, { symbol: symbol });
            tone = 'is-error';
          } else {
            var next = JZ.stats.budgetProgress({
              amount: result.cents,
              spent: spent,
              period: period,
              today: JZ.mock.today
            });
            message = next.state === 'over'
              ? '调整后将超支 ' + money.format(next.over, { symbol: symbol })
              : '调整后日均可用 ' + money.format(next.dailyAllowance, { symbol: symbol });
            tone = next.state === 'over' ? 'is-error' : 'is-valid';
            canSave = true;
          }

          preview.textContent = message;
          preview.className = 'record-amount-preview tabular-nums ' + tone;
          amountField.classList.toggle('is-invalid', tone === 'is-error');
          saveBtn.disabled = !canSave;

          hint.textContent = '当前本月已用 ' + money.format(spent, { symbol: symbol });
        }

        amountInput.addEventListener('input', function () {
          amountInput.value = amountInput.value.replace(/[^0-9.+\-]/g, '');
          refresh();
        });

        panel.addEventListener('click', function (event) {
          var chip = event.target.closest('[data-chip]');
          if (!chip) return;
          amountInput.value = chip.getAttribute('data-chip');
          refresh();
          amountInput.focus();
        });

        saveBtn.addEventListener('click', function () {
          if (saveBtn.disabled) return;
          var result = money.evaluate(amountInput.value);
          var targetCategoryId = isNew
            ? (categorySelect ? categorySelect.value : null)
            : categoryId;

          if (isNew && !targetCategoryId) return;

          store.setBudget(period, targetCategoryId, result.cents);
          close('saved');
        });

        var deleteBtn = panel.querySelector('[data-budget-delete]');
        if (deleteBtn) {
          deleteBtn.addEventListener('click', function () {
            var category = JZ.mock.categoryMap[categoryId];
            var removed = store.getBudget(period, categoryId);
            store.removeBudget(period, categoryId);
            close('deleted');

            JZ.toast.show({
              message: '已删除「' + (category ? category.name : '分类') + '」预算 · 撤销',
              actionLabel: '撤销',
              duration: 5000,
              onAction: function () {
                store.setBudget(period, categoryId, removed.amount);
              }
            });
          });
        }

        amountInput.value = money.formatExpressionInput(raw);
        refresh();
      }
    });
  }

  JZ.budgetModal = { open: open, availableCategories: availableCategories };
})(window.JZ = window.JZ || {});
