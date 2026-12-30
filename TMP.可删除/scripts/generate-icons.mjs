// 生成应用图标（PNG）。不依赖任何第三方库：自己光栅化 + 用 Node 内置 zlib 编码 PNG。
// 用法：node scripts/generate-icons.mjs
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons')
mkdirSync(OUT, { recursive: true })

const INDIGO = [0x3f, 0x47, 0xb3]
const PAPER = [0xff, 0xfd, 0xf7]

/* ── PNG 编码 ─────────────────────────────────────── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0 // filter: None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type: RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/* ── 形状 ─────────────────────────────────────────── */

const insideRoundedRect = (x, y, radius) => {
  const cx = Math.min(Math.max(x, radius), 1 - radius)
  const cy = Math.min(Math.max(y, radius), 1 - radius)
  return Math.hypot(x - cx, y - cy) <= radius
}

const insideCapsule = (x, y, x1, y1, x2, y2, half) => {
  const dx = x2 - x1
  const dy = y2 - y1
  const length = Math.hypot(dx, dy) || 1
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (length * length)))
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= half
}

/** 「¥」字形：由两条斜线、一根竖线、两条横线组成 */
const insideYen = (x, y) =>
  insideCapsule(x, y, 0.33, 0.25, 0.5, 0.47, 0.045) ||
  insideCapsule(x, y, 0.67, 0.25, 0.5, 0.47, 0.045) ||
  insideCapsule(x, y, 0.5, 0.45, 0.5, 0.77, 0.045) ||
  insideCapsule(x, y, 0.35, 0.55, 0.65, 0.55, 0.038) ||
  insideCapsule(x, y, 0.35, 0.665, 0.65, 0.665, 0.038)

/**
 * 渲染一张图标。
 * @param size 输出边长
 * @param corner 圆角半径占比；0 表示铺满（maskable / iOS 会自己裁）
 * @param glyphScale 字形缩放（maskable 需要留出安全区）
 */
function render(size, { corner = 0.22, glyphScale = 1 } = {}) {
  const rgba = Buffer.alloc(size * size * 4)
  const SS = 4 // 每像素 4×4 超采样，边缘抗锯齿
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0
      let fg = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size
          const y = (py + (sy + 0.5) / SS) / size
          if (corner > 0 && !insideRoundedRect(x, y, corner)) continue
          bg++
          // 字形以中心为基准缩放
          const gx = (x - 0.5) / glyphScale + 0.5
          const gy = (y - 0.5) / glyphScale + 0.5
          if (insideYen(gx, gy)) fg++
        }
      }
      const total = SS * SS
      const alpha = bg / total
      const mix = fg / total
      const offset = (py * size + px) * 4
      for (let c = 0; c < 3; c++) {
        rgba[offset + c] = Math.round(INDIGO[c] * (1 - mix) + PAPER[c] * mix)
      }
      rgba[offset + 3] = Math.round(alpha * 255)
    }
  }
  return encodePng(size, size, rgba)
}

const files = [
  ['icon-192.png', render(192)],
  ['icon-512.png', render(512)],
  ['icon-maskable-512.png', render(512, { corner: 0, glyphScale: 0.72 })],
  ['apple-touch-icon.png', render(180, { corner: 0, glyphScale: 0.86 })],
]

for (const [name, data] of files) {
  writeFileSync(resolve(OUT, name), data)
  console.log(`${name}  ${(data.length / 1024).toFixed(1)} KB`)
}
