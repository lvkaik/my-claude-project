import { describe, expect, it } from 'vitest'
import { calcUsageStats, median } from '../src/domain/stats'
import { tx } from './fixtures'

describe('本地使用统计', () => {
  it('累计天数 / 笔数 / 月数 / 首日', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-11-30', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 100, date: '2026-12-28', categoryId: 'exp_food' }),
      tx({ id: 'c', amount: 100, date: '2026-12-28', categoryId: 'exp_food' }),
    ]
    const s = calcUsageStats(txs, '2026-12-30')
    expect(s.totalDays).toBe(2)
    expect(s.totalCount).toBe(3)
    expect(s.monthsCount).toBe(2)
    expect(s.firstDate).toBe('2026-11-30')
  })

  it('本周记账天数（北极星指标）：周一至周日', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-12-27', categoryId: 'exp_food' }), // 上周日
      tx({ id: 'b', amount: 100, date: '2026-12-28', categoryId: 'exp_food' }), // 周一
      tx({ id: 'c', amount: 100, date: '2026-12-30', categoryId: 'exp_food' }), // 周三
    ]
    expect(calcUsageStats(txs, '2026-12-30').weekDays).toBe(2)
  })

  it('连续记账天数：今天没记时从昨天起算', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-12-27', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 100, date: '2026-12-28', categoryId: 'exp_food' }),
      tx({ id: 'c', amount: 100, date: '2026-12-29', categoryId: 'exp_food' }),
    ]
    const s = calcUsageStats(txs, '2026-12-30')
    expect(s.currentStreak).toBe(3)
    expect(s.longestStreak).toBe(3)
  })

  it('最长连续记录跨断档保留', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-12-01', categoryId: 'exp_food' }),
      tx({ id: 'b', amount: 100, date: '2026-12-02', categoryId: 'exp_food' }),
      tx({ id: 'c', amount: 100, date: '2026-12-03', categoryId: 'exp_food' }),
      tx({ id: 'd', amount: 100, date: '2026-12-10', categoryId: 'exp_food' }),
    ]
    const s = calcUsageStats(txs, '2026-12-30')
    expect(s.longestStreak).toBe(3)
    expect(s.currentStreak).toBe(0)
  })

  it('近 30 天打卡日历升序且补齐空缺', () => {
    const txs = [tx({ id: 'a', amount: 100, date: '2026-12-30', categoryId: 'exp_food' })]
    const s = calcUsageStats(txs, '2026-12-30')
    expect(s.calendar.length).toBe(30)
    expect(s.calendar[29]).toEqual({ date: '2026-12-30', count: 1 })
    expect(s.calendar[0]).toEqual({ date: '2026-12-01', count: 0 })
  })

  it('空数据不炸', () => {
    const s = calcUsageStats([], '2026-12-30')
    expect(s).toMatchObject({
      totalDays: 0,
      totalCount: 0,
      weekDays: 0,
      currentStreak: 0,
      longestStreak: 0,
      firstDate: null,
      medianDurationMs: null,
    })
  })

  it('耗时中位数', () => {
    expect(median([])).toBeNull()
    expect(median([5000])).toBe(5000)
    expect(median([9000, 3000, 5000])).toBe(5000)
    expect(median([1000, 2000, 3000, 4000])).toBe(2500)
  })
})
