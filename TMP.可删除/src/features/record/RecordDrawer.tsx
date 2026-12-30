import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertIcon,
  BackspaceIcon,
  CalendarIcon,
  CardIcon,
  ChevronRightIcon,
  NoteIcon,
  TrashIcon,
} from '../../components/Icons'
import { Sheet } from '../../components/Sheet'
import { Segmented } from '../../components/ui'
import { MAX_NOTE_LENGTH } from '../../config'
import { formatMonthDay, todayStr, weekdayLabel } from '../../domain/date'
import {
  centsToExpr,
  evaluateExpr,
  formatExpr,
  hasOperator,
  keyFromKeyboard,
  pressKey,
  type KeypadKey,
} from '../../domain/expression'
import { formatMoney } from '../../domain/money'
import { resolveCategoryColor } from '../../domain/palette'
import { navigate } from '../../lib/router'
import { useTheme } from '../../lib/theme'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import { useUi } from '../../store/ui'
import type { TxDraft, TxType } from '../../types'
import '../../styles/record.css'

const TYPE_OPTIONS = [
  { value: 'expense' as const, label: '支出' },
  { value: 'income' as const, label: '收入' },
]

export function RecordDrawer() {
  const open = useUi((s) => s.recordOpen)
  const editingId = useUi((s) => s.editingId)
  const session = useUi((s) => s.session)
  const closeRecord = useUi((s) => s.closeRecord)
  const deleteTransaction = useApp((s) => s.deleteTransaction)
  const [dirty, setDirty] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null)

  return (
    <>
      <Sheet
        open={open}
        onClose={() => (dirty ? setDiscardOpen(true) : closeRecord())}
        title={editingId ? '编辑账单' : '记一笔'}
        className="record-sheet"
        label={editingId ? '编辑账单' : '记一笔'}
        headerRight={
          editingId ? (
            <button
              type="button"
              className="icon-btn"
              aria-label="删除这笔账单"
              onClick={() => {
                deleteTransaction(editingId)
                closeRecord()
              }}
            >
              <TrashIcon />
            </button>
          ) : undefined
        }
        footer={<div ref={setFooterEl} className="record-footer" />}
      >
        <RecordForm
          key={session}
          editingId={editingId}
          footerEl={footerEl}
          onDirtyChange={setDirty}
        />
      </Sheet>

      <Sheet
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="放弃这笔记录？"
        hideClose
        footer={
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn btn--ghost grow"
              onClick={() => setDiscardOpen(false)}
            >
              继续记
            </button>
            <button
              type="button"
              className="btn btn--danger grow"
              onClick={() => {
                setDiscardOpen(false)
                closeRecord()
              }}
            >
              放弃
            </button>
          </div>
        }
      >
        <p className="secondary">已输入的内容不会保存。</p>
      </Sheet>
    </>
  )
}

/**
 * 记账表单（PRD §6.1）。记账与编辑共用这一份，字段与校验完全一致（FR-02.17）。
 * - 金额用表达式状态机管理，屏幕键盘与实体键盘走同一套规则；
 * - 分类宫格「最近使用优先」；
 * - 保存成功后不弹提示，列表高亮就是反馈（FR-01.11）。
 */
function RecordForm({
  editingId,
  footerEl,
  onDirtyChange,
}: {
  editingId: string | null
  footerEl: HTMLElement | null
  onDirtyChange: (dirty: boolean) => void
}) {
  const isDark = useTheme((s) => s.isDark)
  const categories = useApp((s) => s.categories)
  const paymentMethods = useApp((s) => s.paymentMethods)
  const settings = useApp((s) => s.settings)
  const transactions = useApp((s) => s.transactions)
  const addTransaction = useApp((s) => s.addTransaction)
  const updateTransaction = useApp((s) => s.updateTransaction)

  const closeRecord = useUi((s) => s.closeRecord)
  const highlight = useUi((s) => s.highlight)
  const setFocusPeriod = useUi((s) => s.setFocusPeriod)
  const entry = useUi((s) => s.entry)

  const editing = useMemo(
    () => (editingId ? (transactions.find((t) => t.id === editingId) ?? null) : null),
    [editingId, transactions],
  )

  const openedAt = useRef(Date.now())
  const clicks = useRef(0)
  const amountRef = useRef<HTMLDivElement>(null)

  const [type, setType] = useState<TxType>(editing?.type ?? 'expense')
  const [expr, setExpr] = useState(() => (editing ? centsToExpr(editing.amount) : ''))
  // 日期在打开时定格：记账页停留过久跨过零点时不会突然跳动（PRD §6.1.6）
  const [date, setDate] = useState(() => editing?.date ?? todayStr())
  const [paymentMethodId, setPaymentMethodId] = useState<string | null>(
    editing?.paymentMethodId ?? settings.lastUsedPaymentMethodId,
  )
  const [note, setNote] = useState(editing?.note ?? '')
  const [picked, setPicked] = useState<Partial<Record<TxType, string>>>(() =>
    editing ? { [editing.type]: editing.categoryId } : {},
  )
  const [noteFocused, setNoteFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [methodPickerOpen, setMethodPickerOpen] = useState(false)

  const activeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === type && !c.archived)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-Hans-CN')),
    [categories, type],
  )

  // 编辑旧账单时，它的分类可能已被停用：仍然要显示并保留，否则保存会悄悄改掉分类
  const archivedEditingCategory = useMemo(() => {
    if (!editing) return null
    const found = categories.find((c) => c.id === editing.categoryId)
    return found && found.type === type && found.archived ? found : null
  }, [editing, categories, type])

  const available = useMemo(
    () =>
      archivedEditingCategory && !activeCategories.some((c) => c.id === archivedEditingCategory.id)
        ? [...activeCategories, archivedEditingCategory]
        : activeCategories,
    [activeCategories, archivedEditingCategory],
  )

  // 最近使用：单次遍历取每个分类最后一次使用时间，再取前 2（PRD FR-01.7）
  const recentIds = useMemo(() => {
    const latest = new Map<string, number>()
    for (const t of transactions) {
      if (t.type !== type) continue
      if (t.createdAt > (latest.get(t.categoryId) ?? 0)) latest.set(t.categoryId, t.createdAt)
    }
    return [...latest.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([id]) => id)
      .filter((id) => available.some((c) => c.id === id))
  }, [transactions, type, available])

  const orderedCategories = useMemo(() => {
    const recent = recentIds
      .map((id) => available.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
    const rest = available.filter((c) => !recentIds.includes(c.id))
    return [...recent, ...rest]
  }, [available, recentIds])

  const selectedCategoryId = useMemo(() => {
    const explicit = picked[type]
    if (explicit && available.some((c) => c.id === explicit)) return explicit
    const remembered = type === 'expense' ? settings.lastUsedCategoryId : settings.lastUsedIncomeCategoryId
    if (remembered && available.some((c) => c.id === remembered)) return remembered
    return orderedCategories[0]?.id ?? ''
  }, [picked, type, available, orderedCategories, settings])

  const noteSuggestions = useMemo(() => {
    if (!selectedCategoryId) return []
    const seen = new Set<string>()
    const result: string[] = []
    const list = transactions.filter((t) => t.categoryId === selectedCategoryId && t.note)
    list.sort((a, b) => b.createdAt - a.createdAt)
    for (const t of list) {
      if (seen.has(t.note)) continue
      seen.add(t.note)
      result.push(t.note)
      if (result.length >= 5) break
    }
    return result
  }, [transactions, selectedCategoryId])

  const evaluation = useMemo(() => evaluateExpr(expr), [expr])
  const display = formatExpr(expr)

  const dirty = useMemo(() => {
    if (editing) {
      return (
        expr !== centsToExpr(editing.amount) ||
        date !== editing.date ||
        paymentMethodId !== editing.paymentMethodId ||
        note !== editing.note ||
        type !== editing.type ||
        selectedCategoryId !== editing.categoryId
      )
    }
    return expr !== '' || note !== ''
  }, [editing, expr, date, paymentMethodId, note, type, selectedCategoryId])

  useEffect(() => {
    onDirtyChange(dirty)
    return () => onDirtyChange(false)
  }, [dirty, onDirtyChange])

  const exprRef = useRef(expr)
  exprRef.current = expr

  const shake = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    amountRef.current?.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-5px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 180, iterations: 2 },
    )
    if (typeof navigator.vibrate === 'function') navigator.vibrate(8)
  }, [])

  const press = useCallback(
    (key: KeypadKey) => {
      clicks.current++
      const result = pressKey(exprRef.current, key)
      if (result.blocked) shake()
      exprRef.current = result.expr
      setExpr(result.expr)
      setError(null)
    },
    [shake],
  )

  const submit = useCallback(async () => {
    if (saving) return
    const current = evaluateExpr(exprRef.current)
    if (!current.canSave) return
    if (!selectedCategoryId) {
      setError('请先选择分类')
      return
    }
    setSaving(true)
    setError(null)
    const draft: TxDraft = {
      type,
      amount: current.cents,
      categoryId: selectedCategoryId,
      date,
      paymentMethodId,
      note: note.trim(),
    }
    try {
      if (editing) {
        await updateTransaction(editing.id, draft)
        setFocusPeriod(draft.date.slice(0, 7))
        closeRecord()
      } else {
        const created = await addTransaction(draft, {
          durationMs: Date.now() - openedAt.current,
          clicks: clicks.current,
          hasNote: draft.note.length > 0,
          entry,
        })
        setFocusPeriod(draft.date.slice(0, 7))
        closeRecord()
        highlight(created.id)
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '保存失败，请重试'
      setError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }, [
    saving,
    selectedCategoryId,
    type,
    date,
    paymentMethodId,
    note,
    editing,
    updateTransaction,
    addTransaction,
    closeRecord,
    highlight,
    setFocusPeriod,
    entry,
  ])

  const submitRef = useRef(submit)
  submitRef.current = submit

  // 桌面端：实体键盘直接输入数字与运算符（PRD FR-01.5）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (methodPickerOpen) return
      const target = event.target as HTMLElement | null
      const inField = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if (event.key === 'Enter') {
        event.preventDefault()
        void submitRef.current()
        return
      }
      if (inField || event.metaKey || event.ctrlKey || event.altKey) return
      const key = keyFromKeyboard(event.key)
      if (!key) return
      event.preventDefault()
      press(key)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [press, methodPickerOpen])

  const activeMethods = useMemo(
    () => paymentMethods.filter((p) => !p.archived).sort((a, b) => a.order - b.order),
    [paymentMethods],
  )
  const selectedMethod = activeMethods.find((p) => p.id === paymentMethodId) ?? null

  const today = todayStr()
  const dateLabel = `${date === today ? '今天 ' : ''}${formatMonthDay(date)} ${weekdayLabel(date)}`

  const valueClass =
    display.length > 15
      ? 'record-amount__value--longer'
      : display.length > 10
        ? 'record-amount__value--long'
        : ''

  const actions = (
    <div className="record-actions">
      <button
        type="button"
        className="btn btn--primary btn--block record-save"
        disabled={!evaluation.canSave || saving}
        onClick={() => void submit()}
      >
        {saving ? '保存中…' : editing ? '保存修改' : '保存'}
      </button>
      <Keypad onPress={press} />
    </div>
  )

  return (
    <div className="record">
      <Segmented
        value={type}
        options={TYPE_OPTIONS}
        onChange={(next) => {
          clicks.current++
          setType(next)
        }}
        label="收支类型"
      />

      <div className="record-amount" ref={amountRef}>
        <div className="record-amount__side">
          {evaluation.hint ? (
            <span className="record-amount__hint">
              <AlertIcon />
              {evaluation.hint}
            </span>
          ) : hasOperator(expr) && !evaluation.empty ? (
            <span className="num record-amount__result">
              = {formatMoney(evaluation.cents, settings.currencySymbol)}
            </span>
          ) : null}
        </div>
        <div className="record-amount__main">
          <span className="record-amount__symbol">{settings.currencySymbol}</span>
          <span
            className={`record-amount__value ${valueClass} ${
              display === '' ? 'record-amount__value--empty' : ''
            }`}
            aria-live="polite"
            aria-label={`金额 ${display || '0'}`}
          >
            {display === '' ? '0' : display}
          </span>
        </div>
      </div>

      <span className="record-section-label">分类</span>
      {orderedCategories.length === 0 ? (
        <div className="record-cats__empty">
          <span>暂无可用分类</span>
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => {
              closeRecord()
              navigate('/me/categories')
            }}
          >
            去添加
          </button>
        </div>
      ) : (
        <div
          className={`record-cats ${orderedCategories.length > 12 ? 'record-cats--scroll' : ''}`}
          role="group"
          aria-label="分类"
        >
          {orderedCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`cat-cell ${recentIds.includes(category.id) ? 'is-recent' : ''} ${
                category.archived ? 'cat-cell--archived' : ''
              }`}
              aria-pressed={category.id === selectedCategoryId}
              title={category.archived ? `${category.name}（已停用）` : category.name}
              style={
                { '--cat-color': resolveCategoryColor(category.color, isDark) } as React.CSSProperties
              }
              onClick={() => {
                clicks.current++
                setPicked((prev) => ({ ...prev, [type]: category.id }))
              }}
            >
              <span className="cat-cell__icon">{category.icon}</span>
              <span className="cat-cell__name">{category.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="record-meta">
        <label className="record-pick">
          <CalendarIcon className="record-pick__icon" />
          <span className="record-pick__text">{dateLabel}</span>
          <ChevronRightIcon className="record-pick__chevron" />
          <input
            type="date"
            className="record-pick__native"
            value={date}
            max={today}
            aria-label="记账日期"
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value)
            }}
          />
        </label>
        <button type="button" className="record-pick" onClick={() => setMethodPickerOpen(true)}>
          <CardIcon className="record-pick__icon" />
          <span className="record-pick__text">{selectedMethod?.name ?? '支付方式'}</span>
          <ChevronRightIcon className="record-pick__chevron" />
        </button>
      </div>

      {noteFocused && noteSuggestions.length > 0 && (
        <div className="record-notes" aria-label="历史备注建议">
          {noteSuggestions.map((text) => (
            <button
              key={text}
              type="button"
              className="record-notes__item"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setNote(text)}
            >
              {text}
            </button>
          ))}
        </div>
      )}

      <label className="record-note">
        <NoteIcon className="record-note__icon" />
        <input
          type="text"
          value={note}
          maxLength={MAX_NOTE_LENGTH}
          placeholder="备注（选填）"
          aria-label="备注"
          enterKeyHint="done"
          onFocus={() => setNoteFocused(true)}
          onBlur={() => setNoteFocused(false)}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>

      {error && (
        <p className="record-error" role="alert">
          <AlertIcon />
          {error}
        </p>
      )}

      {footerEl && createPortal(actions, footerEl)}

      <Sheet open={methodPickerOpen} onClose={() => setMethodPickerOpen(false)} title="支付方式">
        <div className="method-picker">
          {activeMethods.map((method) => (
            <button
              key={method.id}
              type="button"
              className="method-picker__item"
              aria-pressed={method.id === paymentMethodId}
              onClick={() => {
                clicks.current++
                setPaymentMethodId(method.id)
                setMethodPickerOpen(false)
              }}
            >
              <span aria-hidden="true">{method.icon}</span>
              <span className="truncate">{method.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="method-picker__item"
            aria-pressed={paymentMethodId === null}
            onClick={() => {
              setPaymentMethodId(null)
              setMethodPickerOpen(false)
            }}
          >
            <span aria-hidden="true">➖</span>
            <span>不填</span>
          </button>
        </div>
      </Sheet>
    </div>
  )
}

function Keypad({ onPress }: { onPress: (key: KeypadKey) => void }) {
  const press = (key: KeypadKey) => () => {
    onPress(key)
  }
  const digit = (key: KeypadKey) => (
    <button key={key} type="button" className="keypad__key" onClick={press(key)}>
      {key}
    </button>
  )
  return (
    <div className="keypad" role="group" aria-label="数字键盘">
      {(['1', '2', '3'] as const).map(digit)}
      <button
        type="button"
        className="keypad__key keypad__key--fn"
        onClick={press('backspace')}
        aria-label="退格"
      >
        <BackspaceIcon />
      </button>

      {(['4', '5', '6'] as const).map(digit)}
      <button type="button" className="keypad__key keypad__key--op" onClick={press('+')} aria-label="加">
        +
      </button>

      {(['7', '8', '9'] as const).map(digit)}
      <button type="button" className="keypad__key keypad__key--op" onClick={press('-')} aria-label="减">
        −
      </button>

      <button type="button" className="keypad__key" onClick={press('.')} aria-label="小数点">
        .
      </button>
      {digit('0')}
      <button
        type="button"
        className="keypad__key"
        onClick={() => {
          onPress('0')
          onPress('0')
        }}
        aria-label="两个零"
      >
        00
      </button>
      <button type="button" className="keypad__key keypad__key--fn" onClick={press('clear')}>
        清空
      </button>
    </div>
  )
}
