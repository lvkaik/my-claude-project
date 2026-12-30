import { describe, expect, it } from 'vitest'
import { calcBudgetView, categoryBudgetSum, progressPercent, resolveBudget } from '../src/domain/budget'
import type { Budget } from '../src/types'

function budget(period: string, categoryId: string | null, amount: number): Budget {
  return { id: `b_${period}_${categoryId ?? 'total'}`, period, categoryId, amount, createdAt: 1, updatedAt: 1 }
}

describe('预算解析', () => {
  const budgets = [
    budget('2026-10', null, 500000),
    budget('2026-11', null, 600000),
    budget('2026-11', 'exp_food', 120000),
  ]

  it('本月有记录时用本月', () => {
    const r = resolveBudget(budgets, '2026-11', null)
    expect(r?.budget.amount).toBe(600000)
    expect(r?.inheritedFrom).toBeNull()
  })

  it('本月无记录时沿用最近的上月（PRD FR-04.10）', () => {
    const r = resolveBudget(budgets, '2026-12', null)
    expect(r?.budget.amount).toBe(600000)
    expect(r?.inheritedFrom).toBe('2026-11')
  })

  it('分类预算独立解析，缺失就是没有', () => {
    expect(resolveBudget(budgets, '2026-12', 'exp_food')?.budget.amount).toBe(120000)
    expect(resolveBudget(budgets, '2026-12', 'exp_transport')).toBeNull()
    expect(resolveBudget(budgets, '2026-09', null)).toBeNull()
  })

  it('不会沿用未来的月份', () => {
    expect(resolveBudget(budgets, '2026-10', 'exp_food')).toBeNull()
  })

  it('分类预算之和', () => {
    expect(categoryBudgetSum(budgets, '2026-11')).toBe(120000)
  })
})

describe('预算进度', () => {
  it('正常 / 接近超支 / 已超支 三档', () => {
    expect(calcBudgetView(500000, 250000, '2026-12', '2026-12-30').status).toBe('normal')
    expect(calcBudgetView(500000, 400000, '2026-12', '2026-12-30').status).toBe('warning')
    expect(calcBudgetView(500000, 500000, '2026-12', '2026-12-30').status).toBe('warning')
    expect(calcBudgetView(500000, 500001, '2026-12', '2026-12-30').status).toBe('over')
  })

  it('剩余日均可用 = 剩余预算 ÷ 剩余天数（含今天）', () => {
    // 预算 5000，已用 3286，剩余 1714；12/30 剩余 2 天
    const view = calcBudgetView(500000, 328600, '2026-12', '2026-12-30')
    expect(view.remaining).toBe(171400)
    expect(view.remainingDays).toBe(2)
    expect(view.dailyAvailable).toBe(85700) // 1714.00 / 2
  })

  it('月末最后一天：日均可用 = 剩余预算', () => {
    const view = calcBudgetView(500000, 328600, '2026-12', '2026-12-31')
    expect(view.remainingDays).toBe(1)
    expect(view.dailyAvailable).toBe(171400)
  })

  it('超支时不给日均，只给超支金额（PRD FR-04.4）', () => {
    const view = calcBudgetView(70000, 72300, '2026-12', '2026-12-30')
    expect(view.status).toBe('over')
    expect(view.overAmount).toBe(2300)
    expect(view.dailyAvailable).toBeNull()
  })

  it('已结束的月份不给日均', () => {
    const view = calcBudgetView(500000, 100000, '2026-11', '2026-12-30')
    expect(view.remainingDays).toBe(0)
    expect(view.dailyAvailable).toBeNull()
  })

  it('进度条宽度封顶 100', () => {
    expect(progressPercent(0.657)).toBeCloseTo(65.7)
    expect(progressPercent(1.4)).toBe(100)
    expect(progressPercent(0)).toBe(0)
    expect(progressPercent(Number.NaN)).toBe(0)
  })
})
