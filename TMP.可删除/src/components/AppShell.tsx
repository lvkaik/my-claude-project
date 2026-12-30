import type { ReactNode } from 'react'
import { ChartIcon, ListIcon, PlusIcon, TargetIcon, UserIcon } from './Icons'
import { usePath } from '../lib/router'
import { useUi } from '../store/ui'
import { useApp } from '../store/app'
import { Banner } from './ui'

/**
 * 应用外壳：移动端底部标签栏 + 凸起的「记一笔」；桌面端左侧固定侧边栏（PRD §5.2）。
 * 「记一笔」是全局入口，在任何 Tab 下都能一键唤起。
 */

interface NavItem {
  to: string
  label: string
  Icon: (props: { className?: string }) => ReactNode
}

const NAV: readonly NavItem[] = [
  { to: '/', label: '明细', Icon: ListIcon },
  { to: '/reports', label: '报表', Icon: ChartIcon },
  { to: '/budget', label: '预算', Icon: TargetIcon },
  { to: '/me', label: '我的', Icon: UserIcon },
]

function isActive(to: string, path: string): boolean {
  return to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`)
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath()
  const openRecord = useUi((s) => s.openRecord)
  const health = useApp((s) => s.health)

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <span className="sidebar__logo">简账</span>
          <span className="sidebar__tagline">随手记账</span>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--lg sidebar__record"
          onClick={() => openRecord({ entry: 'sidebar' })}
        >
          <PlusIcon />
          记一笔
        </button>
        <nav aria-label="主导航">
          {NAV.map(({ to, label, Icon }) => (
            <a
              key={to}
              href={`#${to}`}
              className="side-link"
              aria-current={isActive(to, path) ? 'page' : undefined}
            >
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <p className="sidebar__footer">
          数据只保存在这台设备上
          <br />
          记得定期导出备份
        </p>
      </aside>

      <div className="main">
        {health?.likelyPrivate && (
          <div className="page" style={{ paddingTop: 12 }}>
            <Banner tone="critical" title="当前可能处于无痕 / 隐私模式">
              关闭全部隐私窗口后，这个账本里的数据会被浏览器清除。请立即在「我的 → 数据备份与恢复」导出备份。
            </Banner>
          </div>
        )}
        {!health?.likelyPrivate && health?.nearFull && (
          <div className="page" style={{ paddingTop: 12 }}>
            <Banner tone="warning" title="设备存储空间快满了">
              建议导出一次备份，避免写入失败。
            </Banner>
          </div>
        )}
        {children}
      </div>

      <nav className="tabbar" aria-label="主导航">
        {NAV.slice(0, 2).map(({ to, label, Icon }) => (
          <a
            key={to}
            href={`#${to}`}
            className="tab"
            aria-current={isActive(to, path) ? 'page' : undefined}
          >
            <Icon className="tab__icon" />
            {label}
          </a>
        ))}
        <button
          type="button"
          className="fab"
          onClick={() => openRecord({ entry: 'fab' })}
          aria-label="记一笔"
        >
          <PlusIcon />
        </button>
        {NAV.slice(2).map(({ to, label, Icon }) => (
          <a
            key={to}
            href={`#${to}`}
            className="tab"
            aria-current={isActive(to, path) ? 'page' : undefined}
          >
            <Icon className="tab__icon" />
            {label}
          </a>
        ))}
      </nav>
    </div>
  )
}
