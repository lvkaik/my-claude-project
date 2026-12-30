import { useEffect, useMemo, useState } from 'react'
import { ChevronLeftIcon } from '../../components/Icons'
import { CategoryBadge, EmptyState, MonthSwitcher } from '../../components/ui'
import { isValidPeriod, monthEnd, monthStart, periodOf, todayStr } from '../../domain/date'
import { formatCompact, formatMoney, formatMoneyTrim } from '../../domain/money'
import { SERIES_COLORS } from '../../domain/palette'
import { dailySeries, groupByDate } from '../../domain/reports'
import { useQuery } from '../../lib/router'
import { useTheme } from '../../lib/theme'
import { useToday } from '../../lib/useToday'
import { useApp } from '../../store/app'
import { useUi } from '../../store/ui'
import { TransactionList } from '../home/TransactionList'
import { BarChart } from './BarChart'
import '../../styles/reports.css'

/**
 * 分类占比下钻（PRD FR-05.9）：某个分类当月的明细与每日趋势。
 */
export function CategoryReportPage({ categoryId }: { categoryId: string }) {
  const today = useToday()
  const isDark = useTheme((s) => s.isDark)
  const query = useQuery()
  const transactions = useApp((s) => s.transactions)
  const categories = useApp((s) => s.categories)
  const paymentMethods = useApp((s) => s.paymentMethods)
  const symbol = useApp((s) => s.settings.currencySymbol)
  const deleteTransaction = useApp((s) => s.deleteTransaction)
  const openRecord = useUi((s) => s.openRecord)

  const queryPeriod = useMemo(() => {
    const value = new URLSearchParams(query).get('period')
    return value && isValidPeriod(value) ? value : null
  }, [query])

  const [period, setPeriod] = useState(() => queryPeriod ?? periodOf(todayStr()))

  useEffect(() => {
    if (queryPeriod) setPeriod(queryPeriod)
  }, [queryPeriod])

  const category = categories.find((c) => c.id === categoryId) ?? null

  const { items, total, typeTotal } = useMemo(() => {
    const start = monthStart(period)
    const end = monthEnd(period)
    const list = transactions.filter(
      (t) => t.categoryId === categoryId && t.date >= start && t.date <= end,
    )
    let sum = 0
    let all = 0
    for (const t of list) sum += t.amount
    const type = list[0]?.type ?? category?.type ?? 'expense'
    for (const t of transactions) {
      if (t.type === type && t.date >= start && t.date <= end) all += t.amount
    }
    return { items: list, total: sum, typeTotal: all }
  }, [transactions, categoryId, period, category])

  const groups = useMemo(() => groupByDate(items), [items])
  const series = useMemo(
    () => dailySeries(items, period, items[0]?.type ?? category?.type ?? 'expense'),
    [items, period, category],
  )

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const methodById = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p])), [paymentMethods])

  const daysWithData = series.filter((point) => point.count > 0).length
  const trendColor = SERIES_COLORS[category?.type === 'income' ? 'income' : 'expense'][
    isDark ? 'dark' : 'light'
  ]

  return (
    <>
      <div className="page-header">
        <div className="page-header__inner">
          <div className="row" style={{ gap: 4 }}>
            <a href="#/reports" className="icon-btn icon-btn--plain" aria-label="返回报表">
              <ChevronLeftIcon />
            </a>
            <h1 className="page-title page-title--small">分类明细</h1>
          </div>
          <MonthSwitcher period={period} onChange={setPeriod} />
        </div>
      </div>

      <div className="page stack">
        {!category ? (
          <EmptyState
            title="找不到这个分类"
            text="它可能已经被删除，或者链接不完整。"
            action={
              <a className="btn btn--ghost" href="#/reports">
                回到报表
              </a>
            }
          />
        ) : (
          <>
            <section className="card drill-head">
              <CategoryBadge
                icon={category.icon}
                color={category.color}
                size="lg"
                archived={category.archived}
              />
              <div className="drill-head__main">
                <p className="drill-head__name">
                  {category.name}
                  {category.archived ? '（已停用）' : ''}
                </p>
                <p className="drill-head__meta">
                  {items.length} 笔
                  {typeTotal > 0
                    ? ` · 占本月${category.type === 'income' ? '收入' : '支出'} ${((total / typeTotal) * 100).toFixed(1)}%`
                    : ''}
                </p>
              </div>
              <p className="drill-head__amount">{formatMoneyTrim(total, symbol)}</p>
            </section>

            <section className="card report-card" aria-label="该分类每日趋势">
              <div className="report-card__head">
                <h2 className="report-card__title">每日趋势</h2>
              </div>
              {daysWithData < 3 ? (
                <p className="report-card__empty">这个分类当月的数据还不到 3 天，趋势图先不展示。</p>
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
                />
              )}
            </section>

            {groups.length === 0 ? (
              <EmptyState title="这个月没有账单" text="换个月份看看。" />
            ) : (
              <TransactionList
                groups={groups}
                today={today}
                symbol={symbol}
                highlightedId={null}
                categoryById={categoryById}
                methodById={methodById}
                onOpen={(id) => openRecord({ id, entry: 'category-report' })}
                onDelete={(id) => deleteTransaction(id)}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}
