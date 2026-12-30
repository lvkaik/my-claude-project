import type { Category, Transaction, TxType } from '../types'
import {
  addMonths,
  daysElapsed,
  daysInMonth,
  monthEnd,
  monthStart,
  pad2,
  previousSameSpan,
} from './date'

/**
 * 报表统计（PRD §6.5）。全部是纯函数：输入账单数组，输出聚合结果。
 * 金额一律整数（分）累加，因此「分类合计 = 总支出」在数学上必然成立。
 */

export interface MonthSummary {
  period: string
  expense: number
  income: number
  /** 结余 = 收入 − 支出 */
  balance: number
  expenseCount: number
  incomeCount: number
  txCount: number
  /** 当月已过天数（含今天），用于日均 */
  elapsedDays: number
  /** 日均支出 = 支出合计 ÷ 已过天数；未开始或无数据时为 0 */
  dailyAvgExpense: number
  /** 上月同期支出 / 收入 */
  prevExpense: number
  prevIncome: number
  /** 环比变化率（0.12 = +12%）；上月同期为 0 时为 null，界面显示「—」（PRD FR-05.3） */
  expenseMom: number | null
  incomeMom: number | null
}

export function monthSummary(
  txs: readonly Transaction[],
  period: string,
  today: string,
): MonthSummary {
  const span = previousSameSpan(period, today)
  const start = monthStart(period)
  const end = monthEnd(period)

  let expense = 0
  let income = 0
  let expenseCount = 0
  let incomeCount = 0
  let prevExpense = 0
  let prevIncome = 0

  for (const t of txs) {
    if (t.date >= span.start && t.date <= span.end) {
      if (t.type === 'expense') prevExpense += t.amount
      else prevIncome += t.amount
    }
    if (t.date < start || t.date > end) continue
    if (t.type === 'expense') {
      expense += t.amount
      expenseCount++
    } else {
      income += t.amount
      incomeCount++
    }
  }

  const elapsedDays = daysElapsed(period, today)
  return {
    period,
    expense,
    income,
    balance: income - expense,
    expenseCount,
    incomeCount,
    txCount: expenseCount + incomeCount,
    elapsedDays,
    dailyAvgExpense: elapsedDays > 0 ? Math.round(expense / elapsedDays) : 0,
    prevExpense,
    prevIncome,
    expenseMom: prevExpense > 0 ? (expense - prevExpense) / prevExpense : null,
    incomeMom: prevIncome > 0 ? (income - prevIncome) / prevIncome : null,
  }
}

export interface CategoryStat {
  categoryId: string
  name: string
  icon: string
  color: string
  archived: boolean
  amount: number
  count: number
  /** 占合计的比例 0~1 */
  ratio: number
  /** 由占比过小的分类合并而来（PRD FR-05.10） */
  merged: boolean
  /** 合并了多少个分类；未合并为 0 */
  mergedCount: number
}

/** 合并桶的伪分类 ID */
export const MERGED_CATEGORY_ID = '__merged__'
const MERGE_THRESHOLD = 0.02
const MERGE_MIN_CATEGORIES = 8
/** 环形图最多 12 段（= 分类色数量），超出部分合并进「其他」 */
const MAX_CHART_SEGMENTS = 12

/**
 * 分类占比。默认按金额降序；开启 mergeSmall 且分类数 > 8 时，
 * 把占比 < 2% 的分类合并进「其他」（若已存在同名分类则并入它，避免图例出现两个「其他」）。
 */
export function categoryBreakdown(
  txs: readonly Transaction[],
  categories: readonly Category[],
  period: string,
  type: TxType,
  opts: { mergeSmall?: boolean } = {},
): { stats: CategoryStat[]; total: number; count: number } {
  const start = monthStart(period)
  const end = monthEnd(period)
  const byId = new Map(categories.map((c) => [c.id, c]))
  const acc = new Map<string, { amount: number; count: number }>()

  let total = 0
  let count = 0
  for (const t of txs) {
    if (t.type !== type || t.date < start || t.date > end) continue
    const cur = acc.get(t.categoryId) ?? { amount: 0, count: 0 }
    cur.amount += t.amount
    cur.count++
    acc.set(t.categoryId, cur)
    total += t.amount
    count++
  }

  const stats: CategoryStat[] = []
  for (const [categoryId, v] of acc) {
    const cat = byId.get(categoryId)
    stats.push({
      categoryId,
      name: cat?.name ?? '未知分类',
      icon: cat?.icon ?? '❓',
      color: cat?.color ?? '#9aa0a6',
      archived: cat?.archived ?? false,
      amount: v.amount,
      count: v.count,
      ratio: total > 0 ? v.amount / total : 0,
      merged: false,
      mergedCount: 0,
    })
  }
  stats.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-Hans-CN'))

  if (!opts.mergeSmall || total === 0) {
    return { stats, total, count }
  }

  // 1) PRD FR-05.10：分类数 > 8 时，把占比 < 2% 的分类合并进「其他」
  const shouldMergeSmall = stats.length > MERGE_MIN_CATEGORIES
  const kept = shouldMergeSmall ? stats.filter((s) => s.ratio >= MERGE_THRESHOLD) : [...stats]
  const small = shouldMergeSmall ? stats.filter((s) => s.ratio < MERGE_THRESHOLD) : []

  // 2) 配色安全上限：分类色只有 12 个，超过 12 段必然出现两个同色分类，
  //    因此把尾部继续并入「其他」。排行榜与环形图共用这份数据，两边永远对得上。
  while (kept.length > MAX_CHART_SEGMENTS) {
    let idx = -1
    for (let i = kept.length - 1; i >= 0; i--) {
      if (kept[i]!.name !== '其他') {
        idx = i
        break
      }
    }
    if (idx < 0) break
    small.push(kept.splice(idx, 1)[0]!)
  }

  if (small.length === 0) return { stats: kept, total, count }

  const mergedAmount = small.reduce((sum, s) => sum + s.amount, 0)
  const mergedCount = small.reduce((sum, s) => sum + s.count, 0)
  const existingOther = kept.find((s) => s.name === '其他')
  if (existingOther) {
    existingOther.amount += mergedAmount
    existingOther.count += mergedCount
    existingOther.ratio = total > 0 ? existingOther.amount / total : 0
    existingOther.merged = true
    existingOther.mergedCount = small.length
  } else {
    kept.push({
      categoryId: MERGED_CATEGORY_ID,
      name: '其他',
      icon: '➕',
      color: '#898781',
      archived: false,
      amount: mergedAmount,
      count: mergedCount,
      ratio: total > 0 ? mergedAmount / total : 0,
      merged: true,
      mergedCount: small.length,
    })
  }
  kept.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'zh-Hans-CN'))
  return { stats: kept, total, count }
}

export interface DayPoint {
  /** 1..31 */
  day: number
  date: string
  amount: number
  count: number
}

/** 当月每日金额（未记账日期为 0，PRD FR-05.13） */
export function dailySeries(
  txs: readonly Transaction[],
  period: string,
  type: TxType,
): DayPoint[] {
  const days = daysInMonth(period)
  const points: DayPoint[] = []
  for (let d = 1; d <= days; d++) {
    points.push({ day: d, date: `${period}-${pad2(d)}`, amount: 0, count: 0 })
  }
  const start = monthStart(period)
  const end = monthEnd(period)
  for (const t of txs) {
    if (t.type !== type || t.date < start || t.date > end) continue
    const point = points[Number.parseInt(t.date.slice(8, 10), 10) - 1]
    if (!point) continue
    point.amount += t.amount
    point.count++
  }
  return points
}

/** 当月金额最大的 n 笔支出（PRD FR-05.18） */
export function topExpenses(
  txs: readonly Transaction[],
  period: string,
  n: number,
): Transaction[] {
  const start = monthStart(period)
  const end = monthEnd(period)
  const list: Transaction[] = []
  for (const t of txs) {
    if (t.type === 'expense' && t.date >= start && t.date <= end) list.push(t)
  }
  list.sort((a, b) => b.amount - a.amount || b.createdAt - a.createdAt)
  return list.slice(0, n)
}

export interface MonthPoint {
  period: string
  expense: number
  income: number
  balance: number
}

/** 近 count 个月对比（PRD FR-05.21），按月份升序 */
export function lastMonthsSummary(
  txs: readonly Transaction[],
  endPeriod: string,
  count: number,
): MonthPoint[] {
  const periods: string[] = []
  for (let i = count - 1; i >= 0; i--) periods.push(addMonths(endPeriod, -i))
  const acc = new Map(periods.map((p) => [p, { expense: 0, income: 0 }]))
  const first = monthStart(periods[0]!)
  const last = monthEnd(periods[periods.length - 1]!)
  for (const t of txs) {
    if (t.date < first || t.date > last) continue
    const bucket = acc.get(t.date.slice(0, 7))
    if (!bucket) continue
    if (t.type === 'expense') bucket.expense += t.amount
    else bucket.income += t.amount
  }
  return periods.map((period) => {
    const v = acc.get(period)!
    return { period, expense: v.expense, income: v.income, balance: v.income - v.expense }
  })
}

export interface DayGroup {
  date: string
  items: Transaction[]
  expense: number
  income: number
}

/**
 * 按日分组：日期倒序，组内按创建时间倒序（PRD FR-02.1）。
 * 组头需要的当日支出 / 收入合计一并算好。
 */
export function groupByDate(txs: readonly Transaction[]): DayGroup[] {
  const sorted = [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return b.createdAt - a.createdAt
  })
  const groups: DayGroup[] = []
  let current: DayGroup | null = null
  for (const t of sorted) {
    if (!current || current.date !== t.date) {
      current = { date: t.date, items: [], expense: 0, income: 0 }
      groups.push(current)
    }
    current.items.push(t)
    if (t.type === 'expense') current.expense += t.amount
    else current.income += t.amount
  }
  return groups
}
