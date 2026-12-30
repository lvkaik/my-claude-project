/**
 * 主键生成（PRD §7：主键一律 UUID，禁止自增 ID，为第二版端到端加密同步预留）。
 * crypto.randomUUID 在 iOS 15+ / Chrome 92+ 可用；旧环境退回到 getRandomValues 实现。
 */

function uuidV4(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const bytes = new Uint8Array(16)
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 账单与预算用裸 UUID；自定义分类 / 支付方式带前缀，便于人肉识别与排查 */
export function newId(prefix = ''): string {
  return prefix ? `${prefix}_${uuidV4()}` : uuidV4()
}
