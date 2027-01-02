/**
 * 金额工具（纯函数）。
 * 全链路以整数分处理，仅在输出 CSV 时才转成元字符串；禁止浮点参与金额运算。
 */

/** 把数据库聚合结果安全转为 Number（真实业务量级远小于 Number 安全整数） */
export function num(value) {
  if (value === null || value === undefined) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** 百分比：保留 1 位小数，分母为 0 返回 null（页面显示「—」） */
export function percent(part, total) {
  if (!total) return null;
  return Math.round((Number(part) / Number(total)) * 1000) / 10;
}

/** 整数分 → 元字符串（两位小数，无千分位，供 CSV 使用） */
export function centsToYuan(value) {
  const rounded = Math.round(Number(value || 0));
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const yuan = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${yuan}.${frac}`;
}
