import { useMemo } from 'react'
import { SubPageHeader } from '../../components/ui'
import { formatFullDate } from '../../domain/date'
import { calcUsageStats } from '../../domain/stats'
import { useToday } from '../../lib/useToday'
import { useApp } from '../../store/app'
import '../../styles/settings.css'

/**
 * 本地使用统计（PRD §9.2 方案一）。
 * 全部在本机计算与展示，不上传。「本周记账天数」直接对应北极星指标。
 */
export function StatsPage() {
  const today = useToday()
  const transactions = useApp((s) => s.transactions)
  const durations = useApp((s) => s.usage.recordDurations)

  const stats = useMemo(
    () => calcUsageStats(transactions, today, durations),
    [transactions, today, durations],
  )

  const medianText =
    stats.medianDurationMs === null
      ? '—'
      : stats.medianDurationMs >= 1000
        ? `${(stats.medianDurationMs / 1000).toFixed(1)}`
        : `${stats.medianDurationMs}`

  return (
    <>
      <SubPageHeader title="使用统计" />

      <div className="page">
        <div className="stat-grid">
          <section className="card stat-tile stat-tile--hero">
            <p className="stat-tile__label">本周记账天数（周一至今）</p>
            <p className="stat-tile__value">
              {stats.weekDays}
              <span className="stat-tile__unit">/ 7 天</span>
            </p>
          </section>

          <section className="card stat-tile">
            <p className="stat-tile__label">当前连续</p>
            <p className="stat-tile__value">
              {stats.currentStreak}
              <span className="stat-tile__unit">天</span>
            </p>
          </section>
          <section className="card stat-tile">
            <p className="stat-tile__label">最长连续</p>
            <p className="stat-tile__value">
              {stats.longestStreak}
              <span className="stat-tile__unit">天</span>
            </p>
          </section>

          <section className="card stat-tile">
            <p className="stat-tile__label">累计记账天数</p>
            <p className="stat-tile__value">
              {stats.totalDays}
              <span className="stat-tile__unit">天</span>
            </p>
          </section>
          <section className="card stat-tile">
            <p className="stat-tile__label">累计记账笔数</p>
            <p className="stat-tile__value">
              {stats.totalCount}
              <span className="stat-tile__unit">笔</span>
            </p>
          </section>

          <section className="card stat-tile">
            <p className="stat-tile__label">单笔耗时中位数</p>
            <p className="stat-tile__value">
              {medianText}
              <span className="stat-tile__unit">
                {stats.medianDurationMs === null
                  ? ''
                  : stats.medianDurationMs >= 1000
                    ? '秒'
                    : '毫秒'}
              </span>
            </p>
          </section>
          <section className="card stat-tile">
            <p className="stat-tile__label">已记账月数</p>
            <p className="stat-tile__value">
              {stats.monthsCount}
              <span className="stat-tile__unit">个月</span>
            </p>
          </section>
        </div>

        <div className="settings-group">
          <p className="settings-group__title">近 30 天</p>
          <div className="card settings-card">
            <div className="setting-block">
              <p className="setting-block__label">
                {stats.firstDate ? `从 ${formatFullDate(stats.firstDate)} 开始记账` : '还没有记账记录'}
              </p>
              <div className="cal" role="img" aria-label="近 30 天记账打卡日历">
                {stats.calendar.map((day) => (
                  <span
                    key={day.date}
                    className={`cal__cell ${
                      day.count >= 3 ? 'cal__cell--3' : day.count === 2 ? 'cal__cell--2' : day.count === 1 ? 'cal__cell--1' : ''
                    }`}
                    title={`${day.date}：${day.count} 笔`}
                  >
                    {Number.parseInt(day.date.slice(8, 10), 10)}
                  </span>
                ))}
              </div>
              <div className="cal-legend">
                <span>少</span>
                <span className="cal-legend__swatch" style={{ background: 'var(--paper-2)' }} />
                <span
                  className="cal-legend__swatch"
                  style={{ background: 'color-mix(in srgb, var(--accent) 30%, var(--surface))' }}
                />
                <span
                  className="cal-legend__swatch"
                  style={{ background: 'color-mix(in srgb, var(--accent) 60%, var(--surface))' }}
                />
                <span className="cal-legend__swatch" style={{ background: 'var(--accent)' }} />
                <span>多</span>
                <span style={{ marginLeft: 'auto' }}>颜色越深，当天记得越多</span>
              </div>
            </div>
          </div>
        </div>

        <p className="backup-hint" style={{ marginTop: 14 }}>
          这些数据只在这台设备上计算与展示，不会上传。它们同时也是习惯养成的正反馈：连续记账本身就是成果。
        </p>
      </div>
    </>
  )
}
