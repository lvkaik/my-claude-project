import { SCHEMA_VERSION } from '../config'
import type { AppData } from '../types'

/**
 * 数据迁移（PRD §7.6）。
 *
 * 应用升级时若检测到 schemaVersion 低于当前版本，按顺序执行迁移脚本；
 * 迁移前会把上一版本的数据整份留在 meta.preMigrationBackup 里，升级出问题可以回退。
 *
 * 目前只有版本 1，暂无迁移脚本——这里是「框架已就位」，不是遗漏：
 * 未来改数据模型时，务必在这里补一个 MIGRATIONS[n]，而不是在业务代码里散落 if 判断。
 */

export const MIGRATIONS: Record<number, (data: AppData) => AppData> = {}

export function needsMigration(schemaVersion: number): boolean {
  return schemaVersion > 0 && schemaVersion < SCHEMA_VERSION
}

export function runMigrations(data: AppData, from: number): AppData {
  let current = data
  for (let version = from; version < SCHEMA_VERSION; version++) {
    const migrate = MIGRATIONS[version]
    if (migrate) current = migrate(current)
  }
  return current
}
