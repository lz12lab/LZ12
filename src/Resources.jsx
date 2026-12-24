import { language } from './i18n.mjs'
const zh = language === 'zh'
import React, { useState, useEffect } from 'react'
import { api } from './panels'
import './resources.css'

const units = [
  ['cpu', 'CPU'],
  ['memory', zh ? '内存' : 'RAM'],
  ['disk', zh ? '磁盘' : 'Disk'],
]
const size = (bytes) => (bytes / 1073741824).toFixed(1) + ' GiB'
export default function Resources({ online }) {
  const [stats, set] = useState(null)
  useEffect(() => {
    if (!online) {
      set(null)
      return
    }
    let timer,
      active = true,
      busy = false
    async function update() {
      clearTimeout(timer)
      if (!active || document.hidden || busy) return
      busy = true
      const next = await api('resources').catch(() => null)
      busy = false
      if (!active) return
      set(next)
      if (!document.hidden) timer = setTimeout(update, 4000)
    }
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      active = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [online])
  return (
    <div
      className="hostMeters"
      role="group"
      aria-label={zh ? '服务器资源' : 'Server resources'}
    >
      {units.map(([key, label]) => {
        const metric = online && stats?.[key]
        const n = metric?.percent
        const value = n == null ? '—' : n + '%'
        const title =
          label +
          (zh ? '使用率 ' : ' usage ') +
          value +
          (metric?.total
            ? (zh ? ' · 可用 ' : ' · Free ') +
              size(metric.free) +
              (zh ? ' / 共 ' : ' / Total ') +
              size(metric.total)
            : '')
        return (
          <div
            key={key}
            className="hostMeter"
            title={title}
            aria-label={title}
            role="img"
          >
            <div>
              {label}
              <span>{value}</span>
            </div>
            <div className="hostTrack">
              <div
                style={{
                  width: (n ?? 0) + '%',
                  background:
                    n >= 90 ? '#dc554e' : n >= 75 ? '#d59222' : undefined,
                }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
