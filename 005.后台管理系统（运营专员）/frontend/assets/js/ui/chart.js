/* ==========================================================================
   轻量 SVG 图表（不引入第三方库）
   - groupedBar：分组柱状图，用于月度 / 每日 / 注册趋势
   - donutSvg：环形图，用于分类占比与支付方式分布
   - barList：横向条形列表，用于分类 / 支付方式 / 事件分布
   颜色全部来自设计令牌或数据库分类色，保证与前台一致。
   ========================================================================== */
(function (JZA) {
  'use strict';

  var dom = JZA.dom;
  var fmt = JZA.fmt;

  var PALETTE = [
    '#3B82F6', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899',
    '#14B8A6', '#F97316', '#6366F1', '#0EA5E9', '#64748B'
  ];

  function colorOf(item, index) {
    if (item && item.categoryToken) return 'rgb(var(--cat-' + item.categoryToken + '))';
    if (item && (item.categoryColor || item.color)) return item.categoryColor || item.color;
    return PALETTE[(index || 0) % PALETTE.length];
  }

  function escapeSvg(value) {
    return dom.escape(value);
  }

  function niceMax(max) {
    if (!max || max <= 0) return 4;
    var exp = Math.pow(10, Math.floor(Math.log10(max)));
    var fraction = max / exp;
    var niceFraction;
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 4) niceFraction = 4;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
    return niceFraction * exp;
  }

  function axisText(value, money) {
    if (money) {
      var yuan = Math.round(value / 100);
      if (Math.abs(yuan) >= 10000) return (yuan / 10000).toFixed(1) + '万';
      return String(yuan);
    }
    if (Math.abs(value) >= 10000) return (value / 10000).toFixed(1) + '万';
    return String(Math.round(value));
  }

  /**
   * 分组柱状图
   * @param {Array<string>} labels X 轴标签
   * @param {Array<{name:string,color:string,values:number[]}>} series
   * @param {{height?:number, money?:boolean, emptyText?:string, labelStep?:number}} [opts]
   */
  function groupedBar(labels, series, opts) {
    var o = opts || {};
    var width = 760;
    var height = o.height || 240;
    var pad = { l: 56, r: 12, t: 16, b: 30 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;

    var maxValue = 0;
    (series || []).forEach(function (s) {
      (s.values || []).forEach(function (v) { if (v > maxValue) maxValue = v; });
    });

    if (!labels || !labels.length || maxValue <= 0) {
      return '<div class="chart-empty">' + dom.escape(o.emptyText || '暂无数据') + '</div>';
    }

    var yMax = niceMax(maxValue);
    var ticks = 4;
    var grid = '';
    for (var t = 0; t <= ticks; t += 1) {
      var y = pad.t + plotH - (plotH * t) / ticks;
      var val = (yMax * t) / ticks;
      grid += '<line x1="' + pad.l + '" y1="' + y + '" x2="' + (width - pad.r) + '" y2="' + y + '" class="chart-grid-line" />';
      grid += '<text x="' + (pad.l - 8) + '" y="' + (y + 4) + '" text-anchor="end" class="chart-axis-text">' + escapeSvg(axisText(val, o.money)) + '</text>';
    }

    var groupW = plotW / labels.length;
    var seriesCount = (series || []).length;
    var barGap = 2;
    var barW = Math.max(2, Math.min(16, (groupW * 0.68 - barGap * (seriesCount - 1)) / Math.max(1, seriesCount)));

    var bars = '';
    labels.forEach(function (label, idx) {
      var groupCenter = pad.l + groupW * idx + groupW / 2;
      var totalW = barW * seriesCount + barGap * (seriesCount - 1);
      (series || []).forEach(function (s, si) {
        var v = Number((s.values || [])[idx] || 0);
        var h = yMax > 0 ? (v / yMax) * plotH : 0;
        if (h < 0) h = 0;
        var x = groupCenter - totalW / 2 + si * (barW + barGap);
        var y = pad.t + plotH - h;
        var tip = label + ' · ' + s.name + '：' + (o.tooltip ? o.tooltip(v) : fmt.int(v));
        bars += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" style="fill:' + dom.escape(s.color) + '"><title>' + escapeSvg(tip) + '</title></rect>';
      });

      var step = o.labelStep || (labels.length > 16 ? Math.ceil(labels.length / 10) : 1);
      if (idx % step === 0 || idx === labels.length - 1) {
        bars += '<text x="' + groupCenter.toFixed(1) + '" y="' + (height - 8) + '" text-anchor="middle" class="chart-axis-text">' + escapeSvg(label) + '</text>';
      }
    });

    var legend = '<div class="chart-legend">' + (series || []).map(function (s) {
      return '<span class="chart-legend__item"><span class="chart-legend__dot" style="background:' + dom.escape(s.color) + '"></span>' + dom.escape(s.name) + '</span>';
    }).join('') + '</div>';

    return legend +
      '<div class="chart-svg"><svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="柱状图">' +
      grid + bars + '</svg></div>';
  }

  /**
   * 环形图
   * @param {Array<{label:string,value:number,color?:string}>} items
   * @param {{size?:number, centerTitle?:string, centerValue?:string}} [opts]
   */
  function donutSvg(items, opts) {
    var o = opts || {};
    var size = o.size || 176;
    var list = (items || []).filter(function (it) { return Number(it.value) > 0; });
    var total = list.reduce(function (sum, it) { return sum + Number(it.value); }, 0);
    if (!list.length || total <= 0) {
      return '<div class="chart-empty">暂无数据</div>';
    }

    var r = 56;
    var cx = 70;
    var cy = 70;
    var circum = 2 * Math.PI * r;
    var offset = 0;
    var circles = '';

    list.forEach(function (item, idx) {
      var len = (Number(item.value) / total) * circum;
      circles += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke-width="22" ' +
        'style="stroke:' + dom.escape(item.color || colorOf(item, idx)) + '" ' +
        'stroke-dasharray="' + len.toFixed(2) + ' ' + circum.toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" ' +
        'transform="rotate(-90 ' + cx + ' ' + cy + ')">' +
        '<title>' + escapeSvg(item.label + '：' + fmt.percent((item.value / total) * 100)) + '</title></circle>';
      offset += len;
    });

    var center = '';
    if (o.centerTitle || o.centerValue) {
      center = '<text x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle" class="chart-donut-title">' + escapeSvg(o.centerTitle || '') + '</text>' +
        '<text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" class="chart-donut-value">' + escapeSvg(o.centerValue || '') + '</text>';
    }

    return '<div class="chart-donut" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg viewBox="0 0 140 140" role="img" aria-label="环形图">' + circles + center + '</svg>' +
      '</div>';
  }

  /** 环形图图例 */
  function donutLegend(items, opts) {
    var o = opts || {};
    var list = (items || []).filter(function (it) { return Number(it.value) > 0; });
    var total = list.reduce(function (sum, it) { return sum + Number(it.value); }, 0);
    if (!list.length || total <= 0) return '';
    return '<div class="donut-legend">' + list.map(function (item, idx) {
      var pct = fmt.percent((Number(item.value) / total) * 100);
      var valueText = o.format ? o.format(item.value) : fmt.int(item.value);
      return '<div class="donut-legend__row">' +
        '<span class="donut-legend__dot" style="background:' + dom.escape(item.color || colorOf(item, idx)) + '"></span>' +
        '<span class="donut-legend__label">' + dom.escape(item.label) + '</span>' +
        '<span class="donut-legend__value tabular-nums">' + dom.escape(valueText) + '</span>' +
        '<span class="donut-legend__pct tabular-nums">' + pct + '</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  /**
   * 横向条形列表
   * @param {Array<{label:string,value:number,sub?:string,color?:string}>} items
   * @param {{format?:Function, emptyText?:string}} [opts]
   */
  function barList(items, opts) {
    var o = opts || {};
    var list = items || [];
    if (!list.length) return '<div class="chart-empty">' + dom.escape(o.emptyText || '暂无数据') + '</div>';
    var max = list.reduce(function (m, it) { return Math.max(m, Number(it.value) || 0); }, 0);
    return '<div class="bar-list">' + list.map(function (item, idx) {
      var width = max > 0 ? Math.max(1, (Number(item.value) / max) * 100) : 0;
      var color = item.color || colorOf(item, idx);
      var valueText = o.format ? o.format(item.value) : fmt.int(item.value);
      return '<div class="bar-row">' +
        '<div class="bar-row__label">' + dom.escape(item.label) + '</div>' +
        '<div class="bar-row__track"><div class="bar-row__fill" style="width:' + width.toFixed(1) + '%;background:' + dom.escape(color) + '"></div></div>' +
        '<div class="bar-row__value tabular-nums">' + dom.escape(valueText) + (item.sub ? ' <span class="bar-row__sub">' + dom.escape(item.sub) + '</span>' : '') + '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  JZA.chart = {
    groupedBar: groupedBar,
    donutSvg: donutSvg,
    donutLegend: donutLegend,
    barList: barList,
    colorOf: colorOf,
    PALETTE: PALETTE
  };
})(window.JZA = window.JZA || {});
