import { translateUI } from './i18n.mjs'
import React from 'react'
import { pressure } from '../pressure.mjs'
export function ContextMeter({ value, disabled, onChange }) {
  const { actual, percent } = pressure(value)
  const count = value.digest?.count || 0
  const active = value.autoCompact !== false
  return (
    <span className="context-meter">
      <button
        type="button"
        disabled={disabled}
        title={
          (actual
            ? translateUI('模型报告的 Token 用量')
            : translateUI('按本地上下文预算估算')) +
          translateUI(' · 点击执行 /compact')
        }
        onClick={() => onChange()}
      >
        {translateUI('上下文')}
        {actual ? '' : '≈'}
        {percent}
        {translateUI('% · 已压缩')}
        {count}
        {count === 1
          ? translateUI('次').replace(' times', ' time')
          : translateUI('次')}
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={active}
        title={translateUI('达到 70% 时自动压缩，保留完整历史')}
        onClick={() => onChange(!active)}
      >
        {translateUI('自动压缩')}
        {active ? translateUI(' 开') : translateUI(' 关')}
      </button>
    </span>
  )
}
