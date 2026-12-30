import { useMemo, useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon } from '../../components/Icons'
import { Sheet } from '../../components/Sheet'
import { CategoryBadge, CategoryDot, EmptyState, MonthSwitcher, Segmented } from '../../components/ui'
import { dayLabel, formatMonthDay, periodOf, todayStr } from '../../domain/date'
import { formatCompact, formatMoney, formatMoneyTrim } from '../../domain/money'
import { resolveCategoryColor, SERIES_COLORS } from '../../domain/palette'
import {
  categoryBreakdown,
  dailySeries,
  lastMonthsSummary,
  MERGED_CATEGORY_ID,
  monthSummary,
  topExpenses,
} from '../../domain/reports'
import { navigate } from '../../lib/router'
import { useTheme } from '../../lib/theme'
import { useToday } from '../../lib/useToday'
import { useApp } from '../../store/app'
import { useUi } from '../../store/ui'
import type { TxType } from '../../types'
import { BarChart } from './BarChart'
import { DonutChart } from './DonutChart'
import { MonthCompareChart } from './MonthCompareChart'
import '../../styles/reports.css'

const TYPE_OPTIONS = [
  { value: 'expense' as const, label: '支出' },
  { value: 'income' as const, label: '收入' },
]

/** 指标卡金额：太长时自动缩写，避免在 375px 上被截断 */
function tileValue(cents: number, symbol: string): string {
  const text = formatMoneyTrim(cents, symbol)
  if (text.length <= 9) return text
  return `${cents < 0 ? '-' : ''}${symbol}${formatCompact(Math.abs(cents))}`
}

function Delta({ value }: { value: number | null }) {
  if (value === null) {
    return <p className="kpi__delta kpi__delta--none">环比 —</p>
  }
  const percent = value * 100
  const text = `${Math.abs(percent) >= 10 ? Math.round(Math.abs(percent)) : Math.abs(percent).toFixed(1)}%`
  return (
    <p className="kpi__delta">
      {value > 0 ? <ArrowUpIcon /> : value < 0 ? <ArrowDownIcon /> : null}
      环比 {value > 0 ? '+' : value < 0 ? '-' : ''}
      {text}
    </p>
  )
}

/**
 * 报表（PRD §6.5）：月度概览 + 环比、分类占比、每日趋势、TOP 支出、近 3 个月对比。
 * 所有数值都是账单数组的纯函数结果，账单增删改后立即重算。
 */
export function ReportsPage() {
  const today = useToday()
  const isDark = useTheme((s) => s.isDark)
  const transactions = useApp((s) => s.transactions)
  const categories = useApp((s) => s.categories)
  const symbol = useApp((s) => s.settings.currencySymbol)
  const openRecord = useUi((s) => s.openRecord)

  const [period, setPeriod] = useState(() => periodOf(todayStr()))
  const [shareType, setShareType] = useState<TxType>('expense')
  const [trendType, setTrendType] = useState<TxType>('expense')
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [dayDetail, setDayDetail] = useState<string | null>(null)

  const summary = useMemo(
    () => monthSummary(transactions, period, today),
    [transactions, period, today],
  )
  const breakdown = useMemo(
    () => categoryBreakdown(transactions, categories, period, shareType, { mergeSmall: true }),
    [transactions, categories, period, shareType],
  )
  const series = useMemo(
    () => dailySeries(transactions, period, trendType),
    [transactions, period, trendType],
  )
  const top = useMemo(() => topExpenses(transactions, period, 5), [transactions, period])
  const months = useMemo(() => lastMonthsSummary(transactions, period, 3), [transactions, period])

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])

  const dayTxs = useMemo(
    () =>
      dayDetail
        ? transactions
            .filter((t) => t.date === dayDetail)
            .sort((a, b) => b.createdAt - a.createdAt)
        : [],
    [transactions, dayDetail],
  )

  const daysWithData = series.filter((point) => point.count > 0).length
  const trendTotal = series.reduce((sum, point) => sum + point.amount, 0)
  const trendAverage = summary.elapsedDays > 0 ? Math.round(trendTotal / summary.elapsedDays) : 0
  const trendColor = SERIES_COLORS[trendType][isDark ? 'dark' : 'light']

  if (summary.txCount === 0) {
    return (
      <>
        <div className="page-header">
          <div className="page-header__inner">
            <h1 className="sr-only">报表</h1>
            <MonthSwitcher period={period} onChange={setPeriod} />
          </div>
        </div>
        <div className="page">
          <EmptyState
            title="这个月还没有账单"
            text="记几笔之后，这里会出现分类占比、每日趋势和 TOP 支出。"
            action={
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => openRecord({ entry: 'reports-empty' })}
              >
                记一笔
              </button>
            }
          />
        </div>
      </>
    )
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header__inner">
          <h1 className="sr-only">报表</h1>
          <MonthSwitcher period={period} onChange={setPeriod} />
          <span className="muted" style={{ fontSize: 13 }}>
            报表
          </span>
        </div>
      </div>

      <div className="page stack">
        <div className="kpi-row">
          <section className="card kpi" aria-label="本月支出">
            <p className="kpi__label">支出</p>
            <p className="kpi__value">{tileValue(summary.expense, symbol)}</p>
            <Delta value={summary.expenseMom} />
          </section>
          <section className="card kpi" aria-label="本月收入">
            <p className="kpi__label">收入</p>
            <p className="kpi__value income">{tileValue(summary.income, symbol)}</p>
            <Delta value={summary.incomeMom} />
          </section>
          <section className="card kpi" aria-label="本月结余">
            <p className="kpi__label">结余</p>
            <p className="kpi__value">{tileValue(summary.balance, symbol)}</p>
            <p className="kpi__delta kpi__delta--none">收入 − 支出</p>
          </section>
        </div>

        <p className="report-note">
          支出 {summary.expenseCount} 笔 · 已过 {summary.elapsedDays} 天 · 日均支出{' '}
          {formatMoneyTrim(summary.dailyAvgExpense, symbol)}
          {summary.expenseMom !== null && ' · 环比按上月同期计算'}
        </p>

        {/* 分类占比 */}
        <section className="card report-card" aria-label="分类占比">
          <div className="report-card__head">
            <h2 className="report-card__title">分类占比</h2>
            <Segmented value={shareType} options={TYPE_OPTIONS} onChange={setShareType} label="占比类型" />
          </div>

          {breakdown.stats.length === 0 ? (
            <p className="report-card__empty">
              这个月没有{shareType === 'expense' ? '支出' : '收入'}记录。
            </p>
          ) : (
            <div className="share">
              <DonutChart
                data={breakdown.stats.map((stat) => ({
                  key: stat.categoryId,
                  label: stat.name,
                  value: stat.amount,
                  color: resolveCategoryColor(stat.color, isDark),
                }))}
                total={breakdown.total}
                centerLabel={shareType === 'expense' ? '支出合计' : '收入合计'}
                centerValue={formatMoneyTrim(breakdown.total, symbol)}
                formatValue={(value) => formatMoney(value, symbol)}
                activeKey={activeCategory}
                onActive={setActiveCategory}
                onSelect={(key) => {
                  if (key !== MERGED_CATEGORY_ID) navigate(`/reports/category/${key}?period=${period}`)
                }}
              />
              <ul className="share__list">
                {breakdown.stats.map((stat) => (
                  <li key={stat.categoryId}>
                    <button
                      type="button"
                      className={`share__row ${activeCategory === stat.categoryId ? 'is-active' : ''}`}
                      onPointerEnter={() => setActiveCategory(stat.categoryId)}
                      onPointerLeave={() =>
                        setActiveCategory((current) => (current === stat.categoryId ? null : current))
                      }
                      onFocus={() => setActiveCategory(stat.categoryId)}
                      onBlur={() =>
                        setActiveCategory((current) => (current === stat.categoryId ? null : current))
                      }
                      onClick={() => {
                        if (stat.categoryId !== MERGED_CATEGORY_ID) {
                          navigate(`/reports/category/${stat.categoryId}?period=${period}`)
                        }
                      }}
                    >
                      <span className="share__head">
                        <CategoryDot color={stat.color} />
                        <span className="share__name">
                          {stat.icon} {stat.name}
                          {stat.archived ? '（已停用）' : ''}
                        </span>
                        {stat.mergedCount > 1 && (
                          <span className="tag">合并 {stat.mergedCount} 项</span>
                        )}
                        <span className="share__ratio">
                          {(stat.ratio * 100).toFixed(1)}%
                        </span>
                      </span>
                      <span className="share__amount">
                        {formatMoneyTrim(stat.amount, symbol)}
                      </span>
                      <span className="share__track">
                        <span
                          className="share__fill"
                          style={{
                            width: `${Math.max(1, stat.ratio * 100)}%`,
                            background: resolveCategoryColor(stat.color, isDark),
                          }}
                        />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* 每日趋势 */}
        <section className="card report-card" aria-label="每日趋势">
          <div className="report-card__head">
            <h2 className="report-card__title">每日趋势</h2>
            <Segmented value={trendType} options={TYPE_OPTIONS} onChange={setTrendType} label="趋势类型" />
          </div>

          {daysWithData < 3 ? (
            <p className="report-card__empty">
              这个月的记账数据还不到 3 天，趋势图先不展示——数据太少看不出规律。
            </p>
          ) : (
            <BarChart
              points={series.map((point) => ({
                key: point.date,
                label: `${point.day}日`,
                value: point.amount,
                caption: point.count > 0 ? `${point.count} 笔` : '无记账',
              }))}
              color={trendColor}
              formatValue={(value) => formatMoney(value, symbol)}
              formatAxis={(value) => formatCompact(value)}
              average={trendAverage}
              averageLabel={`日均 ${formatMoneyTrim(trendAverage, symbol)}`}
              onSelect={(date) => setDayDetail(date)}
            />
          )}
        </section>

        {/* TOP 支出 */}
        {top.length > 0 && (
          <section className="card report-card" aria-label="TOP 支出">
            <div className="report-card__head">
              <h2 className="report-card__title">TOP 支出</h2>
              <span className="muted" style={{ fontSize: 12 }}>
                金额最大的 {top.length} 笔
              </span>
            </div>
            <ol className="top-list">
              {top.map((tx, index) => {
                const category = categoryById.get(tx.categoryId)
                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      className="top-row"
                      onClick={() => openRecord({ id: tx.id, entry: 'reports-top' })}
                    >
                      <span className="top-row__rank">{index + 1}</span>
                      <CategoryBadge
                        icon={category?.icon ?? '❓'}
                        color={category?.color ?? '#898781'}
                        size="sm"
                      />
                      <span className="top-row__main">
                        <span className="top-row__title">{tx.note || category?.name || '未分类'}</span>
                        <span className="top-row__sub">
                          {formatMonthDay(tx.date)} · {category?.name ?? '未分类'}
                        </span>
                      </span>
                      <span className="top-row__amount">
                        {formatMoneyTrim(tx.amount, symbol)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        {/* 近 3 个月 */}
        <section className="card report-card" aria-label="近 3 个月对比">
          <div className="report-card__head">
            <h2 className="report-card__title">近 3 个月</h2>
          </div>
          <MonthCompareChart
            months={months.map((month) => ({
              ...month,
              label: `${Number.parseInt(month.period.slice(5, 7), 10)}月`,
            }))}
            expenseColor={SERIES_COLORS.expense[isDark ? 'dark' : 'light']}
            incomeColor={SERIES_COLORS.income[isDark ? 'dark' : 'light']}
            formatValue={(value) => formatMoneyTrim(value, symbol)}
            formatAxis={(value) => formatCompact(value)}
          />
        </section>
      </div>

      <Sheet
        open={dayDetail !== null}
        onClose={() => setDayDetail(null)}
        title={dayDetail ? dayLabel(dayDetail, today) : ''}
      >
        {dayTxs.length === 0 ? (
          <p className="muted">这一天没有账单。</p>
        ) : (
          <ul className="card list">
            {dayTxs.map((tx) => {
              const category = categoryById.get(tx.categoryId)
              return (
                <li key={tx.id}>
                  <button
                    type="button"
                    className="list-row"
                    style={{ width: '100%' }}
                    onClick={() => {
                      setDayDetail(null)
                      openRecord({ id: tx.id, entry: 'reports-day' })
                    }}
                  >
                    <CategoryBadge
                      icon={category?.icon ?? '❓'}
                      color={category?.color ?? '#898781'}
                    />
                    <span className="list-row__main">
                      <span className="list-row__title">{tx.note || category?.name || '未分类'}</span>
                      <span className="list-row__sub">{category?.name ?? '未分类'}</span>
                    </span>
                    <span className={`list-row__value num ${tx.type === 'income' ? 'income' : ''}`}>
                      {tx.type === 'expense' ? '-' : '+'}
                      {formatMoney(tx.amount, symbol)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Sheet>
    </>
  )
}
