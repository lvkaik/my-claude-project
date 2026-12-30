import { useRef, useState } from 'react'
import { DatabaseIcon, DownloadIcon, UploadIcon } from '../../components/Icons'
import { Sheet } from '../../components/Sheet'
import { SubPageHeader } from '../../components/ui'
import { APP_NAME, APP_VERSION } from '../../config'
import { formatBytes } from '../../db/storage-info'
import { toCsvFile } from '../../domain/csv'
import { fileTimestamp, formatDateTime, periodOf, todayStr } from '../../domain/date'
import {
  buildBackupFile,
  parseBackupText,
  ValidationError,
  type BackupSummary,
} from '../../domain/validation'
import { downloadText, readFileAsText } from '../../lib/download'
import { navigate } from '../../lib/router'
import { toast } from '../../lib/toast'
import { useApp } from '../../store/app'
import type { AppData, BackupFile } from '../../types'
import '../../styles/settings.css'

type CsvRange = 'all' | 'month' | 'custom'

/**
 * 数据备份与恢复（PRD §6.6）——本地优先产品的生命线。
 * 导出 JSON 是完整备份（可恢复）；CSV 只是账单明细（给 Excel 用，不能恢复）。
 */
export function BackupPage() {
  const transactions = useApp((s) => s.transactions)
  const categories = useApp((s) => s.categories)
  const budgets = useApp((s) => s.budgets)
  const paymentMethods = useApp((s) => s.paymentMethods)
  const settings = useApp((s) => s.settings)
  const health = useApp((s) => s.health)
  const markBackupDone = useApp((s) => s.markBackupDone)
  const importReplace = useApp((s) => s.importReplace)
  const importMerge = useApp((s) => s.importMerge)
  const clearEverything = useApp((s) => s.clearEverything)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState<'json' | 'csv' | null>(null)
  const [csvRange, setCsvRange] = useState<CsvRange>('all')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [pending, setPending] = useState<{ file: BackupFile; summary: BackupSummary } | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearText, setClearText] = useState('')
  const [busy, setBusy] = useState(false)

  const snapshot = (): AppData => ({
    transactions,
    categories,
    budgets,
    paymentMethods,
    settings,
  })

  const downloadCurrentBackup = (suffix = '') => {
    const file = buildBackupFile(snapshot(), APP_VERSION)
    const name = `${APP_NAME}备份${suffix}_${fileTimestamp()}.json`
    downloadText(name, JSON.stringify(file))
    return name
  }

  const exportJson = async () => {
    if (exporting) return
    setExporting('json')
    // 让「正在导出」先渲染出来，再做序列化
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    try {
      const name = downloadCurrentBackup()
      await markBackupDone()
      toast.show(`已导出 ${name}`)
    } catch {
      toast.error('导出失败，请检查浏览器是否允许下载文件')
    } finally {
      setExporting(null)
    }
  }

  const exportCsv = () => {
    if (exporting) return
    setExporting('csv')
    window.setTimeout(() => {
      try {
        const today = todayStr()
        let start = ''
        let end = ''
        let label = '全部'
        if (csvRange === 'month') {
          start = `${periodOf(today)}-01`
          end = `${periodOf(today)}-31`
          label = periodOf(today).replace('-', '')
        } else if (csvRange === 'custom') {
          start = customStart || ''
          end = customEnd || ''
          label = `${start || '起'}至${end || '今'}`.replace(/-/g, '')
        }
        const list = transactions.filter(
          (t) => (!start || t.date >= start) && (!end || t.date <= end),
        )
        const name = `${APP_NAME}账单_${label}_${fileTimestamp().slice(0, 8)}.csv`
        downloadText(name, toCsvFile(list, categories, paymentMethods), 'text/csv;charset=utf-8')
        toast.show(`已导出 ${name}（${list.length} 笔）`)
      } catch {
        toast.error('导出失败，请检查浏览器是否允许下载文件')
      } finally {
        setExporting(null)
      }
    }, 30)
  }

  const onPickFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // 清空 value，允许连续导入同一个文件
    event.target.value = ''
    if (!file) return
    try {
      const text = await readFileAsText(file)
      const parsed = parseBackupText(text)
      setPending(parsed)
      setConfirmReplace(false)
    } catch (error) {
      // 校验失败时当前数据保持不变（PRD FR-06.13）
      const reason = error instanceof ValidationError ? error.message : '文件无法读取'
      toast.error(`导入失败：${reason}`)
    }
  }

  const runImport = async (mode: 'replace' | 'merge') => {
    if (!pending || busy) return
    setBusy(true)
    try {
      if (mode === 'replace') {
        downloadCurrentBackup('_恢复前')
        await importReplace(pending.file.data)
        toast.show(`已恢复 ${pending.summary.txCount} 笔账单`)
      } else {
        await importMerge(pending.file.data)
        toast.show(`已合并备份中的 ${pending.summary.txCount} 笔账单`)
      }
      setPending(null)
      setConfirmReplace(false)
      navigate('/')
    } catch (error) {
      toast.error(error instanceof Error ? `导入失败：${error.message}` : '导入失败')
    } finally {
      setBusy(false)
    }
  }

  const runClear = async () => {
    if (clearText.trim() !== '清空' || busy) return
    setBusy(true)
    try {
      downloadCurrentBackup('_清空前')
      await clearEverything()
      setClearOpen(false)
      setClearText('')
      toast.show('已清空全部数据，并下载了一份清空前的备份')
      navigate('/')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '清空失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SubPageHeader title="数据备份与恢复" />

      <div className="page">
        <section className="card backup-status" aria-label="备份状态">
          <span className="backup-status__icon" aria-hidden="true">
            <DatabaseIcon />
          </span>
          <div className="backup-status__main">
            <p className="backup-status__title">
              {settings.lastBackupAt ? '上次备份' : '还没有备份过'}
            </p>
            <p className="backup-status__meta">
              {settings.lastBackupAt ? formatDateTime(settings.lastBackupAt) : '建议现在就导出第一份备份'}
              <br />
              {transactions.length} 笔账单 · 占用约 {formatBytes(health?.usage ?? null)}
              {health?.persisted ? ' · 存储已持久化' : ''}
            </p>
          </div>
        </section>

        <div className="settings-group">
          <p className="settings-group__title">导出</p>
          <div className="card settings-card">
            <div className="backup-actions">
              <button
                type="button"
                className="btn btn--primary btn--block"
                onClick={() => void exportJson()}
                disabled={exporting !== null}
              >
                <DownloadIcon />
                {exporting === 'json' ? '正在导出…' : '导出 JSON 备份（完整，可恢复）'}
              </button>
              <p className="backup-hint">
                包含全部账单、分类、支付方式、预算与设置。恢复数据、换设备都靠它。
              </p>

              <hr className="tear" />

              <div className="field">
                <span className="field__label">导出 CSV 账单明细</span>
                <div className="chip-row">
                  {(
                    [
                      ['all', '全部'],
                      ['month', '本月'],
                      ['custom', '自定义'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="chip chip--sm"
                      aria-pressed={csvRange === value}
                      onClick={() => setCsvRange(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {csvRange === 'custom' && (
                  <div className="filter-dates" style={{ marginTop: 8 }}>
                    <input
                      className="input"
                      type="date"
                      value={customStart}
                      max={todayStr()}
                      aria-label="开始日期"
                      onChange={(event) => setCustomStart(event.target.value)}
                    />
                    <input
                      className="input"
                      type="date"
                      value={customEnd}
                      max={todayStr()}
                      aria-label="结束日期"
                      onChange={(event) => setCustomEnd(event.target.value)}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={exportCsv}
                disabled={exporting !== null}
              >
                <DownloadIcon />
                {exporting === 'csv' ? '正在导出…' : '导出 CSV'}
              </button>
              <p className="backup-hint">
                用 Excel 打开不乱码，金额列可直接求和。CSV 只含账单明细，<strong>不能用于恢复</strong>。
              </p>
            </div>
          </div>
        </div>

        <div className="settings-group">
          <p className="settings-group__title">导入与恢复</p>
          <div className="card settings-card">
            <div className="backup-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => void onPickFile(event)}
              />
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon />
                选择 JSON 备份文件
              </button>
              <p className="backup-hint">
                导入前会先校验文件格式与数据版本，并让你选择「覆盖恢复」还是「合并导入」。校验不通过时现有数据不会有任何变化。
              </p>
            </div>
          </div>
        </div>

        <div className="danger-zone">
          <p className="danger-zone__title">清空全部数据</p>
          <p className="danger-zone__text">
            删除这台设备上的全部账单、分类、预算与设置，回到首次使用状态。执行前会自动下载一份当前数据的备份。
          </p>
          <button type="button" className="btn btn--danger btn--sm" onClick={() => setClearOpen(true)}>
            我要清空…
          </button>
        </div>
      </div>

      {/* 导入概要与模式选择 */}
      <Sheet
        open={pending !== null && !confirmReplace}
        onClose={() => setPending(null)}
        title="导入备份"
        footer={
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn btn--ghost grow"
              onClick={() => setConfirmReplace(true)}
              disabled={busy}
            >
              覆盖恢复
            </button>
            <button
              type="button"
              className="btn btn--primary grow"
              onClick={() => void runImport('merge')}
              disabled={busy}
            >
              合并导入
            </button>
          </div>
        }
      >
        {pending && (
          <>
            <div className="import-summary">
              <div className="import-summary__row">
                <span className="import-summary__label">备份时间</span>
                <span className="import-summary__value">
                  {formatDateTime(pending.summary.exportedAt)}
                </span>
              </div>
              <div className="import-summary__row">
                <span className="import-summary__label">账单笔数</span>
                <span className="import-summary__value">{pending.summary.txCount}</span>
              </div>
              <div className="import-summary__row">
                <span className="import-summary__label">时间跨度</span>
                <span className="import-summary__value">
                  {pending.summary.firstDate && pending.summary.lastDate
                    ? `${pending.summary.firstDate} ~ ${pending.summary.lastDate}`
                    : '—'}
                </span>
              </div>
              <div className="import-summary__row">
                <span className="import-summary__label">分类 / 预算</span>
                <span className="import-summary__value">
                  {pending.summary.categoryCount} / {pending.summary.budgetCount}
                </span>
              </div>
            </div>
            <p className="backup-hint" style={{ marginTop: 12 }}>
              <strong>覆盖恢复</strong>：清空当前全部数据后恢复为备份内容（换设备、恢复误删用）。
              <br />
              <strong>合并导入</strong>：保留当前数据，合并备份中的新记录，同一条账单以备份为准。
            </p>
          </>
        )}
      </Sheet>

      {/* 覆盖恢复的二次确认 */}
      <Sheet
        open={pending !== null && confirmReplace}
        onClose={() => setConfirmReplace(false)}
        title="确认覆盖恢复？"
        footer={
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn btn--ghost grow"
              onClick={() => setConfirmReplace(false)}
              disabled={busy}
            >
              返回
            </button>
            <button
              type="button"
              className="btn btn--danger grow"
              onClick={() => void runImport('replace')}
              disabled={busy}
            >
              {busy ? '正在恢复…' : '确认覆盖'}
            </button>
          </div>
        }
      >
        <p className="secondary" style={{ lineHeight: 1.7 }}>
          当前设备上的 <strong>{transactions.length}</strong> 笔账单、分类、预算与设置都会被备份内容替换。
          <br />
          执行前会自动下载一份当前数据的备份，防止误操作导致数据全失。
        </p>
      </Sheet>

      {/* 清空数据：必须输入确认词 */}
      <Sheet
        open={clearOpen}
        onClose={() => {
          setClearOpen(false)
          setClearText('')
        }}
        title="清空全部数据"
        footer={
          <div className="row" style={{ gap: 10 }}>
            <button type="button" className="btn btn--ghost grow" onClick={() => setClearOpen(false)}>
              取消
            </button>
            <button
              type="button"
              className="btn btn--danger grow"
              onClick={() => void runClear()}
              disabled={clearText.trim() !== '清空' || busy}
            >
              {busy ? '正在清空…' : '确认清空'}
            </button>
          </div>
        }
      >
        <div className="editor-form">
          <p className="secondary" style={{ lineHeight: 1.7 }}>
            这会删除这台设备上的全部数据，并回到首次使用状态。执行前会自动下载一份当前数据的备份。
          </p>
          <div className="field">
            <label className="field__label" htmlFor="clear-confirm">
              在下面输入「清空」两个字以确认
            </label>
            <input
              id="clear-confirm"
              className="input"
              value={clearText}
              placeholder="清空"
              autoComplete="off"
              onChange={(event) => setClearText(event.target.value)}
            />
          </div>
        </div>
      </Sheet>
    </>
  )
}
