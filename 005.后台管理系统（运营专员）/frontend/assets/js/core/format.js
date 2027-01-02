/* ==========================================================================
   格式化工具（金额 / 百分比 / 时间 / 大小）
   --------------------------------------------------------------------------
   与 003 核心口径保持一致：
   - API 返回的金额一律是整数「分」，展示时才转元，不用浮点参与运算
   - 百分比保留 1 位小数；空值统一显示「—」
   - 时间戳统一按 Asia/Shanghai 展示
   ========================================================================== */
(function (JZA) {
  'use strict';

  var DASH = '—';

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** 整数分 → 带千分位的元字符串，如 -123456 → -¥1,234.56 */
  function money(cents) {
    if (cents === null || cents === undefined) return DASH;
    var value = Math.round(Number(cents) || 0);
    var sign = value < 0 ? '-' : '';
    var abs = Math.abs(value);
    var yuan = Math.floor(abs / 100);
    var frac = String(abs % 100);
    if (frac.length < 2) frac = '0' + frac;
    var grouped = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + '¥' + grouped + '.' + frac;
  }

  /** 带正负号的金额，用于环比 */
  function signedMoney(cents) {
    var value = Math.round(Number(cents) || 0);
    if (value > 0) return '+' + money(value);
    return money(value);
  }

  /** 输入框里的「元」字符串 → 整数分，非法返回 null */
  function yuanToCents(input) {
    var s = String(input == null ? '' : input).replace(/[\s,，]/g, '');
    if (!s) return null;
    var m = /^(\d{1,8})(?:\.(\d{0,2}))?$/.exec(s);
    if (!m) return null;
    var intPart = parseInt(m[1], 10);
    var frac = ((m[2] || '') + '00').slice(0, 2);
    return intPart * 100 + parseInt(frac, 10);
  }

  function percent(value) {
    if (value === null || value === undefined || value === '' || !isFinite(Number(value))) return DASH;
    return Number(value).toFixed(1) + '%';
  }

  function signedPercent(value) {
    if (value === null || value === undefined || !isFinite(Number(value))) return DASH;
    var n = Number(value);
    var sign = n > 0 ? '+' : '';
    return sign + n.toFixed(1) + '%';
  }

  function int(value) {
    if (value === null || value === undefined || value === '') return DASH;
    var n = Number(value);
    if (!isFinite(n)) return DASH;
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var dtFormatter = null;
  function partsOf(ms) {
    if (!dtFormatter) {
      dtFormatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
      });
    }
    var out = {};
    dtFormatter.formatToParts(new Date(Number(ms))).forEach(function (p) {
      if (p.type !== 'literal') out[p.type] = p.value;
    });
    return out;
  }

  function dateTime(ms) {
    if (ms === null || ms === undefined || ms === '' || !isFinite(Number(ms))) return DASH;
    var p = partsOf(Number(ms));
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  }

  function date(ms) {
    if (ms === null || ms === undefined || ms === '' || !isFinite(Number(ms))) return DASH;
    var p = partsOf(Number(ms));
    return p.year + '-' + p.month + '-' + p.day;
  }

  function today() {
    var p = partsOf(Date.now());
    return p.year + '-' + p.month + '-' + p.day;
  }

  function currentMonth() {
    return today().slice(0, 7);
  }

  function periodLabel(period) {
    if (!period) return DASH;
    return period.slice(0, 4) + '年' + parseInt(period.slice(5, 7), 10) + '月';
  }

  function monthShort(period) {
    return period.slice(5, 7) + '月';
  }

  function bytes(size) {
    if (size === null || size === undefined) return DASH;
    var n = Number(size) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(1) + ' GB';
  }

  function shortId(id) {
    var s = String(id || '');
    if (s.length <= 14) return s;
    return s.slice(0, 8) + '…' + s.slice(-4);
  }

  var STATE_LABEL = { normal: '进度正常', warning: '接近超支', over: '已超支' };

  function stateLabel(state) {
    return STATE_LABEL[state] || state || DASH;
  }

  var TYPE_LABEL = { expense: '支出', income: '收入' };

  function typeLabel(type) {
    return TYPE_LABEL[type] || type || DASH;
  }

  function boolText(v) {
    return v ? '是' : '否';
  }

  function shiftPeriod(period, delta) {
    var y = parseInt(period.slice(0, 4), 10);
    var m = parseInt(period.slice(5, 7), 10) + delta;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + pad2(m);
  }

  function monthRange(period) {
    var y = parseInt(period.slice(0, 4), 10);
    var m = parseInt(period.slice(5, 7), 10);
    var days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { start: period + '-01', end: period + '-' + pad2(days), days: days };
  }

  function addDays(dateStr, n) {
    var parts = String(dateStr).split('-').map(Number);
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + n));
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }

  JZA.fmt = {
    DASH: DASH,
    money: money,
    signedMoney: signedMoney,
    yuanToCents: yuanToCents,
    percent: percent,
    signedPercent: signedPercent,
    int: int,
    dateTime: dateTime,
    date: date,
    today: today,
    currentMonth: currentMonth,
    periodLabel: periodLabel,
    monthShort: monthShort,
    bytes: bytes,
    shortId: shortId,
    stateLabel: stateLabel,
    typeLabel: typeLabel,
    boolText: boolText,
    pad2: pad2,
    shiftPeriod: shiftPeriod,
    monthRange: monthRange,
    addDays: addDays
  };
})(window.JZA = window.JZA || {});
