/*
 * 简账 Service Worker —— 离线优先（PRD §8.3）
 *
 * 策略：
 * - 导航请求（打开页面）直接用缓存里的 index.html，后台顺便刷新；
 * - 静态资源（JS / CSS / 字体 / 图标）走 stale-while-revalidate：先用缓存，同时后台更新；
 * - 激活时把 index.html 里引用的构建产物一次性预缓存，保证「首次加载后，后续启动不依赖网络」；
 * - 不 skipWaiting：新版本等所有标签页关闭后再接管，不打断正在记账的用户（FR-09.5）。
 *
 * 注意：应用从不发起带用户数据的网络请求，这里也只缓存同源的静态文件。
 */

const VERSION = 'jianzhang-v1'
const SHELL = './index.html'
const CORE = [
  './',
  SHELL,
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(CORE))
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key)))
      // 预缓存构建产物：index.html 里带 hash 的 JS / CSS / 字体
      try {
        const cache = await caches.open(VERSION)
        const response = await fetch(SHELL, { cache: 'no-cache' })
        if (!response.ok) return
        const html = await response.clone().text()
        await cache.put(SHELL, response)
        const urls = new Set()
        for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
          const url = match[1]
          if (/^\.{0,2}\//.test(url) && /\.(?:js|css|woff2?|png|svg)$/.test(url)) urls.add(url)
        }
        await Promise.all(
          [...urls].map((url) => cache.add(url).catch(() => undefined)),
        )
      } catch {
        // 离线状态下激活：下次联网再补缓存即可
      }
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // 开发服务器的热更新请求不缓存
  if (url.pathname.startsWith('/@') || url.pathname.includes('/node_modules/')) return
  event.respondWith(handle(event, request))
})

async function handle(event, request) {
  const cache = await caches.open(VERSION)

  if (request.mode === 'navigate') {
    const shell = (await cache.match(SHELL)) || (await cache.match('./'))
    const refresh = fetch(request)
      .then((response) => {
        if (response.ok) void cache.put(SHELL, response.clone())
        return response
      })
      .catch(() => null)
    if (shell) {
      event.waitUntil(refresh)
      return shell
    }
    const network = await refresh
    return (
      network ??
      new Response('当前离线，且还没有缓存过这个页面。', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    )
  }

  const cached = await cache.match(request)
  if (cached) {
    event.waitUntil(
      fetch(request)
        .then((response) => {
          if (response.ok) void cache.put(request, response.clone())
        })
        .catch(() => undefined),
    )
    return cached
  }

  try {
    const response = await fetch(request)
    if (response.ok) void cache.put(request, response.clone())
    return response
  } catch {
    return new Response('', { status: 504 })
  }
}
