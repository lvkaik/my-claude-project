import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  dayLabel,
  daysBetween,
  daysElapsed,
  daysInMonth,
  fileTimestamp,
  isValidDateStr,
  monthEnd,
  periodOf,
  previousSameSpan,
  remainingDays,
  todayStr,
  weekStart,
  weekdayLabel,
} from '../src/domain/date'

describe('日期基础', () => {
  it('todayStr 用本地日期，不用 UTC', () => {
    // 2026-12-30 23:30 本地时间
    expect(todayStr(new Date(2026, 11, 30, 23, 30))).toBe('2026-12-30')
    // 2026-01-01 00:10 本地时间
    expect(todayStr(new Date(2026, 0, 1, 0, 10))).toBe('2026-01-01')
  })

  it('每月天数，含闰年', () => {
    expect(daysInMonth('2026-12')).toBe(31)
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2024-02')).toBe(29)
    expect(daysInMonth('2000-02')).toBe(29)
    expect(daysInMonth('1900-02')).toBe(28)
    expect(monthEnd('2026-04')).toBe('2026-04-30')
  })

  it('日期合法性', () => {
    expect(isValidDateStr('2026-12-30')).toBe(true)
    expect(isValidDateStr('2026-02-30')).toBe(false)
    expect(isValidDateStr('2024-02-29')).toBe(true)
    expect(isValidDateStr('2026-13-01')).toBe(false)
    expect(isValidDateStr('2026/12/30')).toBe(false)
    expect(isValidDateStr(20261230)).toBe(false)
  })

  it('加减', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(daysBetween('2026-12-01', '2026-12-30')).toBe(29)
    expect(periodOf('2026-12-30')).toBe('2026-12')
  })

  it('星期与文案', () => {
    expect(weekdayLabel('2026-12-30')).toBe('周三')
    expect(weekdayLabel('2026-12-27')).toBe('周日')
    expect(dayLabel('2026-12-30', '2026-12-30')).toBe('今天 · 12月30日')
    expect(dayLabel('2026-12-29', '2026-12-30')).toBe('昨天 · 12月29日')
    expect(dayLabel('2026-12-28', '2026-12-30')).toBe('12月28日')
    expect(dayLabel('2025-12-28', '2026-12-30')).toBe('2025年12月28日')
  })

  it('本周从周一开始', () => {
    expect(weekStart('2026-12-30')).toBe('2026-12-28') // 周三 → 周一
    expect(weekStart('2026-12-27')).toBe('2026-12-21') // 周日 → 上周一
  })

  it('文件名时间戳', () => {
    expect(fileTimestamp(new Date(2026, 11, 30, 15, 30))).toBe('20261230_1530')
  })
})

describe('预算与报表口径', () => {
  it('剩余天数含今天；过去月为 0，未来月为整月', () => {
    expect(remainingDays('2026-12', '2026-12-30')).toBe(2) // 30、31
    expect(remainingDays('2026-12', '2026-12-31')).toBe(1)
    expect(remainingDays('2026-12', '2026-12-01')).toBe(31)
    expect(remainingDays('2026-11', '2026-12-30')).toBe(0)
    expect(remainingDays('2027-01', '2026-12-30')).toBe(31)
  })

  it('已过天数用于日均支出', () => {
    expect(daysElapsed('2026-12', '2026-12-30')).toBe(30)
    expect(daysElapsed('2026-11', '2026-12-30')).toBe(30)
    expect(daysElapsed('2027-01', '2026-12-30')).toBe(0)
  })

  it('上月同期：当前月取上月 1 日至上月同日，月末自动截断', () => {
    expect(previousSameSpan('2026-12', '2026-12-30')).toEqual({
      start: '2026-11-01',
      end: '2026-11-30',
    })
    expect(previousSameSpan('2026-03', '2026-03-31')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    })
    // 已结束的月份：对比上月整月
    expect(previousSameSpan('2026-11', '2026-12-30')).toEqual({
      start: '2026-10-01',
      end: '2026-10-31',
    })
  })
})
