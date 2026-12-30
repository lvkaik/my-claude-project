/**
 * 日期工具。
 * 记账日期是不带时区的本地日期字符串（PRD §7.1），因此这里一律用整数与
 * `new Date(y, m - 1, d)` 做本地运算，绝不使用 `new Date('YYYY-MM-DD')`（那是 UTC）。
 */

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function todayStr(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
}

export function currentPeriod(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`
}

/** 取日期所属月份：2026-12-30 → 2026-12 */
export function periodOf(date: string): string {
  return date.slice(0, 7)
}

function parts(date: string): [number, number, number] {
  return [
    Number.parseInt(date.slice(0, 4), 10),
    Number.parseInt(date.slice(5, 7), 10),
    Number.parseInt(date.slice(8, 10), 10),
  ]
}

function toLocalDate(date: string): Date {
  const [y, m, d] = parts(date)
  // 固定在中午，避开夏令时切换点导致日期回退一天
  return new Date(y, m - 1, d, 12)
}

function fromLocalDate(dt: Date): string {
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`
}

export function daysInMonthOf(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function daysInMonth(period: string): number {
  const [y, m] = [Number.parseInt(period.slice(0, 4), 10), Number.parseInt(period.slice(5, 7), 10)]
  return daysInMonthOf(y, m)
}

export function isValidPeriod(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}$/.test(s)) return false
  const m = Number.parseInt(s.slice(5, 7), 10)
  return m >= 1 && m <= 12
}

export function isValidDateStr(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = parts(s)
  if (y < 1970 || y > 2999) return false
  if (m < 1 || m > 12) return false
  return d >= 1 && d <= daysInMonthOf(y, m)
}

export function addDays(date: string, delta: number): string {
  const dt = toLocalDate(date)
  dt.setDate(dt.getDate() + delta)
  return fromLocalDate(dt)
}

/** 月份加减：addMonths('2026-01', -1) → '2025-12' */
export function addMonths(period: string, delta: number): string {
  const y = Number.parseInt(period.slice(0, 4), 10)
  const m = Number.parseInt(period.slice(5, 7), 10)
  const dt = new Date(y, m - 1 + delta, 1, 12)
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`
}

export function monthStart(period: string): string {
  return `${period}-01`
}

export function monthEnd(period: string): string {
  return `${period}-${pad2(daysInMonth(period))}`
}

/** to − from，单位：天 */
export function daysBetween(from: string, to: string): number {
  return Math.round((toLocalDate(to).getTime() - toLocalDate(from).getTime()) / 86_400_000)
}

/** 0 = 周日 … 6 = 周六 */
export function weekdayIndex(date: string): number {
  return toLocalDate(date).getDay()
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function weekdayLabel(date: string): string {
  return WEEKDAYS[weekdayIndex(date)]
}

/** 本周一（国内习惯以周一为一周开始） */
export function weekStart(today: string): string {
  const idx = weekdayIndex(today)
  return addDays(today, idx === 0 ? -6 : 1 - idx)
}

export type PeriodRelation = 'past' | 'current' | 'future'

export function periodRelation(period: string, today: string): PeriodRelation {
  const cur = periodOf(today)
  if (period < cur) return 'past'
  if (period > cur) return 'future'
  return 'current'
}

/** 当月已过天数（含今天）：日均支出 = 支出合计 ÷ 已过天数（PRD FR-05.2） */
export function daysElapsed(period: string, today: string): number {
  const rel = periodRelation(period, today)
  if (rel === 'past') return daysInMonth(period)
  if (rel === 'future') return 0
  return Number.parseInt(today.slice(8, 10), 10)
}

/** 剩余天数（含今天）：预算日均可用的分母（PRD FR-04.2） */
export function remainingDays(period: string, today: string): number {
  const rel = periodRelation(period, today)
  if (rel === 'past') return 0
  if (rel === 'future') return daysInMonth(period)
  return daysInMonth(period) - Number.parseInt(today.slice(8, 10), 10) + 1
}

/**
 * 上月同期区间（PRD FR-05.4）：当前月未结束时，取上月 1 日至上月同日，
 * 避免「月中对比整月」失真。3/31 对比 2 月时，同期截止到 2/28。
 */
export function previousSameSpan(period: string, today: string): { start: string; end: string } {
  const prev = addMonths(period, -1)
  const start = monthStart(prev)
  if (periodRelation(period, today) !== 'current') return { start, end: monthEnd(prev) }
  const day = Number.parseInt(today.slice(8, 10), 10)
  return { start, end: `${prev}-${pad2(Math.min(day, daysInMonth(prev)))}` }
}

export function formatMonthDay(date: string): string {
  return `${Number.parseInt(date.slice(5, 7), 10)}月${Number.parseInt(date.slice(8, 10), 10)}日`
}

export function formatFullDate(date: string): string {
  const [y, m, d] = parts(date)
  return `${y}年${m}月${d}日`
}

export function formatPeriodLabel(period: string): string {
  return `${Number.parseInt(period.slice(0, 4), 10)}年${Number.parseInt(period.slice(5, 7), 10)}月`
}

/**
 * 列表分组头与详情里的日期文案（PRD FR-02.4）：
 * 今天/昨天用相对标签，其余用具体日期；跨年时补上年份。
 */
export function dayLabel(date: string, today: string): string {
  const md = formatMonthDay(date)
  if (date === today) return `今天 · ${md}`
  if (date === addDays(today, -1)) return `昨天 · ${md}`
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  return sameYear ? md : formatFullDate(date)
}

/** 相对日期词（今天/昨天），没有则返回 null，用于列表高亮 */
export function relativeDayWord(date: string, today: string): string | null {
  if (date === today) return '今天'
  if (date === addDays(today, -1)) return '昨天'
  return null
}

/** 用于文件名的时间戳：20261230_1530 */
export function fileTimestamp(now: Date = new Date()): string {
  return (
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}` +
    `_${pad2(now.getHours())}${pad2(now.getMinutes())}`
  )
}

/** 时间戳 → 「2026年12月30日 15:30」 */
export function formatDateTime(timestamp: number): string {
  const dt = new Date(timestamp)
  return `${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日 ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`
}

/** 时间戳 → 「今天 / 昨天 / N 天前」 */
export function formatRelativeDay(timestamp: number, now = Date.now()): string {
  const target = todayStr(new Date(timestamp))
  const current = todayStr(new Date(now))
  const diff = daysBetween(target, current)
  if (diff <= 0) return '今天'
  if (diff === 1) return '昨天'
  return `${diff} 天前`
}
