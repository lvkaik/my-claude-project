/* ==========================================================================
   通用界面组件：Toast、模态框、分页、空状态、徽章、进度条等
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var fmt = JZA.fmt;

  /* ---------------------------------------------------------------- Toast */
  function toast(message, type) {
    var root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      root.className = 'toast-root';
      document.body.appendChild(root);
    }
    var el = document.createElement('div');
    el.className = 'toast toast--' + (type || 'info');
    el.innerHTML = dom.icon(type === 'error' ? 'error' : 'check_circle', { size: 18 }) +
      '<span>' + dom.escape(message) + '</span>';
    root.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, 2600);
  }

  /* ---------------------------------------------------------------- 模态框 */
  var activeModal = null;

  function closeModal() {
    if (activeModal && activeModal.parentNode) activeModal.parentNode.removeChild(activeModal);
    activeModal = null;
    document.removeEventListener('keydown', onModalKeydown);
  }

  function onModalKeydown(event) {
    if (event.key === 'Escape') closeModal();
  }

  function openModal(options) {
    closeModal();
    var root = document.getElementById('modal-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'modal-root';
      document.body.appendChild(root);
    }
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-panel ' + (options.size === 'wide' ? 'modal-panel--wide' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-panel__header">' +
          '<div>' +
            '<div class="modal-panel__title">' + dom.escape(options.title || '') + '</div>' +
            (options.subtitle ? '<div class="modal-panel__subtitle">' + dom.escape(options.subtitle) + '</div>' : '') +
          '</div>' +
          '<button class="icon-btn" type="button" data-modal-close aria-label="关闭">' + dom.icon('close', { size: 22 }) + '</button>' +
        '</div>' +
        '<div class="modal-panel__body">' + (options.bodyHtml || '') + '</div>' +
        (options.footerHtml ? '<div class="modal-panel__footer">' + options.footerHtml + '</div>' : '') +
      '</div>';
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay || event.target.closest('[data-modal-close]')) closeModal();
    });
    root.appendChild(overlay);
    activeModal = overlay;
    document.addEventListener('keydown', onModalKeydown);
    return overlay;
  }

  /* ---------------------------------------------------------------- 状态徽章 */
  function stateBadge(state, extra) {
    var cls = state === 'over' ? 'badge--over' : state === 'warning' ? 'badge--warning' : 'badge--normal';
    var text = fmt.stateLabel(state) + (extra ? ' ' + extra : '');
    return '<span class="badge ' + cls + '">' + dom.escape(text) + '</span>';
  }

  function progressHtml(percent, state, thin) {
    var p = Number(percent) || 0;
    var width = Math.max(0, Math.min(100, p));
    var cls = state === 'over' ? ' progress__bar--over' : state === 'warning' ? ' progress__bar--warning' : '';
    return '<div class="progress' + (thin ? ' progress--thin' : '') + '">' +
      '<div class="progress__bar' + cls + '" style="width:' + width + '%"></div></div>';
  }

  /* ---------------------------------------------------------------- 页面部件 */
  function pageHeader(title, subtitle, actionsHtml) {
    return '<header class="page-header">' +
      '<div>' +
        '<h1 class="page-title">' + dom.escape(title) + '</h1>' +
        (subtitle ? '<p class="page-subtitle">' + subtitle + '</p>' : '') +
      '</div>' +
      (actionsHtml ? '<div class="page-header__actions">' + actionsHtml + '</div>' : '') +
      '</header>';
  }

  function notice(html, type) {
    var iconName = type === 'warning' ? 'warning' : type === 'danger' ? 'error' : 'info';
    return '<div class="notice notice--' + (type || 'info') + '">' +
      dom.icon(iconName, { size: 20, className: 'notice__icon' }) +
      '<div class="notice__body">' + html + '</div>' +
      '</div>';
  }

  function emptyState(title, desc, actionHtml) {
    return '<div class="empty">' +
      dom.icon('inbox', { size: 40, className: 'empty__icon' }) +
      '<div class="empty__title">' + dom.escape(title) + '</div>' +
      (desc ? '<div class="empty__desc">' + dom.escape(desc) + '</div>' : '') +
      (actionHtml || '') +
      '</div>';
  }

  function loading(container, text) {
    if (container) {
      container.innerHTML = '<div class="loading">' + dom.icon('progress_activity', { size: 22, className: 'loading__icon' }) +
        '<span>' + dom.escape(text || '加载中…') + '</span></div>';
    }
  }

  function metricCard(label, value, hint, tone) {
    return '<article class="card metric-card' + (tone ? ' metric-card--' + tone : '') + '">' +
      '<div class="metric-card__label">' + dom.escape(label) + '</div>' +
      '<div class="metric-card__value tabular-nums">' + value + '</div>' +
      (hint ? '<div class="metric-card__hint">' + hint + '</div>' : '') +
      '</article>';
  }

  /* ---------------------------------------------------------------- 分页 */
  function pagination(container, meta, handlers) {
    if (!container) return;
    var page = meta.page || 1;
    var pageSize = meta.pageSize || 20;
    var total = meta.total || 0;
    var totalPages = Math.max(1, Math.ceil(total / pageSize));
    var start = (page - 1) * pageSize + 1;
    var end = Math.min(total, page * pageSize);
    var info = total === 0 ? '共 0 条' : '第 ' + start + '–' + end + ' 条，共 ' + fmt.int(total) + ' 条';

    var pages = [];
    var from = Math.max(1, page - 2);
    var to = Math.min(totalPages, page + 2);
    for (var i = from; i <= to; i += 1) pages.push(i);

    var sizeOptions = [20, 50, 100].map(function (size) {
      return '<option value="' + size + '"' + (size === pageSize ? ' selected' : '') + '>' + size + ' 条/页</option>';
    }).join('');

    container.innerHTML =
      '<div class="pagination__info">' + info + '</div>' +
      '<div class="pagination__controls">' +
        '<select class="select select--sm" data-page-size aria-label="每页条数">' + sizeOptions + '</select>' +
        '<button class="btn btn--secondary btn--sm" type="button" data-page-go="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>' + dom.icon('chevron_left', { size: 18 }) + '</button>' +
        pages.map(function (p) {
          return '<button class="btn btn--sm ' + (p === page ? 'btn--primary' : 'btn--secondary') + '" type="button" data-page-go="' + p + '">' + p + '</button>';
        }).join('') +
        '<button class="btn btn--secondary btn--sm" type="button" data-page-go="' + (page + 1) + '"' + (page >= totalPages ? ' disabled' : '') + '>' + dom.icon('chevron_right', { size: 18 }) + '</button>' +
      '</div>';

    container.querySelectorAll('[data-page-go]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = parseInt(btn.getAttribute('data-page-go'), 10);
        if (target >= 1 && target <= totalPages && target !== page && handlers.onPage) handlers.onPage(target);
      });
    });
    var sizeSelect = container.querySelector('[data-page-size]');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', function () {
        if (handlers.onSizeChange) handlers.onSizeChange(parseInt(sizeSelect.value, 10));
      });
    }
  }

  function optionsHtml(list, selected, placeholder) {
    var html = placeholder !== undefined ? '<option value="">' + dom.escape(placeholder) + '</option>' : '';
    return html + (list || []).map(function (item) {
      return '<option value="' + dom.escape(item.value) + '"' + (String(item.value) === String(selected) ? ' selected' : '') + '>' + dom.escape(item.label) + '</option>';
    }).join('');
  }

  function categoryDot(item, index) {
    var color = JZA.chart ? JZA.chart.colorOf(item, index) : 'rgb(var(--cat-other))';
    var icon = item.icon ? '<span class="cat-emoji">' + dom.escape(item.icon) + '</span>' : '';
    return '<span class="cat-tag"><span class="cat-dot" style="background:' + dom.escape(color) + '"></span>' + icon + dom.escape(item.name || item.categoryName || '') + '</span>';
  }

  /* ---------------------------------------------------------------- CSV 导出 */
  function downloadExport(dataset, params, options) {
    if (!JZA.session.isAdmin()) {
      toast('当前角色无导出权限', 'error');
      return Promise.resolve(false);
    }
    var query = {};
    Object.keys(params || {}).forEach(function (k) { query[k] = params[k]; });
    query.dataset = dataset;
    if (options && options.includeNote) query.includeNote = '1';
    var url = '/api/admin/export?' + JZA.api.buildQuery(query);

    return fetch(url, { credentials: 'same-origin' }).then(function (response) {
      if (!response.ok) {
        return response.text().then(function (text) {
          var message = '导出失败';
          try {
            var data = JSON.parse(text);
            if (data && data.error) message = data.error;
          } catch (e) { /* 忽略非 JSON 响应 */ }
          toast(message, 'error');
          return false;
        });
      }
      var disposition = response.headers.get('Content-Disposition') || '';
      var match = /filename="([^"]+)"/.exec(disposition);
      var fileName = match ? match[1] : ('jz_export_' + dataset + '.csv');
      return response.blob().then(function (blob) {
        var objectUrl = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = objectUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1500);
        toast('导出已开始下载', 'success');
        return true;
      });
    }).catch(function () {
      toast('导出失败，请检查网络或稍后重试', 'error');
      return false;
    });
  }

  JZA.ui = {
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    stateBadge: stateBadge,
    progressHtml: progressHtml,
    pageHeader: pageHeader,
    notice: notice,
    emptyState: emptyState,
    loading: loading,
    metricCard: metricCard,
    pagination: pagination,
    optionsHtml: optionsHtml,
    categoryDot: categoryDot,
    downloadExport: downloadExport
  };
})(window.JZA = window.JZA || {});
