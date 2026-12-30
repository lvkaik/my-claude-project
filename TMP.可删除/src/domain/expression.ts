import { MAX_AMOUNT_CENTS } from '../config'
import { groupDigits, parseYuanToCents } from './money'

/**
 * 金额输入表达式（PRD FR-01.2）。
 * 键盘输入的不是「一个数字」，而是一串可计算的表达式：32+18 → 50。
 * 这里用一个纯函数状态机管理输入，任何来源（屏幕键盘 / 实体键盘）都走同一套规则，
 * 因此不会出现「3++5」这类非法中间态。
 */

/** 单个数字的整数部分最多 8 位（99,999,999） */
export const MAX_INT_DIGITS = 8
/** 表达式总长度上限，超出后拒绝输入并给出抖动反馈（PRD §6.1.6） */
export const MAX_EXPR_LENGTH = 32

export type KeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | '+'
  | '-'
  | 'backspace'
  | 'clear'

export interface PressResult {
  expr: string
  /** 本次按键被拒绝（超长 / 超精度 / 重复小数点），调用方据此播放抖动反馈 */
  blocked: boolean
}

const isOperator = (ch: string): boolean => ch === '+' || ch === '-'

/** 最后一个运算符之后的部分 */
function currentToken(expr: string): string {
  const idx = Math.max(expr.lastIndexOf('+'), expr.lastIndexOf('-'))
  return expr.slice(idx + 1)
}

export function pressKey(expr: string, key: KeypadKey): PressResult {
  if (key === 'clear') return { expr: '', blocked: false }
  if (key === 'backspace') return { expr: expr.slice(0, -1), blocked: false }
  if (expr.length >= MAX_EXPR_LENGTH) return { expr, blocked: true }

  if (isOperator(key)) {
    if (expr === '') return key === '-' ? { expr: '-', blocked: false } : { expr, blocked: true }
    // 连续两个运算符：替换而不是追加，避免 3++5
    if (isOperator(expr[expr.length - 1]!)) {
      return { expr: expr.slice(0, -1) + key, blocked: false }
    }
    return { expr: expr + key, blocked: false }
  }

  const token = currentToken(expr)
  const dotIdx = token.indexOf('.')
  const hasDot = dotIdx >= 0

  if (key === '.') {
    if (hasDot) return { expr, blocked: true }
    // 「.5」补成「0.5」，保证表达式始终可解析
    return { expr: token === '' ? `${expr}0.` : `${expr}.`, blocked: false }
  }

  // 数字
  const intPart = hasDot ? token.slice(0, dotIdx) : token
  const fracPart = hasDot ? token.slice(dotIdx + 1) : ''
  if (hasDot && fracPart.length >= 2) return { expr, blocked: true }
  if (!hasDot && intPart !== '0' && intPart.length >= MAX_INT_DIGITS) return { expr, blocked: true }
  // 前导 0：直接替换成新数字
  if (!hasDot && intPart === '0') return { expr: `${expr.slice(0, -1)}${key}`, blocked: false }
  return { expr: expr + key, blocked: false }
}

export interface ExprEval {
  /** 没有任何有效输入 */
  empty: boolean
  /** 解析结果，单位：分。可能为负或超限，保存前请检查 canSave */
  cents: number
  negative: boolean
  overMax: boolean
  canSave: boolean
  /** 不可保存时的原因提示 */
  hint: string | null
}

const MAX_LABEL = '99,999,999.99'

/** 计算表达式。全程整数（分）运算。 */
export function evaluateExpr(expr: string): ExprEval {
  // 尾部悬空的运算符不参与计算（32+ 视为 32）
  const body = expr.replace(/[+-]+$/, '')
  if (body === '' || body === '-') {
    return { empty: true, cents: 0, negative: false, overMax: false, canSave: false, hint: null }
  }

  const parts = body.match(/[+-]?[^+-]+/g)
  if (!parts) {
    return { empty: true, cents: 0, negative: false, overMax: false, canSave: false, hint: null }
  }

  let total = 0
  for (const part of parts) {
    let token = part
    let sign = 1
    if (token[0] === '+') token = token.slice(1)
    else if (token[0] === '-') {
      sign = -1
      token = token.slice(1)
    }
    // 空项（如「3+」被回退成「3」后残留）或只有小数点的项按 0 处理
    if (token === '' || token === '.') continue
    const cents = parseYuanToCents(token)
    if (cents === null) {
      return {
        empty: false,
        cents: 0,
        negative: false,
        overMax: false,
        canSave: false,
        hint: '金额格式不正确',
      }
    }
    total += sign * cents
  }

  const negative = total < 0
  const overMax = total > MAX_AMOUNT_CENTS
  let hint: string | null = null
  if (negative) hint = '金额不能为负'
  else if (overMax) hint = `金额不能超过 ${MAX_LABEL}`

  return { empty: false, cents: total, negative, overMax, canSave: total > 0 && !overMax, hint }
}

/** 展示用格式化：给每个数字加千分位，保留输入中的运算符与小数点（1286.5 → 1,286.5） */
export function formatExpr(expr: string): string {
  return expr.replace(/\d+(?:\.\d*)?/g, (match) => {
    const dot = match.indexOf('.')
    if (dot < 0) return groupDigits(match)
    return `${groupDigits(match.slice(0, dot))}${match.slice(dot)}`
  })
}

/** 表达式里是否含运算符（用于决定是否显示「= 结果」预览行） */
export function hasOperator(expr: string): boolean {
  return expr.length > 1 && /[+-]/.test(expr)
}

/** 把「分」转成可编辑的表达式：3200 → 32，3250 → 32.5（去掉无意义的尾随 0） */
export function centsToExpr(cents: number): string {
  const abs = Math.abs(Math.round(cents))
  const yuan = Math.floor(abs / 100)
  const frac = abs % 100
  const sign = cents < 0 ? '-' : ''
  if (frac === 0) return `${sign}${yuan}`
  return `${sign}${yuan}.${String(frac).padStart(2, '0').replace(/0+$/, '')}`
}

/** 实体键盘按键 → 键盘键（桌面端，PRD FR-01.5） */
export function keyFromKeyboard(key: string): KeypadKey | null {
  if (/^[0-9]$/.test(key)) return key as KeypadKey
  if (key === '.' || key === ',') return '.'
  if (key === '+' || key === '-') return key
  if (key === 'Backspace' || key === 'Delete') return 'backspace'
  return null
}
