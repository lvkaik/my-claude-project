import { useMemo, useState } from 'react'
import { AlertIcon, CheckIcon } from '../../components/Icons'
import { Sheet } from '../../components/Sheet'
import { CategoryBadge, MonthSwitcher, Progress } from '../../components/ui'
import {
  budgetStatusLabel,
  calcBudgetView,
  resolveBudget,
  type BudgetView,
} from '../../domain/budget'
import { formatPeriodLabel, monthEnd, monthStart, periodOf, todayStr } from '../../domain/date'
import { formatCents, formatMoney, parseYuanToCents } from '../../domain/money'
import { useToday } from '../../lib/useToday'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import type { Category } from '../../types'
import '../../styles/budget.css'

const MIN_BUDGET_CENTS = 100

type EditorState = { kind: 'total' } | { kind: 'category'; categoryId: string | null }

/**
 * 预算页（PRD §6.4）：月度总预算 + 分类预算。
 * 「剩余日均可用」是这一页最有价值的数字——它直接回答「今天还能花多少」。
 */
export function BudgetPage() {
  // 跨月时页面不自动刷新，避免数据在用户眼前跳变（PRD §6.4.5）
  const today = useToday(true)
  const [period, setPeriod] = useState(() => periodOf(todayStr()))
  const [editor, setEditor] = useState<EditorState | null>(null)

  const transactions = useApp((s) => s.transactions)
  const budgets = useApp((s) => s.budgets)
  const categories = useApp((s) => s.categories)
  const symbol = useApp((s) => s.settings.currencySymbol)

  const spent = useMemo(() => {
    const start = monthStart(period)
    const end = monthEnd(period)
    const byCategory = new Map<string, number>()
    let total = 0
    for (const t of transactions) {
      if (t.type !== 'expense' || t.date < start || t.date > end) continue
      total += t.amount
      byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + t.amount)
    }
    return { total, byCategory }
  }, [transactions, period])

  const resolvedTotal = useMemo(() => resolveBudget(budgets, period, null), [budgets, period])
  const totalView = resolvedTotal
    ? calcBudgetView(resolvedTotal.budget.amount, spent.total, period, today, resolvedTotal.inheritedFrom)
    : null

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense').sort((a, b) => a.order - b.order),
    [categories],
  )

  const rows = useMemo(() => {
    const result: { category: Category; view: BudgetView }[] = []
    for (const category of expenseCategories) {
      // 分类被停用后，预算保留但不再展示（PRD §6.4.5）
      if (category.archived) continue
      const resolved = resolveBudget(budgets, period, category.id)
      if (!resolved) continue
      result.push({
        category,
        view: calcBudgetView(
          resolved.budget.amount,
          spent.byCategory.get(category.id) ?? 0,
          period,
          today,
          resolved.inheritedFrom,
        ),
      })
    }
    return result
  }, [expenseCategories, budgets, period, spent, today])

  const categorySum = rows.reduce((sum, row) => sum + row.view.amount, 0)
  const showSumHint = totalView !== null && categorySum > totalView.amount

  const budgetedIds = new Set(rows.map((row) => row.category.id))
  const availableForNew = expenseCategories.filter((c) => !c.archived && !budgetedIds.has(c.id))

  return (
    <>
      <div className="page-header">
        <div className="page-header__inner">
          <h1 className="sr-only">预算</h1>
          <MonthSwitcher period={period} onChange={setPeriod} />
          <span className="muted" style={{ fontSize: 13 }}>
            预算
          </span>
        </div>
      </div>

      <div className="page stack">
        {totalView ? (
          <section className="card budget-total" aria-label="月度总预算">
            <div className="budget-total__head">
              <div>
                <p className="budget-total__label">
                  {formatPeriodLabel(period)} 总预算
                  {totalView.inheritedFrom ? ' · 沿用上月' : ''}
                </p>
                <p className="budget-total__amount">
                  <small>{symbol}</small>
                  {formatCents(totalView.amount)}
                </p>
              </div>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => setEditor({ kind: 'total' })}
              >
                修改
              </button>
            </div>

            <div style={{ marginTop: 12 }}>
              <Progress ratio={totalView.ratio} status={totalView.status} label="总预算使用进度" />
            </div>

            <p
              className={`budget-total__status ${
                totalView.status === 'normal' ? '' : `budget-total__status--${totalView.status}`
              }`}
            >
              {totalView.status === 'normal' ? <CheckIcon /> : <AlertIcon />}
              {budgetStatusLabel(totalView.status)} · 已用 {Math.round(totalView.ratio * 1000) / 10}%
              {totalView.status === 'over' && ` · 超支 ${formatMoney(totalView.overAmount, symbol)}`}
            </p>

            <div className="budget-total__figures">
              <div className="budget-figure">
                <p className="budget-figure__label">已用</p>
                <p className="budget-figure__value">{formatMoney(totalView.used, symbol)}</p>
              </div>
              <div className="budget-figure">
                <p className="budget-figure__label">
                  {totalView.remaining >= 0 ? '剩余' : '超出'}
                </p>
                <p className="budget-figure__value">
                  {formatMoney(Math.abs(totalView.remaining), symbol)}
                </p>
              </div>
              <div
                className={`budget-figure ${
                  totalView.dailyAvailable !== null ? 'budget-figure--highlight' : ''
                }`}
              >
                <p className="budget-figure__label">日均可用</p>
                <p className="budget-figure__value">
                  {totalView.dailyAvailable !== null
                    ? formatMoney(totalView.dailyAvailable, symbol)
                    : '—'}
                </p>
              </div>
              <div className="budget-figure">
                <p className="budget-figure__label">剩余天数</p>
                <p className="budget-figure__value">
                  {totalView.remainingDays > 0 ? `${totalView.remainingDays} 天` : '已结束'}
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="card budget-empty" aria-label="月度总预算">
            <p className="budget-empty__title">还没有设置月度预算</p>
            <p className="budget-empty__text">
              给自己定个每月的花钱上限。设置后，首页会告诉你「预算还剩多少、每天还能花多少」。
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setEditor({ kind: 'total' })}
            >
              设置月度预算
            </button>
          </section>
        )}

        <div className="section-title">
          分类预算
          <button
            type="button"
            className="btn btn--text btn--sm"
            onClick={() => setEditor({ kind: 'category', categoryId: null })}
            disabled={availableForNew.length === 0}
          >
            + 新增
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="muted" style={{ fontSize: 14, padding: '4px 2px' }}>
            还没有分类预算。给常花的分类各定一个上限，超支时一眼就能看出来。
          </p>
        ) : (
          <ul className="card list">
            {rows.map(({ category, view }) => (
              <li key={category.id}>
                <button
                  type="button"
                  className="cat-budget"
                  onClick={() => setEditor({ kind: 'category', categoryId: category.id })}
                >
                  <CategoryBadge icon={category.icon} color={category.color} />
                  <span className="cat-budget__main">
                    <span className="cat-budget__head">
                      <span className="cat-budget__name">
                        {category.name}
                        {view.inheritedFrom ? ' · 沿用上月' : ''}
                      </span>
                      <span
                        className={`cat-budget__figures ${
                          view.status === 'over' ? 'cat-budget__figures--over' : ''
                        }`}
                      >
                        <b>{formatMoney(view.used, symbol)}</b> / {formatMoney(view.amount, symbol)}
                      </span>
                    </span>
                    <Progress
                      ratio={view.ratio}
                      status={view.status}
                      small
                      label={`${category.name}预算使用进度`}
                    />
                    <span className="cat-budget__meta">
                      <span>{Math.round(view.ratio * 1000) / 10}%</span>
                      {view.status !== 'normal' && (
                        <span className={`cat-budget__warn cat-budget__warn--${view.status}`}>
                          <AlertIcon />
                          {view.status === 'over'
                            ? `超支 ${formatMoney(view.overAmount, symbol)}`
                            : `还剩 ${formatMoney(view.remaining, symbol)}`}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {showSumHint && totalView && (
          <p className="muted" style={{ fontSize: 13, lineHeight: 1.6 }}>
            分类预算合计 {formatMoney(categorySum, symbol)}，已经超过总预算{' '}
            {formatMoney(totalView.amount, symbol)}。这不影响记账，只是提醒你：分类预算之和可以大于总预算。
          </p>
        )}
      </div>

      {editor && (
        <BudgetEditor
          key={editor.kind === 'total' ? `total-${period}` : `cat-${editor.categoryId ?? 'new'}-${period}`}
          period={period}
          isTotal={editor.kind === 'total'}
          categoryId={editor.kind === 'category' ? editor.categoryId : null}
          candidates={availableForNew}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  )
}

function BudgetEditor({
  period,
  isTotal,
  categoryId,
  candidates,
  onClose,
}: {
  period: string
  isTotal: boolean
  categoryId: string | null
  candidates: Category[]
  onClose: () => void
}) {
  const budgets = useApp((s) => s.budgets)
  const categories = useApp((s) => s.categories)
  const symbol = useApp((s) => s.settings.currencySymbol)
  const setBudget = useApp((s) => s.setBudget)
  const removeBudget = useApp((s) => s.removeBudget)

  const [pickedId, setPickedId] = useState<string | null>(categoryId ?? candidates[0]?.id ?? null)
  const resolved = useMemo(
    () => resolveBudget(budgets, period, isTotal ? null : pickedId),
    [budgets, period, isTotal, pickedId],
  )
  const [text, setText] = useState(() =>
    resolved ? formatCents(resolved.budget.amount, { grouping: false }) : '',
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const category = categories.find((c) => c.id === pickedId) ?? null
  const title = isTotal ? '月度总预算' : category ? `${category.icon} ${category.name} 预算` : '新增分类预算'

  const submit = async () => {
    const cents = parseYuanToCents(text)
    if (cents === null) {
      setError('请输入金额，最多两位小数')
      return
    }
    if (cents < MIN_BUDGET_CENTS) {
      setError('预算最少 1 元')
      return
    }
    if (!isTotal && !pickedId) {
      setError('请选择分类')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await setBudget(period, isTotal ? null : pickedId, cents)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!pickedId) return
    setSaving(true)
    try {
      await removeBudget(period, pickedId)
      onClose()
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '删除失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <div className="row" style={{ gap: 10 }}>
          {!isTotal && resolved && (
            <button type="button" className="btn btn--danger" onClick={() => void remove()} disabled={saving}>
              删除
            </button>
          )}
          <button type="button" className="btn btn--ghost grow" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn--primary grow" onClick={() => void submit()} disabled={saving}>
            保存
          </button>
        </div>
      }
    >
      <div className="editor-form">
        <p className="muted" style={{ fontSize: 13 }}>
          {formatPeriodLabel(period)}
          {resolved?.inheritedFrom ? ' · 当前沿用上月金额，修改后成为本月预算' : ''}
        </p>

        {!isTotal && categoryId === null && (
          <div className="field">
            <span className="field__label">分类</span>
            <div className="chip-row">
              {candidates.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={pickedId === item.id}
                  onClick={() => {
                    setPickedId(item.id)
                    setText('')
                    setError(null)
                  }}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  {item.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="field">
          <label className="field__label" htmlFor="budget-amount">
            预算金额
          </label>
          <div className={`amount-field ${error ? 'amount-field--error' : ''}`}>
            <span className="amount-field__symbol">{symbol}</span>
            <input
              id="budget-amount"
              type="text"
              inputMode="decimal"
              value={text}
              placeholder="0"
              autoFocus
              onChange={(event) => {
                setText(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit()
              }}
            />
          </div>
          {error ? (
            <span className="field__error">{error}</span>
          ) : (
            <span className="field__hint">最少 1 元。随时可以调整，进度与日均可用会立即重算。</span>
          )}
        </div>
      </div>
    </Sheet>
  )
}
