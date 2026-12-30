import { describe, expect, it } from 'vitest'
import {
  formatCents,
  formatCompact,
  formatMoney,
  formatTxAmount,
  groupDigits,
  isValidAmount,
  parseYuanToCents,
  sumAmounts,
} from '../src/domain/money'

describe('parseYuanToCents', () => {
  it('解析整数与小数', () => {
    expect(parseYuanToCents('32')).toBe(3200)
    expect(parseYuanToCents('32.5')).toBe(3250)
    expect(parseYuanToCents('32.05')).toBe(3205)
    expect(parseYuanToCents('0.01')).toBe(1)
    expect(parseYuanToCents('.5')).toBe(50)
  })

  it('容忍千分位、空白与货币符号', () => {
    expect(parseYuanToCents('1,286.50')).toBe(128650)
    expect(parseYuanToCents(' ¥32.00 ')).toBe(3200)
    expect(parseYuanToCents('HK$128')).toBe(12800)
  })

  it('拒绝非法输入，不做猜测', () => {
    for (const bad of ['', '.', 'abc', '1.2.3', '32.005', '-5', '1e3', '12 34']) {
      expect(parseYuanToCents(bad), bad).toBeNull()
    }
  })

  it('经典浮点陷阱：0.1 + 0.2 必须精确等于 0.3', () => {
    const a = parseYuanToCents('0.1')!
    const b = parseYuanToCents('0.2')!
    expect(a + b).toBe(30)
    expect(formatCents(a + b)).toBe('0.30')
  })
})

describe('formatCents', () => {
  it('千分位与两位小数', () => {
    expect(formatCents(0)).toBe('0.00')
    expect(formatCents(5)).toBe('0.05')
    expect(formatCents(128650)).toBe('1,286.50')
    expect(formatCents(9_999_999_999)).toBe('99,999,999.99')
  })

  it('符号控制', () => {
    expect(formatCents(-3200)).toBe('-32.00')
    expect(formatCents(3200, { sign: 'always' })).toBe('+32.00')
    expect(formatCents(-3200, { sign: 'never' })).toBe('32.00')
    expect(formatCents(128650, { grouping: false })).toBe('1286.50')
  })

  it('账单金额：支出带 -，收入带 +', () => {
    expect(formatTxAmount(3200, 'expense', '¥')).toBe('-¥32.00')
    expect(formatTxAmount(500000, 'income', '¥')).toBe('+¥5,000.00')
    expect(formatMoney(128650, '$')).toBe('$1,286.50')
  })
})

describe('formatCompact', () => {
  it('图表标签缩写', () => {
    expect(formatCompact(328600)).toBe('3,286')
    expect(formatCompact(1_200_000)).toBe('1.2万')
    expect(formatCompact(100_000_000)).toBe('100万')
    expect(formatCompact(12_865_000)).toBe('12.9万')
    expect(formatCompact(100_000_000 * 100)).toBe('1亿')
  })
})

describe('金额校验与求和', () => {
  it('isValidAmount 只接受合法正整数分', () => {
    expect(isValidAmount(1)).toBe(true)
    expect(isValidAmount(9_999_999_999)).toBe(true)
    expect(isValidAmount(0)).toBe(false)
    expect(isValidAmount(-100)).toBe(false)
    expect(isValidAmount(32.5)).toBe(false)
    expect(isValidAmount(10_000_000_000)).toBe(false)
    expect(isValidAmount('3200')).toBe(false)
  })

  it('求和全程整数', () => {
    const list = [{ v: 1 }, { v: 2 }, { v: 4 }]
    expect(sumAmounts(list, (i) => i.v)).toBe(7)
  })

  it('groupDigits', () => {
    expect(groupDigits('1234567')).toBe('1,234,567')
    expect(groupDigits('12')).toBe('12')
  })
})
