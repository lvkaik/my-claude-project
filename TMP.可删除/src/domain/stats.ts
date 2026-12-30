import type { Transaction } from '../types'
import { addDays, daysBetween, periodOf, weekStart } from './date'

/**
 * 本地使用统计（PRD §9.2 方案一）。
 * 全部在本机计算与展示，不上传；「本周记账天数」直接对应北极星指标。
 */

export interface UsageStats {
  /** 累计记账天数（有至少一笔账的日期数） */
  totalDays: number
  /** 累计记账笔数 */
  totalCount: number
  /** 本周记账天数（周一至周日） */
  weekDays: number
  /** 当前连续记账天数：今天没记时从昨天起算 */
  currentStreak: number
  longestStreak: number
  firstDate: string | null
  /** 已记账月数 */
  monthsCount: number
  /** 单笔记账耗时中位数（ms），暂无数据时为 null */
  medianDurationMs: number | null
  /** 近 30 天打卡日历，按日期升序 */
  calendar: { date: string; count: number }[]
}

export function calcUsageStats(
  txs: readonly Transaction[],
  today: string,
  durations: readonly number[] = [],
): UsageStats {
  const dayCounts = new Map<string, number>()
  const periods = new Set<string>()
  for (const t of txs) {
    dayCounts.set(t.date, (dayCounts.get(t.date) ?? 0) + 1)
    periods.add(periodOf(t.date))
  }

  const dates = [...dayCounts.keys()].sort()
  let longestStreak = 0
  let run = 0
  for (let i = 0; i < dates.length; i++) {
    run = i > 0 && daysBetween(dates[i - 1]!, dates[i]!) === 1 ? run + 1 : 1
    if (run > longestStreak) longestStreak = run
  }

  let currentStreak = 0
  let cursor = dayCounts.has(today) ? today : addDays(today, -1)
  while (dayCounts.has(cursor)) {
    currentStreak++
    cursor = addDays(cursor, -1)
  }

  const weekFrom = weekStart(today)
  let weekDays = 0
  for (const date of dayCounts.keys()) {
    if (date >= weekFrom && date <= today) weekDays++
  }

  const calendar: { date: string; count: number }[] = []
  for (let i = 29; i >= 0; i--) {
    const date = addDays(today, -i)
    calendar.push({ date, count: dayCounts.get(date) ?? 0 })
  }

  return {
    totalDays: dayCounts.size,
    totalCount: txs.length,
    weekDays,
    currentStreak,
    longestStreak,
    firstDate: dates[0] ?? null,
    monthsCount: periods.size,
    medianDurationMs: median(durations),
    calendar,
  }
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const value =
    sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
  return Math.round(value)
}
