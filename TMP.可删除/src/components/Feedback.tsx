import { createPortal } from 'react-dom'
import { useApp } from '../store/app'
import { useToasts } from '../lib/toast'

/** 删除后的撤销条（PRD FR-02.18）：5 秒内可撤销，超时物理删除 */
export function UndoBar() {
  const pending = useApp((s) => s.pendingDelete)
  const undo = useApp((s) => s.undoDelete)
  if (!pending) return null
  return createPortal(
    <div className="undo-bar" role="status" aria-live="polite">
      <span>已删除一笔</span>
      <button type="button" className="undo-bar__action" onClick={undo}>
        撤销
      </button>
    </div>,
    document.body,
  )
}

export function ToastHost() {
  const items = useToasts((s) => s.items)
  if (items.length === 0) return null
  return createPortal(
    <>
      {items.map((item) => (
        <div
          key={item.id}
          className={`toast ${item.tone === 'error' ? 'toast--error' : ''}`}
          role={item.tone === 'error' ? 'alert' : 'status'}
        >
          {item.text}
        </div>
      ))}
    </>,
    document.body,
  )
}
