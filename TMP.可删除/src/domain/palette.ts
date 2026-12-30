/**
 * 分类配色。
 *
 * 配色不是「看着挑」的：这一组 12 个色相用 dataviz 技能的 validate_palette.js 在本应用的
 * 浅色 / 深色表面（#fffdf7 / #1c1f24）上跑过全部检查——
 *   - 亮度带、彩度下限：PASS
 *   - 固定顺序下相邻色对的色觉障碍区分度：ΔE ≥ 8.4（目标 ≥ 8）PASS
 *   - 相邻色对的正常视觉区分度：ΔE ≥ 18.4（下限 15）PASS
 *   - 浅色模式下青绿 / 琥珀 / 洋红对比度 < 3:1 → 图表必须同时给出文字标签（本应用始终有）
 * 顺序本身就是安全机制：预设分类按这个顺序取色，记账宫格里相邻分类因此天然可分辨。
 *
 * 局限说明：环形图按金额排序，相邻色对是任意的，12 色在「任意两两相邻」条件下不可能全部通过
 * （参考调色板同样只有前 3 色能过）。因此图表侧做了三件事来兜底：
 * ① 段数超过 12（= 配色数量，必然出现同色）时把尾部合并进「其他」；② 每一段在旁边的排行榜里都有
 * 图标 + 名称 + 金额；③ 段与段之间留 2px 表面色间隙。
 *
 * 数据里只存浅色色值（PRD §7.2 color 是 #RRGGBB），深色模式在这里查表换成同色相的深色档位，
 * 不做自动反色——自动反色会让浅色档位在深色表面上发灰。
 */

export interface PaletteEntry {
  name: string
  light: string
  dark: string
}

export const CATEGORY_PALETTE: readonly PaletteEntry[] = [
  { name: '靛蓝', light: '#2a78d6', dark: '#3987e5' },
  { name: '橙', light: '#eb6834', dark: '#d95926' },
  { name: '青绿', light: '#1baf7a', dark: '#199e70' },
  { name: '琥珀', light: '#eda100', dark: '#c98500' },
  { name: '洋红', light: '#e87ba4', dark: '#d55181' },
  { name: '绿', light: '#008300', dark: '#008300' },
  { name: '紫', light: '#4a3aa7', dark: '#9085e9' },
  { name: '红', light: '#e34948', dark: '#e66767' },
  { name: '青', light: '#0e8fa6', dark: '#1a9db5' },
  { name: '橄榄', light: '#7f9a1c', dark: '#7a941a' },
  { name: '玫红', light: '#e0568f', dark: '#d65a9e' },
  { name: '靛紫', light: '#4b52c9', dark: '#6f76e0' },
]

/** 兜底「其他」与图表合并桶使用的去强调灰 */
export const NEUTRAL_COLOR = '#898781'

const DARK_BY_LIGHT = new Map(
  CATEGORY_PALETTE.map((p) => [p.light.toLowerCase(), p.dark] as const),
)

/** 取分类在某主题下的实际色值；非调色板内的自定义色值原样返回 */
export function resolveCategoryColor(hex: string, dark: boolean): string {
  if (!dark) return hex
  return DARK_BY_LIGHT.get(hex.toLowerCase()) ?? hex
}

/** 新增分类时挑一个当前没被用过的颜色（PRD FR-03.12）；全被占用时挑用得最少的 */
export function pickUnusedColor(used: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const hex of used) {
    const key = hex.toLowerCase()
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  let best = CATEGORY_PALETTE[0]!.light
  let bestCount = Number.POSITIVE_INFINITY
  for (const entry of CATEGORY_PALETTE) {
    const count = counts.get(entry.light) ?? 0
    if (count < bestCount) {
      best = entry.light
      bestCount = count
      if (count === 0) break
    }
  }
  return best
}

/** 图表里的收入 / 支出系列色（两色已单独跑过校验：ΔE 26.5 浅 / 27.3 深） */
export const SERIES_COLORS = {
  expense: { light: '#2a78d6', dark: '#3987e5' },
  income: { light: '#008300', dark: '#008300' },
} as const
