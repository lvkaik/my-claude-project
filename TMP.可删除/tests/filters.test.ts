import { describe, expect, it } from 'vitest'
import {
  applyFilters,
  countActiveFilters,
  EMPTY_FILTERS,
  filterTotals,
  isFilterActive,
  resolveRange,
} from '../src/domain/filters'
import { CATEGORY_PALETTE, pickUnusedColor, resolveCategoryColor } from '../src/domain/palette'
import { tx } from './fixtures'

const TODAY = '2026-12-30'

const txs = [
  tx({ id: 'a', amount: 3200, date: '2026-12-30', categoryId: 'exp_food', note: 'Lunch 午饭' }),
  tx({ id: 'b', amount: 500000, date: '2026-12-20', categoryId: 'inc_salary', type: 'income' }),
  tx({ id: 'c', amount: 128650, date: '2026-11-15', categoryId: 'exp_shop', note: '显示器' }),
  tx({ id: 'd', amount: 9900, date: '2026-10-05', categoryId: 'exp_food', paymentMethodId: 'pm_cash' }),
]

describe('筛选', () => {
  it('空条件不过滤', () => {
    expect(isFilterActive(EMPTY_FILTERS)).toBe(false)
    expect(applyFilters(txs, EMPTY_FILTERS, TODAY).length).toBe(4)
  })

  it('关键词不区分大小写，匹配备注', () => {
    const result = applyFilters(txs, { ...EMPTY_FILTERS, keyword: 'lunch' }, TODAY)
    expect(result.map((t) => t.id)).toEqual(['a'])
  })

  it('类型、分类、支付方式可组合', () => {
    const byType = applyFilters(txs, { ...EMPTY_FILTERS, type: 'income' }, TODAY)
    expect(byType.map((t) => t.id)).toEqual(['b'])

    const byCategory = applyFilters(txs, { ...EMPTY_FILTERS, categoryIds: ['exp_food'] }, TODAY)
    expect(byCategory.map((t) => t.id)).toEqual(['a', 'd'])

    const byMethod = applyFilters(txs, { ...EMPTY_FILTERS, methodIds: ['pm_cash'] }, TODAY)
    expect(byMethod.map((t) => t.id)).toEqual(['d'])

    const combined = applyFilters(
      txs,
      { ...EMPTY_FILTERS, type: 'expense', categoryIds: ['exp_food'], methodIds: ['pm_cash'] },
      TODAY,
    )
    expect(combined.map((t) => t.id)).toEqual(['d'])
  })

  it('日期范围', () => {
    expect(resolveRange({ ...EMPTY_FILTERS, range: 'this-month' }, TODAY)).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    })
    expect(resolveRange({ ...EMPTY_FILTERS, range: 'last-month' }, TODAY)).toEqual({
      start: '2026-11-01',
      end: '2026-11-30',
    })
    expect(resolveRange({ ...EMPTY_FILTERS, range: 'last-3-months' }, TODAY)).toEqual({
      start: '2026-10-01',
      end: '2026-12-31',
    })
    expect(resolveRange({ ...EMPTY_FILTERS, range: 'all' }, TODAY)).toBeNull()

    const lastMonth = applyFilters(txs, { ...EMPTY_FILTERS, range: 'last-month' }, TODAY)
    expect(lastMonth.map((t) => t.id)).toEqual(['c'])

    // 自定义范围：起止写反也按区间处理（12-01 ~ 12-25 内只有 12-20 那笔收入）
    const custom = applyFilters(
      txs,
      { ...EMPTY_FILTERS, range: 'custom', customStart: '2026-12-25', customEnd: '2026-12-01' },
      TODAY,
    )
    expect(custom.map((t) => t.id)).toEqual(['b'])
  })

  it('合计与生效条件数', () => {
    const filtered = applyFilters(txs, { ...EMPTY_FILTERS, type: 'expense' }, TODAY)
    expect(filterTotals(filtered)).toEqual({ count: 3, expense: 141750, income: 0 })
    expect(countActiveFilters({ ...EMPTY_FILTERS, keyword: 'x', type: 'income' })).toBe(2)
  })
})

describe('配色', () => {
  it('调色板 12 色，深色模式换档位而不是反色', () => {
    expect(CATEGORY_PALETTE.length).toBe(12)
    expect(resolveCategoryColor('#2a78d6', false)).toBe('#2a78d6')
    expect(resolveCategoryColor('#2a78d6', true)).toBe('#3987e5')
    expect(resolveCategoryColor('#2A78D6', true)).toBe('#3987e5')
    // 自定义色值原样返回
    expect(resolveCategoryColor('#ff6b6b', true)).toBe('#ff6b6b')
  })

  it('新增分类挑一个没用过的颜色', () => {
    const used = CATEGORY_PALETTE.slice(0, 5).map((p) => p.light)
    expect(pickUnusedColor(used)).toBe(CATEGORY_PALETTE[5]!.light)
    // 全被占用时挑用得最少的
    const all = [...CATEGORY_PALETTE.map((p) => p.light), CATEGORY_PALETTE[0]!.light]
    expect(pickUnusedColor(all)).toBe(CATEGORY_PALETTE[1]!.light)
  })
})
