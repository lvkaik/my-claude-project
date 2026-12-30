// 样式必须在这里最先引入：字体与设计令牌要先于任何组件渲染
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource/dm-mono/latin-400.css'
import '@fontsource/dm-mono/latin-500.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/ui.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { registerServiceWorker } from './lib/pwa'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

registerServiceWorker()

// 仅开发环境：把仓库挂到 window 上，方便在浏览器控制台里检查数据与调试
if (import.meta.env.DEV) {
  void import('./store/app').then(({ useApp }) => {
    ;(window as unknown as { __jz?: unknown }).__jz = { useApp }
  })
}
