import { describe, expect, it } from 'vitest'
import {
  centsToExpr,
  evaluateExpr,
  formatExpr,
  hasOperator,
  keyFromKeyboard,
  pressKey,
  type KeypadKey,
} from '../src/domain/expression'

function type(expr: string, keys: string): string {
  let cur = expr
  for (const ch of keys) cur = pressKey(cur, ch as KeypadKey).expr
  return cur
}

describe('数字键盘状态机', () => {
  it('32+18 = 50.00（PRD FR-01.2）', () => {
    const expr = type('', '32+18')
    expect(expr).toBe('32+18')
    const result = evaluateExpr(expr)
    expect(result.cents).toBe(5000)
    expect(result.canSave).toBe(true)
    expect(result.hint).toBeNull()
  })

  it('连续记账的减法与多项运算', () => {
    expect(evaluateExpr(type('', '100-20-5')).cents).toBe(7500)
    expect(evaluateExpr(type('', '12.5+7.5')).cents).toBe(2000)
  })

  it('千分位实时格式化（PRD FR-01.3）', () => {
    expect(formatExpr('1286.50')).toBe('1,286.50')
    expect(formatExpr('32+18')).toBe('32+18')
    expect(formatExpr('1000000')).toBe('1,000,000')
    expect(formatExpr('32.')).toBe('32.')
  })

  it('前导 0 被替换，不会出现 007', () => {
    expect(type('', '007')).toBe('7')
    expect(type('', '0.5')).toBe('0.5')
  })

  it('小数点：同一数字只允许一个，最多两位小数', () => {
    expect(pressKey('1.2', '.').blocked).toBe(true)
    expect(pressKey('1.23', '4').blocked).toBe(true)
    expect(pressKey('1.2', '3').expr).toBe('1.23')
    // 小数点开头自动补 0
    expect(type('', '.5')).toBe('0.5')
  })

  it('整数部分最多 8 位，超出拒绝输入', () => {
    expect(pressKey('12345678', '9').blocked).toBe(true)
    expect(pressKey('1234567', '8').blocked).toBe(false)
  })

  it('连续运算符被替换，不会出现 3++5', () => {
    expect(type('', '3++5')).toBe('3+5')
    expect(type('', '3+-5')).toBe('3-5')
    expect(pressKey('', '+').blocked).toBe(true)
  })

  it('退格与清空', () => {
    expect(pressKey('32+18', 'backspace').expr).toBe('32+1')
    expect(pressKey('32+18', 'clear').expr).toBe('')
  })
})

describe('表达式求值', () => {
  it('空与 0 不可保存，但没有错误提示（PRD FR-01.4）', () => {
    const empty = evaluateExpr('')
    expect(empty.empty).toBe(true)
    expect(empty.canSave).toBe(false)
    expect(empty.hint).toBeNull()
    const zero = evaluateExpr('0')
    expect(zero.canSave).toBe(false)
    expect(zero.hint).toBeNull()
  })

  it('结果为负时置灰并提示', () => {
    const r = evaluateExpr(type('', '5-9'))
    expect(r.cents).toBe(-400)
    expect(r.negative).toBe(true)
    expect(r.canSave).toBe(false)
    expect(r.hint).toBe('金额不能为负')
  })

  it('超过上限时置灰并提示', () => {
    const r = evaluateExpr(type('', '99999999+1'))
    expect(r.overMax).toBe(true)
    expect(r.canSave).toBe(false)
    expect(r.hint).toContain('99,999,999.99')
    // 单个数字本身不会超限
    expect(evaluateExpr('99999999.99').canSave).toBe(true)
  })

  it('尾部悬空运算符不参与计算', () => {
    expect(evaluateExpr('32+').cents).toBe(3200)
    expect(evaluateExpr('32+').canSave).toBe(true)
  })

  it('金额全链路整数：0.1+0.2 精确为 0.30', () => {
    expect(evaluateExpr('0.1+0.2').cents).toBe(30)
  })
})

describe('编辑与键盘映射', () => {
  it('分转表达式时去掉无意义的尾随 0', () => {
    expect(centsToExpr(3200)).toBe('32')
    expect(centsToExpr(3250)).toBe('32.5')
    expect(centsToExpr(3205)).toBe('32.05')
    expect(centsToExpr(0)).toBe('0')
  })

  it('hasOperator 只在真的有运算时为真', () => {
    expect(hasOperator('32')).toBe(false)
    expect(hasOperator('32+18')).toBe(true)
    expect(hasOperator('-5')).toBe(true)
  })

  it('实体键盘按键映射（PRD FR-01.5）', () => {
    expect(keyFromKeyboard('7')).toBe('7')
    expect(keyFromKeyboard('.')).toBe('.')
    expect(keyFromKeyboard(',')).toBe('.')
    expect(keyFromKeyboard('+')).toBe('+')
    expect(keyFromKeyboard('Backspace')).toBe('backspace')
    expect(keyFromKeyboard('Enter')).toBeNull()
    expect(keyFromKeyboard('a')).toBeNull()
  })
})
