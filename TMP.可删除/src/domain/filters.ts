import type { Transaction, TxType } from '../types'
import { addMonths, monthEnd, monthStart, periodOf } from './date'

/**
 * 账单筛选（PRD §6.2.3）。条件可以组合使用，结果与合计都基于同一份过滤结果。
 */

export type DateRangeKey = 'all' | 'this-month' | 'last-month' | 'last-3-months' | 'custom'

export interface Filters {
  /** 备注关键词，不区分大小写 */
  keyword: string
  type: 'all' | TxType
  categoryIds: string[]
  methodIds: string[]
  range: DateRangeKey
  customStart: string
  customEnd: string
}

export const EMPTY_FILTERS: Filters = {
  keyword: '',
  type: 'all',
  categoryIds: [],
  methodIds: [],
  range: 'all',
  customStart: '',
  customEnd: '',
}

export function isFilterActive(filters: Filters): boolean {
  return (
    filters.keyword.trim() !== '' ||
    filters.type !== 'all' ||
    filters.categoryIds.length > 0 ||
    filters.methodIds.length > 0 ||
    filters.range !== 'all'
  )
}

export function countActiveFilters(filters: Filters): number {
  let count = 0
  if (filters.keyword.trim() !== '') count++
  if (filters.type !== 'all') count++
  if (filters.categoryIds.length > 0) count++
  if (filters.methodIds.length > 0) count++
  if (filters.range !== 'all') count++
  return count
}

/** 把日期范围选项解析成闭区间；全部时间返回 null */
export function resolveRange(
  filters: Filters,
  today: string,
): { start: string; end: string } | null {
  const current = periodOf(today)
  switch (filters.range) {
    case 'this-month':
      return { start: monthStart(current), end: monthEnd(current) }
    case 'last-month': {
      const prev = addMonths(current, -1)
      return { start: monthStart(prev), end: monthEnd(prev) }
    }
    case 'last-3-months':
      return { start: monthStart(addMonths(current, -2)), end: monthEnd(current) }
    case 'custom': {
      if (!filters.customStart && !filters.customEnd) return null
      const start = filters.customStart || '0000-01-01'
      const end = filters.customEnd || '9999-12-31'
      return start <= end ? { start, end } : { start: end, end: start }
    }
    case 'all':
    default:
      return null
  }
}

export function applyFilters(
  txs: readonly Transaction[],
  filters: Filters,
  today: string,
): Transaction[] {
  const keyword = filters.keyword.trim().toLowerCase()
  const range = resolveRange(filters, today)
  const categories = filters.categoryIds.length > 0 ? new Set(filters.categoryIds) : null
  const methods = filters.methodIds.length > 0 ? new Set(filters.methodIds) : null

  return txs.filter((t) => {
    if (filters.type !== 'all' && t.type !== filters.type) return false
    if (categories && !categories.has(t.categoryId)) return false
    if (methods && (!t.paymentMethodId || !methods.has(t.paymentMethodId))) return false
    if (range && (t.date < range.start || t.date > range.end)) return false
    if (keyword && !t.note.toLowerCase().includes(keyword)) return false
    return true
  })
}

export interface FilterTotals {
  count: number
  expense: number
  income: number
}

/** 筛选结果合计（PRD FR-02.14），金额为整数分 */
export function filterTotals(txs: readonly Transaction[]): FilterTotals {
  let expense = 0
  let income = 0
  for (const t of txs) {
    if (t.type === 'expense') expense += t.amount
    else income += t.amount
  }
  return { count: txs.length, expense, income }
}
