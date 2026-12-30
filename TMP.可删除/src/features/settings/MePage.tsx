import { useEffect, useState, type ReactNode } from 'react'
import {
  ChevronRightIcon,
  ClockIcon,
  DatabaseIcon,
  HelpIcon,
  InfoIcon,
  ShareIcon,
  TagIcon,
  WalletIcon,
} from '../../components/Icons'
import { Segmented, Switch } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatRelativeDay } from '../../domain/date'
import { formatBytes } from '../../db/storage-info'
import { canPromptInstall, isIOS, isStandalone, promptInstall, subscribeInstall } from '../../lib/pwa'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import type { ThemeMode } from '../../types'
import '../../styles/settings.css'

const CURRENCIES = ['¥', '$', '€', '£', 'HK$', 'NT$']

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
]

/** 「我的」（PRD §5.1）：设置项入口 */
export function MePage() {
  const settings = useApp((s) => s.settings)
  const transactions = useApp((s) => s.transactions)
  const health = useApp((s) => s.health)
  const updateSettings = useApp((s) => s.updateSettings)

  const [installAvailable, setInstallAvailable] = useState(() => canPromptInstall())
  useEffect(() => subscribeInstall(() => setInstallAvailable(canPromptInstall())), [])

  const showIosHint = isIOS() && !isStandalone()

  const patch = (next: Parameters<typeof updateSettings>[0]) => {
    void updateSettings(next).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : '保存设置失败')
    })
  }

  return (
    <>
      <div className="page-header">
        <div className="page-header__inner">
          <h1 className="page-title">我的</h1>
        </div>
      </div>

      <div className="page">
        <section className="card me-summary" aria-label="数据概览">
          <div className="me-summary__item">
            <p className="me-summary__label">账单</p>
            <p className="me-summary__value">{transactions.length} 笔</p>
          </div>
          <div className="me-summary__item">
            <p className="me-summary__label">占用空间</p>
            <p className="me-summary__value">{formatBytes(health?.usage ?? null)}</p>
          </div>
          <div className="me-summary__item">
            <p className="me-summary__label">上次备份</p>
            <p className="me-summary__value">
              {settings.lastBackupAt ? formatRelativeDay(settings.lastBackupAt) : '从未'}
            </p>
          </div>
        </section>

        <div className="settings-group">
          <p className="settings-group__title">账本</p>
          <div className="card settings-card">
            <SettingRow
              to="/me/categories"
              icon={<TagIcon />}
              title="分类管理"
              sub="增删改、排序、停用"
            />
            <SettingRow
              to="/me/payment-methods"
              icon={<WalletIcon />}
              title="支付方式"
              sub="现金、微信、支付宝……"
            />
            <SettingRow
              to="/me/backup"
              icon={<DatabaseIcon />}
              title="数据备份与恢复"
              sub={settings.lastBackupAt ? '导出、导入、清空' : '强烈建议先导出一次备份'}
            />
            <SettingRow
              to="/me/stats"
              icon={<ClockIcon />}
              title="使用统计"
              sub="你的记账习惯，只在本机计算"
            />
          </div>
        </div>

        <div className="settings-group">
          <p className="settings-group__title">外观</p>
          <div className="card settings-card">
            <div className="setting-block">
              <p className="setting-block__label">货币符号</p>
              <p className="setting-block__hint">只影响显示，已记录的金额数值不变。</p>
              <div className="setting-block__control chip-row">
                {CURRENCIES.map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    className="chip num"
                    aria-pressed={settings.currencySymbol === symbol}
                    onClick={() => patch({ currencySymbol: symbol })}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </div>
            <div className="setting-block">
              <p className="setting-block__label">主题</p>
              <div className="setting-block__control">
                <Segmented
                  value={settings.theme}
                  options={THEME_OPTIONS}
                  onChange={(theme) => patch({ theme })}
                  label="主题"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="settings-group">
          <p className="settings-group__title">隐私</p>
          <div className="card settings-card">
            <div className="setting-row" style={{ cursor: 'default' }}>
              <div className="setting-row__main">
                <span className="setting-row__title">匿名统计</span>
                <span className="setting-row__sub">
                  默认关闭。开启后只记录「记一笔用了多久」这类聚合事件，不含金额、备注、分类与日期。
                  当前版本没有统计服务器，数据不会离开这台设备。
                </span>
              </div>
              <Switch
                checked={settings.anonymousStatsEnabled}
                onChange={(next) => patch({ anonymousStatsEnabled: next })}
                label="匿名统计"
              />
            </div>
          </div>
        </div>

        {(installAvailable || showIosHint) && (
          <div className="settings-group">
            <p className="settings-group__title">安装</p>
            <div className="card settings-card">
              {installAvailable ? (
                <button
                  type="button"
                  className="setting-row"
                  onClick={() => {
                    void promptInstall().catch(() => {
                      toast.error('无法打开安装面板')
                    })
                  }}
                >
                  <span className="setting-row__icon">
                    <ShareIcon />
                  </span>
                  <span className="setting-row__main">
                    <span className="setting-row__title">添加到主屏幕</span>
                    <span className="setting-row__sub">全屏启动，断网也能记账</span>
                  </span>
                  <ChevronRightIcon className="setting-row__chevron" />
                </button>
              ) : (
                <div className="setting-row" style={{ cursor: 'default' }}>
                  <span className="setting-row__icon">
                    <ShareIcon />
                  </span>
                  <span className="setting-row__main">
                    <span className="setting-row__title">添加到主屏幕</span>
                    <span className="setting-row__sub">
                      iPhone：点浏览器底部的「分享」按钮，选择「添加到主屏幕」。
                    </span>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="settings-group">
          <p className="settings-group__title">关于</p>
          <div className="card settings-card">
            <SettingRow to="/me/about" icon={<InfoIcon />} title="关于" sub={`${APP_NAME} 的版本与隐私说明`} />
            <SettingRow to="/me/help" icon={<HelpIcon />} title="帮助" sub="常见问题" />
          </div>
        </div>
      </div>
    </>
  )
}

function SettingRow({
  to,
  icon,
  title,
  sub,
  value,
}: {
  to: string
  icon: ReactNode
  title: string
  sub?: string
  value?: string
}) {
  return (
    <a className="setting-row" href={`#${to}`}>
      <span className="setting-row__icon">{icon}</span>
      <span className="setting-row__main">
        <span className="setting-row__title">{title}</span>
        {sub && <span className="setting-row__sub">{sub}</span>}
      </span>
      {value && <span className="setting-row__value">{value}</span>}
      <ChevronRightIcon className="setting-row__chevron" />
    </a>
  )
}
