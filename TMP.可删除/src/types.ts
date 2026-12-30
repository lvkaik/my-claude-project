/**
 * 数据模型（PRD §7）。
 * 约定：
 * - 金额一律是「分」为单位的整数，任何地方都不允许浮点金额参与运算；
 * - date 是不带时区的本地日期字符串 YYYY-MM-DD，避免跨时区偏移；
 * - createdAt / updatedAt 是 UTC 毫秒时间戳；
 * - 主键一律 UUID（预设数据用固定 ID），为第二版端到端加密同步预留。
 */

export type TxType = 'expense' | 'income'

/** 账单流水 */
export interface Transaction {
  id: string
  type: TxType
  /** 金额，单位：分。¥32.00 存为 3200 */
  amount: number
  categoryId: string
  /** YYYY-MM-DD，本地日期，不带时区 */
  date: string
  paymentMethodId: string | null
  note: string
  /** UTC 毫秒 */
  createdAt: number
  /** UTC 毫秒 */
  updatedAt: number
}

/** 分类 */
export interface Category {
  id: string
  name: string
  type: TxType
  icon: string
  /** #RRGGBB */
  color: string
  /** 排序权重，越小越靠前 */
  order: number
  /** 停用后不出现在记账页，历史账单与报表照常统计 */
  archived: boolean
  isPreset: boolean
  /** 兜底「其他」分类，不可停用、不可删除 */
  isFallback: boolean
}

/** 预算：按「月份 + 分类」存储，categoryId 为 null 表示月度总预算 */
export interface Budget {
  id: string
  /** YYYY-MM */
  period: string
  categoryId: string | null
  /** 单位：分，必须 > 0 */
  amount: number
  createdAt: number
  updatedAt: number
}

/** 支付方式：MVP 中仅作为标签，不参与余额计算 */
export interface PaymentMethod {
  id: string
  name: string
  icon: string
  order: number
  archived: boolean
}

export type ThemeMode = 'light' | 'dark' | 'system'

/** 设置（单例，PRD §7.5） */
export interface Settings {
  currencySymbol: string
  theme: ThemeMode
  lastBackupAt: number | null
  backupRemindDismissedAt: number | null
  onboarded: boolean
  lastUsedCategoryId: string | null
  lastUsedIncomeCategoryId: string | null
  lastUsedPaymentMethodId: string | null
  budgetAlertShownPeriod: string | null
  anonymousStatsEnabled: boolean
}

/** 本地行为统计（PRD §9.2 方案一），只在本机计算与展示 */
export interface UsageLog {
  /** 最近若干笔记账耗时（ms），用于中位数 */
  recordDurations: number[]
  /** 记账保存成功次数（用于统计面板） */
  savedCount: number
  /** 仅在开启匿名统计后记录的聚合事件，当前版本没有统计服务器，因此不会离开设备 */
  events: StatEvent[]
}

export interface StatEvent {
  name: string
  /** UTC 毫秒 */
  at: number
  /** 聚合字段，不含金额、备注、分类名称、日期等敏感内容 */
  props: Record<string, string | number | boolean>
}

/** 应用内的全量数据快照 */
export interface AppData {
  transactions: Transaction[]
  categories: Category[]
  budgets: Budget[]
  paymentMethods: PaymentMethod[]
  settings: Settings
}

/** JSON 备份文件结构（PRD FR-06.1 / FR-06.6） */
export interface BackupFile {
  app: string
  schemaVersion: number
  appVersion: string
  /** UTC 毫秒 */
  exportedAt: number
  data: AppData
}

/** 记一笔 / 编辑账单共用的表单值 */
export interface TxDraft {
  type: TxType
  amount: number
  categoryId: string
  date: string
  paymentMethodId: string | null
  note: string
}
