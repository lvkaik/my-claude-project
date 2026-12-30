import { MAX_AMOUNT_CENTS } from '../config'
import type { TxType } from '../types'

/**
 * 金额工具（PRD FR-09.12）。
 * 全链路整数运算：存储与计算一律用「分」，只有展示层才格式化。
 * 任何函数都不允许把浮点金额带进求和。
 */

/** 给整数部分加千分位：1234567 → "1,234,567" */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * 把「元」为单位的十进制字符串解析成「分」。
 * 允许：千分位逗号、首尾空白、前置货币符号、最多 2 位小数。
 * 解析失败返回 null（不做任何猜测性修正）。
 */
export function parseYuanToCents(input: string): number | null {
  const s = input
    .trim()
    .replace(/[,，]/g, '')
    .replace(/^(?:HK\$|[¥$€£])+/, '')
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(s)) return null
  const [yuanPart, fracPart = ''] = s.split('.')
  const yuan = yuanPart === '' ? 0 : Number.parseInt(yuanPart, 10)
  if (!Number.isSafeInteger(yuan) || yuan > 1_000_000_000) return null
  const frac = Number.parseInt(fracPart.padEnd(2, '0'), 10)
  return yuan * 100 + frac
}

export interface FormatCentsOptions {
  /** 是否加千分位，默认 true */
  grouping?: boolean
  /** auto：仅负数带 -；always：正数带 +、负数带 -；never：不带符号 */
  sign?: 'auto' | 'always' | 'never'
}

/** 格式化「分」为「元」字符串：formatCents(128650) → "1,286.50" */
export function formatCents(cents: number, opts: FormatCentsOptions = {}): string {
  const { grouping = true, sign = 'auto' } = opts
  const n = Math.round(cents)
  const abs = Math.abs(n)
  const yuanStr = String(Math.floor(abs / 100))
  const body = `${grouping ? groupDigits(yuanStr) : yuanStr}.${String(abs % 100).padStart(2, '0')}`
  if (n < 0) return sign === 'never' ? body : `-${body}`
  return sign === 'always' ? `+${body}` : body
}

/** 带货币符号：formatMoney(128650, '¥') → "¥1,286.50" */
export function formatMoney(cents: number, symbol: string, opts: FormatCentsOptions = {}): string {
  const sign = opts.sign ?? 'auto'
  const text = formatCents(cents, { ...opts, sign: 'never' })
  if (cents < 0) return `-${symbol}${text}`
  return sign === 'always' ? `+${symbol}${text}` : `${symbol}${text}`
}

/** 账单列表里的金额：支出 -¥32.00，收入 +¥5,000.00（PRD FR-02.3） */
export function formatTxAmount(amount: number, type: TxType, symbol: string): string {
  return `${type === 'expense' ? '-' : '+'}${symbol}${formatCents(amount, { sign: 'never' })}`
}

/** 图表坐标轴 / 标签用的缩写：1286500（¥12,865）→ "1.3万"，328600 → "3,286"（PRD §6.5.4） */
export function formatCompact(cents: number): string {
  const n = Math.round(cents)
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  const yuan = abs / 100
  if (abs >= 100_000_000 * 100) return `${sign}${trimDecimal(Math.round(yuan / 1e7) / 10)}亿`
  if (abs >= 1_000_000) return `${sign}${trimDecimal(Math.round(yuan / 1e3) / 10)}万`
  return `${sign}${groupDigits(String(Math.round(yuan)))}`
}

function trimDecimal(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

/** 整数求和。金额求和只走这里，保证不引入浮点。 */
export function sumAmounts<T>(list: readonly T[], pick: (item: T) => number): number {
  let total = 0
  for (const item of list) total += pick(item)
  return total
}

/** 金额是否落在合法区间：正整数、且不超过上限 */
export function isValidAmount(cents: unknown): cents is number {
  return (
    typeof cents === 'number' &&
    Number.isInteger(cents) &&
    cents > 0 &&
    cents <= MAX_AMOUNT_CENTS
  )
}

/** 报表里的紧凑金额：整数金额省略小数（¥3,286），有零头时保留（¥3,286.50） */
export function formatMoneyTrim(cents: number, symbol: string): string {
  const sign = cents < 0 ? '-' : ''
  const body = formatCents(cents, { sign: 'never' })
  return `${sign}${symbol}${body.endsWith('.00') ? body.slice(0, -3) : body}`
}
