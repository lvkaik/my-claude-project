import { BUDGET_WARNING_RATIO } from '../config'
import type { Budget } from '../types'
import { remainingDays } from './date'

/**
 * 预算（PRD §6.4）。
 * 预算按「月份 + 分类」独立存储；新月份没有显式记录时，沿用最近一个月的金额作为初始值
 * （FR-04.10），用户修改后才会写入本月记录。
 */

export type BudgetStatus = 'normal' | 'warning' | 'over'

export interface ResolvedBudget {
  budget: Budget
  /** 沿用自哪个月份；本月有显式记录时为 null */
  inheritedFrom: string | null
}

/** 取某月某分类的预算：本月记录优先，否则沿用更早月份中最近的一条 */
export function resolveBudget(
  budgets: readonly Budget[],
  period: string,
  categoryId: string | null,
): ResolvedBudget | null {
  let inherited: Budget | null = null
  for (const b of budgets) {
    if (b.categoryId !== categoryId) continue
    if (b.period === period) return { budget: b, inheritedFrom: null }
    if (b.period < period && (!inherited || b.period > inherited.period)) inherited = b
  }
  return inherited ? { budget: inherited, inheritedFrom: inherited.period } : null
}

export interface BudgetView {
  /** 预算金额（分） */
  amount: number
  /** 已用（分） */
  used: number
  /** 剩余（分），超支时为负 */
  remaining: number
  /** used / amount */
  ratio: number
  status: BudgetStatus
  /** 剩余天数（含今天）；已结束的月份为 0 */
  remainingDays: number
  /** 剩余日均可用 = 剩余预算 ÷ 剩余天数；超支或无剩余天数时为 null */
  dailyAvailable: number | null
  /** 超支金额（分），未超支为 0 */
  overAmount: number
  inheritedFrom: string | null
}

export function calcBudgetView(
  amount: number,
  used: number,
  period: string,
  today: string,
  inheritedFrom: string | null = null,
): BudgetView {
  const remaining = amount - used
  const ratio = amount > 0 ? used / amount : 0
  const status: BudgetStatus =
    ratio > 1 ? 'over' : ratio >= BUDGET_WARNING_RATIO ? 'warning' : 'normal'
  const days = remainingDays(period, today)
  // 超支时不给日均（PRD FR-04.4）；剩余天数为 0（已结束的月份）时也不给
  const dailyAvailable = remaining > 0 && days > 0 ? Math.round(remaining / days) : null
  return {
    amount,
    used,
    remaining,
    ratio,
    status,
    remainingDays: days,
    dailyAvailable,
    overAmount: remaining < 0 ? -remaining : 0,
    inheritedFrom,
  }
}

export function budgetStatusLabel(status: BudgetStatus): string {
  if (status === 'over') return '已超支'
  if (status === 'warning') return '接近超支'
  return '正常'
}

/** 进度条宽度（0~100），超支时封顶在 100 */
export function progressPercent(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0
  return Math.min(100, ratio * 100)
}

/** 分类预算之和 vs 总预算（PRD FR-04.13，仅提示不限制） */
export function categoryBudgetSum(budgets: readonly Budget[], period: string): number {
  let total = 0
  for (const b of budgets) {
    if (b.categoryId !== null && b.period === period) total += b.amount
  }
  return total
}
