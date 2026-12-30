import { useMemo, useState } from 'react'
import { AlertIcon, GripIcon } from '../../components/Icons'
import { IconPicker } from '../../components/IconPicker'
import { Sheet } from '../../components/Sheet'
import { SubPageHeader } from '../../components/ui'
import { useRowSort } from '../../components/useRowSort'
import { MAX_NAME_LENGTH } from '../../config'
import { PAYMENT_ICONS } from '../../domain/emoji'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import type { PaymentMethod } from '../../types'
import '../../styles/manage.css'

const ICON_GROUPS = [{ label: '常用', emojis: PAYMENT_ICONS }]

/**
 * 支付方式管理（PRD §6.7）。规则与分类一致：不做物理删除、不允许停用最后一个。
 * MVP 中支付方式只是标签，不参与余额计算。
 */
export function PaymentMethodsPage() {
  const paymentMethods = useApp((s) => s.paymentMethods)
  const transactions = useApp((s) => s.transactions)
  const setPaymentMethodArchived = useApp((s) => s.setPaymentMethodArchived)
  const reorderPaymentMethods = useApp((s) => s.reorderPaymentMethods)

  const [editor, setEditor] = useState<{ mode: 'new' } | { mode: 'edit'; method: PaymentMethod } | null>(
    null,
  )
  const [archiveTarget, setArchiveTarget] = useState<PaymentMethod | null>(null)

  const active = useMemo(
    () => paymentMethods.filter((p) => !p.archived).sort((a, b) => a.order - b.order),
    [paymentMethods],
  )
  const archived = useMemo(
    () => paymentMethods.filter((p) => p.archived).sort((a, b) => a.order - b.order),
    [paymentMethods],
  )

  const countByMethod = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of transactions) {
      if (t.paymentMethodId) map.set(t.paymentMethodId, (map.get(t.paymentMethodId) ?? 0) + 1)
    }
    return map
  }, [transactions])

  const sort = useRowSort({
    keys: active.map((p) => p.id),
    onReorder: (ids) => {
      void reorderPaymentMethods(ids).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : '排序保存失败')
      })
    },
  })

  const applyArchive = async (method: PaymentMethod, next: boolean) => {
    try {
      await setPaymentMethodArchived(method.id, next)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '操作失败')
    }
  }

  const requestArchive = (method: PaymentMethod) => {
    if ((countByMethod.get(method.id) ?? 0) === 0) {
      void applyArchive(method, true)
      return
    }
    setArchiveTarget(method)
  }

  const archiveCount = archiveTarget ? (countByMethod.get(archiveTarget.id) ?? 0) : 0

  return (
    <>
      <SubPageHeader
        title="支付方式"
        action={
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setEditor({ mode: 'new' })}>
            新增
          </button>
        }
      />

      <div className="page stack">
        <p className="manage-hint">
          支付方式只是标签，不参与余额计算。停用后不再出现在记账页，历史账单不受影响。
        </p>

        <ul className="card list manage-list">
          {active.map((method, index) => (
            <li
              key={method.id}
              data-sort-row
              className={`manage-row ${sort.rowClassName(index)}`}
              style={
                sort.rowOffset(index) ? { transform: `translateY(${sort.rowOffset(index)}px)` } : undefined
              }
            >
              <button
                type="button"
                className="manage-row__main"
                onClick={() => setEditor({ mode: 'edit', method })}
              >
                <span className="cat-badge" aria-hidden="true">
                  {method.icon}
                </span>
                <span className="manage-row__text">
                  <span className="list-row__title">{method.name}</span>
                  <span className="list-row__sub">{countByMethod.get(method.id) ?? 0} 笔</span>
                </span>
              </button>
              <button type="button" className="btn btn--text btn--sm" onClick={() => requestArchive(method)}>
                停用
              </button>
              <button
                type="button"
                className="icon-btn manage-row__handle"
                aria-label={`拖动排序：${method.name}，也可以用上下方向键`}
                {...sort.handleProps(index)}
              >
                <GripIcon />
              </button>
            </li>
          ))}
        </ul>

        {archived.length > 0 && (
          <>
            <h2 className="section-title">
              已停用
              <span className="section-title__extra">{archived.length} 个</span>
            </h2>
            <ul className="card list">
              {archived.map((method) => (
                <li key={method.id} className="manage-row">
                  <button
                    type="button"
                    className="manage-row__main"
                    onClick={() => setEditor({ mode: 'edit', method })}
                  >
                    <span className="cat-badge cat-badge--archived" aria-hidden="true">
                      {method.icon}
                    </span>
                    <span className="manage-row__text">
                      <span className="list-row__title">{method.name}</span>
                      <span className="list-row__sub">
                        {countByMethod.get(method.id) ?? 0} 笔 · 已停用
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn--text btn--sm"
                    onClick={() => void applyArchive(method, false)}
                  >
                    恢复
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {editor && (
        <PaymentMethodEditor
          key={editor.mode === 'edit' ? editor.method.id : 'new'}
          method={editor.mode === 'edit' ? editor.method : null}
          onClose={() => setEditor(null)}
        />
      )}

      <Sheet
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="停用支付方式"
        footer={
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn btn--ghost grow" onClick={() => setArchiveTarget(null)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn--danger grow"
              onClick={() => {
                const target = archiveTarget
                setArchiveTarget(null)
                if (target) void applyArchive(target, true)
              }}
            >
              停用
            </button>
          </div>
        }
      >
        <p className="secondary" style={{ lineHeight: 1.7 }}>
          有 <strong>{archiveCount}</strong> 笔账单用了这个支付方式，停用后这些账单仍会正常统计，只是不再出现在记账页。
        </p>
      </Sheet>
    </>
  )
}

function PaymentMethodEditor({
  method,
  onClose,
}: {
  method: PaymentMethod | null
  onClose: () => void
}) {
  const savePaymentMethod = useApp((s) => s.savePaymentMethod)
  const [name, setName] = useState(method?.name ?? '')
  const [icon, setIcon] = useState(method?.icon ?? '💳')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const nameLength = Array.from(name.trim()).length

  const submit = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await savePaymentMethod({ id: method?.id, name, icon })
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={method ? '编辑支付方式' : '新增支付方式'}
      footer={
        <div className="row" style={{ gap: 10 }}>
          <button type="button" className="btn btn--ghost grow" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn--primary grow"
            onClick={() => void submit()}
            disabled={saving || nameLength === 0}
          >
            保存
          </button>
        </div>
      }
    >
      <div className="editor-form">
        <div className="field">
          <div className="editor-form__row">
            <label className="field__label" htmlFor="method-name">
              名称
            </label>
            <span className="editor-form__count">
              {nameLength}/{MAX_NAME_LENGTH}
            </span>
          </div>
          <input
            id="method-name"
            className="input"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            placeholder="1~8 个字符"
            autoFocus
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
          />
        </div>

        <div className="field">
          <span className="field__label">图标</span>
          <IconPicker value={icon} onChange={setIcon} groups={ICON_GROUPS} />
        </div>

        {error && (
          <p className="editor-form__error" role="alert">
            <AlertIcon />
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}
