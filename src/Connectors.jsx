import { translateUI } from './i18n.mjs'
import React, { useState, useEffect } from 'react'
import {
  GitBranch,
  Mail,
  HardDrive,
  CalendarDays,
  Cable,
  ChevronRight,
  ArrowLeft,
  Trash2,
  RefreshCw,
} from 'lucide-react'
import { api, name, Icon } from './panels'
const providers = {
  github: [GitBranch, 'GitHub', translateUI('仓库、Issue 和 Pull Request')],
  gmail: [Mail, 'Gmail', translateUI('搜索、阅读和发送邮件')],
  drive: [
    HardDrive,
    'Google Drive',
    translateUI('查找文件、读取文本和新建文件夹'),
  ],
  calendar: [
    CalendarDays,
    'Google Calendar',
    translateUI('查看和创建主日历日程'),
  ],
  mcp: [Cable, translateUI('自定义 MCP'), 'HTTPS · Streamable HTTP'],
}
export default function Connectors({ cwd, items, setItems, username }) {
  const [kind, select] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [link, setLink] = useState(''),
    [notice, say] = useState(''),
    [oauth, auth] = useState(true),
    [alias, setAlias] = useState('')
  const google = ['gmail', 'drive', 'calendar'].includes(kind)
  function pick(k) {
    select(k)
    setAlias(k)
    warn('')
    say('')
    setLink('')
    auth(true)
  }
  async function act(data, message) {
    if (busy) return
    wait(true)
    warn('')
    say('')
    try {
      const v = await api('connectors', { path: cwd, ...data })
      if (v.url) {
        setLink(v.url)
        return
      }
      setItems(v.items)
      if (data.op === 'add') pick('')
      say(message || '')
    } catch (e) {
      warn(e.message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!link) return
    let live = true
    const timer = setInterval(async () => {
      try {
        const v = await api('connectors', { op: 'list', path: cwd })
        if (live && v.items.some((c) => c.name === alias)) {
          setItems(v.items)
          pick('')
          say(translateUI('已授权并连接'))
        }
      } catch {}
    }, 2200)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [link])
  const field = (key, label, password = false, required = true) => (
    <label>
      {label}
      <input
        name={key}
        required={required}
        autoComplete="off"
        type={password ? 'password' : 'text'}
      />
    </label>
  )
  return (
    <div className="hub">
      <h3>{translateUI('连接器')}</h3>
      <p>
        {translateUI('当前项目 ·')}
        {name(cwd)}
        {translateUI('共用于 Codex、Claude Code 和 Antigravity')}
      </p>
      {notice && <p role="status">{notice}</p>}
      {!kind ? (
        <>
          {items.map((c) => {
            const [I, title] = providers[c.kind]
            return (
              <section key={c.id}>
                <div className="inline">
                  <I size={18} />
                  <b>@{c.name}</b>
                  <small>
                    {c.write ? translateUI('读写') : translateUI('只读')}
                  </small>
                  <div className="end" />
                  <button
                    disabled={busy}
                    aria-pressed={c.enabled}
                    onClick={() =>
                      act({ id: c.id, op: 'enable', value: !c.enabled })
                    }
                  >
                    {c.enabled ? translateUI('停用') : translateUI('启用')}
                  </button>
                  <Icon
                    title={translateUI('测试连接')}
                    icon={RefreshCw}
                    disabled={busy}
                    onClick={() =>
                      act(
                        { op: 'test', id: c.id },
                        translateUI('测试通过，工具列表已刷新'),
                      )
                    }
                  />
                  <Icon
                    title={translateUI('移除连接器')}
                    icon={Trash2}
                    disabled={busy}
                    onClick={() =>
                      confirm(
                        translateUI('移除 @') +
                          c.name +
                          translateUI(
                            ' 的本地凭据及配置？远端授权需在服务商处撤销。',
                          ),
                      ) && act({ op: 'remove', id: c.id })
                    }
                  />
                </div>
                <div className="inline">
                  <small>
                    {c.host || title} ·{' '}
                    {c.global
                      ? translateUI('所有项目')
                      : c.here
                        ? translateUI('当前项目')
                        : translateUI('其他项目')}
                  </small>
                  <button
                    disabled={busy}
                    onClick={() => {
                      const global = !c.global && c.here
                      if (
                        confirm(
                          global
                            ? translateUI('允许所有项目使用此连接器？')
                            : translateUI('只允许当前项目使用此连接器？'),
                        )
                      )
                        act({ op: 'scope', id: c.id, global })
                    }}
                  >
                    {c.global || !c.here
                      ? translateUI('仅当前项目')
                      : translateUI('设为全局')}
                  </button>
                </div>
                <details>
                  <summary>
                    {c.tools.length}
                    {translateUI('个工具')}
                  </summary>
                  {c.tools.map((t) => (
                    <div key={t}>{t}</div>
                  ))}
                </details>
              </section>
            )
          })}
          <hr />
          <p>{translateUI('添加连接器')}</p>
          {Object.entries(providers).map(([k, [I, label, hint]]) => (
            <button
              className="provider"
              key={k}
              onClick={() => pick(k)}
              disabled={busy}
            >
              <I size={20} />
              <span>
                {label}
                <small>{hint}</small>
              </span>
              <ChevronRight className="end" size={16} />
            </button>
          ))}
          <p>
            {translateUI(
              '启用后，助手可按范围调用工具。输入 @ 可指定连接器。工具返回的内容可能进入聊天记录。请只接入可信服务。',
            )}
          </p>
        </>
      ) : (
        <>
          <button disabled={busy} onClick={() => pick('')}>
            <ArrowLeft /> {providers[kind][1]}
          </button>
          {link ? (
            <>
              <p>
                {translateUI(
                  '用设置了端口转发的浏览器完成授权。链接 5 分钟内有效，完成后自动刷新。',
                )}
              </p>
              <a href={link} target="_blank" rel="noreferrer">
                {translateUI('前往 Google 授权 ↗')}
              </a>
            </>
          ) : (
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                const v = Object.fromEntries(new FormData(e.currentTarget))
                act(
                  {
                    ...v,
                    op: google && oauth ? 'oauth' : 'add',
                    kind,
                    name: alias,
                    global: v.scope === 'all',
                    write: v.access === 'write',
                  },
                  translateUI('连接成功'),
                )
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  {translateUI('调用名称 · @')}
                  {alias}
                  <input
                    value={alias}
                    required
                    maxLength={20}
                    onChange={(e) => setAlias(e.target.value)}
                  />
                </label>
                {kind === 'mcp' && (
                  <>
                    {field('url', translateUI('HTTPS MCP 地址'))}
                    <label>
                      {translateUI('密钥类型')}
                      <select name="header">
                        <option>Authorization</option>
                        <option>X-API-Key</option>
                      </select>
                    </label>
                    <p>
                      {translateUI(
                        '只读模式仅开放服务标注为只读的工具。自定义工具每次调用都需要确认。',
                      )}
                    </p>
                  </>
                )}
                {kind === 'github' && (
                  <p>
                    {translateUI(
                      '使用具备所需仓库权限的 GitHub 个人访问令牌，连接 GitHub 官方远程 MCP。建议仅授予必要权限。',
                    )}
                  </p>
                )}
                {google && (
                  <label>
                    {translateUI('授权方式')}
                    <select
                      value={oauth ? 'oauth' : 'token'}
                      onChange={(e) => auth(e.target.value === 'oauth')}
                    >
                      <option value="oauth">
                        {translateUI('Google OAuth · 桌面应用')}
                      </option>
                      <option value="token">
                        {translateUI('临时访问令牌')}
                      </option>
                    </select>
                  </label>
                )}
                {google && oauth ? (
                  <>
                    <p>
                      {translateUI(
                        '请在 Google Cloud 启用对应 API，创建桌面应用凭据。若使用远程 LZ12，请先在本机终端保持 SSH 转发。',
                      )}
                    </p>
                    <code>
                      ssh -N -L 34129:127.0.0.1:34129 {username}@
                      {location.hostname}
                    </code>
                    {field('client', translateUI('客户端 ID'))}
                    {field('secret', translateUI('客户端密钥'), true)}
                  </>
                ) : (
                  field(
                    'token',
                    kind === 'mcp'
                      ? translateUI('令牌或 API Key（可选）')
                      : translateUI('访问令牌'),
                    true,
                    kind !== 'mcp',
                  )
                )}
                <div className="inline">
                  <label>
                    {translateUI('范围')}
                    <select name="scope">
                      <option value="project">
                        {translateUI('仅当前项目')}
                      </option>
                      <option value="all">{translateUI('所有项目')}</option>
                    </select>
                  </label>
                  <label>
                    {translateUI('权限')}
                    <select name="access">
                      <option value="read">{translateUI('只读')}</option>
                      <option value="write">
                        {translateUI('读写 · 写入需确认')}
                      </option>
                    </select>
                  </label>
                </div>
                <p>
                  {translateUI(
                    '连接成功后立即启用。凭据加密保存在服务端。请只通过可信网络或加密隧道连接。更改权限需重新添加。',
                  )}
                </p>
                <button className="primary" type="submit">
                  {busy
                    ? translateUI('连接中…')
                    : google && oauth
                      ? translateUI('生成授权链接')
                      : translateUI('测试并连接')}
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
