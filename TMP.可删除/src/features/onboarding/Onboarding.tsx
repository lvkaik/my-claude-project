import { useState } from 'react'
import { AlertIcon, ShareIcon, ShieldIcon, SparkIcon } from '../../components/Icons'
import { APP_NAME } from '../../config'
import { currentPeriod } from '../../domain/date'
import { parseYuanToCents } from '../../domain/money'
import { isIOS, isStandalone } from '../../lib/pwa'
import { useApp } from '../../store/app'
import '../../styles/onboarding.css'

/**
 * 首次使用引导（PRD §6.8）：欢迎 + 隐私说明 → 设置月度预算（可跳过）→ 数据安全提醒。
 * 每一步都能跳过，跳过后预算仍可在「预算」页设置。
 */
export function Onboarding() {
  const updateSettings = useApp((s) => s.updateSettings)
  const setBudget = useApp((s) => s.setBudget)
  const symbol = useApp((s) => s.settings.currencySymbol)

  const [step, setStep] = useState(0)
  const [budgetText, setBudgetText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const finish = async () => {
    if (saving) return
    setSaving(true)
    try {
      await updateSettings({ onboarded: true })
    } finally {
      setSaving(false)
    }
  }

  const saveBudget = async () => {
    const cents = parseYuanToCents(budgetText)
    if (cents === null || cents <= 0) {
      setError('请输入大于 0 的金额，最多两位小数')
      return
    }
    setSaving(true)
    try {
      await setBudget(currentPeriod(), null, cents)
      setStep(2)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const showInstallHint = isIOS() && !isStandalone()

  return (
    <div className="onboard">
      <div className="onboard__top">
        <span className="onboard__brand">{APP_NAME}</span>
        <button type="button" className="btn btn--text" onClick={() => void finish()}>
          跳过
        </button>
      </div>

      <div className="onboard__body">
        {step === 0 && (
          <>
            <div className="onboard__seal" aria-hidden="true">
              账
            </div>
            <h1 className="onboard__title">{APP_NAME}，你的随手记账本。</h1>
            <div className="onboard__points">
              <div className="onboard__point">
                <span className="onboard__point-icon">
                  <ShieldIcon />
                </span>
                <span>
                  你的账本数据<strong>只保存在这台设备上</strong>，不会上传到任何服务器。
                </span>
              </div>
              <div className="onboard__point">
                <span className="onboard__point-icon">
                  <SparkIcon />
                </span>
                <span>我们不注册、不登录、不收集你的任何消费信息。</span>
              </div>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="onboard__title">给自己定个每月的花钱上限</h1>
            <p className="onboard__text">超支时会提醒你。随时可以在「预算」里修改，也可以先跳过。</p>
            <label className="onboard__budget">
              <span className="onboard__budget-symbol">{symbol}</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0"
                value={budgetText}
                autoFocus
                aria-label="月度预算"
                onChange={(event) => {
                  setBudgetText(event.target.value)
                  setError(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void saveBudget()
                }}
              />
            </label>
            {error && <p className="onboard__error">{error}</p>}
          </>
        )}

        {step === 2 && (
          <>
            <span className="onboard__point-icon" aria-hidden="true">
              <AlertIcon />
            </span>
            <h1 className="onboard__title">数据只存在本机，记得定期备份</h1>
            <p className="onboard__text">
              清理浏览器数据、卸载浏览器或更换手机，都会导致账本丢失。建议每月在「我的 → 数据备份与恢复」里导出一次备份。
            </p>
            {showInstallHint && (
              <p className="onboard__hint">
                <ShareIcon />
                <span>
                  iPhone 用户：点浏览器底部的「分享」按钮，选择「添加到主屏幕」，就能像原生应用一样全屏使用。
                </span>
              </p>
            )}
          </>
        )}
      </div>

      <div className="onboard__footer">
        <div className="onboard__dots" role="img" aria-label={`第 ${step + 1} 步，共 3 步`}>
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className="onboard__dot"
              aria-current={index === step ? 'step' : undefined}
            />
          ))}
        </div>

        {step === 0 && (
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={() => setStep(1)}>
            开始
          </button>
        )}
        {step === 1 && (
          <>
            <button
              type="button"
              className="btn btn--primary btn--lg btn--block"
              onClick={() => void saveBudget()}
              disabled={saving}
            >
              设置预算
            </button>
            <button type="button" className="btn btn--text btn--block" onClick={() => setStep(2)}>
              以后再说
            </button>
          </>
        )}
        {step === 2 && (
          <button
            type="button"
            className="btn btn--primary btn--lg btn--block"
            onClick={() => void finish()}
            disabled={saving}
          >
            我知道了
          </button>
        )}
      </div>
    </div>
  )
}
