import { useRef } from 'react'
import { TrashIcon } from '../../components/Icons'
import { dayLabel, weekdayLabel } from '../../domain/date'
import { formatMoney, formatTxAmount } from '../../domain/money'
import type { DayGroup } from '../../domain/reports'
import type { Category, PaymentMethod, Transaction } from '../../types'

interface Props {
  groups: readonly DayGroup[]
  today: string
  symbol: string
  highlightedId: string | null
  categoryById: ReadonlyMap<string, Category>
  methodById: ReadonlyMap<string, PaymentMethod>
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

/** 账单列表：按日分组，组头显示日期 + 星期 + 当日收支合计（PRD FR-02.1 ~ FR-02.3） */
export function TransactionList({
  groups,
  today,
  symbol,
  highlightedId,
  categoryById,
  methodById,
  onOpen,
  onDelete,
}: Props) {
  return (
    <div>
      {groups.map((group) => (
        <section className="tx-group" key={group.date}>
          <div className="tx-group__header">
            <h3 className="tx-group__date">
              {dayLabel(group.date, today)}
              <span className="tx-group__weekday">{weekdayLabel(group.date)}</span>
            </h3>
            <div className="tx-group__totals">
              {group.expense > 0 && (
                <span>
                  支出 <b>{formatMoney(group.expense, symbol)}</b>
                </span>
              )}
              {group.income > 0 && (
                <span>
                  收入 <b className="income">{formatMoney(group.income, symbol)}</b>
                </span>
              )}
            </div>
          </div>
          <ul className="card list">
            {group.items.map((tx) => (
              <li className="tx-swipe" key={tx.id}>
                <div className="tx-swipe__behind" aria-hidden="true">
                  <TrashIcon />
                  删除
                </div>
                <TxRow
                  tx={tx}
                  category={categoryById.get(tx.categoryId)}
                  method={tx.paymentMethodId ? methodById.get(tx.paymentMethodId) : undefined}
                  symbol={symbol}
                  isNew={tx.id === highlightedId}
                  onOpen={() => onOpen(tx.id)}
                  onDelete={() => onDelete(tx.id)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function TxRow({
  tx,
  category,
  method,
  symbol,
  isNew,
  onOpen,
  onDelete,
}: {
  tx: Transaction
  category: Category | undefined
  method: PaymentMethod | undefined
  symbol: string
  isNew: boolean
  onOpen: () => void
  onDelete: () => void
}) {
  const rowRef = useRef<HTMLButtonElement>(null)
  const gesture = useRef<{ x: number; y: number; active: boolean } | null>(null)
  const suppressClick = useRef(false)

  const reset = () => {
    const el = rowRef.current
    if (el) {
      el.style.transform = ''
      el.classList.remove('is-swiping')
    }
    gesture.current = null
  }

  // 左滑删除（PRD FR-02.20）：滑过阈值直接删除，随后走撤销机制
  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse') return
    gesture.current = { x: event.clientX, y: event.clientY, active: false }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = gesture.current
    if (!state) return
    const dx = event.clientX - state.x
    const dy = event.clientY - state.y
    if (!state.active) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
      // 纵向位移更大：这是滚动，交给浏览器
      if (Math.abs(dy) > Math.abs(dx)) {
        gesture.current = null
        return
      }
      state.active = true
      try {
        rowRef.current?.setPointerCapture(event.pointerId)
      } catch {
        // 合成事件没有可捕获的指针，忽略即可
      }
      rowRef.current?.classList.add('is-swiping')
    }
    if (rowRef.current) rowRef.current.style.transform = `translateX(${Math.min(0, dx)}px)`
  }

  const onPointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = gesture.current
    if (!state?.active) {
      gesture.current = null
      return
    }
    const dx = event.clientX - state.x
    reset()
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 300)
    if (dx < -96) onDelete()
  }

  const title = tx.note || category?.name || '未分类'
  const sub = [tx.note ? category?.name : null, method?.name].filter(Boolean).join(' · ')

  return (
    <button
      ref={rowRef}
      type="button"
      className={`tx-row ${isNew ? 'tx-row--new' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={reset}
      onClick={() => {
        if (!suppressClick.current) onOpen()
      }}
    >
      <span
        className="cat-badge"
        style={{ '--cat-color': category?.color ?? 'var(--line-strong)' } as React.CSSProperties}
        aria-hidden="true"
      >
        {category?.icon ?? '❓'}
      </span>
      <span className="tx-row__main">
        <span className="tx-row__title">{title}</span>
        {sub && <span className="tx-row__sub">{sub}</span>}
      </span>
      <span className={`tx-row__amount ${tx.type === 'income' ? 'income' : ''}`}>
        {formatTxAmount(tx.amount, tx.type, symbol)}
      </span>
    </button>
  )
}
