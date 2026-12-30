import { useMemo, useState } from 'react'
import { AlertIcon, GripIcon } from '../../components/Icons'
import { IconPicker } from '../../components/IconPicker'
import { Sheet } from '../../components/Sheet'
import { CategoryBadge, Segmented, SubPageHeader } from '../../components/ui'
import { useRowSort } from '../../components/useRowSort'
import { MAX_NAME_LENGTH } from '../../config'
import { CATEGORY_PALETTE, pickUnusedColor, resolveCategoryColor } from '../../domain/palette'
import { useTheme } from '../../lib/theme'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import type { Category, TxType } from '../../types'
import '../../styles/manage.css'

const TYPE_OPTIONS = [
  { value: 'expense' as const, label: '支出分类' },
  { value: 'income' as const, label: '收入分类' },
]

/**
 * 分类管理（PRD §6.3）。
 * 分类一律不做物理删除，只做停用——历史账单必须保留分类归属。
 */
export function CategoriesPage() {
  const categories = useApp((s) => s.categories)
  const transactions = useApp((s) => s.transactions)
  const setCategoryArchived = useApp((s) => s.setCategoryArchived)
  const reorderCategories = useApp((s) => s.reorderCategories)

  const [type, setType] = useState<TxType>('expense')
  const [editor, setEditor] = useState<{ mode: 'new' } | { mode: 'edit'; category: Category } | null>(
    null,
  )
  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null)

  const ofType = useMemo(() => categories.filter((c) => c.type === type), [categories, type])
  const active = useMemo(
    () => ofType.filter((c) => !c.archived).sort((a, b) => a.order - b.order),
    [ofType],
  )
  const archived = useMemo(
    () => ofType.filter((c) => c.archived).sort((a, b) => a.order - b.order),
    [ofType],
  )

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of transactions) map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + 1)
    return map
  }, [transactions])

  const sort = useRowSort({
    keys: active.map((c) => c.id),
    onReorder: (ids) => {
      void reorderCategories(type, ids).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : '排序保存失败')
      })
    },
  })

  const applyArchive = async (category: Category, next: boolean) => {
    try {
      await setCategoryArchived(category.id, next)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '操作失败')
    }
  }

  const requestArchive = (category: Category) => {
    if ((countByCategory.get(category.id) ?? 0) === 0) {
      void applyArchive(category, true)
      return
    }
    setArchiveTarget(category)
  }

  const archiveCount = archiveTarget ? (countByCategory.get(archiveTarget.id) ?? 0) : 0

  return (
    <>
      <SubPageHeader
        title="分类管理"
        action={
          <button type="button" className="btn btn--sm btn--primary" onClick={() => setEditor({ mode: 'new' })}>
            新增
          </button>
        }
      />

      <div className="page stack">
        <Segmented value={type} options={TYPE_OPTIONS} onChange={setType} label="分类类型" />

        <p className="manage-hint">
          按住右侧手柄拖动排序，记账页的分类宫格会同步顺序。分类不能删除，只能停用：停用后不再出现在记账页，历史账单与报表照常统计。
        </p>

        <ul className="card list manage-list">
          {active.map((category, index) => (
            <li
              key={category.id}
              data-sort-row
              className={`manage-row ${sort.rowClassName(index)}`}
              style={
                sort.rowOffset(index)
                  ? { transform: `translateY(${sort.rowOffset(index)}px)` }
                  : undefined
              }
            >
              <button
                type="button"
                className="manage-row__main"
                onClick={() => setEditor({ mode: 'edit', category })}
              >
                <CategoryBadge icon={category.icon} color={category.color} />
                <span className="manage-row__text">
                  <span className="list-row__title">{category.name}</span>
                  <span className="list-row__sub">
                    {countByCategory.get(category.id) ?? 0} 笔
                    {category.isFallback ? ' · 兜底分类，不可停用' : ''}
                    {category.isPreset ? ' · 预设' : ''}
                  </span>
                </span>
              </button>
              {!category.isFallback && (
                <button
                  type="button"
                  className="btn btn--text btn--sm"
                  onClick={() => requestArchive(category)}
                >
                  停用
                </button>
              )}
              <button
                type="button"
                className="icon-btn manage-row__handle"
                aria-label={`拖动排序：${category.name}，也可以用上下方向键`}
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
              {archived.map((category) => (
                <li key={category.id} className="manage-row">
                  <button
                    type="button"
                    className="manage-row__main"
                    onClick={() => setEditor({ mode: 'edit', category })}
                  >
                    <CategoryBadge
                      icon={category.icon}
                      color={category.color}
                      archived
                    />
                    <span className="manage-row__text">
                      <span className="list-row__title">{category.name}</span>
                      <span className="list-row__sub">
                        {countByCategory.get(category.id) ?? 0} 笔 · 已停用
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn btn--text btn--sm"
                    onClick={() => void applyArchive(category, false)}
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
        <CategoryEditor
          key={editor.mode === 'edit' ? editor.category.id : `new-${type}`}
          mode={editor.mode}
          category={editor.mode === 'edit' ? editor.category : null}
          defaultType={type}
          onClose={() => setEditor(null)}
        />
      )}

      <Sheet
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="停用分类"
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
          该分类下有 <strong>{archiveCount}</strong> 笔账单，停用后这些账单仍会正常统计，只是不再出现在记账页。
        </p>
      </Sheet>
    </>
  )
}

function CategoryEditor({
  mode,
  category,
  defaultType,
  onClose,
}: {
  mode: 'new' | 'edit'
  category: Category | null
  defaultType: TxType
  onClose: () => void
}) {
  const categories = useApp((s) => s.categories)
  const saveCategory = useApp((s) => s.saveCategory)
  const isDark = useTheme((s) => s.isDark)

  const [type, setType] = useState<TxType>(category?.type ?? defaultType)
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? '🍜')
  const [color, setColor] = useState(
    () => category?.color ?? pickUnusedColor(categories.map((c) => c.color)),
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const nameLength = Array.from(name.trim()).length

  const submit = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await saveCategory({ id: category?.id, name, type, icon, color })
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
      title={mode === 'new' ? '新增分类' : '编辑分类'}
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
        {mode === 'new' && (
          <div className="field">
            <span className="field__label">类型</span>
            <Segmented value={type} options={TYPE_OPTIONS} onChange={setType} label="分类类型" />
          </div>
        )}

        <div className="field">
          <div className="editor-form__row">
            <label className="field__label" htmlFor="category-name">
              名称
            </label>
            <span className="editor-form__count">
              {nameLength}/{MAX_NAME_LENGTH}
            </span>
          </div>
          <input
            id="category-name"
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
          <span className="field__label">颜色</span>
          <div className="color-picker" role="group" aria-label="分类颜色">
            {CATEGORY_PALETTE.map((entry) => (
              <button
                key={entry.light}
                type="button"
                className="color-swatch"
                aria-pressed={color.toLowerCase() === entry.light}
                aria-label={entry.name}
                style={
                  { '--swatch': resolveCategoryColor(entry.light, isDark) } as React.CSSProperties
                }
                onClick={() => setColor(entry.light)}
              />
            ))}
          </div>
          <span className="field__hint">图表里同一个分类始终是同一个颜色。</span>
        </div>

        <div className="field">
          <span className="field__label">图标</span>
          <IconPicker value={icon} onChange={setIcon} />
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
