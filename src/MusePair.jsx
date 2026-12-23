import { translateUI } from './i18n.mjs'
import React, { useRef, useEffect, useState } from 'react'
export default function MusePair({ refresh }) {
  const url = new URL(location.origin)
  url.pathname = document.documentElement.lang === 'zh-CN' ? '/zh' : '/'
  url.port = '3004'
  url.hash = document.documentElement.dataset.theme
  const frame = useRef(null)
  const [height, resize] = useState(300)
  useEffect(() => {
    function receive(event) {
      if (
        event.origin !== url.origin ||
        event.source !== frame.current?.contentWindow
      )
        return
      const data = event.data
      if (data?.type === 'museSize' && Number.isFinite(data.height))
        resize(Math.min(750, Math.max(80, data.height + 6)))
      if (data?.type === 'museChanged') refresh()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [refresh, url.origin])
  return (
    <>
      <h3>{translateUI('Muse AI · 配对')}</h3>
      <iframe
        ref={frame}
        title={translateUI('Muse AI 配对')}
        src={url.href}
        referrerPolicy="no-referrer"
        style={{ display: 'block', border: 0, width: '100%', height }}
      />
      <a href={url.href} target="_blank" rel="noreferrer">
        {translateUI('在独立页面打开 ↗')}
      </a>
    </>
  )
}
