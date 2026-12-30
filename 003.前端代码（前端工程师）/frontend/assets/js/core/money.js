/* ==========================================================================
   金额（Money）
   --------------------------------------------------------------------------
   PRD §7 / FR-09.12：金额一律以「分」为单位的整数存储与运算，
   **严禁浮点数参与求和**。本模块是全站唯一的钱相关入口：
   - 领域层一律传整数分
   - 只有格式化时才转成带千分位的字符串
   ========================================================================== */
(function (JZ) {
  'use strict';

  /** 金额上限：99,999,999.99 元（PRD §6.1.3） */
  var MAX_CENTS = 9999999999;

  /**
   * 把十进制字符串转成整数分。
   * 直接在字符串上运算，不经过 parseFloat，因此 0.1 + 0.2 不会出错。
   * @param {string} str 形如 "1286"、"1286.5"、"1286.50"
   * @returns {number|null} 整数分；格式非法返回 null
   */
  function decimalToCents(str) {
    var m = /^(\d*)(?:\.(\d*))?$/.exec(str);
    if (!m) return null;

    var intPart = m[1] || '0';
    var fracPart = m[2] || '';
    // 整数部分超过 8 位即超出上限
    if (intPart.length > 8) return null;

    // 小数最多取 2 位，多余位数由输入层拦截，这里仅做兜底截断
    var frac = (fracPart + '00').slice(0, 2);
    return parseInt(intPart, 10) * 100 + parseInt(frac, 10);
  }

  /**
   * 计算金额输入框里的表达式（PRD FR-01.2：支持 + / - 运算）。
   * 全程整数分运算，无浮点误差。
   *
   * @param {string} raw 用户输入，如 "32+18"、"1,286.50"、"5-9"
   * @returns {{raw:string, empty:boolean, cents:number, complete:boolean,
   *            negative:boolean, tooLarge:boolean, error:string|null}}
   */
  function evaluate(raw) {
    var source = String(raw == null ? '' : raw);
    var s = source.replace(/[\s,，]/g, '');

    var out = {
      raw: source,
      empty: s === '',
      cents: 0,
      complete: false,
      negative: false,
      tooLarge: false,
      error: null
    };
    if (out.empty) return out;

    if (/[^0-9.+\-]/.test(s)) {
      out.error = 'invalid-char';
      return out;
    }

    var parts = s.match(/[+\-]?[0-9]*\.?[0-9]*/g).filter(Boolean);
    if (!parts.length) {
      out.error = 'invalid';
      return out;
    }

    var total = 0;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      var sign = 1;
      if (part.charAt(0) === '+') part = part.slice(1);
      else if (part.charAt(0) === '-') {
        sign = -1;
        part = part.slice(1);
      }

      // "32+"、"3++5"、". " 之类的残缺项：算式还没写完，不能保存
      if (part === '' || part === '.') {
        out.error = 'incomplete';
        return out;
      }
      if (part.indexOf('.') !== part.lastIndexOf('.')) {
        out.error = 'invalid';
        return out;
      }

      // 整数部分超过 8 位即超出 99,999,999.99 的上限（PRD §6.1.3）
      var intDigits = part.split('.')[0];
      if (intDigits.length > 8) {
        out.error = 'too-large';
        out.tooLarge = true;
        return out;
      }

      var cents = decimalToCents(part);
      if (cents === null) {
        out.error = 'invalid';
        return out;
      }
      total += sign * cents;
    }

    out.cents = total;
    out.complete = true;
    out.negative = total < 0;
    out.tooLarge = total > MAX_CENTS;
    return out;
  }

  /**
   * 整数求和。领域层所有合计都必须走这里。
   * @param {Array} list
   * @param {(item:any)=>number} [pick] 取值函数，默认取 item.amount
   */
  function sum(list, pick) {
    var get = pick || function (item) { return item.amount; };
    var total = 0;
    for (var i = 0; i < list.length; i++) total += get(list[i]) || 0;
    return total;
  }

  /**
   * 格式化为展示字符串。
   * @param {number} cents 整数分
   * @param {{symbol?:string, sign?:'auto'|'always'|'never'}} [opts]
   */
  function format(cents, opts) {
    var o = opts || {};
    var symbol = o.symbol === undefined ? '¥' : o.symbol;
    var value = Math.round(cents || 0);
    var abs = Math.abs(value);

    var sign = '';
    if (value < 0 && o.sign !== 'never') sign = '-';
    else if (value > 0 && o.sign === 'always') sign = '+';

    var yuan = Math.floor(abs / 100);
    var frac = String(abs % 100);
    while (frac.length < 2) frac = '0' + frac;

    return sign + symbol + groupDigits(yuan) + '.' + frac;
  }

  /** 图表坐标轴用的紧凑写法：552000 → "5,520"，120000000 → "1.2万" */
  function formatCompact(cents, symbol) {
    var yuan = Math.round(Math.abs(cents || 0)) / 100;
    if (yuan >= 10000) {
      var wan = yuan / 10000;
      return (wan >= 100 ? wan.toFixed(0) : wan.toFixed(1).replace(/\.0$/, '')) + '万';
    }
    return (symbol === undefined ? '¥' : symbol) + groupDigits(Math.round(yuan));
  }

  /** 给整数加千分位 */
  function groupDigits(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /**
   * 输入时实时格式化（PRD FR-01.3）：给算式里每一项的整数部分加千分位，
   * 运算符与小数点原样保留，所以 "1234+56.5" → "1,234+56.5"。
   * 纯字符串变换，光标位置由调用方（ui/record-drawer.js）负责保持。
   */
  function formatExpressionInput(raw) {
    return String(raw == null ? '' : raw).replace(/[0-9.]+/g, function (token) {
      var dot = token.indexOf('.');
      var intPart = dot === -1 ? token : token.slice(0, dot);
      var fracPart = dot === -1 ? '' : token.slice(dot);
      return groupDigits(intPart || '0') + fracPart;
    });
  }

  /**
   * 百分比，保留 1 位小数（PRD §6.5.5 允许 ±0.1% 舍入误差）。
   * @returns {number} 如 65.7
   */
  function percent(part, total) {
    if (!total) return 0;
    return Math.round((part / total) * 1000) / 10;
  }

  JZ.money = {
    MAX_CENTS: MAX_CENTS,
    decimalToCents: decimalToCents,
    evaluate: evaluate,
    sum: sum,
    format: format,
    formatCompact: formatCompact,
    formatExpressionInput: formatExpressionInput,
    groupDigits: groupDigits,
    percent: percent
  };
})(window.JZ = window.JZ || {});
