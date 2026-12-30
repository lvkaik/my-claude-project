import { describe, expect, it } from 'vitest'
import { toCsvFile, transactionsToCsv } from '../src/domain/csv'
import {
  buildBackupFile,
  defaultSettings,
  normalizeCategories,
  parseBackupText,
  ValidationError,
} from '../src/domain/validation'
import { CATEGORIES, category, tx } from './fixtures'
import type { AppData } from '../src/types'

function appData(overrides: Partial<AppData> = {}): AppData {
  return {
    transactions: [
      tx({
        id: 't1',
        amount: 3200,
        date: '2026-12-30',
        categoryId: 'exp_food',
        paymentMethodId: 'pm_wechat',
        note: '午饭',
      }),
    ],
    categories: CATEGORIES,
    budgets: [
      { id: 'b1', period: '2026-12', categoryId: null, amount: 500000, createdAt: 1, updatedAt: 1 },
    ],
    paymentMethods: [{ id: 'pm_wechat', name: '微信支付', icon: '💬', order: 0, archived: false }],
    settings: defaultSettings(),
    ...overrides,
  }
}

function parse(data: AppData) {
  return parseBackupText(JSON.stringify(buildBackupFile(data, '1.0.0', 1767000000000)))
}

describe('备份文件解析', () => {
  it('导出再导入，数据完全一致', () => {
    const data = appData()
    const { file, summary } = parse(data)
    expect(file.schemaVersion).toBe(1)
    expect(file.data.transactions).toEqual(data.transactions)
    expect(file.data.categories).toEqual(data.categories)
    expect(file.data.budgets).toEqual(data.budgets)
    expect(file.data.paymentMethods).toEqual(data.paymentMethods)
    expect(file.data.settings).toEqual(data.settings)
    expect(summary).toMatchObject({
      txCount: 1,
      categoryCount: 6,
      budgetCount: 1,
      firstDate: '2026-12-30',
      lastDate: '2026-12-30',
    })
  })

  it('只保留白名单字段，畸形数据进不了存储（PRD FR-09.13）', () => {
    const data = appData()
    const text = JSON.stringify(buildBackupFile(data, '1.0.0'))
    const dirty = text.replace('"note":"午饭"', '"note":"午饭","__proto__":{"polluted":true},"evil":1')
    const { file } = parseBackupText(dirty)
    const record = file.data.transactions[0] as unknown as Record<string, unknown>
    expect(record.evil).toBeUndefined()
    expect(Object.prototype.hasOwnProperty.call(record, '__proto__')).toBe(false)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('非 JSON / 缺字段 / 版本不兼容都给出明确原因', () => {
    expect(() => parseBackupText('not json')).toThrow(ValidationError)
    expect(() => parseBackupText('not json')).toThrow(/不是合法的 JSON/)
    expect(() => parseBackupText('[]')).toThrow(/不是对象/)
    expect(() => parseBackupText('{"schemaVersion":1}')).toThrow(/缺少 data/)
    expect(() => parseBackupText('{"data":{}}')).toThrow(/缺少数据版本号/)
    const future = JSON.stringify({ schemaVersion: 99, data: {} })
    expect(() => parseBackupText(future)).toThrow(/更新的版本/)
  })

  it('逐条校验账单，错误信息带序号', () => {
    const base = JSON.parse(JSON.stringify(buildBackupFile(appData(), '1.0.0')))

    const badAmount = structuredClone(base)
    badAmount.data.transactions[0].amount = 32.5
    expect(() => parseBackupText(JSON.stringify(badAmount))).toThrow(/第 1 条账单的金额不合法/)

    const negative = structuredClone(base)
    negative.data.transactions[0].amount = -100
    expect(() => parseBackupText(JSON.stringify(negative))).toThrow(/金额不合法/)

    const tooBig = structuredClone(base)
    tooBig.data.transactions[0].amount = 10_000_000_000
    expect(() => parseBackupText(JSON.stringify(tooBig))).toThrow(/金额不合法/)

    const badDate = structuredClone(base)
    badDate.data.transactions[0].date = '2026-02-30'
    expect(() => parseBackupText(JSON.stringify(badDate))).toThrow(/日期不合法/)

    const unknownCategory = structuredClone(base)
    unknownCategory.data.transactions[0].categoryId = 'nope'
    expect(() => parseBackupText(JSON.stringify(unknownCategory))).toThrow(/不存在的分类/)

    const typeMismatch = structuredClone(base)
    typeMismatch.data.transactions[0].type = 'income'
    expect(() => parseBackupText(JSON.stringify(typeMismatch))).toThrow(/不一致/)

    const dup = structuredClone(base)
    dup.data.transactions.push({ ...dup.data.transactions[0] })
    expect(() => parseBackupText(JSON.stringify(dup))).toThrow(/重复/)

    const longNote = structuredClone(base)
    longNote.data.transactions[0].note = 'x'.repeat(101)
    expect(() => parseBackupText(JSON.stringify(longNote))).toThrow(/备注超过/)
  })

  it('校验分类与预算', () => {
    const base = JSON.parse(JSON.stringify(buildBackupFile(appData(), '1.0.0')))

    const longName = structuredClone(base)
    longName.data.categories[0].name = '一二三四五六七八九'
    expect(() => parseBackupText(JSON.stringify(longName))).toThrow(/名称长度/)

    const badColor = structuredClone(base)
    badColor.data.categories[0].color = 'red'
    expect(() => parseBackupText(JSON.stringify(badColor))).toThrow(/颜色值/)

    const dupBudget = structuredClone(base)
    dupBudget.data.budgets.push({ ...dupBudget.data.budgets[0], id: 'b2' })
    expect(() => parseBackupText(JSON.stringify(dupBudget))).toThrow(/重复/)

    const badBudgetCategory = structuredClone(base)
    badBudgetCategory.data.budgets[0].categoryId = 'ghost'
    expect(() => parseBackupText(JSON.stringify(badBudgetCategory))).toThrow(/不存在的分类/)
  })

  it('设置容错：非法字段回落默认值，未知字段丢弃', () => {
    const base = JSON.parse(JSON.stringify(buildBackupFile(appData(), '1.0.0')))
    base.data.settings = { currencySymbol: 42, theme: 'neon', lastBackupAt: 'yesterday', junk: 1 }
    const { file } = parseBackupText(JSON.stringify(base))
    expect(file.data.settings.currencySymbol).toBe('¥')
    expect(file.data.settings.theme).toBe('system')
    expect(file.data.settings.lastBackupAt).toBeNull()
    expect((file.data.settings as unknown as Record<string, unknown>).junk).toBeUndefined()
  })

  it('缺少兜底分类时自动补齐（PRD FR-03.9 不变量）', () => {
    const cats = normalizeCategories([
      category({ id: 'a', name: '餐饮', isFallback: false }),
      category({ id: 'b', name: '工资', type: 'income', isFallback: false }),
    ])
    expect(cats.find((c) => c.id === 'a')?.isFallback).toBe(true)
    expect(cats.find((c) => c.id === 'b')?.isFallback).toBe(true)
  })
})

describe('CSV 导出', () => {
  const paymentMethods = [{ id: 'pm_wechat', name: '微信支付', icon: '💬', order: 0, archived: false }]

  it('表头、金额格式与排序', () => {
    const txs = [
      tx({ id: 'b', amount: 500000, date: '2026-12-20', categoryId: 'inc_salary', type: 'income' }),
      tx({ id: 'a', amount: 3200, date: '2026-12-30', categoryId: 'exp_food', paymentMethodId: 'pm_wechat', note: '午饭' }),
    ]
    const csv = transactionsToCsv(txs, CATEGORIES, paymentMethods).trim().split('\r\n')
    expect(csv[0]).toBe('日期,类型,分类,金额,支付方式,备注')
    expect(csv[1]).toBe('2026-12-20,收入,工资,5000.00,,')
    expect(csv[2]).toBe('2026-12-30,支出,餐饮,32.00,微信支付,午饭')
  })

  it('转义引号、逗号与换行', () => {
    const txs = [
      tx({ id: 'a', amount: 100, date: '2026-12-30', categoryId: 'exp_food', note: '他说"贵", 然后\n走了' }),
    ]
    const csv = transactionsToCsv(txs, CATEGORIES, paymentMethods)
    expect(csv).toContain('"他说""贵"", 然后\n走了"')
  })

  it('防公式注入：以 = + - @ 开头的备注加单引号前缀', () => {
    const txs = [tx({ id: 'a', amount: 100, date: '2026-12-30', categoryId: 'exp_food', note: '=SUM(A1:A2)' })]
    expect(transactionsToCsv(txs, CATEGORIES, paymentMethods)).toContain(",'=SUM(A1:A2)")
  })

  it('带 UTF-8 BOM，Excel 打开中文不乱码', () => {
    const csv = toCsvFile([], CATEGORIES, paymentMethods)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1)).toBe('日期,类型,分类,金额,支付方式,备注\r\n')
  })
})
