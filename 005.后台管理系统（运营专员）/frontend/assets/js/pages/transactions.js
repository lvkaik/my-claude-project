/* ==========================================================================
   账单流水页（PRD A04）
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var defaultRange = fmt.monthRange(fmt.currentMonth());
  var state = {
    user: '', type: '', categoryId: '', paymentMethodId: '',
    dateFrom: defaultRange.start, dateTo: defaultRange.end,
    amountMinCents: '', amountMaxCents: '', note: '',
    sortBy: 'transDate', sortDir: 'desc',
    page: 1, pageSize: 20
  };
  var lookups = { categories: [], paymentMethods: [] };
  var els = {};

  function filterParams() {
    var out = {
      user: state.user,
      type: state.type,
      categoryId: state.categoryId,
      paymentMethodId: state.paymentMethodId,
      dateFrom: state.dateFrom,
      dateTo: state.dateTo,
      amountMinCents: state.amountMinCents,
      amountMaxCents: state.amountMaxCents,
      note: state.note,
      sortBy: state.sortBy,
      sortDir: state.sortDir
    };
    return out;
  }

  function renderCategoryOptions() {
    var type = state.type;
    var list = lookups.categories.filter(function (c) { return !type || c.type === type; })
      .map(function (c) {
        return {
          value: c.id,
          label: (c.type === 'expense' ? '[支出] ' : '[收入] ') + (c.icon ? c.icon + ' ' : '') + c.name + (c.archived ? '（已停用）' : '')
        };
      });
    els.form.elements.categoryId.innerHTML = ui.optionsHtml(list, state.categoryId, '全部分类');
  }

  function fillLookups() {
    var pmList = lookups.paymentMethods.map(function (p) {
      return { value: p.id, label: (p.icon ? p.icon + ' ' : '') + p.name + (p.archived ? '（已停用）' : '') };
    });
    els.form.elements.paymentMethodId.innerHTML = '<option value="">全部</option><option value="none">未指定</option>' + ui.optionsHtml(pmList, state.paymentMethodId);
    renderCategoryOptions();
  }

  function fillForm() {
    var f = els.form.elements;
    f.user.value = state.user;
    f.type.value = state.type;
    f.paymentMethodId.value = state.paymentMethodId;
    f.dateFrom.value = state.dateFrom;
    f.dateTo.value = state.dateTo;
    f.note.value = state.note;
    f.sortBy.value = state.sortBy;
    f.sortDir.value = state.sortDir;
    f.amountMin.value = state.amountMinCents === '' ? '' : (Number(state.amountMinCents) / 100).toFixed(2);
    f.amountMax.value = state.amountMaxCents === '' ? '' : (Number(state.amountMaxCents) / 100).toFixed(2);
    renderCategoryOptions();
    fillExportState();
  }

  function fillExportState() {
    if (els.exportBtn) els.exportBtn.hidden = !JZA.session.isAdmin();
  }

  function summaryHtml(summary) {
    return '<span>账单 <strong>' + fmt.int(summary.txCount) + '</strong> 笔</span>' +
      '<span>支出合计 <strong class="expense">' + fmt.money(summary.expenseCents) + '</strong></span>' +
      '<span>收入合计 <strong class="income">' + fmt.money(summary.incomeCents) + '</strong></span>' +
      '<span>结余 <strong>' + fmt.money(summary.balanceCents) + '</strong></span>';
  }

  function rowHtml(tx) {
    var typeTag = '<span class="type-tag type-tag--' + tx.type + '">' + dom.escape(fmt.typeLabel(tx.type)) + '</span>';
    var catColor = JZA.chart.colorOf({ categoryToken: tx.categoryToken, color: tx.categoryColor }, 0);
    var cat = '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(catColor) + '"></span>' +
      (tx.categoryIcon ? '<span class="cat-emoji">' + dom.escape(tx.categoryIcon) + '</span>' : '') +
      dom.escape(tx.categoryName) + '</span>';
    var amountCls = tx.type === 'expense' ? 'amount-expense' : 'amount-income';
    var note = tx.note
      ? '<span class="cell-ellipsis muted" title="' + dom.escape(tx.note) + '">' + dom.escape(tx.note) + '</span>'
      : '<span class="muted">—</span>';
    return '<tr data-tx-id="' + dom.escape(tx.id) + '" style="cursor:pointer">' +
      '<td><span class="mono" title="' + dom.escape(tx.id) + '">' + dom.escape(fmt.shortId(tx.id)) + '</span></td>' +
      '<td><a class="link" href="user-detail.html?id=' + encodeURIComponent(tx.userId) + '">' + dom.escape(tx.username) + '</a></td>' +
      '<td>' + typeTag + '</td>' +
      '<td class="num ' + amountCls + '">' + fmt.money(tx.amountCents) + '</td>' +
      '<td>' + cat + '</td>' +
      '<td class="nowrap">' + dom.escape(tx.transDate) + '</td>' +
      '<td class="nowrap">' + dom.escape(tx.paymentMethodName) + '</td>' +
      '<td>' + note + '</td>' +
      '<td class="nowrap muted">' + dom.escape(fmt.dateTime(tx.createdAt)) + '</td>' +
      '</tr>';
  }

  function renderTable(result) {
    dom.render(els.summary, summaryHtml(result.summary));
    if (!result.items.length) {
      dom.render(els.table, '<div class="card">' + ui.emptyState('没有符合条件的账单', '试试放宽日期范围或其他筛选条件') + '</div>');
      return;
    }
    var html = '<div class="table-wrap"><table class="data-table">' +
      '<thead><tr>' +
        '<th>交易 ID</th><th>用户</th><th>类型</th><th class="num">金额</th><th>分类</th>' +
        '<th>记账日期</th><th>支付方式</th><th>备注</th><th>创建时间</th>' +
      '</tr></thead><tbody>' + result.items.map(rowHtml).join('') + '</tbody></table></div>';
    dom.render(els.table, html);
  }

  function openDetail(id) {
    JZA.api.get('/api/admin/transactions/' + encodeURIComponent(id)).then(function (result) {
      if (!result.ok) {
        ui.toast(result.error || '加载账单详情失败', 'error');
        return;
      }
      var tx = result.data;
      var color = JZA.chart.colorOf({ categoryToken: tx.categoryToken, color: tx.categoryColor }, 0);
      var html = '<div class="kv-grid">' +
        kv('交易 ID', '<span class="mono">' + dom.escape(tx.id) + '</span>') +
        kv('用户', '<a class="link" href="user-detail.html?id=' + encodeURIComponent(tx.userId) + '">' + dom.escape(tx.username) + '</a>' +
          '<span class="cell-sub mono">' + dom.escape(tx.userId) + '</span>') +
        kv('类型', tx.type === 'expense' ? '支出' : '收入') +
        kv('金额', fmt.money(tx.amountCents) + '<span class="cell-sub">原始整数分：' + fmt.int(tx.amountCents) + '</span>') +
        kv('分类', '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' +
          (tx.categoryIcon ? '<span class="cat-emoji">' + dom.escape(tx.categoryIcon) + '</span>' : '') +
          dom.escape(tx.categoryName) + '</span><span class="cell-sub mono">分类 ID：' + dom.escape(tx.categoryId) + '</span>') +
        kv('记账日期', dom.escape(tx.transDate)) +
        kv('支付方式', dom.escape(tx.paymentMethodName) + (tx.paymentMethodId ? '<span class="cell-sub mono">' + dom.escape(tx.paymentMethodId) + '</span>' : '')) +
        kv('创建时间', dom.escape(fmt.dateTime(tx.createdAt))) +
        kv('更新时间', dom.escape(fmt.dateTime(tx.updatedAt))) +
        '</div>' +
        '<div class="divider" style="margin:14px 0"></div>' +
        '<div class="kv__label">备注全文</div>' +
        '<div class="kv__value" style="margin-top:6px;white-space:pre-wrap">' + (tx.note ? dom.escape(tx.note) : '<span class="muted">无备注</span>') + '</div>';
      ui.openModal({
        title: '账单详情',
        subtitle: fmt.typeLabel(tx.type) + ' · ' + fmt.money(tx.amountCents),
        bodyHtml: html
      });
    });
  }

  function kv(label, valueHtml) {
    return '<div><div class="kv__label">' + dom.escape(label) + '</div><div class="kv__value">' + valueHtml + '</div></div>';
  }

  function load() {
    ui.loading(els.table, '加载账单流水…');
    JZA.api.get('/api/admin/transactions', Object.assign(filterParams(), { page: state.page, pageSize: state.pageSize })).then(function (result) {
      if (!result.ok) {
        dom.render(els.table, '<div class="card">' + ui.notice(dom.escape(result.error || '加载失败'), 'danger') + '</div>');
        els.summary.innerHTML = '';
        els.pagination.innerHTML = '';
        return;
      }
      renderTable(result.data);
      ui.pagination(els.pagination, { page: result.data.page, pageSize: result.data.pageSize, total: result.data.total }, {
        onPage: function (page) { state.page = page; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
        onSizeChange: function (size) { state.pageSize = size; state.page = 1; load(); }
      });
    });
  }

  function applyFormValues() {
    var v = dom.formValues(els.form);
    var minCents = '';
    var maxCents = '';
    if (v.amountMin !== '') {
      minCents = fmt.yuanToCents(v.amountMin);
      if (minCents === null) {
        ui.toast('最小金额格式不正确，请输入如 10 或 10.50', 'error');
        return false;
      }
    }
    if (v.amountMax !== '') {
      maxCents = fmt.yuanToCents(v.amountMax);
      if (maxCents === null) {
        ui.toast('最大金额格式不正确，请输入如 500 或 500.00', 'error');
        return false;
      }
    }
    if (minCents !== '' && maxCents !== '' && minCents > maxCents) {
      ui.toast('最小金额不能大于最大金额', 'error');
      return false;
    }
    if (v.dateFrom && v.dateTo && v.dateFrom > v.dateTo) {
      ui.toast('开始日期不能晚于结束日期', 'error');
      return false;
    }
    state.user = v.user;
    state.type = v.type;
    state.categoryId = v.categoryId;
    state.paymentMethodId = v.paymentMethodId;
    state.dateFrom = v.dateFrom;
    state.dateTo = v.dateTo;
    state.amountMinCents = minCents;
    state.amountMaxCents = maxCents;
    state.note = v.note;
    state.sortBy = v.sortBy;
    state.sortDir = v.sortDir;
    state.page = 1;
    return true;
  }

  function openExportModal() {
    var body =
      '<p style="font-size:13px;line-height:20px;color:rgb(var(--color-on-surface-variant));margin-bottom:12px">' +
      '导出严格对应当前筛选条件，单次最多 10,000 行，文件为 UTF-8 带 BOM 的 CSV。</p>' +
      '<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;line-height:20px;cursor:pointer">' +
      '<input type="checkbox" data-include-note style="margin-top:3px">' +
      '<span>包含账单备注（敏感信息，默认不导出；勾选后导出文件将包含用户备注全文）</span>' +
      '</label>';
    ui.openModal({
      title: '导出账单流水 CSV',
      bodyHtml: body,
      footerHtml: '<button class="btn btn--secondary" type="button" data-modal-close>取消</button>' +
        '<button class="btn btn--primary" type="button" data-confirm-export>导出</button>'
    });
    var overlay = document.getElementById('modal-root');
    overlay.querySelector('[data-confirm-export]').addEventListener('click', function (event) {
      var includeNote = overlay.querySelector('[data-include-note]').checked;
      var btn = event.currentTarget;
      btn.disabled = true;
      ui.downloadExport('transactions', filterParams(), { includeNote: includeNote }).then(function () {
        btn.disabled = false;
        ui.closeModal();
      });
    });
  }

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      form: document.querySelector('[data-filter-form]'),
      summary: document.getElementById('tx-summary'),
      table: document.getElementById('tx-table'),
      pagination: document.getElementById('tx-pagination'),
      exportBtn: document.querySelector('[data-export]')
    };

    fillForm();
    if (els.exportBtn) {
      els.exportBtn.hidden = !JZA.session.isAdmin();
      els.exportBtn.addEventListener('click', openExportModal);
    }

    els.form.elements.type.addEventListener('change', function () {
      var v = dom.formValues(els.form);
      state.type = v.type;
      state.categoryId = '';
      renderCategoryOptions();
    });

    els.form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (!applyFormValues()) return;
      fillForm();
      load();
    });

    document.querySelector('[data-reset]').addEventListener('click', function () {
      state = {
        user: '', type: '', categoryId: '', paymentMethodId: '',
        dateFrom: defaultRange.start, dateTo: defaultRange.end,
        amountMinCents: '', amountMaxCents: '', note: '',
        sortBy: 'transDate', sortDir: 'desc',
        page: 1, pageSize: state.pageSize
      };
      fillForm();
      load();
    });

    dom.on(els.table, 'click', 'tr[data-tx-id]', function (event, row) {
      if (event.target.closest('a, button')) return;
      openDetail(row.getAttribute('data-tx-id'));
    });

    JZA.api.get('/api/admin/lookups').then(function (result) {
      if (!result.ok) return;
      lookups = result.data;
      fillLookups();
      load();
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
