import { useSyncExternalStore } from 'react'

/**
 * 极简 hash 路由。
 *
 * 为什么用 hash 而不是 history：PRD Q9 要求「纯静态站点，可部署在任意静态托管」，
 * 而 /reports 这类路径在刷新时需要服务器做 SPA 回退；hash 路由在任何静态托管上都能直接访问。
 * 对应关系：#/reports ≡ PRD 里的 /reports。
 */

function subscribe(callback: () => void): () => void {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

function splitHash(): [string, string] {
  const raw = window.location.hash.slice(1)
  const index = raw.indexOf('?')
  const path = index < 0 ? raw : raw.slice(0, index)
  const query = index < 0 ? '' : raw.slice(index + 1)
  return [path.startsWith('/') ? path : '/', query]
}

function getPath(): string {
  return splitHash()[0]
}

function getQuery(): string {
  return splitHash()[1]
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, getPath, getPath)
}

/** hash 里的查询串，例如 #/reports/category/exp_food?period=2026-12 */
export function useQuery(): string {
  return useSyncExternalStore(subscribe, getQuery, getQuery)
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  const target = to.startsWith('/') ? to : `/${to}`
  if (options.replace) {
    window.history.replaceState(null, '', `#${target}`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  if (window.location.hash === `#${target}`) return
  window.location.hash = target
}

/** 路径匹配：/reports/category/:id → { id } */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split('/').filter(Boolean)
  const actual = path.split('/').filter(Boolean)
  if (expected.length !== actual.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < expected.length; i++) {
    const segment = expected[i]!
    const value = actual[i]!
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(value)
    else if (segment !== value) return null
  }
  return params
}
