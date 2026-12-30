import { useMemo } from 'react'
import { AlertIcon, CheckIcon } from '../../components/Icons'
import { Banner, Progress } from '../../components/ui'
import { BACKUP_FIRST_REMIND_DAYS, BACKUP_REMIND_DAYS, BACKUP_SNOOZE_DAYS } from '../../config'
import { budgetStatusLabel, calcBudgetView, resolveBudget } from '../../domain/budget'
import { daysBetween, formatPeriodLabel, monthEnd, monthStart } from '../../domain/date'
import { formatCents, formatMoney } from '../../domain/money'
import { monthSummary } from '../../domain/reports'
import { navigate } from '../../lib/router'
import { useApp } from '../../store/app'
import { useUi } from '../../store/ui'
import { useToday } from '../../lib/useToday'

/** 月度概览卡：突出支出，收入与结余放在次要位置（PRD §12 Q8） */
export function MonthOverview({ period, today }: { period: string; today: string }) {
  const transactions = useApp((s) => s.transactions)
  const symbol = useApp((s) => s.settings.currencySymbol)
  const openRecord = useUi((s) => s.openRecord)

  const summary = useMemo(() => monthSummary(transactions, period, today), [transactions, period, today])

  return (
    <section className="card overview" aria-label="月度概览">
      <div className="row-between">
        <p className="overview__label">{formatPeriodLabel(period)} · 支出</p>
        <button
          type="button"
          className="btn btn--text btn--sm"
          onClick={() => openRecord({ entry: 'home' })}
        >
          记一笔
        </button>
      </div>
      <div className="overview__hero">
        <span className="overview__symbol">{symbol}</span>
        <span className="overview__amount">{formatCents(summary.expense)}</span>
      </div>
      <hr className="tear" />
      <div className="overview__stats">
        <div className="overview__stat">
          <p className="overview__stat-label">收入</p>
          <p className="overview__stat-value income">{formatMoney(summary.income, symbol)}</p>
        </div>
        <div className="overview__stat">
          <p className="overview__stat-label">结余</p>
          <p className="overview__stat-value">{formatMoney(summary.balance, symbol)}</p>
        </div>
        <div className="overview__stat">
          <p className="overview__stat-label">笔数</p>
          <p className="overview__stat-value">{summary.txCount} 笔</p>
        </div>
      </div>
    </section>
  )
}

/** 预算进度卡（PRD §6.4）：已用 / 剩余 / 剩余日均可用，点击进入预算详情 */
export function BudgetCard({ period, today }: { period: string; today: string }) {
  const transactions = useApp((s) => s.transactions)
  const budgets = useApp((s) => s.budgets)
  const settings = useApp((s) => s.settings)
  const updateSettings = useApp((s) => s.updateSettings)
  const symbol = settings.currencySymbol

  const resolved = useMemo(() => resolveBudget(budgets, period, null), [budgets, period])

  const used = useMemo(() => {
    const start = monthStart(period)
    const end = monthEnd(period)
    let total = 0
    for (const t of transactions) {
      if (t.type === 'expense' && t.date >= start && t.date <= end) total += t.amount
    }
    return total
  }, [transactions, period])

  const view = resolved
    ? calcBudgetView(resolved.budget.amount, used, period, today, resolved.inheritedFrom)
    : null

  if (!view) {
    return (
      <section className="card budget-card" aria-label="预算">
        <div className="budget-card__empty">
          <span>还没设置月度预算</span>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => navigate('/budget')}>
            设置月度预算
          </button>
        </div>
      </section>
    )
  }

  const percent = Math.round(view.ratio * 1000) / 10
  const statusClass = view.status === 'normal' ? '' : `budget-card--${view.status}`
  // 达到 80% 提示一次，查看后同一预算周期内不再重复（PRD FR-04.11）
  const showAlert = view.status !== 'normal' && settings.budgetAlertShownPeriod !== period

  return (
    <section className={`card budget-card ${statusClass}`} aria-label="预算进度">
      <button
        type="button"
        className="budget-card__link"
        onClick={() => navigate('/budget')}
        aria-label="查看预算详情"
      >
        <div className="budget-card__head">
          <span className="budget-card__title">
            预算进度{view.inheritedFrom ? ' · 沿用上月' : ''}
          </span>
          <span
            className={`budget-card__status ${
              view.status === 'normal' ? '' : `budget-card__status--${view.status}`
            }`}
          >
            {view.status === 'normal' ? <CheckIcon /> : <AlertIcon />}
            {budgetStatusLabel(view.status)} · {percent}%
          </span>
        </div>
        <Progress ratio={view.ratio} status={view.status} label="月度预算使用进度" />
        <div className="budget-card__figures">
          <span>
            已用 <b>{formatMoney(view.used, symbol)}</b>
          </span>
          <span>
            {view.remaining >= 0 ? '剩余' : '超出'}{' '}
            <b>{formatMoney(Math.abs(view.remaining), symbol)}</b>
          </span>
        </div>
        {view.status === 'over' ? (
          <p className="budget-card__daily budget-card__daily--over">
            已超支 <b>{formatMoney(view.overAmount, symbol)}</b>
          </p>
        ) : view.dailyAvailable !== null ? (
          <p className="budget-card__daily">
            剩余 {view.remainingDays} 天 · 日均可用{' '}
            <b>{formatMoney(view.dailyAvailable, symbol)}</b>
          </p>
        ) : (
          <p className="budget-card__daily">这个月已经结束</p>
        )}
      </button>

      {showAlert && (
        <div className="budget-card__alert" role="status">
          <AlertIcon />
          <div className="grow">
            <p>
              {view.status === 'over'
                ? `本月支出已经超过预算 ${formatMoney(view.overAmount, symbol)}。`
                : `本月预算已用 ${percent}%，快到上限了。`}
            </p>
            <button
              type="button"
              className="btn btn--text btn--sm"
              onClick={() => void updateSettings({ budgetAlertShownPeriod: period })}
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/** 备份提醒条（PRD FR-06.16 / FR-06.17） */
export function BackupReminder() {
  const settings = useApp((s) => s.settings)
  const transactions = useApp((s) => s.transactions)
  const dismiss = useApp((s) => s.dismissBackupReminder)
  const today = useToday()

  const firstDate = useMemo(
    () => transactions.reduce((min, t) => (min === '' || t.date < min ? t.date : min), ''),
    [transactions],
  )

  const visible = useMemo(() => {
    const now = Date.now()
    if (
      settings.backupRemindDismissedAt &&
      now - settings.backupRemindDismissedAt < BACKUP_SNOOZE_DAYS * 86_400_000
    ) {
      return false
    }
    if (settings.lastBackupAt) {
      return now - settings.lastBackupAt >= BACKUP_REMIND_DAYS * 86_400_000
    }
    if (!firstDate) return false
    return daysBetween(firstDate, today) >= BACKUP_FIRST_REMIND_DAYS
  }, [settings.backupRemindDismissedAt, settings.lastBackupAt, firstDate, today])

  if (!visible) return null

  return (
    <Banner
      tone="warning"
      title="你的数据只保存在这台设备上"
      actions={
        <>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => navigate('/me/backup')}>
            立即备份
          </button>
          <button type="button" className="btn btn--sm btn--text" onClick={() => void dismiss()}>
            稍后提醒
          </button>
        </>
      }
    >
      建议定期导出备份，清理浏览器数据或换手机都不会丢账。
    </Banner>
  )
}
