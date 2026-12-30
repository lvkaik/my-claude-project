import { create } from 'zustand'
import { MAX_NAME_LENGTH, UNDO_WINDOW_MS } from '../config'
import * as db from '../db/indexeddb'
import { needsMigration, runMigrations } from '../db/migrations'
import { presetCategories, presetPaymentMethods } from '../db/seed'
import { checkStorageHealth, requestPersist, type StorageHealth } from '../db/storage-info'
import { isValidAmount } from '../domain/money'
import { defaultSettings, normalizeCategories } from '../domain/validation'
import { newId } from '../lib/id'
import { useTheme } from '../lib/theme'
import type {
  AppData,
  Budget,
  Category,
  PaymentMethod,
  Settings,
  StatEvent,
  Transaction,
  TxDraft,
  TxType,
  UsageLog,
} from '../types'

/**
 * 全局数据仓库。
 *
 * 策略：启动时把全量数据读进内存（5 万条以内完全可行），所有读写都先改内存再写穿到 IndexedDB，
 * 写失败则回滚内存并抛错。这样报表统计、筛选、预算计算都是纯内存计算，天然满足性能目标。
 */

const EMPTY_USAGE: UsageLog = { recordDurations: [], savedCount: 0, events: [] }
const MAX_DURATIONS = 200
const MAX_EVENTS = 500
const WRITE_FAILED = '保存失败，存储空间不足或被禁用'

export interface CategoryInput {
  id?: string
  name: string
  type: TxType
  icon: string
  color: string
}

export interface PaymentMethodInput {
  id?: string
  name: string
  icon: string
}

export interface SaveMeta {
  /** 从打开抽屉到保存成功的耗时（ms），用于本地统计面板 */
  durationMs?: number
  /** 完成这笔记录用了几次点击 */
  clicks?: number
  /** 是否填写了备注 */
  hasNote?: boolean
  /** 入口位置 */
  entry?: string
}

export interface AppState extends AppData {
  usage: UsageLog
  ready: boolean
  loadError: string | null
  /** 刚被删除、仍在撤销窗口内的账单（PRD FR-02.18） */
  pendingDelete: Transaction | null
  health: StorageHealth | null

  init: () => Promise<void>
  refreshHealth: () => Promise<void>

  addTransaction: (draft: TxDraft, meta?: SaveMeta) => Promise<Transaction>
  updateTransaction: (id: string, draft: TxDraft) => Promise<void>
  deleteTransaction: (id: string) => void
  undoDelete: () => void
  commitPendingDelete: () => Promise<void>

  saveCategory: (input: CategoryInput) => Promise<Category>
  setCategoryArchived: (id: string, archived: boolean) => Promise<void>
  reorderCategories: (type: TxType, orderedIds: string[]) => Promise<void>

  savePaymentMethod: (input: PaymentMethodInput) => Promise<PaymentMethod>
  setPaymentMethodArchived: (id: string, archived: boolean) => Promise<void>
  reorderPaymentMethods: (orderedIds: string[]) => Promise<void>

  setBudget: (period: string, categoryId: string | null, amount: number) => Promise<void>
  removeBudget: (period: string, categoryId: string) => Promise<void>

  updateSettings: (patch: Partial<Settings>) => Promise<void>
  markBackupDone: () => Promise<void>
  dismissBackupReminder: () => Promise<void>

  importReplace: (data: AppData) => Promise<void>
  importMerge: (data: AppData) => Promise<void>
  clearEverything: () => Promise<void>

  recordEvent: (name: string, props?: StatEvent['props']) => void
}

// 待物理删除的账单与定时器放在模块作用域：它们不需要触发渲染
let pendingTx: Transaction | null = null
let pendingTimer: ReturnType<typeof setTimeout> | null = null

function clearPendingTimer(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer)
    pendingTimer = null
  }
}

function checkName(name: string, label: string): string {
  const trimmed = name.trim()
  const length = Array.from(trimmed).length
  if (length < 1) throw new Error(`${label}名称不能为空`)
  if (length > MAX_NAME_LENGTH) throw new Error(`${label}名称最多 ${MAX_NAME_LENGTH} 个字符`)
  return trimmed
}

export const useApp = create<AppState>()((set, get) => ({
  transactions: [],
  categories: [],
  budgets: [],
  paymentMethods: [],
  settings: defaultSettings(),
  usage: EMPTY_USAGE,
  ready: false,
  loadError: null,
  pendingDelete: null,
  health: null,

  async init() {
    try {
      const raw = await db.readAll()
      let data: AppData = {
        transactions: raw.transactions,
        categories: raw.categories,
        budgets: raw.budgets,
        paymentMethods: raw.paymentMethods,
        settings: raw.settings ? { ...defaultSettings(), ...raw.settings } : defaultSettings(),
      }
      let usage = raw.usage

      if (!raw.settings || raw.categories.length === 0) {
        // 首次启动：写入预设分类、支付方式与默认设置
        data = {
          transactions: [],
          categories: presetCategories(),
          budgets: [],
          paymentMethods: presetPaymentMethods(),
          settings: defaultSettings(),
        }
        usage = EMPTY_USAGE
        await db.replaceAll(data, usage)
      } else if (needsMigration(raw.schemaVersion)) {
        // 迁移前先留一份上一版本的完整副本（PRD §7.6）
        await db.putMeta('preMigrationBackup', {
          schemaVersion: raw.schemaVersion,
          at: Date.now(),
          data,
        })
        data = runMigrations(data, raw.schemaVersion)
        await db.replaceAll(data, usage)
      } else {
        data = { ...data, categories: normalizeCategories(data.categories) }
      }

      set({ ...data, usage, ready: true, loadError: null })
      useTheme.getState().setMode(data.settings.theme)

      void requestPersist()
      void get().refreshHealth()
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '无法打开本地数据库，浏览器可能禁用了存储'
      set({ loadError: message, ready: true })
    }
  },

  async refreshHealth() {
    set({ health: await checkStorageHealth() })
  },

  async addTransaction(draft, meta) {
    const now = Date.now()
    const item: Transaction = {
      id: newId(),
      type: draft.type,
      amount: draft.amount,
      categoryId: draft.categoryId,
      date: draft.date,
      paymentMethodId: draft.paymentMethodId,
      note: draft.note,
      createdAt: now,
      updatedAt: now,
    }
    const prev = get()
    set({ transactions: [item, ...prev.transactions] })
    try {
      await db.putTransaction(item)
    } catch {
      set({ transactions: prev.transactions })
      throw new Error(WRITE_FAILED)
    }

    // 记忆上次使用的分类与支付方式（PRD FR-01.14）
    const settings: Settings = {
      ...prev.settings,
      lastUsedCategoryId: draft.type === 'expense' ? draft.categoryId : prev.settings.lastUsedCategoryId,
      lastUsedIncomeCategoryId:
        draft.type === 'income' ? draft.categoryId : prev.settings.lastUsedIncomeCategoryId,
      lastUsedPaymentMethodId: draft.paymentMethodId ?? prev.settings.lastUsedPaymentMethodId,
    }
    const durations =
      meta?.durationMs && meta.durationMs > 0
        ? [...prev.usage.recordDurations, Math.round(meta.durationMs)].slice(-MAX_DURATIONS)
        : prev.usage.recordDurations
    const usage: UsageLog = {
      ...prev.usage,
      recordDurations: durations,
      savedCount: prev.usage.savedCount + 1,
    }
    set({ settings, usage })
    void db.putMeta(db.META_KEYS.settings, settings)
    void db.putMeta(db.META_KEYS.usage, usage)

    if (meta) {
      get().recordEvent('record_saved', {
        duration_ms: Math.round(meta.durationMs ?? 0),
        clicks: meta.clicks ?? 0,
        has_note: meta.hasNote ?? false,
        entry: meta.entry ?? 'unknown',
      })
    }
    return item
  },

  async updateTransaction(id, draft) {
    const prev = get()
    const target = prev.transactions.find((t) => t.id === id)
    if (!target) throw new Error('账单不存在或已被删除')
    const item: Transaction = {
      ...target,
      type: draft.type,
      amount: draft.amount,
      categoryId: draft.categoryId,
      date: draft.date,
      paymentMethodId: draft.paymentMethodId,
      note: draft.note,
      updatedAt: Date.now(),
    }
    set({ transactions: prev.transactions.map((t) => (t.id === id ? item : t)) })
    try {
      await db.putTransaction(item)
    } catch {
      set({ transactions: prev.transactions })
      throw new Error(WRITE_FAILED)
    }
    get().recordEvent('record_edited', {})
  },

  deleteTransaction(id) {
    const state = get()
    const target = state.transactions.find((t) => t.id === id)
    if (!target) return
    // 撤销提示存在期间又删一笔：前一条立即物理删除（PRD FR-02.19）
    void get().commitPendingDelete()
    pendingTx = target
    clearPendingTimer()
    pendingTimer = setTimeout(() => {
      void get().commitPendingDelete()
    }, UNDO_WINDOW_MS)
    set({
      transactions: state.transactions.filter((t) => t.id !== id),
      pendingDelete: target,
    })
    get().recordEvent('record_deleted', { undone: false })
  },

  undoDelete() {
    const item = pendingTx
    clearPendingTimer()
    pendingTx = null
    if (!item) return
    set((state) => ({
      transactions: [item, ...state.transactions],
      pendingDelete: null,
    }))
    get().recordEvent('record_deleted', { undone: true })
  },

  async commitPendingDelete() {
    const item = pendingTx
    clearPendingTimer()
    pendingTx = null
    if (!item) return
    set({ pendingDelete: null })
    try {
      await db.removeTransaction(item.id)
    } catch {
      // 物理删除失败时数据仍在库里，下次启动会重新出现；不打断用户
    }
  },

  async saveCategory(input) {
    const prev = get()
    const name = checkName(input.name, '分类')
    const icon = input.icon.trim()
    if (!icon) throw new Error('请选择图标')
    const duplicated = prev.categories.some(
      (c) => c.type === input.type && c.name === name && c.id !== input.id,
    )
    if (duplicated) throw new Error('同一类型下已存在同名分类')

    let item: Category
    if (input.id) {
      const target = prev.categories.find((c) => c.id === input.id)
      if (!target) throw new Error('分类不存在')
      item = { ...target, name, icon, color: input.color }
    } else {
      const order = prev.categories
        .filter((c) => c.type === input.type)
        .reduce((max, c) => Math.max(max, c.order), -1)
      item = {
        id: newId('c'),
        name,
        type: input.type,
        icon,
        color: input.color,
        order: order + 1,
        archived: false,
        isPreset: false,
        isFallback: false,
      }
    }

    const categories = input.id
      ? prev.categories.map((c) => (c.id === item.id ? item : c))
      : [...prev.categories, item]
    set({ categories })
    try {
      await db.putCategory(item)
    } catch {
      set({ categories: prev.categories })
      throw new Error(WRITE_FAILED)
    }
    return item
  },

  async setCategoryArchived(id, archived) {
    const prev = get()
    const target = prev.categories.find((c) => c.id === id)
    if (!target) throw new Error('分类不存在')
    if (target.isFallback) throw new Error('「其他」是兜底分类，不能停用')
    if (archived) {
      const active = prev.categories.filter((c) => c.type === target.type && !c.archived)
      if (active.length <= 1) throw new Error('至少保留一个可用分类，无法停用最后一个')
    }
    const item: Category = { ...target, archived }
    set({ categories: prev.categories.map((c) => (c.id === id ? item : c)) })
    try {
      await db.putCategory(item)
    } catch {
      set({ categories: prev.categories })
      throw new Error(WRITE_FAILED)
    }
  },

  async reorderCategories(type, orderedIds) {
    const prev = get()
    const orderById = new Map(orderedIds.map((id, index) => [id, index]))
    const categories = prev.categories.map((c) =>
      c.type === type && orderById.has(c.id) ? { ...c, order: orderById.get(c.id)! } : c,
    )
    const changed = categories.filter((c) => {
      const original = prev.categories.find((o) => o.id === c.id)
      return original && original.order !== c.order
    })
    set({ categories })
    try {
      await db.putCategories(changed)
    } catch {
      set({ categories: prev.categories })
      throw new Error(WRITE_FAILED)
    }
  },

  async savePaymentMethod(input) {
    const prev = get()
    const name = checkName(input.name, '支付方式')
    const icon = input.icon.trim()
    if (!icon) throw new Error('请选择图标')
    if (prev.paymentMethods.some((p) => p.name === name && p.id !== input.id)) {
      throw new Error('已存在同名支付方式')
    }

    let item: PaymentMethod
    if (input.id) {
      const target = prev.paymentMethods.find((p) => p.id === input.id)
      if (!target) throw new Error('支付方式不存在')
      item = { ...target, name, icon }
    } else {
      const order = prev.paymentMethods.reduce((max, p) => Math.max(max, p.order), -1)
      item = { id: newId('pm'), name, icon, order: order + 1, archived: false }
    }

    const paymentMethods = input.id
      ? prev.paymentMethods.map((p) => (p.id === item.id ? item : p))
      : [...prev.paymentMethods, item]
    set({ paymentMethods })
    try {
      await db.putPaymentMethod(item)
    } catch {
      set({ paymentMethods: prev.paymentMethods })
      throw new Error(WRITE_FAILED)
    }
    return item
  },

  async setPaymentMethodArchived(id, archived) {
    const prev = get()
    const target = prev.paymentMethods.find((p) => p.id === id)
    if (!target) throw new Error('支付方式不存在')
    if (archived && prev.paymentMethods.filter((p) => !p.archived).length <= 1) {
      throw new Error('至少保留一个可用支付方式')
    }
    const item: PaymentMethod = { ...target, archived }
    set({ paymentMethods: prev.paymentMethods.map((p) => (p.id === id ? item : p)) })
    try {
      await db.putPaymentMethod(item)
    } catch {
      set({ paymentMethods: prev.paymentMethods })
      throw new Error(WRITE_FAILED)
    }
  },

  async reorderPaymentMethods(orderedIds) {
    const prev = get()
    const orderById = new Map(orderedIds.map((id, index) => [id, index]))
    const paymentMethods = prev.paymentMethods.map((p) =>
      orderById.has(p.id) ? { ...p, order: orderById.get(p.id)! } : p,
    )
    const changed = paymentMethods.filter((p) => {
      const original = prev.paymentMethods.find((o) => o.id === p.id)
      return original && original.order !== p.order
    })
    set({ paymentMethods })
    try {
      await db.putPaymentMethods(changed)
    } catch {
      set({ paymentMethods: prev.paymentMethods })
      throw new Error(WRITE_FAILED)
    }
  },

  async setBudget(period, categoryId, amount) {
    if (!isValidAmount(amount)) throw new Error('预算金额必须大于 0')
    const prev = get()
    const existing = prev.budgets.find((b) => b.period === period && b.categoryId === categoryId)
    const now = Date.now()
    const item: Budget = existing
      ? { ...existing, amount, updatedAt: now }
      : { id: newId(), period, categoryId, amount, createdAt: now, updatedAt: now }
    const budgets = existing
      ? prev.budgets.map((b) => (b.id === item.id ? item : b))
      : [...prev.budgets, item]
    set({ budgets })
    try {
      await db.putBudget(item)
    } catch {
      set({ budgets: prev.budgets })
      throw new Error(WRITE_FAILED)
    }
    get().recordEvent('budget_set', { first: !existing })
  },

  async removeBudget(period, categoryId) {
    const prev = get()
    const existing = prev.budgets.find((b) => b.period === period && b.categoryId === categoryId)
    if (!existing) return
    set({ budgets: prev.budgets.filter((b) => b.id !== existing.id) })
    try {
      await db.removeBudget(existing.id)
    } catch {
      set({ budgets: prev.budgets })
      throw new Error(WRITE_FAILED)
    }
  },

  async updateSettings(patch) {
    const prev = get()
    const settings = { ...prev.settings, ...patch }
    set({ settings })
    if (patch.theme) useTheme.getState().setMode(patch.theme)
    try {
      await db.putMeta(db.META_KEYS.settings, settings)
    } catch {
      set({ settings: prev.settings })
      if (patch.theme) useTheme.getState().setMode(prev.settings.theme)
      throw new Error(WRITE_FAILED)
    }
  },

  async markBackupDone() {
    await get().updateSettings({ lastBackupAt: Date.now() })
    get().recordEvent('backup_exported', {})
  },

  async dismissBackupReminder() {
    await get().updateSettings({ backupRemindDismissedAt: Date.now() })
  },

  async importReplace(data) {
    const usage = get().usage
    await db.replaceAll(data, usage)
    set({
      ...data,
      categories: normalizeCategories(data.categories),
      pendingDelete: null,
    })
    pendingTx = null
    clearPendingTimer()
    useTheme.getState().setMode(data.settings.theme)
    void get().refreshHealth()
  },

  async importMerge(data) {
    await db.mergeAll(data)
    const fresh = await db.readAll()
    set({
      transactions: fresh.transactions,
      categories: normalizeCategories(fresh.categories),
      budgets: fresh.budgets,
      paymentMethods: fresh.paymentMethods,
      settings: { ...defaultSettings(), ...fresh.settings },
    })
    useTheme.getState().setMode(get().settings.theme)
    void get().refreshHealth()
  },

  async clearEverything() {
    const data: AppData = {
      transactions: [],
      categories: presetCategories(),
      budgets: [],
      paymentMethods: presetPaymentMethods(),
      settings: defaultSettings(),
    }
    await db.replaceAll(data, EMPTY_USAGE)
    pendingTx = null
    clearPendingTimer()
    set({ ...data, usage: EMPTY_USAGE, pendingDelete: null })
    useTheme.getState().setMode(data.settings.theme)
    void get().refreshHealth()
  },

  recordEvent(name, props = {}) {
    const state = get()
    // 默认关闭，关闭后立即停止采集（PRD §9.2 方案二）
    if (!state.settings.anonymousStatsEnabled) return
    const events = [...state.usage.events, { name, at: Date.now(), props }].slice(-MAX_EVENTS)
    const usage = { ...state.usage, events }
    set({ usage })
    void db.putMeta(db.META_KEYS.usage, usage)
  },
}))

/** 页面隐藏 / 关闭前把还在撤销窗口里的删除落盘，避免下次启动「复活」 */
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (pendingTx) void useApp.getState().commitPendingDelete()
  })
}
