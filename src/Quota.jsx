import { translateUI } from './i18n.mjs'
import React, { useCallback, useEffect, useState } from 'react'

export const quotaAgents = ['claude', 'codex', 'agy', 'custom']

// 按当前模型挑出要显示在输入框下方的额度。
function visible(rows, agent, model) {
  const m = String(model || '').toLowerCase()
  if (agent === 'claude') return rows.filter((r) => !r.only || m.includes(r.only))
  if (agent === 'agy') {
    const family = /claude|gpt/.test(m) ? /claude|gpt/i : /gemini/i
    const same = rows.filter((r) => family.test(r.group))
    return same.length ? same : rows
  }
  return rows
}

export function useQuota(api, agent, model, busy) {
  const key = agent + (agent === 'custom' ? ':' + model : '')
  const [state, setState] = useState({})
  const load = useCallback(
    async (fresh) => {
      if (!quotaAgents.includes(agent)) return
      const data = await api('quota', { agent, model, fresh }).catch(() => ({ error: 'unavailable' }))
      // 临时查询失败时保留上一次的数字。
      setState((old) => (data.error === 'unavailable' && old.key === key && old.data?.rows ? old : { key, data }))
    },
    [key],
  )
  // 切换助手、任务结束时刷新；页面可见时每分钟刷新一次。
  useEffect(() => {
    load(true)
    const tick = () => document.visibilityState === 'visible' && load()
    const timer = setInterval(tick, 60000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [load, busy])
  return [state.key === key ? state.data : null, load]
}

export function QuotaMeter({ data, agent, model, onClick }) {
  if (!data || !quotaAgents.includes(agent) || ['unsupported', 'missing'].includes(data.error))
    return null
  const rows = data.rows ? visible(data.rows, agent, model) : []
  const low = rows.some((r) => r.percent < 20)
  return (
    <button type="button" className={'quota-meter' + (low ? ' low' : '')} title={translateUI('剩余额度，点击查看详情')} onClick={onClick}>
      {rows.length
        ? rows.map((r) => (r.value ? r.short + ' ' + r.value : r.short + translateUI(' 剩 ') + Math.floor(r.percent) + '%')).join(' · ')
        : translateUI('余量不可用')}
    </button>
  )
}

export function QuotaDetails({ data, title, refresh }) {
  return (
    <>
      <div className="inline">
        <h3>
          {title} {translateUI('余量')}
        </h3>
        <button className="end" onClick={() => refresh(true)}>
          {translateUI('刷新')}
        </button>
      </div>
      {!data ? (
        <p>{translateUI('正在查询额度…')}</p>
      ) : data.error ? (
        <p>{data.error === 'login' ? translateUI('请先登录') : data.error === 'unsupported' ? translateUI('这个模型不支持查询余量') : translateUI('无法获取额度，请稍后重试')}</p>
      ) : (
        <>
          {data.rows.map((r, i) => (
            <section key={i} style={{ marginTop: 18 }}>
              <div className="inline">
                <strong>{r.group || r.name}</strong>
                <span className="end">{r.value || (r.group ? r.name + ' ' : '') + translateUI('剩余 ') + r.percent + '%'}</span>
              </div>
              {!r.value && <progress style={{ width: '100%', height: 12, margin: '10px 0' }} max={100} value={r.percent} />}
              {(r.reset || r.resetText) && <p>{translateUI('重置时间')} · {r.resetText || new Date(r.reset).toLocaleString()}</p>}
            </section>
          ))}
          <p><small>
              {translateUI('更新于')} {new Date(data.at).toLocaleTimeString()}
            </small></p>
        </>
      )}
    </>
  )
}
