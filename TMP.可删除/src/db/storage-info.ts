import { getDb } from './indexeddb'

/**
 * 存储健康检查（PRD §8.4）。
 *
 * - FR-09.8：启动时申请持久化存储，降低被浏览器自动清理的概率；
 * - FR-09.9：检测无痕 / 隐私模式并明确警告；
 * - FR-09.10：使用率 > 80% 时提示导出备份。
 *
 * 无痕模式没有可靠的官方 API，这里用两个信号综合判断（措辞上用「可能」）：
 * ① localStorage 写入失败（老版本 Safari 隐私模式）；
 * ② 存储配额异常小（Chrome / Safari 无痕模式通常只给几十到一百多 MB）。
 */

export interface StorageHealth {
  /** IndexedDB 是否可用 */
  supported: boolean
  /** 是否已获得持久化存储 */
  persisted: boolean
  quota: number | null
  usage: number | null
  /** 疑似无痕 / 隐私模式 */
  likelyPrivate: boolean
  /** 使用率 > 80% */
  nearFull: boolean
}

const PRIVATE_QUOTA_THRESHOLD = 130 * 1024 * 1024

function probeLocalStorage(): boolean {
  try {
    const key = '__jz_probe__'
    localStorage.setItem(key, '1')
    const ok = localStorage.getItem(key) === '1'
    localStorage.removeItem(key)
    return ok
  } catch {
    return false
  }
}

export async function checkStorageHealth(): Promise<StorageHealth> {
  let supported = true
  try {
    await getDb()
  } catch {
    supported = false
  }

  let persisted = false
  let quota: number | null = null
  let usage: number | null = null
  const storage = navigator.storage
  if (storage?.estimate) {
    try {
      const estimate = await storage.estimate()
      quota = typeof estimate.quota === 'number' ? estimate.quota : null
      usage = typeof estimate.usage === 'number' ? estimate.usage : null
    } catch {
      // 某些隐私模式下 estimate 会抛错，忽略
    }
  }
  if (storage?.persisted) {
    try {
      persisted = await storage.persisted()
    } catch {
      // 忽略
    }
  }

  const localOk = probeLocalStorage()
  const likelyPrivate =
    !supported || !localOk || (quota !== null && quota > 0 && quota < PRIVATE_QUOTA_THRESHOLD)
  const nearFull = quota !== null && usage !== null && quota > 0 && usage / quota > 0.8

  return { supported, persisted, quota, usage, likelyPrivate, nearFull }
}

/** 申请持久化存储权限（浏览器可能静默拒绝，不影响功能） */
export async function requestPersist(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

/** 占用空间的可读文案 */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
