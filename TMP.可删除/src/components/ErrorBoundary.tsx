import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/**
 * 渲染出错时的兜底。
 * 本地优先的应用没有服务端可以汇报错误，所以这里只做两件事：告诉用户数据没丢、给一个刷新入口。
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[简账] 渲染出错', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="page" style={{ paddingTop: 48 }}>
        <div className="empty">
          <p className="empty__title">页面出了点问题</p>
          <p className="empty__text">
            你的账本数据保存在本机，没有受影响。刷新页面通常就能恢复；如果反复出现，请先到「数据备份与恢复」导出备份。
          </p>
          <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
            刷新页面
          </button>
        </div>
      </div>
    )
  }
}
