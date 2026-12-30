import type { DBSchema, IDBPDatabase } from 'idb'
import { openDB } from 'idb'
import { SCHEMA_VERSION } from '../config'
import type {
  AppData,
  Budget,
  Category,
  PaymentMethod,
  Settings,
  Transaction,
  UsageLog,
} from '../types'

/**
 * IndexedDB 存储（PRD FR-09.7）。
 *
 * - 主存储用 IndexedDB：容量大、支持索引、不阻塞主线程；
 * - localStorage 只放一个 theme 镜像（见 index.html 的首帧脚本），不存业务数据；
 * - 索引按 PRD §7.1 建立：date / categoryId / type / createdAt；
 * - 所有「整体替换」类操作（导入、恢复、清空）都在单个事务里完成，天然原子。
 */

const DB_NAME = 'jianzhang'

interface JianzhangDB extends DBSchema {
  transactions: {
    key: string
    value: Transaction
    indexes: {
      'by-date': string
      'by-category': string
      'by-type': string
      'by-createdAt': number
    }
  }
  categories: {
    key: string
    value: Category
    indexes: { 'by-type': string }
  }
  budgets: {
    key: string
    value: Budget
    indexes: { 'by-period': string }
  }
  paymentMethods: {
    key: string
    value: PaymentMethod
  }
  meta: {
    key: string
    value: unknown
  }
}

export type Db = IDBPDatabase<JianzhangDB>

export const META_KEYS = {
  schemaVersion: 'schemaVersion',
  settings: 'settings',
  usage: 'usage',
} as const

let dbPromise: Promise<Db> | null = null

export function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = openDB<JianzhangDB>(DB_NAME, SCHEMA_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('transactions')) {
          const store = db.createObjectStore('transactions', { keyPath: 'id' })
          store.createIndex('by-date', 'date')
          store.createIndex('by-category', 'categoryId')
          store.createIndex('by-type', 'type')
          store.createIndex('by-createdAt', 'createdAt')
        }
        if (!db.objectStoreNames.contains('categories')) {
          const store = db.createObjectStore('categories', { keyPath: 'id' })
          store.createIndex('by-type', 'type')
        }
        if (!db.objectStoreNames.contains('budgets')) {
          const store = db.createObjectStore('budgets', { keyPath: 'id' })
          store.createIndex('by-period', 'period')
        }
        if (!db.objectStoreNames.contains('paymentMethods')) {
          db.createObjectStore('paymentMethods', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta')
        }
      },
      blocked() {
        console.warn('[简账] 数据库被另一个标签页占用，请关闭其他标签页后重试')
      },
    })
  }
  return dbPromise
}

/** 读取全量数据。数据量级（5 万条以内）下一次性读入内存最简单也最快。 */
export async function readAll(): Promise<AppData & { usage: UsageLog; schemaVersion: number }> {
  const db = await getDb()
  const tx = db.transaction(
    ['transactions', 'categories', 'budgets', 'paymentMethods', 'meta'],
    'readonly',
  )
  const [transactions, categories, budgets, paymentMethods, settings, usage, schemaVersion] =
    await Promise.all([
      tx.objectStore('transactions').getAll(),
      tx.objectStore('categories').getAll(),
      tx.objectStore('budgets').getAll(),
      tx.objectStore('paymentMethods').getAll(),
      tx.objectStore('meta').get(META_KEYS.settings),
      tx.objectStore('meta').get(META_KEYS.usage),
      tx.objectStore('meta').get(META_KEYS.schemaVersion),
    ])
  await tx.done
  return {
    transactions,
    categories,
    budgets,
    paymentMethods,
    settings: settings as Settings,
    usage: (usage as UsageLog | undefined) ?? { recordDurations: [], savedCount: 0, events: [] },
    schemaVersion: (schemaVersion as number | undefined) ?? 0,
  }
}

export async function putTransaction(item: Transaction): Promise<void> {
  const db = await getDb()
  await db.put('transactions', item)
}

export async function removeTransaction(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('transactions', id)
}

export async function putCategory(item: Category): Promise<void> {
  const db = await getDb()
  await db.put('categories', item)
}

/** 批量写入（排序、导入用）：单事务，要么全成功要么全回滚 */
export async function putCategories(items: readonly Category[]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('categories', 'readwrite')
  for (const item of items) void tx.store.put(item)
  await tx.done
}

export async function putBudget(item: Budget): Promise<void> {
  const db = await getDb()
  await db.put('budgets', item)
}

export async function removeBudget(id: string): Promise<void> {
  const db = await getDb()
  await db.delete('budgets', id)
}

export async function putPaymentMethod(item: PaymentMethod): Promise<void> {
  const db = await getDb()
  await db.put('paymentMethods', item)
}

export async function putPaymentMethods(items: readonly PaymentMethod[]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('paymentMethods', 'readwrite')
  for (const item of items) void tx.store.put(item)
  await tx.done
}

export async function putMeta(key: string, value: unknown): Promise<void> {
  const db = await getDb()
  await db.put('meta', value, key)
}

/**
 * 覆盖式恢复：清空后写入备份内容。
 * 整个过程在单个 readwrite 事务里，导入失败时当前数据保持不变（PRD FR-06.13）。
 */
export async function replaceAll(data: AppData, usage?: UsageLog): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    ['transactions', 'categories', 'budgets', 'paymentMethods', 'meta'],
    'readwrite',
  )
  for (const name of ['transactions', 'categories', 'budgets', 'paymentMethods'] as const) {
    void tx.objectStore(name).clear()
  }
  for (const item of data.transactions) void tx.objectStore('transactions').put(item)
  for (const item of data.categories) void tx.objectStore('categories').put(item)
  for (const item of data.budgets) void tx.objectStore('budgets').put(item)
  for (const item of data.paymentMethods) void tx.objectStore('paymentMethods').put(item)
  void tx.objectStore('meta').put(data.settings, META_KEYS.settings)
  void tx.objectStore('meta').put(SCHEMA_VERSION, META_KEYS.schemaVersion)
  if (usage) void tx.objectStore('meta').put(usage, META_KEYS.usage)
  await tx.done
}

/** 合并式导入：主键冲突时以备份为准（PRD FR-06.11），单事务 */
export async function mergeAll(data: AppData): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    ['transactions', 'categories', 'budgets', 'paymentMethods', 'meta'],
    'readwrite',
  )
  for (const item of data.transactions) void tx.objectStore('transactions').put(item)
  for (const item of data.categories) void tx.objectStore('categories').put(item)
  for (const item of data.budgets) void tx.objectStore('budgets').put(item)
  for (const item of data.paymentMethods) void tx.objectStore('paymentMethods').put(item)
  void tx.objectStore('meta').put(data.settings, META_KEYS.settings)
  await tx.done
}

/** 清空全部业务数据（分类与支付方式由调用方重新写入预设） */
export async function clearAll(): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(
    ['transactions', 'categories', 'budgets', 'paymentMethods', 'meta'],
    'readwrite',
  )
  for (const name of ['transactions', 'categories', 'budgets', 'paymentMethods', 'meta'] as const) {
    void tx.objectStore(name).clear()
  }
  await tx.done
}
