import { useRef, useState } from 'react'

/**
 * 等高列表的拖拽排序。
 *
 * 做法：被拖的行跟随手指（translateY），其他行在指针越过中线时整体让位，
 * 松手时一次性提交新顺序。行高在按下时实测，因此不依赖 CSS 里的固定高度。
 *
 * 键盘同样可用：焦点落在拖动柄上时，上下方向键移动该行（PRD FR-09.19）。
 */

interface DragState {
  index: number
  /** 指针相对起点的位移 */
  dy: number
  /** 当前应当插入的位置 */
  target: number
  height: number
}

export function useRowSort({
  keys,
  onReorder,
}: {
  keys: readonly string[]
  onReorder: (orderedKeys: string[]) => void
}) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const origin = useRef<{ y: number; height: number } | null>(null)

  const move = (from: number, to: number) => {
    if (from === to) return
    const next = [...keys]
    const [item] = next.splice(from, 1)
    if (item === undefined) return
    next.splice(to, 0, item)
    onReorder(next)
  }

  const handleProps = (index: number) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return
      const row = event.currentTarget.closest('[data-sort-row]')
      const height = row?.getBoundingClientRect().height ?? 56
      origin.current = { y: event.clientY, height }
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // 合成事件没有可捕获的指针，忽略即可
      }
      setDrag({ index, dy: 0, target: index, height })
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const start = origin.current
      if (!start) return
      const dy = event.clientY - start.y
      const target = Math.max(
        0,
        Math.min(keys.length - 1, index + Math.round(dy / start.height)),
      )
      setDrag({ index, dy, target, height: start.height })
    },
    onPointerUp: () => {
      const state = drag
      origin.current = null
      setDrag(null)
      if (state) move(state.index, state.target)
    },
    onPointerCancel: () => {
      origin.current = null
      setDrag(null)
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key === 'ArrowUp' && index > 0) {
        event.preventDefault()
        move(index, index - 1)
      } else if (event.key === 'ArrowDown' && index < keys.length - 1) {
        event.preventDefault()
        move(index, index + 1)
      }
    },
  })

  /** 每行相对原位的位移 */
  const rowOffset = (index: number): number => {
    if (!drag) return 0
    if (index === drag.index) return drag.dy
    if (drag.index < index && index <= drag.target) return -drag.height
    if (drag.target <= index && index < drag.index) return drag.height
    return 0
  }

  const rowClassName = (index: number): string => {
    if (!drag) return ''
    if (index === drag.index) return 'is-dragging'
    if (drag.index < index && index <= drag.target) return 'is-shifting'
    if (drag.target <= index && index < drag.index) return 'is-shifting'
    return ''
  }

  return { handleProps, rowOffset, rowClassName, dragging: drag !== null }
}
