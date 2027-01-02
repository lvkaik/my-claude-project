/* ==========================================================================
   数据运营页（PRD A07）：备份记录 + 匿名埋点
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var ui = JZA.ui;
  var fmt = JZA.fmt;

  var EVENT_LABEL = {
    app_launch: '启动应用',
    record_open: '打开记账',
    record_saved: '保存账单',
    record_edited: '编辑账单',
    record_deleted: '删除账单',
    budget_set: '设置预算',
    report_viewed: '查看报表',
    backup_exported: '导出备份',
    error: '异常错误'
  };

  var backupState = { q: '', format: '', from: '', to: '', page: 1, pageSize: 20 };
  var eventState = {
    q: '', eventName: '', platform: '', appVersion: '', from: '', to: '',
    page: 1, pageSize: 20
  };
  var activeTab = 'backups';
  var eventsLoaded = false;
  var els = {};

  function eventLabel(name) {
    return EVENT_LABEL[name] ? EVENT_LABEL[name] : name;
  }

  function eventChip(name) {
    if (!name) return '<span class="muted">—</span>';
    var cls = name === 'error' ? 'badge badge--over' : 'chip';
    var text = (EVENT_LABEL[name] ? EVENT_LABEL[name] + ' · ' : '') + name;
    return '<span class="' + cls + '">' + dom.escape(text) + '</span>';
  }

  /* ====================================================================== 备份记录 */
  function renderBackupSummary(summary) {
    dom.render(els.bkSummary,
      ui.metricCard('导出次数', fmt.int(summary.exportCount), '当前筛选结果') +
      ui.metricCard('导出用户数', fmt.int(summary.exporterCount), '去重用户') +
      ui.metricCard('导出账单总笔数', fmt.int(summary.totalTransactions), '备份文件包含的账单行数') +
      ui.metricCard('最近导出时间', summary.lastExportAt ? dom.escape(fmt.dateTime(summary.lastExportAt)) : '—', '当前筛选结果', 'primary') +
      ui.metricCard('近 30 天备份执行率', fmt.percent(summary.backupRatePct),
        '近 30 天 ' + fmt.int(summary.recentExporterUsers) + ' 人有导出 / 注册用户 ' + fmt.int(summary.totalUsers) + ' 人')
    );
  }

  function renderBackups(result) {
    if (!result.items.length) {
      dom.render(els.bkTable, '<div class="card">' + ui.emptyState('暂无备份记录', '用户导出备份后，记录会出现在这里') + '</div>');
      return;
    }
    var rows = result.items.map(function (item) {
      var range = item.rangeStart || item.rangeEnd
        ? (item.rangeStart || '—') + ' 至 ' + (item.rangeEnd || '—')
        : '全量';
      return '<tr>' +
        '<td><a class="link" href="user-detail.html?id=' + encodeURIComponent(item.userId) + '">' + dom.escape(item.username) + '</a>' +
          '<span class="cell-sub mono">' + dom.escape(fmt.shortId(item.userId)) + '</span></td>' +
        '<td><span class="badge ' + (item.backupFormat === 'csv' ? 'badge--info' : 'badge--primary') + '">' + dom.escape(String(item.backupFormat || '').toUpperCase()) + '</span></td>' +
        '<td><span class="cell-ellipsis mono" title="' + dom.escape(item.fileName) + '">' + dom.escape(item.fileName) + '</span></td>' +
        '<td class="nowrap">' + dom.escape(range) + '</td>' +
        '<td class="num">' + fmt.int(item.transactionCount) + '</td>' +
        '<td class="num">' + fmt.bytes(item.sizeBytes) + '</td>' +
        '<td class="nowrap">' + dom.escape(fmt.dateTime(item.createdAt)) + '</td>' +
        '</tr>';
    }).join('');
    dom.render(els.bkTable,
      '<div class="table-wrap"><table class="data-table">' +
      '<thead><tr><th>用户</th><th>格式</th><th>文件名</th><th>导出时间范围</th><th class="num">账单笔数</th><th class="num">文件大小</th><th>导出时间</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }

  function loadBackups() {
    ui.loading(els.bkTable, '加载备份记录…');
    JZA.api.get('/api/admin/data/backups', Object.assign({}, backupState)).then(function (result) {
      if (!result.ok) {
        dom.render(els.bkTable, '<div class="card">' + ui.notice(dom.escape(result.error || '加载失败'), 'danger') + '</div>');
        els.bkSummary.innerHTML = '';
        els.bkPagination.innerHTML = '';
        return;
      }
      renderBackupSummary(result.data.summary);
      renderBackups(result.data);
      ui.pagination(els.bkPagination, { page: result.data.page, pageSize: result.data.pageSize, total: result.data.total }, {
        onPage: function (page) { backupState.page = page; loadBackups(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
        onSizeChange: function (size) { backupState.pageSize = size; backupState.page = 1; loadBackups(); }
      });
    });
  }

  /* ====================================================================== 匿名埋点 */
  function renderEventQuality(q) {
    dom.render(els.evQuality,
      ui.metricCard('record_open 次数', fmt.int(q.openCount), '打开记账页') +
      ui.metricCard('record_saved 次数', fmt.int(q.savedCount), '成功保存账单') +
      ui.metricCard('记录保存率', fmt.percent(q.saveRatePct), 'saved ÷ open', 'primary') +
      ui.metricCard('记账平均耗时', q.avgDurationMs === null ? '—' : fmt.int(q.avgDurationMs) + ' ms', 'record_saved 平均 duration_ms') +
      ui.metricCard('平均点击次数', q.avgClickCount === null ? '—' : q.avgClickCount + ' 次', 'record_saved 平均 click_count') +
      ui.metricCard('删除撤销率', fmt.percent(q.undoRatePct), '撤销 ' + fmt.int(q.undoCount) + ' ÷ 删除 ' + fmt.int(q.deletedCount))
    );
  }

  function renderEvents(result) {
    var q = result.quality;

    // 分布
    if (!result.distribution.length) {
      dom.render(els.evDistribution, '<div class="chart-empty">暂无事件数据</div>');
    } else {
      var total = result.distribution.reduce(function (s, d) { return s + d.count; }, 0);
      dom.render(els.evDistribution, JZA.chart.barList(result.distribution.map(function (d, idx) {
        return {
          label: eventLabel(d.eventName) + '（' + d.eventName + '）',
          value: d.count,
          color: JZA.chart.PALETTE[idx % JZA.chart.PALETTE.length],
          sub: fmt.percent(total ? (d.count / total) * 100 : 0)
        };
      }), { format: fmt.int }));
    }

    // 趋势
    var trend = result.trend || [];
    dom.render(els.evTrend, JZA.chart.groupedBar(
      trend.map(function (t) { return t.date.slice(5); }),
      [{ name: '事件次数', color: 'rgb(var(--color-primary))', values: trend.map(function (t) { return t.count; }) }],
      { height: 220, tooltip: fmt.int, emptyText: '暂无事件趋势数据' }
    ));

    // 错误分布
    if (!result.errors.length) {
      dom.render(els.evErrors, '<div class="chart-empty">当前筛选下没有 error 事件</div>');
    } else {
      dom.render(els.evErrors,
        '<div class="table-wrap table-wrap--flat"><table class="data-table data-table--compact">' +
        '<thead><tr><th>错误类型 error_type</th><th>错误码 error_code</th><th class="num">次数</th></tr></thead><tbody>' +
        result.errors.map(function (e) {
          return '<tr><td>' + dom.escape(e.errorType) + '</td><td class="mono">' + dom.escape(e.errorCode || '—') + '</td><td class="num">' + fmt.int(e.count) + '</td></tr>';
        }).join('') + '</tbody></table></div>');
    }

    // 明细表
    if (!result.items.length) {
      dom.render(els.evTable, '<div class="card">' + ui.emptyState('暂无埋点事件', '仅当用户开启匿名统计且事件写入数据库后，这里才有数据') + '</div>');
      return;
    }
    var rows = result.items.map(function (ev) {
      var info = [];
      if (ev.platform) info.push(ev.platform);
      if (ev.appVersion) info.push('v' + ev.appVersion);
      var extras = [];
      if (ev.errorType) extras.push(ev.errorType + (ev.errorCode ? ' / ' + ev.errorCode : ''));
      if (ev.entryPoint) extras.push('来源：' + ev.entryPoint);
      if (ev.eventFormat) extras.push('格式：' + ev.eventFormat);
      if (ev.countRange) extras.push('数量：' + ev.countRange);
      if (ev.isFirst) extras.push('首次');
      return '<tr>' +
        '<td class="nowrap">' + dom.escape(fmt.dateTime(ev.eventTime)) + '</td>' +
        '<td>' + (ev.username ? '<a class="link" href="user-detail.html?id=' + encodeURIComponent(ev.userId) + '">' + dom.escape(ev.username) + '</a>' : '<span class="muted">—</span>') + '</td>' +
        '<td>' + eventChip(ev.eventName) + '</td>' +
        '<td class="nowrap">' + dom.escape(info.join(' · ') || '—') + '</td>' +
        '<td class="num">' + (ev.durationMs === null ? '—' : fmt.int(ev.durationMs) + ' ms') + '</td>' +
        '<td class="num">' + (ev.clickCount === null ? '—' : fmt.int(ev.clickCount)) + '</td>' +
        '<td>' + (ev.hasNote === null ? '—' : (ev.hasNote ? '有' : '无')) + '</td>' +
        '<td>' + (ev.isUndo === null ? '—' : (ev.isUndo ? '已撤销' : '未撤销')) + '</td>' +
        '<td><span class="cell-sub" style="margin-top:0">' + dom.escape(extras.join('；') || '—') + '</span></td>' +
        '</tr>';
    }).join('');
    dom.render(els.evTable,
      '<div class="table-wrap"><table class="data-table">' +
      '<thead><tr><th>时间</th><th>用户</th><th>事件</th><th>平台/版本</th><th class="num">耗时</th><th class="num">点击次数</th><th>备注</th><th>撤销</th><th>扩展信息</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>');
  }

  function loadEvents() {
    eventsLoaded = true;
    ui.loading(els.evQuality, '加载埋点统计…');
    JZA.api.get('/api/admin/data/events', Object.assign({}, eventState)).then(function (result) {
      if (!result.ok) {
        dom.render(els.evQuality, ui.notice(dom.escape(result.error || '加载失败'), 'danger'));
        els.evDistribution.innerHTML = '';
        els.evTrend.innerHTML = '';
        els.evErrors.innerHTML = '';
        els.evTable.innerHTML = '';
        els.evPagination.innerHTML = '';
        return;
      }
      renderEventQuality(result.data.quality);
      renderEvents(result.data);
      ui.pagination(els.evPagination, { page: result.data.page, pageSize: result.data.pageSize, total: result.data.total }, {
        onPage: function (page) { eventState.page = page; loadEvents(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
        onSizeChange: function (size) { eventState.pageSize = size; eventState.page = 1; loadEvents(); }
      });
    });
  }

  /* ====================================================================== 初始化 */
  function init(admin) {
    JZA.shell.init(admin);
    els = {
      mainTabs: document.querySelector('[data-main-tabs]'),
      bkForm: document.querySelector('[data-backup-form]'),
      bkSummary: document.getElementById('bk-summary'),
      bkTable: document.getElementById('bk-table'),
      bkPagination: document.getElementById('bk-pagination'),
      evForm: document.querySelector('[data-event-form]'),
      evNotice: document.getElementById('ev-notice'),
      evQuality: document.getElementById('ev-quality'),
      evDistribution: document.getElementById('ev-distribution'),
      evTrend: document.getElementById('ev-trend'),
      evErrors: document.getElementById('ev-errors'),
      evTable: document.getElementById('ev-table'),
      evPagination: document.getElementById('ev-pagination')
    };

    dom.render(els.evNotice, ui.notice(
      '仅当用户开启匿名统计且事件已经写入 <code>analytics_events</code> 表时才有数据。该表设计上不包含金额、备注、分类名称、账单日期等财务字段；本页不做新的数据采集。',
      'info'
    ));

    // 页签切换
    els.mainTabs.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-tab]');
      if (!btn) return;
      activeTab = btn.getAttribute('data-tab');
      els.mainTabs.querySelectorAll('[data-tab]').forEach(function (b) {
        b.classList.toggle('is-active', b.getAttribute('data-tab') === activeTab);
      });
      document.querySelectorAll('[data-panel]').forEach(function (panel) {
        panel.hidden = panel.getAttribute('data-panel') !== activeTab;
      });
      if (activeTab === 'events') {
        if (!eventsLoaded) loadEvents();
      } else {
        loadBackups();
      }
    });

    // 备份筛选
    els.bkForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var v = dom.formValues(els.bkForm);
      if (v.from && v.to && v.from > v.to) {
        ui.toast('开始日期不能晚于结束日期', 'error');
        return;
      }
      backupState = Object.assign({}, backupState, v, { page: 1 });
      loadBackups();
    });
    document.querySelector('[data-backup-reset]').addEventListener('click', function () {
      backupState = { q: '', format: '', from: '', to: '', page: 1, pageSize: backupState.pageSize };
      els.bkForm.reset();
      loadBackups();
    });

    // 埋点筛选
    els.evForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var v = dom.formValues(els.evForm);
      if (v.from && v.to && v.from > v.to) {
        ui.toast('开始日期不能晚于结束日期', 'error');
        return;
      }
      eventState = Object.assign({}, eventState, v, { page: 1 });
      loadEvents();
    });
    document.querySelector('[data-event-reset]').addEventListener('click', function () {
      eventState = { q: '', eventName: '', platform: '', appVersion: '', from: '', to: '', page: 1, pageSize: eventState.pageSize };
      els.evForm.reset();
      loadEvents();
    });

    loadBackups();
    void activeTab;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      JZA.session.ready().then(init).catch(function () {});
    });
  } else {
    JZA.session.ready().then(init).catch(function () {});
  }
})(window.JZA = window.JZA || {});
