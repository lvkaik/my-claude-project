import { useMemo } from 'react'
import { Sheet } from '../../components/Sheet'
import { Segmented } from '../../components/ui'
import {
  applyFilters,
  type DateRangeKey,
  type Filters,
} from '../../domain/filters'
import { useApp } from '../../store/app'
import { useFilters } from '../../store/filters'

const TYPE_OPTIONS = [
  { value: 'all' as const, label: '全部' },
  { value: 'expense' as const, label: '支出' },
  { value: 'income' as const, label: '收入' },
]

const RANGE_OPTIONS: { value: DateRangeKey; label: string }[] = [
  { value: 'all', label: '全部时间' },
  { value: 'this-month', label: '本月' },
  { value: 'last-month', label: '上月' },
  { value: 'last-3-months', label: '近 3 个月' },
  { value: 'custom', label: '自定义' },
]

/** 筛选面板（PRD §6.2.3）：类型、分类、支付方式、日期范围、关键词，条件可组合 */
export function FilterSheet({
  open,
  onClose,
  today,
}: {
  open: boolean
  onClose: () => void
  today: string
}) {
  const filters = useFilters((s) => s.filters)
  const setFilters = useFilters((s) => s.setFilters)
  const reset = useFilters((s) => s.reset)
  const categories = useApp((s) => s.categories)
  const paymentMethods = useApp((s) => s.paymentMethods)
  const transactions = useApp((s) => s.transactions)

  const sortedCategories = useMemo(
    () =>
      [...categories].sort(
        (a, b) =>
          (a.type === b.type ? 0 : a.type === 'expense' ? -1 : 1) ||
          a.order - b.order ||
          a.name.localeCompare(b.name, 'zh-Hans-CN'),
      ),
    [categories],
  )
  const sortedMethods = useMemo(
    () => [...paymentMethods].sort((a, b) => a.order - b.order),
    [paymentMethods],
  )

  const count = useMemo(
    () => applyFilters(transactions, filters, today).length,
    [transactions, filters, today],
  )

  const toggle = (key: 'categoryIds' | 'methodIds', id: string) => {
    const list = filters[key]
    setFilters({
      [key]: list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    } as Partial<Filters>)
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="筛选"
      footer={
        <div className="row" style={{ gap: 10 }}>
          <button type="button" className="btn btn--ghost grow" onClick={reset}>
            清除筛选
          </button>
          <button type="button" className="btn btn--primary grow" onClick={onClose}>
            查看 {count} 笔
          </button>
        </div>
      }
    >
      <div className="filter-group">
        <span className="filter-group__label">备注关键词</span>
        <input
          className="input"
          type="search"
          value={filters.keyword}
          placeholder="搜索备注，不区分大小写"
          onChange={(event) => setFilters({ keyword: event.target.value })}
        />
      </div>

      <div className="filter-group">
        <span className="filter-group__label">类型</span>
        <Segmented
          value={filters.type}
          options={TYPE_OPTIONS}
          onChange={(value) => setFilters({ type: value })}
          label="收支类型"
        />
      </div>

      <div className="filter-group">
        <span className="filter-group__label">时间范围</span>
        <div className="chip-row">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip"
              aria-pressed={filters.range === option.value}
              onClick={() => setFilters({ range: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        {filters.range === 'custom' && (
          <div className="filter-dates">
            <input
              className="input"
              type="date"
              value={filters.customStart}
              max={today}
              aria-label="开始日期"
              onChange={(event) => setFilters({ customStart: event.target.value })}
            />
            <input
              className="input"
              type="date"
              value={filters.customEnd}
              max={today}
              aria-label="结束日期"
              onChange={(event) => setFilters({ customEnd: event.target.value })}
            />
          </div>
        )}
      </div>

      <div className="filter-group">
        <span className="filter-group__label">
          分类
          {filters.categoryIds.length > 0 && (
            <span className="filter-count"> · 已选 {filters.categoryIds.length}</span>
          )}
        </span>
        <div className="chip-row">
          {sortedCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="chip"
              aria-pressed={filters.categoryIds.includes(category.id)}
              onClick={() => toggle('categoryIds', category.id)}
            >
              <span aria-hidden="true">{category.icon}</span>
              {category.name}
              {category.archived && <span className="muted">（已停用）</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <span className="filter-group__label">
          支付方式
          {filters.methodIds.length > 0 && (
            <span className="filter-count"> · 已选 {filters.methodIds.length}</span>
          )}
        </span>
        <div className="chip-row">
          {sortedMethods.map((method) => (
            <button
              key={method.id}
              type="button"
              className="chip"
              aria-pressed={filters.methodIds.includes(method.id)}
              onClick={() => toggle('methodIds', method.id)}
            >
              <span aria-hidden="true">{method.icon}</span>
              {method.name}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  )
}
