import { useState } from 'react'

export interface BarPoint {
  key: string
  label: string
  value: number
  caption?: string
}

interface Props {
  points: readonly BarPoint[]
  /** 单一序列的颜色（一个序列不配色板，图例由标题承担） */
  color: string
  formatValue: (value: number) => string
  formatAxis: (value: number) => string
  average?: number | null
  averageLabel?: string
  /** 需要显示横轴标签的下标 */
  tickIndexes?: readonly number[]
  onSelect?: (key: string) => void
  height?: number
}

/** 把最大值向上取整到「干净」的刻度：1 / 2 / 2.5 / 5 / 10 × 10^n */
export function niceCeil(value: number): number {
  if (value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  for (const step of [1, 2, 2.5, 5, 10]) {
    const candidate = step * magnitude
    if (candidate >= value) return candidate
  }
  return 10 * magnitude
}

/**
 * 柱状图（每日趋势，PRD FR-05.13）。
 *
 * 标记规范：柱宽不超过 24px、数据端 4px 圆角、基线端平直；网格线是发丝实线；
 * 悬停 / 聚焦时柱子上浮并给出 tooltip（数值在前、标签在后），键盘与鼠标信息一致。
 */
export function BarChart({
  points,
  color,
  formatValue,
  formatAxis,
  average = null,
  averageLabel,
  tickIndexes,
  onSelect,
  height = 148,
}: Props) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const max = points.reduce((m, p) => Math.max(m, p.value), 0)
  const top = niceCeil(max)
  const ticks = [top, top / 2, 0]
  const active = activeIndex === null ? null : (points[activeIndex] ?? null)
  const ticksToShow = tickIndexes ?? defaultTicks(points.length)

  return (
    <div className="bars" style={{ '--bar-color': color } as React.CSSProperties}>
      {average !== null && average > 0 && (
        <p className="bars__caption">
          <span className="bars__caption-key" />
          {averageLabel ?? '日均'}
        </p>
      )}
      <div className="bars__plot" style={{ height }}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className={`bars__gridline ${tick === 0 ? 'bars__gridline--base' : ''}`}
            style={{ bottom: `${(tick / top) * 100}%` }}
          >
            <span className="bars__tick num">{formatAxis(tick)}</span>
          </div>
        ))}

        {average !== null && average > 0 && average < top && (
          <div className="bars__average" style={{ bottom: `${(average / top) * 100}%` }} />
        )}

        <div className="bars__row">
          {points.map((point, index) => (
            <button
              key={point.key}
              type="button"
              className={`bars__slot ${activeIndex === index ? 'is-active' : ''}`}
              aria-label={`${point.label} ${formatValue(point.value)}${point.caption ? `，${point.caption}` : ''}`}
              onPointerEnter={() => setActiveIndex(index)}
              onPointerLeave={() => setActiveIndex((current) => (current === index ? null : current))}
              onPointerDown={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex((current) => (current === index ? null : current))}
              onClick={() => onSelect?.(point.key)}
            >
              <span
                className="bars__bar"
                style={{ height: `${point.value > 0 ? Math.max(2, (point.value / top) * 100) : 0}%` }}
              />
            </button>
          ))}
        </div>

        {active && activeIndex !== null && (
          <div
            className="chart-tip"
            style={{
              left: `${Math.min(88, Math.max(12, ((activeIndex + 0.5) / points.length) * 100))}%`,
              bottom: `calc(${Math.min(92, (active.value / top) * 100)}% + 14px)`,
            }}
            role="status"
          >
            <span className="chart-tip__value num">{formatValue(active.value)}</span>
            <span className="chart-tip__label">
              <span className="chart-tip__key" />
              {active.label}
              {active.caption ? ` · ${active.caption}` : ''}
            </span>
          </div>
        )}
      </div>

      <div className="bars__axis" aria-hidden="true">
        {points.map((point, index) => (
          <span key={point.key} className="bars__axis-label num">
            {ticksToShow.includes(index) ? point.label : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

function defaultTicks(length: number): number[] {
  if (length <= 8) return Array.from({ length }, (_, i) => i)
  // 留出最后一天的间距，避免末尾两个标签叠在一起
  const step = Math.ceil((length - 1) / 4)
  const result: number[] = [0]
  for (let i = step; i < length; i += step) result.push(i)
  const last = length - 1
  if (result[result.length - 1] !== last) {
    if (last - result[result.length - 1]! < 2) result.pop()
    result.push(last)
  }
  return result
}
