import { useEffect, useState } from 'react'
import { todayStr } from '../domain/date'

const DAY_MS = 86_400_000

/**
 * 「今天」按本地日期计算，并在跨零点 / 页面重新可见时刷新。
 * 预算页用 freeze：跨月时页面不自动刷新，避免数据在用户眼前跳变（PRD §6.4.5）。
 */
export function useToday(freeze = false): string {
  const [today, setToday] = useState(() => todayStr())

  useEffect(() => {
    if (freeze) return
    const update = () => {
      const next = todayStr()
      setToday((prev) => (prev === next ? prev : next))
    }
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [freeze])

  return today
}

export function daysAgo(timestamp: number, now = Date.now()): number {
  return Math.floor((now - timestamp) / DAY_MS)
}
