/* ==========================================================================
   用户管理列表页（PRD A03）
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var state = {
    q: '', registeredFrom: '', registeredTo: '',
    lastLoginFrom: '', lastLoginTo: '',
    lockEnabled: '', hasTransactions: '',
    sortBy: 'createdAt', sortDir: 'desc',
    page: 1, pageSize: 20
  };

  var els = {};

  function readQuery() {
    var q = JZA.routes.query();
    Object.keys(state).forEach(function (key) {
      if (q[key] === undefined) return;
      state[key] = q[key];
    });
    state.page = Math.max(1, parseInt(state.page, 10) || 1);
    state.pageSize = [20, 50, 100].indexOf(parseInt(state.pageSize, 10)) !== -1 ? parseInt(state.pageSize, 10) : 20;
  }

  function filterParams() {
    return {
      q: state.q,
      registeredFrom: state.registeredFrom,
      registeredTo: state.registeredTo,
      lastLoginFrom: state.lastLoginFrom,
      lastLoginTo: state.lastLoginTo,
      lockEnabled: state.lockEnabled,
      hasTransactions: state.hasTransactions,
      sortBy: state.sortBy,
      sortDir: state.sortDir
    };
  }

  function syncUrl() {
    var params = Object.assign({}, filterParams(), { page: state.page, pageSize: state.pageSize });
    var qs = JZA.api.buildQuery(params);
    var url = 'users.html' + (qs ? '?' + qs : '');
    window.history.replaceState(null, '', url);
  }

  function fillForm() {
    var form = els.form;
    ['q', 'registeredFrom', 'registeredTo', 'lastLoginFrom', 'lastLoginTo', 'lockEnabled', 'hasTransactions', 'sortBy', 'sortDir'].forEach(function (name) {
      var field = form.elements[name];
      if (field) field.value = state[name] || '';
    });
  }

  function rowHtml(u) {
    var back = encodeURIComponent(window.location.pathname.split('/').pop() + window.location.search);
    var idCell = '<span class="id-cell"><span class="mono" title="' + dom.escape(u.id) + '">' + dom.escape(fmt.shortId(u.id)) + '</span>' +
      '<button class="copy-btn" type="button" data-action="copy" data-copy-text="' + dom.escape(u.id) + '" title="复制用户 ID" aria-label="复制用户 ID">' +
      dom.icon('content_copy', { size: 15 }) + '</button></span>';
    return '<tr>' +
      '<td>' + idCell + '</td>' +
      '<td><a class="link" href="user-detail.html?id=' + encodeURIComponent(u.id) + '&back=' + back + '">' + dom.escape(u.username) + '</a></td>' +
      '<td class="nowrap">' + dom.escape(fmt.dateTime(u.createdAt)) + '</td>' +
      '<td class="nowrap">' + dom.escape(u.lastLoginAt ? fmt.dateTime(u.lastLoginAt) : '从未登录') + '</td>' +
      '<td>' + (u.lockEnabled ? '<span class="badge badge--primary">已开启</span>' : '<span class="chip">未开启</span>') + '</td>' +
      '<td class="num">' + fmt.int(u.txCount) + '</td>' +
      '<td class="num amount-expense">' + fmt.money(u.expenseCents) + '</td>' +
      '<td class="num amount-income">' + fmt.money(u.incomeCents) + '</td>' +
      '<td class="nowrap">' + dom.escape(u.lastTxDate || '—') + '</td>' +
      '</tr>';
  }

  function renderSummary(summary) {
    dom.render(els.summary,
      ui.metricCard('命中用户数', fmt.int(summary.totalUsers), '当前筛选条件') +
      ui.metricCard('其中有交易用户', fmt.int(summary.withTxUsers), '至少一笔账单') +
      ui.metricCard('累计支出合计', fmt.money(summary.expenseCents), '筛选结果全量', 'expense') +
      ui.metricCard('累计收入合计', fmt.money(summary.incomeCents), '筛选结果全量', 'income')
    );
  }

  function renderTable(result) {
    if (!result.items.length) {
      dom.render(els.table, '<div class="card">' + ui.emptyState('没有符合条件的用户', '试试清空部分筛选条件，或调整用户名关键词') + '</div>');
      return;
    }
    var back = encodeURIComponent('users.html' + window.location.search);
    void back;
    var html = '<div class="table-wrap"><table class="data-table">' +
      '<thead><tr>' +
        '<th>用户 ID</th><th>用户名</th><th>注册时间</th><th>最后登录</th><th>登录保护</th>' +
        '<th class="num">交易笔数</th><th class="num">累计支出</th><th class="num">累计收入</th><th>最近记账日期</th>' +
      '</tr></thead><tbody>' +
      result.items.map(rowHtml).join('') +
      '</tbody></table></div>';
    dom.render(els.table, html);
  }

  function load() {
    syncUrl();
    ui.loading(els.table, '加载用户列表…');
    JZA.api.get('/api/admin/users', Object.assign(filterParams(), { page: state.page, pageSize: state.pageSize })).then(function (result) {
      if (!result.ok) {
        dom.render(els.table, '<div class="card">' + ui.notice(dom.escape(result.error || '加载失败'), 'danger') + '</div>');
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

  function init(admin) {
    JZA.shell.init(admin);
    els = {
      form: document.querySelector('[data-filter-form]'),
      summary: document.getElementById('users-summary'),
      table: document.getElementById('users-table'),
      pagination: document.getElementById('users-pagination'),
      exportBtn: document.querySelector('[data-export]')
    };

    readQuery();
    fillForm();
    if (els.exportBtn) {
      els.exportBtn.hidden = !JZA.session.isAdmin();
      els.exportBtn.addEventListener('click', function () {
        els.exportBtn.disabled = true;
        ui.downloadExport('users', filterParams()).then(function () { els.exportBtn.disabled = false; });
      });
    }

    els.form.addEventListener('submit', function (event) {
      event.preventDefault();
      var values = dom.formValues(els.form);
      Object.keys(values).forEach(function (key) { state[key] = values[key]; });
      state.page = 1;
      load();
    });

    document.querySelector('[data-reset]').addEventListener('click', function () {
      state = {
        q: '', registeredFrom: '', registeredTo: '',
        lastLoginFrom: '', lastLoginTo: '',
        lockEnabled: '', hasTransactions: '',
        sortBy: 'createdAt', sortDir: 'desc',
        page: 1, pageSize: state.pageSize
      };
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
