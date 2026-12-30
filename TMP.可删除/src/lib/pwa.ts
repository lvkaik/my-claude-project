/**
 * PWA 相关能力（PRD §8.3）。
 *
 * - 注册 Service Worker：首次加载后不再依赖网络；
 * - 捕获 beforeinstallprompt：Android / 桌面 Chrome 可一键「添加到主屏幕」；
 * - iOS 没有自动安装提示，只能引导用户「分享 → 添加到主屏幕」（FR-09.6）。
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 浏览器是否已经给出安装入口 */
export function canPromptInstall(): boolean {
  return deferredPrompt !== null
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false
  const prompt = deferredPrompt
  await prompt.prompt()
  const { outcome } = await prompt.userChoice
  if (outcome === 'accepted') deferredPrompt = null
  notify()
  return outcome === 'accepted'
}

/** 是否已经以独立应用（主屏幕图标）方式启动 */
export function isStandalone(): boolean {
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone
  return window.matchMedia('(display-mode: standalone)').matches || standalone === true
}

export function isIOS(): boolean {
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

export function registerServiceWorker(): void {
  // 只在生产构建里注册：开发服务器的模块会频繁变化，缓存反而会让人看到旧代码
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 注册失败不影响使用，只是失去离线能力
    })
  })
}
