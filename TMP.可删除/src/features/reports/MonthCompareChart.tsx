import { useState } from 'react'
import { niceCeil } from './BarChart'

export interface MonthComparePoint {
  period: string
  label: string
  expense: number
  income: number
  balance: number
}

interface Props {
  months: readonly MonthComparePoint[]
  expenseColor: string
  incomeColor: string
  formatValue: (value: number) => string
  formatAxis: (value: number) => string
}

/**
 * 近 3 个月收支对比（PRD FR-05.21）。
 *
 * 两个序列共用同一条 Y 轴（都是金额，量纲一致）；图例常驻，tooltip 一次列出该月的全部序列；
 * 图下方附一张数据表——它是这个图的「表格视图」，也是屏幕阅读器的等价物。
 */
export function MonthCompareChart({
  months,
  expenseColor,
  incomeColor,
  formatValue,
  formatAxis,
}: Props) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const max = months.reduce((m, item) => Math.max(m, item.expense, item.income), 0)
  const top = niceCeil(max)
  const active = activeIndex === null ? null : (months[activeIndex] ?? null)

  return (
    <div className="compare">
      <div className="chart-legend">
        <span className="chart-legend__item">
          <span className="chart-legend__swatch" style={{ background: expenseColor }} />
          支出
        </span>
        <span className="chart-legend__item">
          <span className="chart-legend__swatch" style={{ background: incomeColor }} />
          收入
        </span>
      </div>

      <div className="compare__plot">
        {[top, top / 2, 0].map((tick) => (
          <div
            key={tick}
            className={`bars__gridline ${tick === 0 ? 'bars__gridline--base' : ''}`}
            style={{ bottom: `${(tick / top) * 100}%` }}
          >
            <span className="bars__tick num">{formatAxis(tick)}</span>
          </div>
        ))}

        <div className="compare__groups">
          {months.map((month, index) => (
            <button
              key={month.period}
              type="button"
              className={`compare__group ${activeIndex === index ? 'is-active' : ''}`}
              aria-label={`${month.label} 支出 ${formatValue(month.expense)}，收入 ${formatValue(month.income)}`}
              onPointerEnter={() => setActiveIndex(index)}
              onPointerLeave={() => setActiveIndex((c) => (c === index ? null : c))}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex((c) => (c === index ? null : c))}
            >
              <span className="compare__bars">
                <span
                  className="compare__bar"
                  style={{
                    height: `${month.expense > 0 ? Math.max(2, (month.expense / top) * 100) : 0}%`,
                    background: expenseColor,
                  }}
                />
                <span
                  className="compare__bar"
                  style={{
                    height: `${month.income > 0 ? Math.max(2, (month.income / top) * 100) : 0}%`,
                    background: incomeColor,
                  }}
                />
              </span>
              <span className="compare__label num">{month.label}</span>
            </button>
          ))}
        </div>

        {active && activeIndex !== null && (
          <div
            className="chart-tip chart-tip--multi"
            style={{ left: `${((activeIndex + 0.5) / months.length) * 100}%`, bottom: '100%' }}
            role="status"
          >
            <span className="chart-tip__title">{active.label}</span>
            <span className="chart-tip__row">
              <span className="chart-tip__key" style={{ background: expenseColor }} />
              <span className="chart-tip__value num">{formatValue(active.expense)}</span>
              <span className="chart-tip__label">支出</span>
            </span>
            <span className="chart-tip__row">
              <span className="chart-tip__key" style={{ background: incomeColor }} />
              <span className="chart-tip__value num">{formatValue(active.income)}</span>
              <span className="chart-tip__label">收入</span>
            </span>
          </div>
        )}
      </div>

      <table className="compare__table">
        <thead>
          <tr>
            <th scope="col">月份</th>
            <th scope="col">支出</th>
            <th scope="col">收入</th>
            <th scope="col">结余</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.period}>
              <th scope="row">{month.label}</th>
              <td className="num">{formatValue(month.expense)}</td>
              <td className="num">{formatValue(month.income)}</td>
              <td className="num">{formatValue(month.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
