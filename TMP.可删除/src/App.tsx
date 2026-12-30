import { useEffect, type ReactNode } from 'react'
import { AppShell } from './components/AppShell'
import { ToastHost, UndoBar } from './components/Feedback'
import { RecordDrawer } from './features/record/RecordDrawer'
import { BudgetPage } from './features/budget/BudgetPage'
import { HomePage } from './features/home/HomePage'
import { Onboarding } from './features/onboarding/Onboarding'
import { CategoryReportPage } from './features/reports/CategoryReportPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { AboutPage } from './features/settings/AboutPage'
import { BackupPage } from './features/settings/BackupPage'
import { CategoriesPage } from './features/settings/CategoriesPage'
import { HelpPage } from './features/settings/HelpPage'
import { MePage } from './features/settings/MePage'
import { PaymentMethodsPage } from './features/settings/PaymentMethodsPage'
import { StatsPage } from './features/settings/StatsPage'
import { matchPath, usePath } from './lib/router'
import { watchSystemTheme } from './lib/theme'
import { useApp } from './store/app'

interface Route {
  pattern: string
  render: (params: Record<string, string>) => ReactNode
}

const ROUTES: readonly Route[] = [
  { pattern: '/', render: () => <HomePage /> },
  { pattern: '/reports', render: () => <ReportsPage /> },
  {
    pattern: '/reports/category/:id',
    render: (params) => <CategoryReportPage categoryId={params.id ?? ''} />,
  },
  { pattern: '/budget', render: () => <BudgetPage /> },
  { pattern: '/me', render: () => <MePage /> },
  { pattern: '/me/categories', render: () => <CategoriesPage /> },
  { pattern: '/me/payment-methods', render: () => <PaymentMethodsPage /> },
  { pattern: '/me/backup', render: () => <BackupPage /> },
  { pattern: '/me/stats', render: () => <StatsPage /> },
  { pattern: '/me/about', render: () => <AboutPage /> },
  { pattern: '/me/help', render: () => <HelpPage /> },
]

function renderRoute(path: string): ReactNode {
  for (const route of ROUTES) {
    const params = matchPath(route.pattern, path)
    if (params) return route.render(params)
  }
  return (
    <div className="page">
      <div className="empty">
        <p className="empty__title">页面不存在</p>
        <p className="empty__text">这个地址没有对应的页面。</p>
        <a className="btn btn--ghost" href="#/">
          回到明细
        </a>
      </div>
    </div>
  )
}

export function App() {
  const ready = useApp((s) => s.ready)
  const loadError = useApp((s) => s.loadError)
  const onboarded = useApp((s) => s.settings.onboarded)
  const init = useApp((s) => s.init)
  const path = usePath()

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => watchSystemTheme(), [])

  // 换页回到顶部
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [path])

  if (!ready) return <BootScreen />
  if (loadError) return <LoadErrorScreen message={loadError} />
  if (!onboarded) return <Onboarding />

  return (
    <>
      <AppShell>{renderRoute(path)}</AppShell>
      <RecordDrawer />
      <UndoBar />
      <ToastHost />
    </>
  )
}

function BootScreen() {
  return (
    <div className="page" style={{ paddingTop: 32 }} aria-busy="true" aria-label="正在加载账本">
      <div className="stack">
        <div className="skeleton" style={{ height: 28, width: '42%' }} />
        <div className="skeleton" style={{ height: 132 }} />
        <div className="skeleton" style={{ height: 96 }} />
        <div className="skeleton" style={{ height: 240 }} />
      </div>
    </div>
  )
}

function LoadErrorScreen({ message }: { message: string }) {
  return (
    <div className="page" style={{ paddingTop: 48 }}>
      <div className="empty">
        <p className="empty__title">无法读取本地账本</p>
        <p className="empty__text">{message}</p>
        <p className="empty__text">
          请确认浏览器没有禁用本站的存储权限，或退出无痕模式后刷新页面。
        </p>
        <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    </div>
  )
}
