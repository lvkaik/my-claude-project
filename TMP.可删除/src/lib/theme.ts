import { create } from 'zustand'
import type { ThemeMode } from '../types'

/**
 * 主题。真正的数据源是设置里的 theme（存在 IndexedDB），
 * localStorage 里的 jz.theme 只是它的镜像，供首帧脚本在 React 挂载前应用，避免闪白。
 */

const STORAGE_KEY = 'jz.theme'

interface ThemeState {
  mode: ThemeMode
  isDark: boolean
  setMode: (mode: ThemeMode) => void
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyToDom(mode: ThemeMode): boolean {
  const dark = resolveDark(mode)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  root.style.colorScheme = dark ? 'dark' : 'light'
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // 隐私模式下 localStorage 可能不可用，忽略即可（主题已经应用到 DOM）
  }
  return dark
}

export const useTheme = create<ThemeState>()((set, get) => ({
  mode: 'system',
  isDark: document.documentElement.dataset.theme === 'dark',
  setMode: (mode) => {
    const isDark = applyToDom(mode)
    if (get().mode !== mode || get().isDark !== isDark) set({ mode, isDark })
  },
}))

/** 主题为「跟随系统」时，系统切换深浅色要立刻生效 */
export function watchSystemTheme(): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    const { mode, setMode } = useTheme.getState()
    if (mode === 'system') setMode('system')
  }
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
