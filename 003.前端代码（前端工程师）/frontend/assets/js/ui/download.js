/* ==========================================================================
   文件下载
   --------------------------------------------------------------------------
   纯前端导出：Blob + a[download]，不发起任何网络请求（PRD FR-09.11）。
   ========================================================================== */
(function (JZ) {
  'use strict';

  /**
   * 触发浏览器下载。
   * @param {string} filename
   * @param {string} content
   * @param {string} mime
   */
  function save(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'application/octet-stream' });
    var url = URL.createObjectURL(blob);

    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // 立即释放会让部分浏览器来不及开始下载
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /** 2026-12-30 15:30 → "20261230_1530"（PRD FR-06.4 文件名时间戳） */
  function timestamp(ms) {
    var d = new Date(ms == null ? Date.now() : ms);
    var p = JZ.date.pad2;
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' +
      p(d.getHours()) + p(d.getMinutes());
  }

  /** 2026-12-30 15:30 → "2026-12-30 15:30" */
  function dateTime(ms) {
    if (!ms) return '从未';
    var d = new Date(ms);
    var p = JZ.date.pad2;
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
      p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /** RFC 4180 转义：含逗号、引号、换行的字段加引号 */
  function csvCell(value) {
    var s = String(value == null ? '' : value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  JZ.download = {
    save: save,
    timestamp: timestamp,
    dateTime: dateTime,
    csvCell: csvCell
  };
})(window.JZ = window.JZ || {});
