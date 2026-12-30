import { useState } from 'react'

export interface DonutDatum {
  key: string
  label: string
  value: number
  color: string
}

interface Props {
  data: readonly DonutDatum[]
  total: number
  size?: number
  thickness?: number
  centerLabel: string
  centerValue: string
  /** 单段数值的格式化，用于无障碍标签 */
  formatValue: (value: number) => string
  /** 悬停 / 聚焦时把值读出来；与排行榜共用同一个 activeKey */
  activeKey?: string | null
  onActive?: (key: string | null) => void
  onSelect?: (key: string) => void
}

/**
 * 环形图（PRD FR-05.6）。
 *
 * - 每一段之间留 2px 表面色间隙，不画描边；
 * - 悬停 / 聚焦时其余段变淡，被选中的段保持原色（mark lifts）；
 * - 每一段都有键盘焦点与 aria-label，数值同时出现在右侧排行榜里，tooltip 从不「独占」信息。
 */
export function DonutChart({
  data,
  total,
  size = 172,
  thickness = 26,
  centerLabel,
  centerValue,
  formatValue,
  activeKey,
  onActive,
  onSelect,
}: Props) {
  const [internal, setInternal] = useState<string | null>(null)
  const active = activeKey !== undefined ? activeKey : internal
  const setActive = (key: string | null) => {
    if (onActive) onActive(key)
    else setInternal(key)
  }

  const radius = (size - thickness) / 2
  const center = size / 2
  // 2px 间隙换算成弧度（取环的中线半径）
  const gap = total > 0 && data.length > 1 ? 2 / radius : 0

  let cursor = -Math.PI / 2
  const segments = data.map((datum) => {
    const sweep = total > 0 ? (datum.value / total) * Math.PI * 2 : 0
    const start = cursor + gap / 2
    const end = Math.max(start + 0.02, cursor + sweep - gap / 2)
    cursor += sweep
    return { ...datum, start, end }
  })

  const arc = (start: number, end: number): string => {
    const large = end - start > Math.PI ? 1 : 0
    const x1 = center + radius * Math.cos(start)
    const y1 = center + radius * Math.sin(start)
    const x2 = center + radius * Math.cos(end)
    const y2 = center + radius * Math.sin(end)
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`
  }

  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={centerLabel}>
        {segments.map((segment) => {
          const dimmed = active !== null && active !== segment.key
          return (
            <path
              key={segment.key}
              d={arc(segment.start, segment.end)}
              fill="none"
              stroke={segment.color}
              strokeWidth={thickness}
              opacity={dimmed ? 0.45 : 1}
              className="donut__segment"
              tabIndex={onSelect ? 0 : -1}
              role={onSelect ? 'button' : undefined}
              aria-label={`${segment.label} ${formatValue(segment.value)}`}
              onPointerEnter={() => setActive(segment.key)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(segment.key)}
              onBlur={() => setActive(null)}
              onClick={() => onSelect?.(segment.key)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect?.(segment.key)
                }
              }}
            />
          )
        })}
      </svg>
      <div className="donut__center" aria-hidden="true">
        <span className="donut__center-label">{centerLabel}</span>
        <span className="donut__center-value num">{centerValue}</span>
      </div>
    </div>
  )
}
