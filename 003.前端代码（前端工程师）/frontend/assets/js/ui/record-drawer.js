/* ==========================================================================
   记一笔 / 编辑账单（全局抽屉）
   --------------------------------------------------------------------------
   PRD §6.1 模块 01，是全产品最核心的流程，设计目标是「3 次点击、10 秒内完成」。
   同一个组件同时承担两个角色（FR-02.17 要求编辑复用同一套表单）：
   - 新增：JZ.recordDrawer.open()
   - 编辑：JZ.recordDrawer.open({ transaction })

   覆盖的需求：
   FR-01.1 移动端自定义数字键盘，不调用系统键盘
   FR-01.2 键盘支持 + / - 运算
   FR-01.3 金额实时千分位、右对齐、大字号
   FR-01.4 金额为 0 / 空 / 非法时「保存」置灰
   FR-01.5 桌面端可直接用实体键盘
   FR-01.6 唤起时金额自动聚焦
   FR-01.7 最近使用的 1~2 个分类排在最前并高亮
   FR-01.8 切换支出/收入时分类列表同步切换
   FR-01.9 备注提供该分类最近 5 条历史备注
   FR-01.12 有未保存内容时关闭前提示
   FR-01.14 保存后更新分类/支付方式默认值
   FR-02.18 删除走撤销机制，不做二次确认
   ========================================================================== */
(function (JZ) {
  'use strict';

  var dom = JZ.dom;
  var money = JZ.money;
  var store = JZ.store;

  /**
   * 触屏设备才显示自定义数字键盘（FR-01.1）。
   * 每次打开时重新判断，兼容二合一设备在触控 / 键鼠模式之间切换。
   */
  function useNumpad() {
    return window.matchMedia('(pointer: coarse)').matches;
  }

  var NUMPAD_KEYS = [
    ['7', '8', '9', 'back'],
    ['4', '5', '6', '+'],
    ['1', '2', '3', '-'],
    ['.', '0', '00', 'clear']
  ];

  /* ------------------------------------------------------------ 辅助 */

  function categoriesOf(type) {
    return JZ.mock.categories
      .filter(function (c) { return c.type === type && !c.archived; })
      .sort(function (a, b) { return a.order - b.order; });
  }

  /** 最近使用的 1~2 个分类（FR-01.7） */
  function recentCategoryIds(type) {
    var ids = [];
    store.state.transactions
      .slice()
      .sort(function (a, b) { return b.createdAt - a.createdAt; })
      .forEach(function (t) {
        if (t.type !== type || ids.indexOf(t.categoryId) !== -1) return;
        var category = JZ.mock.categoryMap[t.categoryId];
        if (category && !category.archived) ids.push(t.categoryId);
      });
    return ids.slice(0, 2);
  }

  /** 该分类最近 5 条历史备注（FR-01.9） */
  function recentNotes(categoryId) {
    var seen = {};
    var notes = [];
    store.state.transactions
      .slice()
      .sort(function (a, b) { return b.createdAt - a.createdAt; })
      .forEach(function (t) {
        if (t.categoryId !== categoryId || !t.note) return;
        if (seen[t.note]) return;
        seen[t.note] = true;
        notes.push(t.note);
      });
    return notes.slice(0, 5);
  }

  function defaultCategoryId(type) {
    var settings = store.state.settings;
    var preferred = type === 'expense'
      ? settings.lastUsedCategoryId
      : settings.lastUsedIncomeCategoryId;
    var available = categoriesOf(type).map(function (c) { return c.id; });
    return available.indexOf(preferred) !== -1 ? preferred : available[0];
  }

  /** 金额输入的字符级净化：小数最多 2 位、整数最多 8 位 */
  function sanitizeAmount(raw) {
    var out = String(raw).replace(/[^0-9.+\-]/g, '');
    var before = out;
    out = out.replace(/(\.\d{2})\d+/g, '$1');                 // 小数最多 2 位
    out = out.replace(/\d{9,}/g, function (m) { return m.slice(0, 8); }); // 整数最多 8 位
    return { value: out, truncated: out !== before };
  }

  /* ------------------------------------------------------------ 渲染 */

  function categoryGridHtml(type, selectedId) {
    var recent = recentCategoryIds(type);
    var list = categoriesOf(type);

    // 最近使用的排到最前
    list.sort(function (a, b) {
      var ra = recent.indexOf(a.id);
      var rb = recent.indexOf(b.id);
      if (ra !== -1 && rb !== -1) return ra - rb;
      if (ra !== -1) return -1;
      if (rb !== -1) return 1;
      return a.order - b.order;
    });

    if (!list.length) {
      return (
        '<div class="notice notice--warning">' +
          dom.icon('warning', { size: 20, className: 'notice__icon' }) +
          '<div class="notice__body">该类型下暂无可用分类</div>' +
        '</div>'
      );
    }

    return (
      '<div class="category-grid" role="radiogroup" aria-label="分类">' +
      list.map(function (c) {
        var isSelected = c.id === selectedId;
        return (
          '<button type="button" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '"' +
          ' class="category-grid__item' + (isSelected ? ' is-active' : '') +
          (recent.indexOf(c.id) !== -1 ? ' is-recent' : '') + '"' +
          ' data-category-id="' + dom.escape(c.id) + '">' +
            '<span class="category-grid__emoji" aria-hidden="true">' + dom.escape(c.icon) + '</span>' +
            '<span>' + dom.escape(c.name) + '</span>' +
          '</button>'
        );
      }).join('') +
      '</div>'
    );
  }

  function numpadHtml() {
    if (!useNumpad()) return '';
    return (
      '<div class="numpad" data-numpad>' +
      NUMPAD_KEYS.map(function (row) {
        return row.map(function (key) {
          var isAction = key === 'back' || key === 'clear';
          var label = key === 'back' ? '退格' : key === 'clear' ? '清空' : key;
          var content = key === 'back'
            ? dom.icon('backspace', { size: 20 })
            : key === 'clear'
              ? dom.icon('clear_all', { size: 20 })
              : dom.escape(key);
          return (
            '<button type="button" class="numpad__key' + (isAction ? ' numpad__key--action' : '') + '"' +
            ' data-numpad-key="' + key + '" aria-label="' + dom.escape(label) + '">' +
              content +
            '</button>'
          );
        }).join('');
      }).join('') +
      '</div>'
    );
  }

  /* ------------------------------------------------------------ 打开 */

  /**
   * @param {{transaction?:Object}} [options] 传入 transaction 即进入编辑模式
   */
  function open(options) {
    var opts = options || {};
    var editing = !!opts.transaction;
    var today = JZ.mock.today;
    var symbol = store.state.settings.currencySymbol;

    var form = {
      type: editing ? opts.transaction.type : 'expense',
      amountRaw: editing ? money.format(opts.transaction.amount, { symbol: '' }).replace(/,/g, '') : '',
      categoryId: editing ? opts.transaction.categoryId : defaultCategoryId('expense'),
      date: editing ? opts.transaction.date : today,
      paymentMethodId: editing
        ? opts.transaction.paymentMethodId
        : store.state.settings.lastUsedPaymentMethodId,
      note: editing ? opts.transaction.note || '' : ''
    };

    var initial = JSON.stringify(form);
    var cleanup = null;

    var numpad = useNumpad();

    var entry = JZ.overlay.open({
      size: 'md',
      title: editing ? '编辑账单' : '记一笔',
      labelId: 'record-drawer-title',
      header: false,   // 头部含「支出/收入」分段控件，自己拼
      body:
        '<div class="record-head">' +
          '<h2 class="overlay-panel__title" id="record-drawer-title">' +
            (editing ? '编辑账单' : '记一笔') +
          '</h2>' +
          '<div class="segmented segmented--subtle" role="tablist" aria-label="收支类型">' +
            '<button type="button" role="tab" class="segmented__item" data-type="expense">支出</button>' +
            '<button type="button" role="tab" class="segmented__item" data-type="income">收入</button>' +
          '</div>' +
          '<button class="icon-btn" type="button" aria-label="关闭" data-overlay-dismiss>' +
            dom.icon('close', { size: 22 }) +
          '</button>' +
        '</div>' +

        '<div>' +
          '<div class="amount-field" data-amount-field>' +
            '<span class="amount-field__symbol">' + dom.escape(symbol) + '</span>' +
            '<input class="amount-field__input" id="record-amount" type="text"' +
              ' data-amount-input' +
              ' inputmode="' + (numpad ? 'none' : 'decimal') + '"' +
              (numpad ? ' readonly' : '') +
              ' autocomplete="off" placeholder="0.00" data-autofocus' +
              ' aria-label="金额，支持加减运算" aria-describedby="record-amount-hint">' +
          '</div>' +
          '<div class="record-amount-hint">' +
            '<span class="text-label-sm text-on-surface-variant" id="record-amount-hint">' +
              (numpad ? '可用下方键盘输入，支持 + / - 运算' : '支持键盘数字与 + / - 运算') +
            '</span>' +
            '<span class="record-amount-preview tabular-nums" data-amount-preview></span>' +
          '</div>' +
        '</div>' +

        '<div data-category-slot></div>' +

        '<div class="record-meta">' +
          '<label class="field">' +
            dom.icon('calendar_today', { size: 18, className: 'field__icon' }) +
            '<input type="date" data-date max="' + dom.escape(today) + '" aria-label="记账日期">' +
          '</label>' +
          '<label class="field">' +
            '<span class="field__icon" aria-hidden="true">💳</span>' +
            '<select data-payment aria-label="支付方式">' +
              '<option value="">不填</option>' +
              JZ.mock.paymentMethods.map(function (p) {
                return '<option value="' + dom.escape(p.id) + '">' +
                  dom.escape(p.icon + ' ' + p.name) + '</option>';
              }).join('') +
            '</select>' +
          '</label>' +
        '</div>' +

        '<div>' +
          '<label class="field">' +
            dom.icon('edit_note', { size: 18, className: 'field__icon' }) +
            '<input type="text" data-note maxlength="100" placeholder="添加备注（如：午饭、咖啡…）" aria-label="备注">' +
          '</label>' +
          '<div class="note-chips" data-note-chips></div>' +
        '</div>' +

        numpadHtml() +

        '<div class="record-actions">' +
          (editing
            ? '<button class="btn btn--danger" type="button" data-delete>' +
                dom.icon('delete', { size: 18 }) + '<span>删除</span>' +
              '</button>'
            : '') +
          '<button class="btn btn--primary btn--lg" style="flex:1" type="button" data-save>保存</button>' +
        '</div>',

      dismissible: false,   // 关闭需要先做「放弃这笔记录？」判断，由 mount 接管
      onMount: function (panel, close) { mount(panel, close); },
      onClose: function () { if (cleanup) cleanup(); }
    });

    /* ---------------------------------------------------------- 挂载后逻辑 */
    function mount(panel, close) {
      var amountInput = panel.querySelector('[data-amount-input]');
      var amountField = panel.querySelector('[data-amount-field]');
      var preview = panel.querySelector('[data-amount-preview]');
      var categorySlot = panel.querySelector('[data-category-slot]');
      var dateInput = panel.querySelector('[data-date]');
      var paymentSelect = panel.querySelector('[data-payment]');
      var noteInput = panel.querySelector('[data-note]');
      var noteChips = panel.querySelector('[data-note-chips]');
      var saveBtn = panel.querySelector('[data-save]');
      var typeTabs = panel.querySelectorAll('[data-type]');

      /* ---- 分类 ---- */
      function renderCategories() {
        dom.render(categorySlot, categoryGridHtml(form.type, form.categoryId));
      }

      /* ---- 备注建议 ---- */
      function renderNoteChips() {
        var notes = recentNotes(form.categoryId);
        if (!notes.length) {
          dom.render(noteChips, '');
          return;
        }
        dom.render(
          noteChips,
          '<span class="text-label-sm text-on-surface-variant">最近：</span>' +
          notes.map(function (note) {
            return '<button type="button" class="chip chip--button" data-note-chip="' +
              dom.escape(note) + '">' + dom.escape(note) + '</button>';
          }).join('')
        );
      }

      /* ---- 类型分段控件 ---- */
      function syncType() {
        Array.prototype.forEach.call(typeTabs, function (tab) {
          var isActive = tab.getAttribute('data-type') === form.type;
          tab.classList.toggle('is-active', isActive);
          tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
      }

      /* ---- 金额校验与预览 ---- */
      function refreshAmount() {
        var result = money.evaluate(form.amountRaw);
        var message = '';
        var tone = '';

        if (result.empty) {
          message = '';
        } else if (result.error === 'too-large') {
          message = '超出上限 ' + money.format(money.MAX_CENTS);
          tone = 'is-error';
        } else if (result.error === 'incomplete') {
          message = '请继续输入算式';
          tone = 'is-muted';
        } else if (result.error) {
          message = '金额格式不正确';
          tone = 'is-error';
        } else if (result.negative) {
          message = '金额不能为负';
          tone = 'is-error';
        } else if (result.cents === 0) {
          message = '金额需大于 0';
          tone = 'is-muted';
        } else {
          message = '= ' + money.format(result.cents, { symbol: symbol });
          tone = 'is-valid';
        }

        preview.textContent = message;
        preview.className = 'record-amount-preview tabular-nums ' + tone;

        var canSave = result.complete && !result.negative && result.cents > 0 &&
          !result.tooLarge && !!form.categoryId && !!form.date;
        saveBtn.disabled = !canSave;
        amountField.classList.toggle('is-invalid', tone === 'is-error');
      }

      /** 保持光标位置的千分位格式化（FR-01.3） */
      function applyThousands() {
        var before = amountInput.value;
        var caret = amountInput.selectionStart;
        var after = money.formatExpressionInput(before);
        if (after === before) return;

        var kept = before.slice(0, caret).replace(/,/g, '').length;
        amountInput.value = after;

        var pos = 0;
        var seen = 0;
        while (pos < after.length && seen < kept) {
          if (after.charAt(pos) !== ',') seen++;
          pos++;
        }
        try { amountInput.setSelectionRange(pos, pos); } catch (e) { /* readonly 时忽略 */ }
      }

      function onAmountChange() {
        var raw = amountInput.value;
        var cleaned = sanitizeAmount(raw);
        form.amountRaw = cleaned.value;

        // 净化结果必须写回输入框，否则超限截断只在预览里生效、输入框看起来没反应
        if (cleaned.value !== raw) {
          var caret = Math.min(amountInput.selectionStart || cleaned.value.length, cleaned.value.length);
          amountInput.value = cleaned.value;
          try { amountInput.setSelectionRange(caret, caret); } catch (e) { /* readonly 时忽略 */ }
        }

        if (cleaned.truncated) {
          amountField.classList.remove('is-shaking');
          void amountField.offsetWidth;               // 强制重排以重播动画
          amountField.classList.add('is-shaking');    // §6.1.6：超限时轻微抖动反馈
        }
        applyThousands();
        refreshAmount();
      }

      /* ---- 事件绑定 ---- */
      amountInput.addEventListener('input', onAmountChange);

      panel.addEventListener('click', function (event) {
        var typeTab = event.target.closest('[data-type]');
        if (typeTab) {
          var nextType = typeTab.getAttribute('data-type');
          if (nextType === form.type) return;
          form.type = nextType;
          form.categoryId = defaultCategoryId(nextType);   // FR-01.8
          syncType();
          renderCategories();
          renderNoteChips();
          return;
        }

        var categoryBtn = event.target.closest('[data-category-id]');
        if (categoryBtn) {
          form.categoryId = categoryBtn.getAttribute('data-category-id');
          renderCategories();
          renderNoteChips();
          refreshAmount();
          return;
        }

        var chip = event.target.closest('[data-note-chip]');
        if (chip) {
          form.note = chip.getAttribute('data-note-chip');
          noteInput.value = form.note;
          return;
        }

        var numpadKey = event.target.closest('[data-numpad-key]');
        if (numpadKey) {
          pressNumpad(numpadKey.getAttribute('data-numpad-key'));
          return;
        }
      });

      dateInput.addEventListener('change', function () {
        form.date = dateInput.value || today;
        refreshAmount();
      });
      paymentSelect.addEventListener('change', function () {
        form.paymentMethodId = paymentSelect.value || null;
      });
      noteInput.addEventListener('input', function () {
        form.note = noteInput.value;
      });

      /* ---- 数字键盘 ---- */
      function pressNumpad(key) {
        var raw = form.amountRaw;
        if (key === 'back') raw = raw.slice(0, -1);
        else if (key === 'clear') raw = '';
        else if (key === '00') raw = raw === '' || /[+\-.]$/.test(raw) ? raw : raw + '00';
        else if (key === '.') raw = /[0-9.]$/.test(raw) ? raw : raw + '.';
        else if (key === '+' || key === '-') raw = raw === '' ? raw : /[+\-.]$/.test(raw) ? raw.slice(0, -1) + key : raw + key;
        else raw += key;

        amountInput.value = raw;
        onAmountChange();
      }

      /* ---- 保存 / 删除 ---- */
      saveBtn.addEventListener('click', function () {
        var result = money.evaluate(form.amountRaw);
        if (saveBtn.disabled) return;

        var payload = {
          type: form.type,
          amount: result.cents,
          categoryId: form.categoryId,
          date: form.date,
          paymentMethodId: form.paymentMethodId,
          note: form.note.trim()
        };

        var saved = editing
          ? store.updateTransaction(opts.transaction.id, payload)
          : store.addTransaction(payload);

        close('saved');
        // FR-01.11：保存成功不弹 Toast；列表高亮已是反馈
        document.dispatchEvent(new CustomEvent('jz:record-saved', {
          detail: { transaction: saved, mode: editing ? 'edit' : 'create' }
        }));
      });

      var deleteBtn = panel.querySelector('[data-delete]');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', function () {
          var index = store.indexOfTransaction(opts.transaction.id);
          var removed = store.removeTransaction(opts.transaction.id);
          if (!removed) return;
          close('deleted');
          document.dispatchEvent(new CustomEvent('jz:record-deleted', { detail: { id: removed.id } }));

          // FR-02.18 / FR-02.19：撤销提示，5 秒；新提示会顶掉旧提示
          JZ.toast.show({
            message: '已删除 · 撤销',
            actionLabel: '撤销',
            duration: 5000,
            onAction: function () {
              store.restoreTransaction(removed, index);
              document.dispatchEvent(new CustomEvent('jz:record-restored', { detail: { id: removed.id } }));
            }
          });
        });
      }

      /* ---- 关闭前的未保存提示（FR-01.12） ----
         关闭按钮、遮罩点击、Esc 三条路径都走 requestClose，统一做脏检查。 */
      function requestClose() {
        if (JSON.stringify(form) === initial) {
          close('dismiss');
          return;
        }
        JZ.overlay.confirm({
          title: '放弃这笔记录？',
          message: '已输入的内容不会保存。',
          confirmLabel: '放弃',
          cancelLabel: '继续编辑',
          danger: true,
          onConfirm: function () { close('discard'); }
        });
      }

      panel.querySelectorAll('[data-overlay-dismiss]').forEach(function (btn) {
        btn.addEventListener('click', function (event) {
          event.stopPropagation();
          requestClose();
        });
      });

      var root = panel.parentNode;
      var backdrop = root.querySelector('.overlay-backdrop');
      if (backdrop) backdrop.addEventListener('click', requestClose);

      function onEscape(event) {
        if (event.key !== 'Escape') return;
        // 确认框打开时，Esc 交给确认框自己处理
        if (document.querySelectorAll('.overlay-root').length > 1) return;
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }
      document.addEventListener('keydown', onEscape, true);
      cleanup = function () { document.removeEventListener('keydown', onEscape, true); };

      /* ---- 初始化 ---- */
      amountInput.value = form.amountRaw;
      dateInput.value = form.date;
      paymentSelect.value = form.paymentMethodId || '';
      noteInput.value = form.note;
      syncType();
      renderCategories();
      renderNoteChips();
      applyThousands();
      refreshAmount();
      amountInput.focus();
    }

    return entry;
  }

  /** 按 ID 打开编辑抽屉 */
  function openById(id) {
    var tx = store.state.transactions.filter(function (t) { return t.id === id; })[0];
    if (!tx) return null;
    return open({ transaction: tx });
  }

  /* 全局入口：任何页面的「记一笔」按钮都派发 jz:open-record */
  document.addEventListener('jz:open-record', function (event) {
    open(event.detail || {});
  });

  JZ.recordDrawer = { open: open, openById: openById };
})(window.JZ = window.JZ || {});
