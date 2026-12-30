import type { ReactNode } from 'react'
import { progressPercent, type BudgetStatus } from '../domain/budget'
import { addMonths, formatPeriodLabel } from '../domain/date'
import { resolveCategoryColor } from '../domain/palette'
import { useTheme } from '../lib/theme'
import { AlertIcon, ChevronLeftIcon, ChevronRightIcon, InfoIcon, ShieldIcon } from './Icons'

/* ── 分段控件 ─────────────────────────────────────── */

interface SegmentedProps<T extends string> {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  accent?: boolean
  label?: string
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  accent = false,
  label,
}: SegmentedProps<T>) {
  return (
    <div className={`segmented ${accent ? 'segmented--accent' : ''}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="segmented__item"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/* ── 进度条 ───────────────────────────────────────── */

export function Progress({
  ratio,
  status = 'normal',
  small = false,
  label,
}: {
  ratio: number
  status?: BudgetStatus
  small?: boolean
  label?: string
}) {
  const percent = progressPercent(ratio)
  return (
    <div
      className={`progress ${small ? 'progress--sm' : ''} ${
        status === 'normal' ? '' : `progress--${status}`
      }`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-label={label}
    >
      <div className="progress__fill" style={{ width: `${percent}%` }} />
    </div>
  )
}

/* ── 开关 ─────────────────────────────────────────── */

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  )
}

/* ── 空状态 ───────────────────────────────────────── */

export function EmptyState({
  art,
  title,
  text,
  action,
}: {
  art?: ReactNode
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      {art && <div className="empty__art">{art}</div>}
      <p className="empty__title">{title}</p>
      {text && <p className="empty__text">{text}</p>}
      {action}
    </div>
  )
}

/* ── 月份切换 ─────────────────────────────────────── */

export function MonthSwitcher({
  period,
  onChange,
  maxPeriod,
  minPeriod,
}: {
  period: string
  onChange: (next: string) => void
  /** 允许切换到的最新月份；默认不限制 */
  maxPeriod?: string
  minPeriod?: string
}) {
  const canNext = !maxPeriod || period < maxPeriod
  const canPrev = !minPeriod || period > minPeriod
  return (
    <div className="month-switch">
      <button
        type="button"
        className="icon-btn icon-btn--plain"
        onClick={() => canPrev && onChange(addMonths(period, -1))}
        disabled={!canPrev}
        aria-label="上个月"
      >
        <ChevronLeftIcon />
      </button>
      <span className="month-switch__label" aria-live="polite">
        {formatPeriodLabel(period)}
      </span>
      <button
        type="button"
        className="icon-btn icon-btn--plain"
        onClick={() => canNext && onChange(addMonths(period, 1))}
        disabled={!canNext}
        aria-label="下个月"
      >
        <ChevronRightIcon />
      </button>
    </div>
  )
}

/* ── 分类图标 ─────────────────────────────────────── */

export function CategoryBadge({
  icon,
  color,
  size = 'md',
  archived = false,
}: {
  icon: string
  color: string
  size?: 'sm' | 'md' | 'lg'
  archived?: boolean
}) {
  const isDark = useTheme((s) => s.isDark)
  const resolved = resolveCategoryColor(color, isDark)
  return (
    <span
      className={`cat-badge ${size === 'md' ? '' : `cat-badge--${size}`} ${
        archived ? 'cat-badge--archived' : ''
      }`}
      style={{ '--cat-color': resolved } as React.CSSProperties}
      aria-hidden="true"
    >
      {icon}
    </span>
  )
}

/** 图例 / 排行榜里的色块 */
export function CategoryDot({ color }: { color: string }) {
  const isDark = useTheme((s) => s.isDark)
  return (
    <span
      className="cat-dot"
      style={{ '--cat-color': resolveCategoryColor(color, isDark) } as React.CSSProperties}
      aria-hidden="true"
    />
  )
}

/* ── 提示条 ───────────────────────────────────────── */
export function Banner({
  tone = 'default',
  title,
  children,
  actions,
  icon,
}: {
  tone?: 'default' | 'warning' | 'critical' | 'accent'
  title?: string
  children?: ReactNode
  actions?: ReactNode
  icon?: ReactNode
}) {
  const fallbackIcon =
    tone === 'warning' || tone === 'critical' ? <AlertIcon /> : tone === 'accent' ? <ShieldIcon /> : <InfoIcon />
  return (
    <div className={`banner ${tone === 'default' ? '' : `banner--${tone}`}`} role="status">
      {icon ?? fallbackIcon}
      <div className="banner__body">
        {title && <p className="banner__title">{title}</p>}
        {children}
        {actions && <div className="banner__actions">{actions}</div>}
      </div>
    </div>
  )
}

/* ── 二级页面标题栏（带返回） ─────────────────────── */

export function SubPageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="page-header">
      <div className="page-header__inner">
        <div className="row" style={{ gap: 4 }}>
          <a href="#/me" className="icon-btn icon-btn--plain" aria-label="返回我的">
            <ChevronLeftIcon />
          </a>
          <h1 className="page-title page-title--small">{title}</h1>
        </div>
        {action}
      </div>
    </div>
  )
}
