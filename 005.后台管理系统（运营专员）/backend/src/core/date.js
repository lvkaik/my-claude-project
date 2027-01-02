/**
 * 日期工具（纯函数）。
 *
 * 口径与 003 前端 core/date.js 一致：
 *  · trans_date 是本地日期字符串 YYYY-MM-DD，比较用字符串
 *  · 时间戳是 UTC 毫秒，展示统一转为 Asia/Shanghai
 *  · 「今天」由服务端按业务时区计算，不依赖 MySQL CURDATE()
 */
const TIMEZONE = 'Asia/Shanghai';
const TZ_OFFSET = '+08:00';
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n) {
  return (n < 10 ? '0' : '') + n;
}

function zonedParts(ms) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const out = {};
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = part.value;
  }
  return out;
}

export function todayStr(now = Date.now()) {
  const p = zonedParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatDate(ms) {
  if (ms === null || ms === undefined) return '';
  return todayStr(Number(ms));
}

export function formatDateTime(ms) {
  if (ms === null || ms === undefined) return '';
  const p = zonedParts(Number(ms));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

export function compactStamp(now = Date.now()) {
  const p = zonedParts(now);
  return `${p.year}${p.month}${p.day}_${p.hour}${p.minute}${p.second}`;
}

export function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [y, m, d] = String(value).split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidPeriod(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));
}

export function daysInMonth(period) {
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthRange(period) {
  return { start: `${period}-01`, end: `${period}-${pad2(daysInMonth(period))}` };
}

export function addMonths(period, delta) {
  let y = Number(period.slice(0, 4));
  let m = Number(period.slice(5, 7)) + delta;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return `${y}-${pad2(m)}`;
}

function parseParts(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return { y, m, d };
}

export function addDays(dateStr, n) {
  const p = parseParts(dateStr);
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** 区间天数（含起止两端） */
export function inclusiveDays(from, to) {
  const a = parseParts(from);
  const b = parseParts(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / DAY_MS) + 1;
}

/** 业务时区某天 00:00:00.000 的 UTC 毫秒 */
export function startOfDayMs(dateStr) {
  const t = Date.parse(`${dateStr}T00:00:00${TZ_OFFSET}`);
  return Number.isFinite(t) ? t : NaN;
}

/** 业务时区某天 23:59:59.999 的 UTC 毫秒 */
export function endOfDayMs(dateStr) {
  const next = addDays(dateStr, 1);
  const t = Date.parse(`${next}T00:00:00${TZ_OFFSET}`) - 1;
  return Number.isFinite(t) ? t : NaN;
}

/** 当月已过天数（含今天），与 003 core/date.js elapsedDays 一致 */
export function elapsedDays(period, today) {
  const range = monthRange(period);
  if (today < range.start) return 0;
  if (today > range.end) return daysInMonth(period);
  return parseParts(today).d;
}

/** 本期区间：未结束月份只算到今天，已结束月份算整月 */
export function currentRange(period, today) {
  const range = monthRange(period);
  if (today < range.start) return { start: range.start, end: range.start, empty: true };
  if (today > range.end) return { start: range.start, end: range.end, empty: false };
  return { start: range.start, end: today, empty: false };
}

/** 上月同期区间，与 003 core/date.js prevSameRange 一致 */
export function prevSameRange(period, today) {
  const prev = addMonths(period, -1);
  const prevDays = daysInMonth(prev);
  const range = monthRange(period);
  let end;
  if (today > range.end) {
    end = `${prev}-${pad2(prevDays)}`;
  } else {
    end = `${prev}-${pad2(Math.min(parseParts(today).d, prevDays))}`;
  }
  return { period: prev, start: `${prev}-01`, end };
}

/** 生成以 endPeriod 结尾、长度为 count 的月份数组（升序） */
export function lastPeriods(endPeriod, count) {
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) out.push(addMonths(endPeriod, -i));
  return out;
}

export function periodOfDate(dateStr) {
  return String(dateStr).slice(0, 7);
}
