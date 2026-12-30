/* ==========================================================================
   会话内数据仓库（Store）
   --------------------------------------------------------------------------
   原型阶段不接 IndexedDB：数据来自 data/mock.js，本模块只负责在**当前页面
   会话内**做增删改，让「记一笔 / 编辑 / 删除」这些交互是真的能用的。

   ⚠️ 已知限制：账单与预算不做任何持久化，刷新页面或跳转到别的页面后改动会
   丢失。正式开发时把这里的读写换成 IndexedDB（PRD FR-09.7），上层 API 不变。
   例外：货币符号与主题属于「偏好」，会写 localStorage，以便跨页面跳转后仍生效。

   所有写操作都会派发 `jz:data-changed`，页面据此重绘。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var mock = JZ.mock;

  /** 主键用 UUID v4，不使用自增 ID（PRD §7.1：为第二版云同步预留） */
  function newId() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  var state = {
    transactions: mock.transactions.slice(),
    budgets: mock.budgets.slice(),
    settings: mock.settings
  };

  /* ------------------------------------------------------------ 设置
     账单数据是静态 mock（不持久化），但「偏好」类设置必须跨页面存活，
     否则在「我的」里把货币符号切成 $，跳回明细又变回 ¥，体验上是坏掉的。
     因此货币符号与主题一样落在 localStorage（主题见 ui/theme.js）。 */
  var CURRENCY_KEY = 'jz.currencySymbol';

  try {
    var savedCurrency = localStorage.getItem(CURRENCY_KEY);
    if (savedCurrency) state.settings.currencySymbol = savedCurrency;
  } catch (e) { /* 隐私模式下 localStorage 可能不可用 */ }

  function setCurrency(symbol) {
    state.settings.currencySymbol = symbol;
    try {
      localStorage.setItem(CURRENCY_KEY, symbol);
    } catch (e) { /* 忽略写入失败 */ }
    changed();
  }

  function changed() {
    document.dispatchEvent(new CustomEvent('jz:data-changed'));
  }

  /* ------------------------------------------------------------ 账单 */

  function addTransaction(input) {
    var now = Date.now();
    var tx = {
      id: newId(),
      type: input.type,
      amount: input.amount,              // 整数「分」
      categoryId: input.categoryId,
      date: input.date,
      paymentMethodId: input.paymentMethodId || null,
      note: (input.note || '').slice(0, 100),   // PRD §6.1.3：备注最长 100 字符
      createdAt: now,
      updatedAt: now
    };
    state.transactions.unshift(tx);

    // PRD FR-01.14：保存后更新默认值，供下次预填
    var settings = state.settings;
    if (tx.type === 'expense') settings.lastUsedCategoryId = tx.categoryId;
    else settings.lastUsedIncomeCategoryId = tx.categoryId;
    if (tx.paymentMethodId) settings.lastUsedPaymentMethodId = tx.paymentMethodId;

    changed();
    return tx;
  }

  function updateTransaction(id, patch) {
    var tx = state.transactions.filter(function (t) { return t.id === id; })[0];
    if (!tx) return null;

    Object.keys(patch).forEach(function (key) { tx[key] = patch[key]; });
    tx.note = (tx.note || '').slice(0, 100);
    tx.updatedAt = Date.now();
    changed();
    return tx;
  }

  /** 立即从列表移除；调用方负责用 restore 做撤销（PRD FR-02.18） */
  function removeTransaction(id) {
    var idx = -1;
    for (var i = 0; i < state.transactions.length; i++) {
      if (state.transactions[i].id === id) { idx = i; break; }
    }
    if (idx === -1) return null;
    var removed = state.transactions.splice(idx, 1)[0];
    changed();
    return removed;
  }

  /** 撤销删除：按原位置插回，保持列表顺序 */
  function restoreTransaction(tx, index) {
    var at = index == null ? 0 : index;
    state.transactions.splice(at, 0, tx);
    changed();
  }

  function indexOfTransaction(id) {
    for (var i = 0; i < state.transactions.length; i++) {
      if (state.transactions[i].id === id) return i;
    }
    return -1;
  }

  /* ------------------------------------------------------------ 预算 */

  function getBudget(period, categoryId) {
    return state.budgets.filter(function (b) {
      return b.period === period && (b.categoryId || null) === (categoryId || null);
    })[0] || null;
  }

  /** 新增或修改预算（PRD FR-04.12：调整后进度立即重算） */
  function setBudget(period, categoryId, amount) {
    var existing = getBudget(period, categoryId);
    if (existing) {
      existing.amount = amount;
      existing.updatedAt = Date.now();
    } else {
      state.budgets.push({
        id: newId(),
        period: period,
        categoryId: categoryId || null,
        amount: amount,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }
    changed();
    return getBudget(period, categoryId);
  }

  function removeBudget(period, categoryId) {
    var before = state.budgets.length;
    state.budgets = state.budgets.filter(function (b) {
      return !(b.period === period && (b.categoryId || null) === (categoryId || null));
    });
    if (state.budgets.length !== before) changed();
  }

  function budgetsOf(period) {
    return state.budgets.filter(function (b) { return b.period === period; });
  }

  /* ------------------------------------------------------------ 导出 */

  /** PRD FR-06.1：完整备份，含数据版本号与导出时间 */
  function exportBackup() {
    return {
      app: '简账',
      schemaVersion: mock.schemaVersion,
      exportedAt: Date.now(),
      transactions: state.transactions,
      categories: mock.categories,
      paymentMethods: mock.paymentMethods,
      budgets: state.budgets,
      settings: state.settings
    };
  }

  JZ.store = {
    state: state,
    newId: newId,
    setCurrency: setCurrency,
    addTransaction: addTransaction,
    updateTransaction: updateTransaction,
    removeTransaction: removeTransaction,
    restoreTransaction: restoreTransaction,
    indexOfTransaction: indexOfTransaction,
    getBudget: getBudget,
    setBudget: setBudget,
    removeBudget: removeBudget,
    budgetsOf: budgetsOf,
    exportBackup: exportBackup
  };
})(window.JZ = window.JZ || {});
