import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBackToClose } from '../lib/overlay'
import { CloseIcon } from './Icons'

/**
 * 抽屉 / 弹窗（PRD P2、P3、P7 等全局覆盖层）。
 *
 * - 移动端是底部抽屉，可下滑关闭；桌面端是居中弹窗；
 * - 打开时接管系统返回键（Android）与 Esc；
 * - 焦点限制在面板内，Tab 可循环；
 * - 关闭前是否需要确认由调用方决定：这里只负责把「用户想关」这件事通知出去。
 */

interface SheetProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  headerRight?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  /** 是否允许点击遮罩 / 下滑 / Esc / 返回键关闭 */
  dismissable?: boolean
  className?: string
  bodyClassName?: string
  label?: string
  hideClose?: boolean
}

const EXIT_MS = 240

export function Sheet({
  open,
  onClose,
  title,
  headerRight,
  children,
  footer,
  wide = false,
  dismissable = true,
  className = '',
  bodyClassName = '',
  label,
  hideClose = false,
}: SheetProps) {
  const [rendered, setRendered] = useState(open)
  const [drag, setDrag] = useState(0)
  const dragStart = useRef<number | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useBackToClose(open, () => {
    if (dismissable) closeRef.current()
  })

  useEffect(() => {
    if (open) {
      setRendered(true)
      return
    }
    const timer = window.setTimeout(() => setRendered(false), EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  // 打开时锁住背景滚动
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  // 打开时把焦点移进面板（键盘用户不会留在背景里）
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      const panel = panelRef.current
      if (!panel || panel.contains(document.activeElement)) return
      panel.focus({ preventScroll: true })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [open])

  // Esc 关闭（焦点可能在面板之外，所以监听 document）
  useEffect(() => {
    if (!open || !dismissable) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeRef.current()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, dismissable])

  if (!rendered) return null

  const requestClose = () => {
    if (dismissable) onClose()
  }

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!dismissable || !window.matchMedia('(max-width: 767px)').matches) return
    if ((event.target as HTMLElement).closest('button')) return
    dragStart.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (dragStart.current === null) return
    setDrag(Math.max(0, event.clientY - dragStart.current))
  }

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (dragStart.current === null) return
    const distance = Math.max(0, event.clientY - dragStart.current)
    dragStart.current = null
    setDrag(0)
    if (distance > 96) requestClose()
  }

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !panelRef.current) return
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null)
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="sheet-backdrop"
      data-state={open ? 'open' : 'closed'}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <div
        ref={panelRef}
        className={`sheet ${wide ? 'sheet--wide' : ''} ${drag > 0 ? 'sheet--dragging' : ''} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : '对话框')}
        tabIndex={-1}
        style={drag > 0 ? { transform: `translateY(${drag}px)` } : undefined}
        onKeyDown={onPanelKeyDown}
      >
        <div
          className="sheet__grabber"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-hidden="true"
        />
        <div
          className="sheet__header"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <h2 className="sheet__title">{title}</h2>
          <div className="row">
            {headerRight}
            {!hideClose && (
              <button type="button" className="icon-btn" onClick={requestClose} aria-label="关闭">
                <CloseIcon />
              </button>
            )}
          </div>
        </div>
        <div className={`sheet__body ${bodyClassName}`}>{children}</div>
        {footer && <div className="sheet__footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
