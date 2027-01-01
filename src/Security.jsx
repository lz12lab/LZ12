// 设置里的“登录与安全”：两步验证、退出登录、最近的登录记录
import React, { useState, useEffect } from 'react'
import { translateUI, language } from './i18n.mjs'

async function call(action, body = {}) {
  const r = await fetch('/auth/' + action, { method: 'POST', headers: { 'X-LZ12': '1' }, body: JSON.stringify(body) })
  const data = await r.json()
  if (r.ok) return data
  if (data.error === 'signin') location.reload()
  const text = {
    locked: translateUI('尝试次数过多，请稍后再试'),
    wrong: translateUI('密码或验证码不对'),
    code: translateUI('验证码不对'),
    expired: translateUI('设置已超时，请重新开始'),
    network: translateUI('这个入口无法修改'),
  }[data.error]
  throw Error(text || translateUI('请求失败'))
}

export default function Security() {
  const [info, setInfo] = useState(null),
    [mode, setMode] = useState(''),
    [setup, setSetup] = useState(null),
    [password, setPassword] = useState(''),
    [code, setCode] = useState(''),
    [change, setChange] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const load = () => call('info').then(setInfo, (e) => setError(e.message))
  useEffect(() => {
    load()
  }, [])
  function reset(next = '') {
    setMode(next)
    setSetup(null)
    setPassword('')
    setCode('')
    setChange(null)
    setError('')
  }
  async function run(task) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }
  function submit(e) {
    e.preventDefault()
    run(async () => {
      if (mode === 'off') await call('totp-off', { password, code })
      else if (!setup) return setSetup(await call('totp-start', { password }))
      else await call('totp-confirm', { code })
      reset()
      await load()
    })
  }
  const leave = (action) =>
    run(async () => {
      await call(action)
      location.reload()
    })
  if (!info) return error ? <small>{error}</small> : null
  const NAMES = { local: translateUI('仅本机'), lan: translateUI('局域网'), tailscale: 'Tailscale' }
  function saveNetwork(e) {
    e.preventDefault()
    run(async () => {
      await call('network', { password, kind: change.kind, on: !change.on })
      reset()
      await new Promise((r) => setTimeout(r, 900))
      await load()
    })
  }
  const codeInput = (
    <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder={translateUI('6 位动态验证码')} />
  )
  return (
    <div className="security">
      <hr />
      <h4>{translateUI('登录与安全')}</h4>
      {!info.enabled ? (
        <small>{translateUI('还没有设置登录密码，内网设备都能打开面板。在本机终端运行：')} <code>~/.local/bin/lz12-passwd</code></small>
      ) : (
        <>
          <div className="securityRow">
            <span>{translateUI('两步验证')}</span>
            <small>{info.totp ? translateUI('已开启') : translateUI('未开启')}</small>
            <button type="button" onClick={() => reset(mode ? '' : info.totp ? 'off' : 'on')}>
              {mode ? translateUI('取消') : info.totp ? translateUI('停用') : translateUI('开启')}
            </button>
          </div>
          {mode && (
            <form onSubmit={submit}>
              {setup ? (
                <>
                  <small>{translateUI('用 Google Authenticator 等 App 扫描二维码，再输入它显示的 6 位数字。')}</small>
                  <img alt="QR" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(setup.qr)} />
                  <small>{translateUI('扫不了时手动输入密钥：')}<code>{setup.secret}</code></small>
                  {codeInput}
                </>
              ) : (
                <>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder={translateUI('面板登录密码')} />
                  {mode === 'off' && codeInput}
                </>
              )}
              <button className="primary" disabled={busy}>{translateUI('确认')}</button>
            </form>
          )}
          {error && <small className="failed">{error}</small>}
          <h4>{translateUI('网络访问')}</h4>
          {info.network.map((n) => (
            <React.Fragment key={n.kind}>
              <label className="securityRow">
                <span>{NAMES[n.kind]}</span>
                {n.primary && <small>{translateUI('主入口')}</small>}
                {n.current && <small>{translateUI('正在使用')}</small>}
                <input
                  type="checkbox"
                  checked={n.on}
                  disabled={n.primary || busy}
                  onChange={() => {
                    if (n.current && n.on && !confirm(translateUI('你正通过这个入口访问，关闭后当前页面会断开。继续？'))) return
                    reset()
                    setChange(n)
                  }}
                />
              </label>
              {n.on && (
                <small>
                  {n.urls.length ? n.urls.map((u) => <code key={u}>{u} </code>) : translateUI('本机没有可用的地址')}
                </small>
              )}
              {n.kind === 'lan' && (n.on || change?.kind === 'lan') && (
                <small className="failed">{translateUI('局域网走明文 HTTP，同一网络里的人可能截获密码和内容。只在可信网络开启。')}</small>
              )}
              {change?.kind === n.kind && (
                <form onSubmit={saveNetwork}>
                  <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder={translateUI('面板登录密码')} />
                  <button className="primary" disabled={busy}>
                    {change.on ? translateUI('确认关闭') : translateUI('确认开启')}
                  </button>
                </form>
              )}
            </React.Fragment>
          ))}
          <div className="securityRow">
            <span>{translateUI('已登录设备')}</span>
            <small>{info.devices}</small>
            <button type="button" onClick={() => leave('logout')}>{translateUI('退出登录')}</button>
            <button type="button" onClick={() => confirm(translateUI('让所有设备（包括这台）退出登录？')) && leave('logout-all')}>{translateUI('全部下线')}</button>
          </div>
          <details>
            <summary>{translateUI('最近的登录记录')}</summary>
            {info.log.map((x, i) => (
              <small key={i}>
                {new Date(x.time).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US')} · {x.ip} · {x.ok ? translateUI('成功') : translateUI('失败')}
              </small>
            ))}
          </details>
        </>
      )}
    </div>
  )
}
