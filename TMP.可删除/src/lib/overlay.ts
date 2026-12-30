import { useEffect, useRef } from 'react'

/**
 * 浮层与系统返回键（PRD §8.2：Android 虚拟返回键可关闭抽屉 / 弹窗）。
 *
 * 做法：打开浮层时 pushState 压一条历史记录；用户按返回键时 popstate 触发，
 * 我们把栈顶的浮层关掉而不是让页面跳转；用户点遮罩关闭时，再把压进去的那条记录弹掉，
 * 保证返回键的语义始终是「退一步」，不会多走一步。
 *
 * 难点在于 history.back() 是异步的：React 在开发模式下会把 effect 跑两遍
 * （挂载 → 清理 → 再挂载），如果清理时已经发出 back() 而新的 pushState 抢先落地，
 * 记录就会被错位消费，最后表现为「关个弹窗，页面却后退了」。
 * 所以这里做了两件事：
 * 1) 有 back() 在途时，新的 pushState 先排队，等 popstate 落地后再压栈；
 * 2) popOverlay 只在「当前历史记录确实是我们压的那条」时才调用 back()。
 */

interface Entry {
  id: number
  handler: () => void
}

const entries: Entry[] = []
/** 已经发出 back()、但 popstate 还没到的次数 */
let inFlightBacks = 0
/** 等待压栈的浮层 id */
const queuedPushes: number[] = []
const expectedPops = new Set<number>()
let nextId = 1

function flushQueuedPushes(): void {
  while (queuedPushes.length > 0) {
    const id = queuedPushes.shift()!
    window.history.pushState({ jzOverlay: id }, '')
  }
}

function onPopState(): void {
  if (expectedPops.size > 0) {
    const first = expectedPops.values().next().value
    if (first !== undefined) expectedPops.delete(first)
  } else {
    // 栈顶还有浮层：这次返回键是为它按的，关掉它而不是跳转
    const entry = entries.pop()
    entry?.handler()
  }
  if (inFlightBacks > 0) {
    inFlightBacks--
    if (inFlightBacks === 0) flushQueuedPushes()
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', onPopState)
}

export function pushOverlay(handler: () => void): number {
  const id = nextId++
  entries.push({ id, handler })
  if (inFlightBacks > 0) queuedPushes.push(id)
  else window.history.pushState({ jzOverlay: id }, '')
  return id
}

export function popOverlay(id: number): void {
  const index = entries.findIndex((e) => e.id === id)
  if (index < 0) return
  entries.splice(index, 1)

  // 当前历史记录不是我们压的那条（用户已经跳转过），就别再 back 了
  const state = window.history.state as { jzOverlay?: number } | null
  if (!state || state.jzOverlay !== id) return

  expectedPops.add(id)
  inFlightBacks++
  window.history.back()
  // 理论上 back() 一定会触发 popstate；万一没有（比如历史记录被浏览器回收），
  // 别让计数器永远挂着，否则后续的浮层再也不会压栈
  window.setTimeout(() => {
    if (expectedPops.delete(id) && inFlightBacks > 0) {
      inFlightBacks--
      if (inFlightBacks === 0) flushQueuedPushes()
    }
  }, 800)
}

/** 浮层打开期间接管返回键。open 变为 false 时自动归还。 */
export function useBackToClose(open: boolean, onClose: () => void): void {
  const handler = useRef(onClose)
  handler.current = onClose
  useEffect(() => {
    if (!open) return
    const id = pushOverlay(() => handler.current())
    return () => popOverlay(id)
  }, [open])
}
