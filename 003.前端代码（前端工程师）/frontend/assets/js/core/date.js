/* ==========================================================================
   日期（Date）
   --------------------------------------------------------------------------
   PRD §7.1：date 字段是「本地日期不带时区」的 YYYY-MM-DD 字符串。
   因此**禁止**用 new Date("2026-12-30")（会被当成 UTC，跨时区偏移一天），
   一律按年月日分量构造本地 Date。
   所有函数都是纯函数，`today` 由调用方传入，便于测试与固定 mock。
   ========================================================================== */
(function (JZ) {
  'use strict';

  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** "2026-12-30" → { y: 2026, m: 12, d: 30 } */
  function parse(dateStr) {
    var parts = String(dateStr).split('-');
    return {
      y: parseInt(parts[0], 10),
      m: parseInt(parts[1], 10),
      d: parseInt(parts[2], 10)
    };
  }

  /** 按本地时区构造 Date，避免 UTC 偏移 */
  function toDate(dateStr) {
    var p = parse(dateStr);
    return new Date(p.y, p.m - 1, p.d);
  }

  function fromDate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  /** "2026-12-30" → "2026-12" */
  function periodOf(dateStr) {
    return String(dateStr).slice(0, 7);
  }

  /** 月份偏移：("2026-12", -1) → "2026-11" */
  function shiftPeriod(period, delta) {
    var y = parseInt(period.slice(0, 4), 10);
    var m = parseInt(period.slice(5, 7), 10) + delta;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + pad2(m);
  }

  function daysInMonth(period) {
    var y = parseInt(period.slice(0, 4), 10);
    var m = parseInt(period.slice(5, 7), 10);
    return new Date(y, m, 0).getDate();
  }

  function monthRange(period) {
    return { start: period + '-01', end: period + '-' + pad2(daysInMonth(period)) };
  }

  function addDays(dateStr, n) {
    var d = toDate(dateStr);
    d.setDate(d.getDate() + n);
    return fromDate(d);
  }

  /**
   * 剩余天数（含今天）——PRD FR-04.2 的分母。
   * 当月最后一天返回 1，因此「日均可用 = 剩余预算」。
   */
  function daysRemaining(period, today) {
    var range = monthRange(period);
    if (today < range.start) return daysInMonth(period);
    if (today > range.end) return 0;
    return daysInMonth(period) - parse(today).d + 1;   // 含今天
  }

  /** 当月已过天数（含今天）——PRD FR-05.2 日均支出的分母，不整月按 30 算 */
  function elapsedDays(period, today) {
    var range = monthRange(period);
    if (today < range.start) return 0;
    if (today > range.end) return daysInMonth(period);
    return parse(today).d;
  }

  /**
   * 上月同期区间（PRD FR-05.4）。
   * 当前月未结束时只比到「上月同日」，避免「月中比整月」造成失真；
   * 上月没有 31 日时收口到上月末。
   */
  function prevSameRange(period, today) {
    var prev = shiftPeriod(period, -1);
    var prevDays = daysInMonth(prev);
    var range = monthRange(period);
    var end;

    if (today > range.end) {
      end = prev + '-' + pad2(prevDays);          // 整月对比
    } else {
      end = prev + '-' + pad2(Math.min(parse(today).d, prevDays));
    }
    return { period: prev, start: prev + '-01', end: end };
  }

  function weekdayLabel(dateStr) {
    return WEEKDAYS[toDate(dateStr).getDay()];
  }

  /** "12月30日" */
  function shortDate(dateStr) {
    var p = parse(dateStr);
    return p.m + '月' + p.d + '日';
  }

  /** "2026年12月" */
  function periodLabel(period) {
    return parseInt(period.slice(0, 4), 10) + '年' + parseInt(period.slice(5, 7), 10) + '月';
  }

  /** "12月1日 - 12月31日" */
  function periodRangeLabel(period) {
    var range = monthRange(period);
    return shortDate(range.start) + ' - ' + shortDate(range.end);
  }

  /** 列表分组头：今天/昨天用相对标签，其余用具体日期（PRD FR-02.4） */
  function dayGroupLabel(dateStr, today) {
    var weekday = weekdayLabel(dateStr);
    if (dateStr === today) return '今天 ' + shortDate(dateStr) + ' ' + weekday;
    if (dateStr === addDays(today, -1)) return '昨天 ' + shortDate(dateStr) + ' ' + weekday;
    return shortDate(dateStr) + ' ' + weekday;
  }

  /** "12/30" */
  function slashDate(dateStr) {
    var p = parse(dateStr);
    return pad2(p.m) + '/' + pad2(p.d);
  }

  /** 区间判断（含端点），字符串比较即可（ISO 日期字典序 = 时间序） */
  function inRange(dateStr, start, end) {
    return dateStr >= start && dateStr <= end;
  }

  JZ.date = {
    parse: parse,
    toDate: toDate,
    fromDate: fromDate,
    periodOf: periodOf,
    shiftPeriod: shiftPeriod,
    daysInMonth: daysInMonth,
    monthRange: monthRange,
    addDays: addDays,
    daysRemaining: daysRemaining,
    elapsedDays: elapsedDays,
    prevSameRange: prevSameRange,
    weekdayLabel: weekdayLabel,
    shortDate: shortDate,
    slashDate: slashDate,
    periodLabel: periodLabel,
    periodRangeLabel: periodRangeLabel,
    dayGroupLabel: dayGroupLabel,
    inRange: inRange,
    pad2: pad2
  };
})(window.JZ = window.JZ || {});
