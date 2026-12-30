import { describe, expect, it } from 'vitest'
import {
  categoryBreakdown,
  dailySeries,
  groupByDate,
  lastMonthsSummary,
  monthSummary,
  topExpenses,
} from '../src/domain/reports'
import { CATEGORIES, category, tx } from './fixtures'

describe('月度概览', () => {
  const txs = [
    tx({ id: 'a', amount: 100000, date: '2026-12-01', categoryId: 'exp_food' }),
    tx({ id: 'b', amount: 50000, date: '2026-12-15', categoryId: 'exp_shop' }),
    tx({ id: 'c', amount: 1200000, date: '2026-12-05', categoryId: 'inc_salary', type: 'income' }),
    // 上月同期（12/30 → 上月 1~30 日）
    tx({ id: 'd', amount: 200000, date: '2026-11-10', categoryId: 'exp_food' }),
    tx({ id: 'e', amount: 99999, date: '2026-11-30', categoryId: 'exp_shop' }),
  ]

  it('支出 / 收入 / 结余 / 笔数 / 日均', () => {
    const s = monthSummary(txs, '2026-12', '2026-12-30')
    expect(s.expense).toBe(150000)
    expect(s.income).toBe(1200000)
    expect(s.balance).toBe(1050000)
    expect(s.expenseCount).toBe(2)
    expect(s.incomeCount).toBe(1)
    expect(s.elapsedDays).toBe(30)
    expect(s.dailyAvgExpense).toBe(5000) // 1500 / 30
  })

  it('环比按上月同期计算（PRD FR-05.4）', () => {
    const s = monthSummary(txs, '2026-12', '2026-12-30')
    expect(s.prevExpense).toBe(299999)
    // (150000 - 299999) / 299999
    expect(s.expenseMom).toBeCloseTo(-0.5, 2)
  })

  it('上月同期为 0 时环比为 null，界面显示「—」（PRD FR-05.3）', () => {
    const s = monthSummary([txs[0]!], '2026-12', '2026-12-30')
    expect(s.prevExpense).toBe(0)
    expect(s.expenseMom).toBeNull()
    expect(s.incomeMom).toBeNull()
  })

  it('已结束的月份对比上月整月', () => {
    const s = monthSummary(txs, '2026-11', '2026-12-30')
    expect(s.expense).toBe(299999)
    expect(s.elapsedDays).toBe(30)
  })
})

describe('分类占比', () => {
  it('按金额降序，金额合计等于总支出，占比合计 100%', () => {
    const txs = [
      tx({ id: 'a', amount: 124900, date: '2026-12-01', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 72300, date: '2026-12-02', categoryId: 'exp_shop' }),
      tx({ id: 'c', amount: 39400, date: '2026-12-03', categoryId: 'exp_transport' }),
      tx({ id: 'd', amount: 100, date: '2026-12-04', categoryId: 'exp_food' }),
    ]
    const { stats, total } = categoryBreakdown(txs, CATEGORIES, '2026-12', 'expense')
    expect(total).toBe(236700)
    expect(stats.map((s) => s.categoryId)).toEqual(['exp_food', 'exp_shop', 'exp_transport'])
    expect(stats[0]!.amount).toBe(125000)
    expect(stats[0]!.count).toBe(2)
    expect(stats.reduce((sum, s) => sum + s.amount, 0)).toBe(total)
    expect(stats.reduce((sum, s) => sum + s.ratio, 0)).toBeCloseTo(1, 6)
  })

  it('只统计当月与指定类型', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-12-01', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 200, date: '2026-11-01', categoryId: 'exp_food' }),
      tx({ id: 'c', amount: 300, date: '2026-12-01', categoryId: 'inc_salary', type: 'income' }),
    ]
    expect(categoryBreakdown(txs, CATEGORIES, '2026-12', 'expense').total).toBe(100)
    expect(categoryBreakdown(txs, CATEGORIES, '2026-12', 'income').total).toBe(300)
  })

  it('分类数 > 8 时把占比 < 2% 的合并进「其他」（PRD FR-05.10）', () => {
    const cats = Array.from({ length: 10 }, (_, i) =>
      category({ id: `c${i}`, name: `分类${i}`, order: i }),
    )
    // 前 8 个各 1000，第 9、10 个各 10（占比远小于 2%）
    const txs = [
      ...cats.slice(0, 8).map((c, i) => tx({ id: `t${i}`, amount: 100000, date: '2026-12-01', categoryId: c.id })),
      tx({ id: 'x1', amount: 1000, date: '2026-12-01', categoryId: 'c8' }),
      tx({ id: 'x2', amount: 1000, date: '2026-12-01', categoryId: 'c9' }),
    ]
    const { stats, total } = categoryBreakdown(txs, cats, '2026-12', 'expense', { mergeSmall: true })
    expect(stats.length).toBe(9)
    const other = stats.find((s) => s.name === '其他')
    expect(other?.merged).toBe(true)
    expect(other?.amount).toBe(2000)
    expect(stats.reduce((sum, s) => sum + s.amount, 0)).toBe(total)
    expect(stats.reduce((sum, s) => sum + s.ratio, 0)).toBeCloseTo(1, 6)
  })

  it('已存在的「其他」分类吸收合并项，图例不出现两个「其他」', () => {
    const cats = [
      ...Array.from({ length: 8 }, (_, i) => category({ id: `c${i}`, name: `分类${i}`, order: i })),
      category({ id: 'other', name: '其他', order: 9, isFallback: true }),
      category({ id: 'tail', name: '尾巴', order: 10 }),
    ]
    const txs = [
      ...cats.slice(0, 8).map((c, i) => tx({ id: `t${i}`, amount: 100000, date: '2026-12-01', categoryId: c.id })),
      tx({ id: 'o', amount: 20000, date: '2026-12-01', categoryId: 'other' }),
      tx({ id: 'x', amount: 500, date: '2026-12-01', categoryId: 'tail' }),
    ]
    const { stats } = categoryBreakdown(txs, cats, '2026-12', 'expense', { mergeSmall: true })
    expect(stats.filter((s) => s.name === '其他').length).toBe(1)
    expect(stats.find((s) => s.name === '其他')?.amount).toBe(20500)
    expect(stats.find((s) => s.name === '其他')?.merged).toBe(true)
  })

  it('无数据时返回空数组而不是 NaN', () => {
    const { stats, total } = categoryBreakdown([], CATEGORIES, '2026-12', 'expense')
    expect(stats).toEqual([])
    expect(total).toBe(0)
  })
})

describe('每日趋势与 TOP', () => {
  const txs = [
    tx({ id: 'a', amount: 3200, date: '2026-12-01', categoryId: 'exp_food' }),
    tx({ id: 'b', amount: 1800, date: '2026-12-01', categoryId: 'exp_food' }),
    tx({ id: 'c', amount: 200000, date: '2026-12-20', categoryId: 'exp_shop' }),
  ]

  it('每日序列覆盖整月，未记账日期为 0', () => {
    const series = dailySeries(txs, '2026-12', 'expense')
    expect(series.length).toBe(31)
    expect(series[0]!.amount).toBe(5000)
    expect(series[0]!.count).toBe(2)
    expect(series[1]!.amount).toBe(0)
    expect(series[19]!.amount).toBe(200000)
    expect(series.reduce((s, p) => s + p.amount, 0)).toBe(205000)
  })

  it('闰年 2 月有 29 天', () => {
    expect(dailySeries([], '2024-02', 'expense').length).toBe(29)
  })

  it('TOP 支出按金额降序', () => {
    const top = topExpenses(txs, '2026-12', 5)
    expect(top.map((t) => t.id)).toEqual(['c', 'a', 'b'])
    expect(topExpenses(txs, '2026-12', 1).length).toBe(1)
  })
})

describe('列表分组与多月对比', () => {
  it('按日倒序，组内按创建时间倒序，组头带当日合计', () => {
    const txs = [
      tx({ id: 'a', amount: 1000, date: '2026-12-01', categoryId: 'exp_food', createdAt: 1 }),
      tx({ id: 'b', amount: 2000, date: '2026-12-02', categoryId: 'exp_food', createdAt: 2 }),
      tx({ id: 'c', amount: 3000, date: '2026-12-02', categoryId: 'exp_food', createdAt: 3 }),
      tx({ id: 'd', amount: 500000, date: '2026-12-02', categoryId: 'inc_salary', type: 'income', createdAt: 4 }),
    ]
    const groups = groupByDate(txs)
    expect(groups.map((g) => g.date)).toEqual(['2026-12-02', '2026-12-01'])
    expect(groups[0]!.items.map((t) => t.id)).toEqual(['d', 'c', 'b'])
    expect(groups[0]!.expense).toBe(5000)
    expect(groups[0]!.income).toBe(500000)
    expect(groups[1]!.expense).toBe(1000)
  })

  it('近 3 个月对比按月份升序', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-10-05', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 200, date: '2026-11-05', categoryId: 'exp_food' }),
      tx({ id: 'c', amount: 300, date: '2026-12-05', categoryId: 'exp_food' }),
      tx({ id: 'd', amount: 1000, date: '2026-12-06', categoryId: 'inc_salary', type: 'income' }),
    ]
    const months = lastMonthsSummary(txs, '2026-12', 3)
    expect(months.map((m) => m.period)).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(months[2]).toEqual({ period: '2026-12', expense: 300, income: 1000, balance: 700 })
    expect(months[0]!.balance).toBe(-100)
  })
})
