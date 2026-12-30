import type { Category, PaymentMethod, Transaction } from '../types'
import { formatCents } from './money'

/**
 * CSV 导出（PRD FR-06.2）。
 * - 表头：日期、类型、分类、金额、支付方式、备注
 * - UTF-8 BOM 开头，Excel 打开中文不乱码
 * - 金额以「元」为单位的十进制输出，保留 2 位小数，不带千分位（方便直接求和）
 * - 按日期升序排列，像一本按时间记账的流水账
 */

const HEADERS = ['日期', '类型', '分类', '金额', '支付方式', '备注']

/** Excel 公式注入防护：以 = + - @ 开头的单元格会被当成公式执行，前面补一个单引号 */
function escapeField(field: string): string {
  let value = field
  if (/^[=+\-@\t\r]/.test(value)) value = `'${value}`
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

export function transactionsToCsv(
  txs: readonly Transaction[],
  categories: readonly Category[],
  paymentMethods: readonly PaymentMethod[],
): string {
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const methodById = new Map(paymentMethods.map((p) => [p.id, p]))
  const sorted = [...txs].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    return a.createdAt - b.createdAt
  })
  const rows = sorted.map((t) => [
    t.date,
    t.type === 'expense' ? '支出' : '收入',
    categoryById.get(t.categoryId)?.name ?? '未知分类',
    formatCents(t.amount, { grouping: false }),
    t.paymentMethodId ? (methodById.get(t.paymentMethodId)?.name ?? '') : '',
    t.note,
  ])
  const lines = [HEADERS, ...rows].map((row) => row.map(escapeField).join(','))
  return `${lines.join('\r\n')}\r\n`
}

/** 带 BOM 的完整 CSV 文本 */
export function toCsvFile(
  txs: readonly Transaction[],
  categories: readonly Category[],
  paymentMethods: readonly PaymentMethod[],
): string {
  return '\uFEFF' + transactionsToCsv(txs, categories, paymentMethods)
}
