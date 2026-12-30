import { useEffect, useMemo, useRef, useState } from 'react'
import { CloseIcon, FilterIcon, PlusIcon, SearchIcon } from '../../components/Icons'
import { EmptyState, MonthSwitcher } from '../../components/ui'
import { addMonths, monthEnd, monthStart, periodOf, todayStr } from '../../domain/date'
import { applyFilters, countActiveFilters, filterTotals, isFilterActive } from '../../domain/filters'
import { formatMoney } from '../../domain/money'
import { groupByDate } from '../../domain/reports'
import { useToday } from '../../lib/useToday'
import { useApp } from '../../store/app'
import { useFilters } from '../../store/filters'
import { useUi } from '../../store/ui'
import { FilterSheet } from './FilterSheet'
import { BackupReminder, BudgetCard, MonthOverview } from './OverviewCards'
import { TransactionList } from './TransactionList'
import '../../styles/home.css'

const GROUP_CHUNK = 30

export function HomePage() {
  const today = useToday()
  const transactions = useApp((s) => s.transactions)
  const categories = useApp((s) => s.categories)
  const paymentMethods = useApp((s) => s.paymentMethods)
  const symbol = useApp((s) => s.settings.currencySymbol)
  const deleteTransaction = useApp((s) => s.deleteTransaction)

  const filters = useFilters((s) => s.filters)
  const searchOpen = useFilters((s) => s.searchOpen)
  const setSearchOpen = useFilters((s) => s.setSearchOpen)
  const setFilters = useFilters((s) => s.setFilters)
  const resetFilters = useFilters((s) => s.reset)

  const openRecord = useUi((s) => s.openRecord)
  const highlightedId = useUi((s) => s.highlightedId)
  const focusPeriod = useUi((s) => s.focusPeriod)
  const setFocusPeriod = useUi((s) => s.setFocusPeriod)

  const [period, setPeriod] = useState(() => periodOf(todayStr()))
  const [loadedPeriods, setLoadedPeriods] = useState<string[]>(() => [periodOf(todayStr())])
  const [visibleGroups, setVisibleGroups] = useState(GROUP_CHUNK)
  const [filterOpen, setFilterOpen] = useState(false)

  // 保存 / 编辑后跳到对应月份（PRD FR-02.22）
  useEffect(() => {
    if (!focusPeriod) return
    setPeriod(focusPeriod)
    setFocusPeriod(null)
  }, [focusPeriod, setFocusPeriod])

  useEffect(() => {
    setLoadedPeriods([period])
    setVisibleGroups(GROUP_CHUNK)
  }, [period])

  const filtering = isFilterActive(filters)
  const activeCount = countActiveFilters(filters)

  const filtered = useMemo(
    () => (filtering ? applyFilters(transactions, filters, today) : null),
    [filtering, transactions, filters, today],
  )

  // 未筛选时按月加载：默认当月，滑到底部加载更早的月份（PRD FR-02.5）
  const listTxs = useMemo(() => {
    if (filtered) return filtered
    const newest = loadedPeriods[0]!
    const oldest = loadedPeriods[loadedPeriods.length - 1]!
    const start = monthStart(oldest)
    const end = monthEnd(newest)
    return transactions.filter((t) => t.date >= start && t.date <= end)
  }, [filtered, transactions, loadedPeriods])

  const groups = useMemo(() => groupByDate(listTxs), [listTxs])
  const shownGroups = groups.slice(0, visibleGroups)
  const totals = useMemo(() => (filtered ? filterTotals(filtered) : null), [filtered])

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const methodById = useMemo(() => new Map(paymentMethods.map((p) => [p.id, p])), [paymentMethods])

  const earliestPeriod = useMemo(
    () =>
      transactions.reduce(
        (min, t) => (min === '' || t.date < min ? t.date.slice(0, 7) : min),
        '',
      ),
    [transactions],
  )
  const lastLoaded = loadedPeriods[loadedPeriods.length - 1]!
  const canLoadEarlier = !filtering && earliestPeriod !== '' && lastLoaded > earliestPeriod
  const hasMore = shownGroups.length < groups.length || canLoadEarlier

  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        setVisibleGroups((count) => {
          const next = count + GROUP_CHUNK
          if (next >= groups.length && canLoadEarlier) {
            setLoadedPeriods((prev) => [...prev, addMonths(prev[prev.length - 1]!, -1)])
          }
          return next
        })
      },
      { rootMargin: '320px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasMore, groups.length, canLoadEarlier])

  const isEmptyLibrary = transactions.length === 0

  return (
    <>
      <div className="page-header">
        <div className="page-header__inner">
          <h1 className="sr-only">明细</h1>
          <MonthSwitcher period={period} onChange={setPeriod} maxPeriod={periodOf(today)} />
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="搜索账单"
              aria-pressed={searchOpen}
              onClick={() => setSearchOpen(!searchOpen)}
            >
              {searchOpen ? <CloseIcon /> : <SearchIcon />}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={activeCount > 0 ? `筛选，已启用 ${activeCount} 项` : '筛选'}
              onClick={() => setFilterOpen(true)}
            >
              <FilterIcon />
              {activeCount > 0 && <span className="icon-badge">{activeCount}</span>}
            </button>
          </div>
        </div>
      </div>

      <div className="page">
        {searchOpen && (
          <label className="search-bar">
            <SearchIcon />
            <input
              type="search"
              value={filters.keyword}
              placeholder="搜索备注"
              autoFocus
              onChange={(event) => setFilters({ keyword: event.target.value })}
            />
            {filters.keyword && (
              <button
                type="button"
                className="icon-btn icon-btn--plain"
                aria-label="清空关键词"
                onClick={() => setFilters({ keyword: '' })}
              >
                <CloseIcon />
              </button>
            )}
          </label>
        )}

        <div className="stack">
          <BackupReminder />

          <div className="home-cards stack">
            <MonthOverview period={period} today={today} />
            <BudgetCard period={period} today={today} />
          </div>

          {totals && (
            <div className="filter-summary">
              <span>
                共 <b>{totals.count}</b> 笔 · 支出合计 <b>{formatMoney(totals.expense, symbol)}</b>
                {totals.income > 0 && (
                  <>
                    {' '}
                    · 收入合计 <b>{formatMoney(totals.income, symbol)}</b>
                  </>
                )}
              </span>
              <button type="button" className="btn btn--text btn--sm" onClick={resetFilters}>
                清除筛选
              </button>
            </div>
          )}

          {groups.length === 0 ? (
            filtering ? (
              <EmptyState
                title="没有符合条件的账单"
                text="换个关键词，或者放宽筛选条件试试。"
                action={
                  <button type="button" className="btn btn--ghost" onClick={resetFilters}>
                    清除筛选
                  </button>
                }
              />
            ) : isEmptyLibrary ? (
              <EmptyState
                art={<ReceiptArt />}
                title="账本还是空的"
                text="记下第一笔，看看钱都去哪了。"
                action={
                  <button
                    type="button"
                    className="btn btn--primary btn--lg"
                    onClick={() => openRecord({ entry: 'empty' })}
                  >
                    <PlusIcon />
                    记第一笔
                  </button>
                }
              />
            ) : (
              <EmptyState title="这个月还没有账单" text="换个月份看看，或者记一笔。" />
            )
          ) : (
            <TransactionList
              groups={shownGroups}
              today={today}
              symbol={symbol}
              highlightedId={highlightedId}
              categoryById={categoryById}
              methodById={methodById}
              onOpen={(id) => openRecord({ id, entry: 'list' })}
              onDelete={(id) => deleteTransaction(id)}
            />
          )}

          {hasMore && (
            <div className="tx-list__more" ref={sentinelRef}>
              加载更早的账单…
            </div>
          )}
        </div>
      </div>

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} today={today} />
    </>
  )
}

/** 空状态插画：一张小票 */
function ReceiptArt() {
  return (
    <svg
      className="empty-art"
      viewBox="0 0 96 96"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M27 13h42v66l-5.25-4-5.25 4-5.25-4-5.25 4-5.25-4-5.25 4-5.25-4-5.25 4z" />
      <path d="M36 28h24M36 38h24M36 48h13" />
      <path d="M36 60h10" stroke="var(--accent)" />
      <circle cx="62" cy="61" r="8.5" fill="var(--surface)" stroke="var(--accent)" />
      <path d="M62 57v8M58 61h8" stroke="var(--accent)" />
    </svg>
  )
}
