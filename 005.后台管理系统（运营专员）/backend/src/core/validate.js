/**
 * 入参校验与解析（纯函数）。
 * 所有查询参数都在这一层收敛类型，避免把原始字符串直接拼进 SQL。
 */
import { isValidDate, isValidPeriod } from './date.js';

export { isValidDate, isValidPeriod };

export function str(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

export function intParam(value, { fallback = null, min = null, max = null } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n)) return fallback;
  if (min !== null && n < min) return min;
  if (max !== null && n > max) return max;
  return n;
}

export function enumParam(value, allowed, fallback = '') {
  const v = String(value ?? '').trim();
  return allowed.includes(v) ? v : fallback;
}

/** 转义 LIKE 通配符，配合 SQL 中的 ESCAPE '\\' 使用 */
export function escapeLike(value) {
  return String(value ?? '').replace(/[\\%_]/g, '\\$&');
}

export function likePattern(value) {
  return `%${escapeLike(value)}%`;
}

export function parsePagination(query, { defaultSize = 20, allowedSizes = [20, 50, 100] } = {}) {
  const page = Math.max(1, intParam(query.page, { fallback: 1 }) || 1);
  let pageSize = intParam(query.pageSize, { fallback: defaultSize }) || defaultSize;
  if (!allowedSizes.includes(pageSize)) pageSize = defaultSize;
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** 解析可选的日期区间；起止颠倒时自动交换 */
export function parseDateRange(fromRaw, toRaw) {
  let from = isValidDate(fromRaw) ? String(fromRaw) : '';
  let to = isValidDate(toRaw) ? String(toRaw) : '';
  if (from && to && from > to) {
    const t = from;
    from = to;
    to = t;
  }
  return { from, to };
}

export function normalizePeriod(value, fallback) {
  return isValidPeriod(value) ? String(value) : fallback;
}
