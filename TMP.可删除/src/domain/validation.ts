import { MAX_NAME_LENGTH, MAX_NOTE_LENGTH, SCHEMA_VERSION } from '../config'
import type {
  AppData,
  BackupFile,
  Budget,
  Category,
  PaymentMethod,
  Settings,
  Transaction,
  TxType,
} from '../types'
import { isValidDateStr, isValidPeriod } from './date'
import { isValidAmount } from './money'

/**
 * 备份文件的解析与校验（PRD FR-06.8 / FR-06.13 / FR-09.13）。
 *
 * 原则：
 * 1. 全部字段严格校验，不做猜测性修复；任何一条记录不合法即整体失败，
 *    调用方据此保证「导入失败时现有数据不变」（原子性）。
 * 2. 校验通过的数据会被重新构造（只保留白名单字段），畸形数据无法进入存储。
 */

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export interface BackupSummary {
  appVersion: string
  schemaVersion: number
  exportedAt: number
  txCount: number
  categoryCount: number
  budgetCount: number
  paymentMethodCount: number
  firstDate: string | null
  lastDate: string | null
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const COLOR_RE = /^#[0-9a-fA-F]{6}$/

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isId(v: unknown): v is string {
  return typeof v === 'string' && ID_RE.test(v)
}

function isTimestamp(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

function isTxType(v: unknown): v is TxType {
  return v === 'expense' || v === 'income'
}

function codePoints(v: string): number {
  return Array.from(v).length
}

/** 名称：1~8 个字符，去掉首尾空白 */
function cleanName(v: unknown, label: string): string {
  if (typeof v !== 'string') throw new ValidationError(`${label}的名称不是文本`)
  const name = v.trim()
  const len = codePoints(name)
  if (len < 1 || len > MAX_NAME_LENGTH) {
    throw new ValidationError(`${label}「${name.slice(0, 12)}」的名称长度需在 1~${MAX_NAME_LENGTH} 个字符之间`)
  }
  return name
}

/** 图标：任意 emoji / 短文本 */
function cleanIcon(v: unknown, label: string): string {
  if (typeof v !== 'string') throw new ValidationError(`${label}的图标不是文本`)
  const icon = v.trim()
  const len = codePoints(icon)
  if (len < 1 || len > 16) throw new ValidationError(`${label}的图标长度不合法`)
  return icon
}

function cleanBool(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback
}

function cleanOrder(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : fallback
}

function parseCategories(raw: unknown): Category[] {
  if (!Array.isArray(raw)) throw new ValidationError('备份缺少分类数据')
  const seen = new Set<string>()
  return raw.map((item, i) => {
    const label = `第 ${i + 1} 个分类`
    if (!isRecord(item)) throw new ValidationError(`${label}不是对象`)
    if (!isId(item.id)) throw new ValidationError(`${label}的 ID 不合法`)
    if (seen.has(item.id)) throw new ValidationError(`分类 ID「${item.id}」重复`)
    seen.add(item.id)
    if (!isTxType(item.type)) throw new ValidationError(`${label}的收支类型不合法`)
    if (typeof item.color !== 'string' || !COLOR_RE.test(item.color)) {
      throw new ValidationError(`${label}的颜色值不合法`)
    }
    return {
      id: item.id,
      name: cleanName(item.name, label),
      type: item.type,
      icon: cleanIcon(item.icon, label),
      color: item.color.toLowerCase(),
      order: cleanOrder(item.order, i),
      archived: cleanBool(item.archived),
      isPreset: cleanBool(item.isPreset),
      isFallback: cleanBool(item.isFallback),
    }
  })
}

function parsePaymentMethods(raw: unknown): PaymentMethod[] {
  if (!Array.isArray(raw)) throw new ValidationError('备份缺少支付方式数据')
  const seen = new Set<string>()
  return raw.map((item, i) => {
    const label = `第 ${i + 1} 个支付方式`
    if (!isRecord(item)) throw new ValidationError(`${label}不是对象`)
    if (!isId(item.id)) throw new ValidationError(`${label}的 ID 不合法`)
    if (seen.has(item.id)) throw new ValidationError(`支付方式 ID「${item.id}」重复`)
    seen.add(item.id)
    return {
      id: item.id,
      name: cleanName(item.name, label),
      icon: cleanIcon(item.icon, label),
      order: cleanOrder(item.order, i),
      archived: cleanBool(item.archived),
    }
  })
}

function parseTransactions(
  raw: unknown,
  categoryById: Map<string, Category>,
): Transaction[] {
  if (!Array.isArray(raw)) throw new ValidationError('备份缺少账单数据')
  const seen = new Set<string>()
  return raw.map((item, i) => {
    const label = `第 ${i + 1} 条账单`
    if (!isRecord(item)) throw new ValidationError(`${label}不是对象`)
    if (!isId(item.id)) throw new ValidationError(`${label}的 ID 不合法`)
    if (seen.has(item.id)) throw new ValidationError(`账单 ID「${item.id}」重复`)
    seen.add(item.id)
    if (!isTxType(item.type)) throw new ValidationError(`${label}的收支类型不合法`)
    if (!isValidAmount(item.amount)) {
      throw new ValidationError(`${label}的金额不合法（必须是正整数分，且不超过上限）`)
    }
    if (!isId(item.categoryId)) throw new ValidationError(`${label}的分类 ID 不合法`)
    const category = categoryById.get(item.categoryId)
    if (!category) {
      throw new ValidationError(`${label}引用了不存在的分类「${item.categoryId}」`)
    }
    if (category.type !== item.type) {
      throw new ValidationError(`${label}的收支类型与所属分类不一致`)
    }
    if (!isValidDateStr(item.date)) throw new ValidationError(`${label}的日期不合法`)
    if (item.paymentMethodId !== null && item.paymentMethodId !== undefined && !isId(item.paymentMethodId)) {
      throw new ValidationError(`${label}的支付方式 ID 不合法`)
    }
    let note = ''
    if (item.note !== undefined && item.note !== null) {
      if (typeof item.note !== 'string') throw new ValidationError(`${label}的备注不是文本`)
      note = item.note.trim()
      if (codePoints(note) > MAX_NOTE_LENGTH) {
        throw new ValidationError(`${label}的备注超过 ${MAX_NOTE_LENGTH} 个字符`)
      }
    }
    const now = Date.now()
    const createdAt = isTimestamp(item.createdAt) ? item.createdAt : now
    const updatedAt = isTimestamp(item.updatedAt) ? item.updatedAt : createdAt
    return {
      id: item.id,
      type: item.type,
      amount: item.amount,
      categoryId: item.categoryId,
      date: item.date,
      paymentMethodId: item.paymentMethodId ?? null,
      note,
      createdAt,
      updatedAt,
    }
  })
}

function parseBudgets(raw: unknown, categoryById: Map<string, Category>): Budget[] {
  if (!Array.isArray(raw)) throw new ValidationError('备份缺少预算数据')
  const seen = new Set<string>()
  const keys = new Set<string>()
  return raw.map((item, i) => {
    const label = `第 ${i + 1} 条预算`
    if (!isRecord(item)) throw new ValidationError(`${label}不是对象`)
    if (!isId(item.id)) throw new ValidationError(`${label}的 ID 不合法`)
    if (seen.has(item.id)) throw new ValidationError(`预算 ID「${item.id}」重复`)
    seen.add(item.id)
    if (!isValidPeriod(item.period)) throw new ValidationError(`${label}的月份不合法`)
    const categoryId = item.categoryId === null || item.categoryId === undefined ? null : item.categoryId
    if (categoryId !== null) {
      if (!isId(categoryId)) throw new ValidationError(`${label}的分类 ID 不合法`)
      if (!categoryById.has(categoryId)) {
        throw new ValidationError(`${label}引用了不存在的分类「${categoryId}」`)
      }
    }
    if (!isValidAmount(item.amount)) throw new ValidationError(`${label}的金额不合法`)
    const key = `${item.period}|${categoryId ?? ''}`
    if (keys.has(key)) throw new ValidationError(`预算「${key}」重复（同一月份同一分类只能有一条）`)
    keys.add(key)
    const now = Date.now()
    const createdAt = isTimestamp(item.createdAt) ? item.createdAt : now
    const updatedAt = isTimestamp(item.updatedAt) ? item.updatedAt : createdAt
    return { id: item.id, period: item.period, categoryId, amount: item.amount, createdAt, updatedAt }
  })
}

export function defaultSettings(): Settings {
  return {
    currencySymbol: '¥',
    theme: 'system',
    lastBackupAt: null,
    backupRemindDismissedAt: null,
    onboarded: false,
    lastUsedCategoryId: null,
    lastUsedIncomeCategoryId: null,
    lastUsedPaymentMethodId: null,
    budgetAlertShownPeriod: null,
    anonymousStatsEnabled: false,
  }
}

const THEMES = new Set(['light', 'dark', 'system'])

/** 设置：缺失或类型不对的字段回落到默认值（设置不是财务数据，容错从宽） */
export function parseSettings(raw: unknown): Settings {
  const base = defaultSettings()
  if (!isRecord(raw)) return base
  const pickStr = (v: unknown, fallback: string | null): string | null =>
    typeof v === 'string' && v.length > 0 && v.length <= 16 ? v : fallback
  const pickTime = (v: unknown, fallback: number | null): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback
  return {
    currencySymbol: pickStr(raw.currencySymbol, base.currencySymbol) ?? base.currencySymbol,
    theme: typeof raw.theme === 'string' && THEMES.has(raw.theme) ? (raw.theme as Settings['theme']) : base.theme,
    lastBackupAt: pickTime(raw.lastBackupAt, base.lastBackupAt),
    backupRemindDismissedAt: pickTime(raw.backupRemindDismissedAt, base.backupRemindDismissedAt),
    onboarded: cleanBool(raw.onboarded, base.onboarded),
    lastUsedCategoryId: pickStr(raw.lastUsedCategoryId, base.lastUsedCategoryId),
    lastUsedIncomeCategoryId: pickStr(raw.lastUsedIncomeCategoryId, base.lastUsedIncomeCategoryId),
    lastUsedPaymentMethodId: pickStr(raw.lastUsedPaymentMethodId, base.lastUsedPaymentMethodId),
    budgetAlertShownPeriod: pickStr(raw.budgetAlertShownPeriod, base.budgetAlertShownPeriod),
    anonymousStatsEnabled: cleanBool(raw.anonymousStatsEnabled, base.anonymousStatsEnabled),
  }
}

/**
 * 补齐不变量：每种收支类型必须有且只有一个兜底「其他」分类（PRD FR-03.9）。
 * 导入的旧备份可能缺少它，这里把该类型下第一个分类提升为兜底。
 */
export function normalizeCategories(categories: Category[]): Category[] {
  const result = categories.map((c) => ({ ...c }))
  for (const type of ['expense', 'income'] as const) {
    const ofType = result.filter((c) => c.type === type)
    if (ofType.length === 0) continue
    const fallbacks = ofType.filter((c) => c.isFallback)
    if (fallbacks.length === 0) {
      ofType[0]!.isFallback = true
      ofType[0]!.archived = false
    } else if (fallbacks.length > 1) {
      let kept = false
      for (const c of fallbacks) {
        if (kept) c.isFallback = false
        kept = true
      }
    }
  }
  return result
}

/** 解析并校验备份文件文本。失败抛 ValidationError，错误信息直接展示给用户。 */
export function parseBackupText(text: string): { file: BackupFile; summary: BackupSummary } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ValidationError('文件不是合法的 JSON，可能已损坏')
  }
  if (!isRecord(raw)) throw new ValidationError('备份文件内容不是对象')
  const version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ValidationError('备份文件缺少数据版本号（schemaVersion）')
  }
  if (version > SCHEMA_VERSION) {
    throw new ValidationError(
      `备份来自更新的版本（数据版本 ${version}，当前支持 ${SCHEMA_VERSION}），请升级应用后再导入`,
    )
  }
  if (!isRecord(raw.data)) throw new ValidationError('备份文件缺少 data 字段')

  const categories = normalizeCategories(parseCategories(raw.data.categories))
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const paymentMethods = parsePaymentMethods(raw.data.paymentMethods)
  const transactions = parseTransactions(raw.data.transactions, categoryById)
  const budgets = parseBudgets(raw.data.budgets, categoryById)
  const settings = parseSettings(raw.data.settings)

  const dates = transactions.map((t) => t.date).sort()
  const file: BackupFile = {
    app: typeof raw.app === 'string' ? raw.app : 'jianzhang',
    schemaVersion: version,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '未知版本',
    exportedAt: isTimestamp(raw.exportedAt) ? raw.exportedAt : Date.now(),
    data: { transactions, categories, budgets, paymentMethods, settings },
  }
  const summary: BackupSummary = {
    appVersion: file.appVersion,
    schemaVersion: version,
    exportedAt: file.exportedAt,
    txCount: transactions.length,
    categoryCount: categories.length,
    budgetCount: budgets.length,
    paymentMethodCount: paymentMethods.length,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
  }
  return { file, summary }
}

export function buildBackupFile(data: AppData, appVersion: string, now = Date.now()): BackupFile {
  return {
    app: 'jianzhang',
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    exportedAt: now,
    data: {
      transactions: data.transactions,
      categories: data.categories,
      budgets: data.budgets,
      paymentMethods: data.paymentMethods,
      settings: data.settings,
    },
  }
}
