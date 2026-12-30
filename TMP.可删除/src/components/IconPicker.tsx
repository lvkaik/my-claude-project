import { useState } from 'react'
import { EMOJI_GROUPS } from '../domain/emoji'

interface IconPickerProps {
  value: string
  onChange: (icon: string) => void
  /** 预设图标来源；默认用分类的全量分组 */
  groups?: readonly { label: string; emojis: readonly string[] }[]
}

/** 图标选择器：按主题分组的预设 emoji + 自定义输入（PRD FR-03.10 / FR-03.11） */
export function IconPicker({ value, onChange, groups = EMOJI_GROUPS }: IconPickerProps) {
  const [custom, setCustom] = useState('')

  const applyCustom = () => {
    const icon = Array.from(custom.trim())[0]
    if (icon) onChange(icon)
    setCustom('')
  }

  return (
    <div className="icon-picker">
      <div className="icon-picker__current">
        <span className="cat-badge cat-badge--lg" aria-hidden="true">
          {value}
        </span>
        <label className="icon-picker__custom">
          <input
            className="input"
            value={custom}
            placeholder="或直接输入任意 emoji"
            aria-label="自定义图标"
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyCustom()
              }
            }}
          />
        </label>
        {custom.trim() && (
          <button type="button" className="btn btn--sm btn--ghost" onClick={applyCustom}>
            使用
          </button>
        )}
      </div>

      <div className="icon-picker__groups">
        {groups.map((group) => (
          <div key={group.label} className="icon-picker__group">
            <p className="icon-picker__label">{group.label}</p>
            <div className="icon-picker__grid">
              {group.emojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="icon-picker__item"
                  aria-pressed={value === emoji}
                  aria-label={`图标 ${emoji}`}
                  onClick={() => onChange(emoji)}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
