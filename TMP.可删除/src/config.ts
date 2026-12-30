/**
 * 全局常量。产品名（PRD §12 Q1 待定）只在这里出现一次，改名只需改这一处。
 */
export const APP_NAME = '简账'
export const APP_VERSION = '1.0.0'
export const APP_BUILD_DATE = '2026-12-30'

/** 数据模型版本（PRD §7.6）。结构变更时 +1，并在 db/migrations.ts 里补迁移脚本。 */
export const SCHEMA_VERSION = 1

/** 单笔金额上限：99,999,999.99 元 */
export const MAX_AMOUNT_CENTS = 9_999_999_999

/** 备注最大长度（PRD §7.1） */
export const MAX_NOTE_LENGTH = 100
/** 分类 / 支付方式名称最大长度（PRD §7.2 §7.4） */
export const MAX_NAME_LENGTH = 8

/** 备份提醒：距上次备份超过 30 天，或从未备份且已记账超过 7 天（PRD FR-06.16） */
export const BACKUP_REMIND_DAYS = 30
export const BACKUP_FIRST_REMIND_DAYS = 7
/** 「稍后提醒」后的静默期（PRD FR-06.17） */
export const BACKUP_SNOOZE_DAYS = 7

/** 删除撤销窗口（PRD FR-02.18） */
export const UNDO_WINDOW_MS = 5000

/** 预算接近超支阈值（PRD FR-04.3） */
export const BUDGET_WARNING_RATIO = 0.8
