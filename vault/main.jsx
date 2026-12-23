import { tr, label } from './locale.mjs'
import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LockKeyhole,
  KeyRound,
  Search,
  Plus,
  ShieldCheck,
  Eye,
  EyeOff,
  Copy,
  Trash2,
  X,
  FolderLock,
  Download,
  Upload,
  Lock,
  RefreshCw,
} from 'lucide-react'
import { generate, uid, encrypt, decrypt, derive } from './crypto.mjs'
import {
  modes,
  kinds,
  options,
  isSSH,
  validate,
  exposed,
  allowedTasks,
  sudoArgs,
  groups,
  tasks,
} from './policy.mjs'
import './vault.css'
async function api(route, payload = {}) {
  const r = await fetch('./api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Vault': '1' },
    body: JSON.stringify(payload),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!r.ok)
    throw Error(
      r.status === 409
        ? tr('仓库已更新，请重新锁定、解锁再操作')
        : tr('无法完成请求，请检查连接'),
    )
  return r.json()
}
document.title = tr('LZ12　密钥仓库')
document.documentElement.lang = location.search === '?lang=zh' ? 'zh-CN' : 'en'
const blank = () => ({
  id: uid(),
  name: '',
  kind: 'login',
  user: '',
  secret: '',
  target: '',
  mode: 'private',
  task: 'status',
  port: '22',
  pin: '',
  note: '',
})
function Select({ choices, value, onChange, label }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
const authTypes = {
  api: tr('HTTPS · Bearer 令牌'),
  login: tr('HTTPS · 用户名和密码 (Basic)'),
  ssh: tr('SSH · 密码'),
  key: tr('SSH · 私钥'),
}
function App() {
  const [projects, setProjects] = useState([]),
    [audit, setAudit] = useState(null)
  const [box, setBox] = useState(),
    [version, revision] = useState(''),
    [entries, set] = useState(null),
    [busy, wait] = useState(false),
    [message, tell] = useState(''),
    [draft, edit] = useState(null),
    [shown, reveal] = useState(false),
    [q, query] = useState(''),
    [kind, filter] = useState(''),
    [request, ask] = useState(null),
    [shared, setShared] = useState(null),
    [online, connect] = useState(false),
    [backup, restore] = useState(null)
  const auditKey = useRef(null),
    key = useRef(null),
    channel = useRef(null),
    timer = useRef(),
    epoch = useRef(0),
    records = useRef([]),
    file = useRef()
  function flash(s) {
    clearTimeout(timer.current)
    tell(s)
    timer.current = setTimeout(() => tell(''), 5200)
  }
  async function perform(f) {
    if (busy) return
    wait(true)
    try {
      await f()
    } catch (e) {
      flash(e.message)
    } finally {
      wait(false)
    }
  }
  async function refresh() {
    const r = await api('read')
    setBox(r.box)
    revision(r.version)
  }
  useEffect(() => {
    refresh().catch(() => flash(tr('读取失败，请刷新重试')))
  }, [])
  function close() {
    epoch.current++
    key.current?.key.fill(0)
    key.current = null
    auditKey.current = null
    setAudit(null)
    setProjects([])
    records.current = []
    channel.current?.close()
    channel.current = null
    set(null)
    edit(null)
    reveal(false)
    query('')
    filter('')
    ask(null)
    connect(false)
    restore(null)
    tell('')
    setBox(undefined)
    refresh().catch(() => flash(tr('读取失败，请刷新重试')))
  }
  function publish(rows) {
    setShared(null)
    records.current = rows
    set(rows)
    ask(null)
    if (channel.current?.readyState === 1)
      channel.current.send(
        JSON.stringify({
          type: 'register',
          ack: true,
          items: rows
            .filter((x) => x.mode !== 'private')
            .flatMap((e) =>
              allowedTasks(e).map((task) => exposed({ ...e, task })),
            ),
        }),
      )
  }
  function endpoint(e) {
    return (e.target || '').trim().toLowerCase() + ':' + Number(e.port || 22)
  }
  function knownPin(e, details) {
    return endpoint(e) === endpoint(details) && e.pin
      ? e.pin
      : e.trustedHosts?.[endpoint(details)]
  }
  function needsSudo(r) {
    return r.row?.kind === 'ssh' && r.task === 'shell' && !!sudoArgs(r.command)
  }
  function ruleFor(r) {
    const e = { ...r.row, ...r.fields }
    return JSON.stringify([
      endpoint(e),
      e.user,
      r.observed,
      r.task,
      r.command || '',
      needsSudo(r) ? 'sudo-auth-v1' : '',
      r.ctx.project,
      r.ctx.agent,
    ])
  }
  function fixAddress(r, local = false) {
    const { target, user, port } = { ...r.row, ...r.fields }
    ask({
      ...r,
      failed: false,
      error: '',
      previous: null,
      observed: null,
      fields: {
        target: local ? '127.0.0.1' : target,
        user,
        port: port || '22',
      },
    })
  }
  async function inspect(r) {
    const details = { ...r.row, ...r.fields, task: r.task }
    try {
      validate(details, true)
    } catch (err) {
      ask({ ...r, error: err.message })
      return
    }
    ask({ ...r, probing: true, error: '' })
    try {
      const { pin } = await api('probe', {
        id: r.id,
        target: details.target,
        port: Number(details.port),
      })
      if (channel.current?.readyState !== 1 || !records.current.includes(r.row))
        return
      const previous = knownPin(r.row, details)
      const next = { ...r, failed: false, previous, observed: pin, error: '' }
      if (
        previous === pin &&
        !r.fields &&
        ((r.row.mode === 'auto' && !needsSudo(r)) ||
          r.row.grants?.includes(ruleFor(next)))
      )
        return answer(next, true)
      ask((old) => (old?.id === r.id ? next : old))
    } catch {
      ask((old) =>
        old?.id === r.id
          ? {
              ...r,
              failed: true,
              error: tr(
                '无法获取 SSH 指纹，命令未执行。请检查主机、端口和连接。',
              ),
            }
          : old,
      )
    }
  }
  async function trust(r, always = false) {
    const rows = records.current
    if (!rows.includes(r.row) || !key.current) return
    const details = { ...r.row, ...r.fields }
    const updated =
      endpoint(details) === endpoint(r.row)
        ? { ...r.row, pin: r.observed }
        : {
            ...r.row,
            trustedHosts: {
              ...r.row.trustedHosts,
              [endpoint(details)]: r.observed,
            },
          }
    if (always) {
      if (
        !confirm(
          tr('始终允许 ') +
            details.user +
            '@' +
            endpoint(details) +
            tr(' 执行以下操作？\n') +
            (r.command || tasks[r.task]) +
            tr(
              '\n将保存当前连接信息。仓库解锁时，仅限当前项目和助手已授权的会话。',
            ),
        )
      )
        return
      const same =
        endpoint(r.row) === endpoint(details) &&
        r.row.user === details.user &&
        r.previous === r.observed
      Object.assign(updated, {
        target: details.target,
        user: details.user,
        port: details.port,
        pin: r.observed,
        grants:
          r.row.mode === 'ask' || needsSudo(r)
            ? [...new Set([...(same ? r.row.grants || [] : []), ruleFor(r)])]
            : [],
      })
    } else if (r.previous !== r.observed) updated.grants = []
    const next = rows.map((e) => (e === r.row ? updated : e))
    const encrypted = encrypt(next, key.current)
    const result = await api('save', { version, box: encrypted, trustId: r.id })
    if (records.current !== rows) return
    setBox(encrypted)
    revision(result.version)
    records.current = next
    set(next)
    edit((old) =>
      old?.id === updated.id
        ? {
            ...old,
            grants: updated.grants,
            pin: endpoint(old) === endpoint(updated) ? updated.pin : old.pin,
            trustedHosts: updated.trustedHosts,
          }
        : old,
    )
    answer({ ...r, row: updated }, true)
  }
  function answer(r, ok) {
    const current = records.current.find((e) => e.id === r.item)
    if (ok && r.row && r.row !== current) ok = false
    const row = current && { ...current, ...r.fields, task: r.task }
    if (ok && row && isSSH(row)) {
      if (!r.observed) return inspect(r)
      row.pin = knownPin(current, row)
      if (!row.pin || row.pin !== r.observed) return
    }
    const allow =
      ok &&
      row &&
      row.mode !== 'private' &&
      allowedTasks(current).includes(r.task)
    if (allow) {
      try {
        validate(row)
      } catch (err) {
        ask({ ...r, error: err.message })
        return
      }
    }
    if (channel.current?.readyState === 1)
      channel.current.send(
        JSON.stringify({
          type: 'answer',
          id: r.id,
          entry: allow
            ? {
                sudoAuth: needsSudo(r),
                kind: row.kind,
                name: row.name,
                mode: row.mode,
                id: row.id,
                user: row.user,
                secret: row.secret,
                target: row.target,
                port: row.port,
                pin: row.pin,
                task: row.task,
              }
            : null,
        }),
      )
    ask(null)
  }
  useEffect(() => {
    if (!entries) return
    let idle,
      disposed = false,
      retry
    let deadline
    const touch = () => {
      clearTimeout(idle)
      deadline = Date.now() + 300000
      idle = setTimeout(close, 300000)
    }
    const events = ['keydown', 'pointerdown', 'wheel']
    events.forEach((e) => window.addEventListener(e, touch))
    touch()
    function open() {
      const url = new URL('./session', location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(url)
      channel.current = ws
      ws.onopen = () => {
        if (channel.current === ws) {
          connect(true)
          publish(records.current)
        }
      }
      ws.onmessage = (ev) => {
        if (channel.current !== ws) return
        if (Date.now() >= deadline) {
          close()
          return
        }
        const r = JSON.parse(ev.data)
        if (r.type === 'registered') {
          auditKey.current = r.auditKey
          setShared(r.count)
          return
        }
        if (r.type === 'locked') {
          close()
          return
        }
        if (r.type === 'cancel') {
          ask(null)
          return
        }
        if (r.type === 'result') {
          flash(r.ok ? tr('已完成授权操作') : tr('操作失败或被拒绝'))
          return
        }
        const e = records.current.find((x) => x.id === r.item)
        if (
          !e ||
          !e.projects?.includes(r.ctx?.project) ||
          !r.ctx?.chat ||
          e.mode === 'private' ||
          !allowedTasks(e).includes(r.task)
        )
          return answer(r, false)
        try {
          validate({ ...e, task: r.task }, true)
        } catch (err) {
          ask({
            ...r,
            row: e,
            fields: {
              user: e.user,
              target: e.target,
              port: e.port || '22',
            },
            error: err.message,
          })
          return
        }
        if (isSSH(e)) return inspect({ ...r, row: e })
        if (e.mode === 'auto') {
          flash(tr('自动使用 · ') + e.name + ' · ' + tasks[r.task])
          return answer(r, true)
        }
        ask({ ...r, row: e })
      }
      ws.onclose = () => {
        if (!disposed && channel.current === ws) {
          connect(false)
          ask(null)
          retry = setTimeout(open, 3000)
        }
      }
    }
    open()
    window.addEventListener('pagehide', close)
    return () => {
      disposed = true
      clearTimeout(idle)
      clearTimeout(retry)
      events.forEach((e) => window.removeEventListener(e, touch))
      window.removeEventListener('pagehide', close)
      channel.current?.close()
    }
  }, [!!entries])
  async function save(rows, material = key.current) {
    const prev = epoch.current,
      encrypted = encrypt(rows, material)
    const r = await api('save', { version, box: encrypted })
    if (prev !== epoch.current) return
    setBox(encrypted)
    revision(r.version)
    publish(rows)
    filter('')
    query('')
    edit(null)
    reveal(false)
    flash(tr('已加密保存'))
  }
  function unlock(ev) {
    ev.preventDefault()
    const form = ev.currentTarget,
      pass = form.elements.password.value
    if (
      !box &&
      !backup &&
      (Array.from(pass).length < 8 || pass !== form.elements.again.value)
    )
      return flash(tr('主密码至少 8 位，且两次输入须一致'))
    form.reset()
    perform(async () => {
      const source = backup || box
      const decoded = source
        ? await decrypt(source, pass)
        : { material: await derive(pass), entries: [] }
      if (backup) {
        if (!confirm(tr('将本备份恢复到空仓库？共享权限会重置为仅自己。'))) {
          decoded.material.key.fill(0)
          return
        }
        decoded.entries = decoded.entries.map((e) => ({
          ...e,
          projects: [],
          grants: [],
          mode: 'private',
        }))
      }
      if (!box) await save(decoded.entries, decoded.material)
      key.current = decoded.material
      publish(decoded.entries)
      restore(null)
      tell('')
    })
  }
  function change(e) {
    if (e)
      api('projects')
        .then((x) => setProjects(x.projects))
        .catch(() => flash(tr('无法读取项目列表')))
    edit(e)
    reveal(false)
  }
  function patch(data) {
    edit({ ...draft, ...data })
  }
  async function copy() {
    if (navigator.clipboard?.writeText)
      await navigator.clipboard.writeText(draft.secret)
    else {
      const n = document.createElement('textarea')
      n.value = draft.secret
      n.className = 'copytemp'
      document.body.append(n)
      try {
        n.select()
        if (!document.execCommand('copy'))
          throw Error(tr('复制失败，请手动复制'))
      } finally {
        n.remove()
      }
    }
    flash(tr('已复制，请注意剪贴板历史记录'))
  }
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(box)], { type: 'application/json' }),
    )
    a.download = 'lz12-vault-' + new Date().toISOString().slice(0, 10) + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  const categories = [
    ...new Set((entries || []).map((e) => e.category).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b))
  const visible =
    entries?.filter(
      (e) =>
        (!kind || (e.category ? 'custom:' + e.category : e.kind) === kind) &&
        [e.name, e.user, e.target, e.category].some((t) =>
          t?.toLowerCase().includes(q.toLowerCase()),
        ),
    ) || []
  const existing = draft && entries?.some((e) => e.id === draft.id)
  return (
    <>
      <header>
        <b>
          <FolderLock />
          {tr('LZ12　密钥仓库')}
        </b>
        {entries && (
          <>
            <span className="spacer" />
            <small>
              {tr('已解锁 ·')}{' '}
              {online
                ? shared === null
                  ? tr('正在同步…')
                  : tr('助手可用 ') + shared + tr(' 条操作')
                : tr('助手连接中…')}{' '}
              {tr('· 5 分钟无操作后锁定')}
            </small>
            <button
              onClick={() =>
                perform(async () => {
                  const stamp = epoch.current
                  const data = await api('audit', { key: auditKey.current })
                  if (stamp === epoch.current) setAudit(data.rows)
                })
              }
            >
              {tr('审计日志')}
            </button>
            <button onClick={download}>
              <Download />
              {tr('加密备份')}
            </button>
            <button onClick={close}>
              <Lock />
              {tr('锁定')}
            </button>
          </>
        )}
      </header>
      {!entries ? (
        <main className="gate">
          <LockKeyhole className="hero" />
          <h1>
            {box === undefined
              ? tr('正在读取…')
              : backup
                ? tr('恢复加密备份')
                : box
                  ? tr('解锁密钥仓库')
                  : tr('创建密钥仓库')}
          </h1>
          {box !== undefined && (
            <form
              onSubmit={unlock}
              key={backup ? 'import' : box ? 'unlock' : 'new'}
            >
              <p>
                {box || backup
                  ? tr('在此浏览器中解密，主密码不会发送到服务器。')
                  : tr(
                      '使用独立的长密码或随机词组。请妥善保管，遗忘后无法找回。',
                    )}
              </p>
              <input
                autoFocus
                required
                placeholder={tr('主密码')}
                type="password"
                name="password"
                autoComplete={box ? 'current-password' : 'new-password'}
              />
              {!box && !backup && (
                <input
                  required
                  placeholder={tr('再次输入主密码')}
                  type="password"
                  name="again"
                  autoComplete="new-password"
                />
              )}
              <button disabled={busy} className="primary">
                {busy
                  ? tr('处理中…')
                  : backup
                    ? tr('解密并恢复')
                    : box
                      ? tr('解锁')
                      : tr('创建仓库')}
              </button>
              {!box && (
                <>
                  <input
                    hidden
                    ref={file}
                    type="file"
                    accept=".json"
                    onChange={(e) => {
                      const f = e.target.files[0]
                      e.target.value = ''
                      if (f)
                        perform(async () => {
                          if (f.size > 4000000) throw Error(tr('备份超过上限'))
                          const data = JSON.parse(await f.text())
                          if (data?.v !== 1) throw Error(tr('备份格式错误'))
                          restore(data)
                        })
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      backup ? restore(null) : file.current.click()
                    }
                  >
                    <Upload />
                    {backup ? tr('取消恢复') : tr('从加密备份恢复')}
                  </button>
                </>
              )}
            </form>
          )}
        </main>
      ) : (
        <main>
          <div className="line">
            <h1>
              {tr('所有凭据')}
              <small>{entries.length}</small>
            </h1>
            <span className="spacer" />
            <button
              className="primary"
              onClick={() =>
                change(
                  kind.startsWith('custom:')
                    ? { ...blank(), category: kind.slice(7), kind: 'api' }
                    : blank(),
                )
              }
            >
              <Plus />
              {tr('新增凭据')}
            </button>
          </div>
          <div className="line">
            <label className="search">
              <Search />
              <input
                placeholder={tr('搜索名称、账号、分类或目标')}
                value={q}
                onChange={(e) => query(e.target.value)}
              />
            </label>
            <Select
              choices={{
                '': tr('全部分类'),
                ...kinds,
                ...Object.fromEntries(
                  categories.map((v) => ['custom:' + v, v]),
                ),
              }}
              value={kind}
              onChange={filter}
            />
          </div>
          <section>
            {visible.map((e) => (
              <button className="row" key={e.id} onClick={() => change(e)}>
                <KeyRound />
                <span>
                  <b>{e.name}</b>
                  <small>
                    {e.category || kinds[e.kind]} {e.user && ' · ' + e.user}
                  </small>
                </span>
                <span className="spacer" />
                <span className={'pill ' + e.mode}>{modes[e.mode]}</span>
              </button>
            ))}
            {!visible.length && (
              <div className="empty">
                <ShieldCheck />
                <h2>
                  {entries.length ? tr('没有匹配的凭据') : tr('还没有凭据')}
                </h2>
                <p>{tr('新增时默认为仅自己。名称和密码不会自动加入聊天。')}</p>
              </div>
            )}
          </section>
          <p>
            {online && shared === 0 && entries.length > 0 && (
              <strong>
                {tr(
                  '还没有共享凭据。点击要共享的凭据，设置「助手权限」并勾选允许的项目后保存。',
                )}
                <br />
              </strong>
            )}
            {tr(
              '解锁后，助手只能使用当前项目和会话获准的操作。执行时，所选凭据会交给仓库服务临时使用。请使用不含敏感信息的别名。',
            )}
          </p>
        </main>
      )}
      {audit && entries && (
        <div className="mask">
          <section
            className="editor"
            style={{ width: 'min(780px,94vw)', overflowWrap: 'anywhere' }}
          >
            <div className="line">
              <h2>{tr('审计日志')}</h2>
              <span className="spacer" />
              <button onClick={() => setAudit(null)}>{tr('关闭日志')}</button>
            </div>
            <p>{tr('最近 300 条记录 · 不记录密码、命令正文和输出')}</p>
            {!audit.length && <p>{tr('暂无记录')}</p>}
            {audit.map((x, i) => (
              <article key={i}>
                <hr />
                <b>
                  {label(x.status)} · {x.alias || '—'} {label(x.action)}
                </b>
                <p>
                  {new Date(x.time).toLocaleString()} · {x.agent} ·{' '}
                  {x.scope === 'session' ? tr('当前会话') : tr('仅本轮')}
                </p>
                <p>
                  {x.project} · {x.chat}
                </p>
                <p>
                  {x.target || tr('未连接')} {x.id}
                </p>
              </article>
            ))}
          </section>
        </div>
      )}
      {draft && (
        <div className="mask">
          <form
            className="editor"
            autoComplete="off"
            onSubmit={(ev) => {
              ev.preventDefault()
              perform(async () => {
                const row = { ...draft, name: draft.name.trim() }
                if (isSSH(row)) {
                  const selected = options(row).filter((t) =>
                    (row.allowed ?? [row.task]).includes(t),
                  )
                  row.allowed = selected
                  row.task = selected[0] || ''
                  if (!row.full && !selected.length) row.mode = 'private'
                }
                const prior = records.current.find((e) => e.id === row.id)
                if (
                  prior &&
                  [
                    'kind',
                    'mode',
                    'secret',
                    'pin',
                    'user',
                    'target',
                    'port',
                    'full',
                  ].some((k) => prior[k] !== row[k])
                )
                  row.grants = []
                else if (row.grants)
                  row.grants = row.grants.filter((key) =>
                    allowedTasks(row).includes(JSON.parse(key)[3]),
                  )
                if (row.category != null)
                  row.category = row.category.trim() || tr('自定义')
                if (!row.name || !row.secret)
                  throw Error(tr('请填写名称和密码或密钥'))
                if (entries.some((e) => e.id !== row.id && e.name === row.name))
                  throw Error(tr('名称已存在'))
                if (
                  row.mode !== 'private' &&
                  !confirm(
                    (row.mode === 'auto'
                      ? tr(
                          '获准项目中的助手可在解锁期间自动执行，无需再次确认。',
                        )
                      : tr(
                          '获准项目中的助手可以申请使用，除已始终允许的操作外，每次需在此页面确认。',
                        )) +
                      '\n' +
                      row.name +
                      ' · ' +
                      (row.projects?.join('、') || tr('未授权项目')) +
                      ' · ' +
                      allowedTasks(row)
                        .map((k) => tasks[k])
                        .join('、') +
                      (row.full
                        ? tr(
                            '\n警告：允许任意 SSH 命令，包括修改或删除远程文件。命令输出可能包含敏感信息并会返回助手。',
                          )
                        : '') +
                      ' · ' +
                      (row.target || tr('调用时补充连接信息')) +
                      tr('\n确认授权？'),
                  )
                )
                  return
                await save([row, ...entries.filter((e) => e.id !== row.id)])
              })
            }}
          >
            <div className="line">
              <h2>{existing ? tr('编辑凭据') : tr('新增凭据')}</h2>
              <span className="spacer" />
              <button
                type="button"
                aria-label={tr('关闭')}
                onClick={() => change(null)}
              >
                <X />
              </button>
            </div>
            <label>
              {tr('名称')}
              <input
                required
                placeholder={tr('必填')}
                maxLength={70}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              {draft.kind === 'note'
                ? tr('笔记内容')
                : draft.kind === 'key'
                  ? tr('私钥内容')
                  : tr('密码或密钥')}
              {['note', 'key'].includes(draft.kind) && shown ? (
                <textarea
                  required
                  rows={5}
                  value={draft.secret}
                  onChange={(e) => patch({ secret: e.target.value })}
                />
              ) : (
                <input
                  required
                  autoComplete="new-password"
                  type={shown ? 'text' : 'password'}
                  placeholder={tr('必填')}
                  value={draft.secret}
                  onPaste={(e) => {
                    if (['note', 'key'].includes(draft.kind)) {
                      e.preventDefault()
                      patch({ secret: e.clipboardData.getData('text') })
                    }
                  }}
                  onChange={(e) => patch({ secret: e.target.value })}
                />
              )}
            </label>
            <div className="line">
              <button type="button" onClick={() => reveal(!shown)}>
                {shown ? <EyeOff /> : <Eye />}
                {shown ? tr('隐藏') : tr('显示')}
              </button>
              <button
                type="button"
                disabled={!draft.secret}
                onClick={() => perform(copy)}
              >
                <Copy />
                {tr('复制')}
              </button>
              {!['note', 'key'].includes(draft.kind) && (
                <button
                  type="button"
                  onClick={() => patch({ secret: generate() })}
                >
                  <RefreshCw />
                  {tr('生成密码')}
                </button>
              )}
            </div>
            <Select
              label={tr('分类')}
              choices={{ ...kinds, custom: tr('自定义') }}
              value={draft.category != null ? 'custom' : draft.kind}
              onChange={(selection) => {
                const custom = selection === 'custom'
                const next = custom
                  ? Object.hasOwn(authTypes, draft.kind)
                    ? draft.kind
                    : 'api'
                  : selection
                change({
                  ...draft,
                  kind: next,
                  allowed: undefined,
                  full: false,
                  category: custom ? '' : undefined,
                  mode: 'private',
                  task: options({ kind: next })[0] || '',
                  pin: '',
                  target: custom ? draft.target : '',
                })
              }}
            />
            {draft.category != null && (
              <>
                <label>
                  {tr('自定义分类名称')}
                  <input
                    maxLength={32}
                    placeholder={tr('输入或选择已有分类')}
                    list="custom-kinds"
                    value={draft.category}
                    onChange={(e) => patch({ category: e.target.value })}
                  />
                </label>
                <datalist id="custom-kinds">
                  {categories.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <Select
                  label={tr('认证方式')}
                  choices={authTypes}
                  value={draft.kind}
                  onChange={(next) =>
                    change({
                      ...draft,
                      kind: next,
                      allowed: undefined,
                      full: false,
                      mode: 'private',
                      task: options({ kind: next })[0],
                      pin: '',
                      target: '',
                    })
                  }
                />
              </>
            )}
            <details>
              <summary>{tr('更多信息（选填）')}</summary>
              {draft.kind !== 'note' && (
                <label>
                  {tr('账号')}
                  <input
                    value={draft.user}
                    onChange={(e) => patch({ user: e.target.value })}
                  />
                </label>
              )}
              {draft.kind !== 'note' && (
                <label>
                  {isSSH(draft) ? tr('主机') : tr('目标地址')}
                  <input
                    value={draft.target}
                    onChange={(e) => patch({ target: e.target.value, pin: '' })}
                  />
                </label>
              )}
              {isSSH(draft) && (
                <>
                  <label>
                    {tr('SSH 端口')}
                    <input
                      value={draft.port}
                      onChange={(e) => patch({ port: e.target.value, pin: '' })}
                    />
                  </label>
                  <label>
                    {tr('SSH 主机指纹（选填）')}
                    <input
                      placeholder={tr('选填，首次连接时自动获取')}
                      value={draft.pin}
                      onChange={(e) => patch({ pin: e.target.value.trim() })}
                    />
                  </label>
                </>
              )}
              <label>
                {tr('备注')}
                <textarea
                  rows={2}
                  value={draft.note || ''}
                  onChange={(e) => patch({ note: e.target.value })}
                />
              </label>
            </details>{' '}
            {!!draft.grants?.length && (
              <details>
                <summary>
                  {tr('始终允许的操作（')}
                  {draft.grants.length}）
                </summary>
                {draft.grants.map((k) => {
                  const [
                    address,
                    user,
                    ,
                    task,
                    command,
                    sudoGrant,
                    grantProject,
                    grantAgent,
                  ] = JSON.parse(k)
                  return (
                    <div key={k}>
                      <p>
                        {user}@{address} ·{' '}
                        {grantProject
                          ? grantProject + ' · ' + grantAgent
                          : tr('旧授权已失效')}
                      </p>
                      <pre
                        style={{
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {sudoGrant ? tr('[sudo 认证] ') : ''}
                        {command || tasks[task]}
                      </pre>
                      <button
                        type="button"
                        onClick={() =>
                          patch({ grants: draft.grants.filter((v) => v !== k) })
                        }
                      >
                        {tr('撤销')}
                      </button>
                    </div>
                  )
                })}
              </details>
            )}
            <Select
              label={tr('助手权限')}
              value={draft.mode}
              choices={
                options(draft).length ? modes : { private: modes.private }
              }
              onChange={(mode) => patch({ mode })}
            />
            {draft.mode !== 'private' && (
              <>
                <div className="permissions">
                  <b>{tr('允许的项目')}</b>
                  <p>
                    {tr(
                      '未勾选时任何项目均不可用。只允许指定目录，不包含子项目。',
                    )}
                  </p>
                  {[...new Set([...projects, ...(draft.projects || [])])].map(
                    (path) => (
                      <label key={path} style={{ overflowWrap: 'anywhere' }}>
                        <input
                          type="checkbox"
                          checked={draft.projects?.includes(path) || false}
                          onChange={(e) =>
                            patch({
                              projects: e.target.checked
                                ? [...(draft.projects || []), path]
                                : draft.projects.filter((p) => p !== path),
                            })
                          }
                        />
                        {path}
                      </label>
                    ),
                  )}
                  {!projects.length && (
                    <button type="button" onClick={() => change(draft)}>
                      {tr('刷新项目列表')}
                    </button>
                  )}
                </div>
                <p>
                  {tr(
                    '连接信息可在调用时补充。信息不全时，即使选择自动使用，也需你确认。',
                  )}
                </p>
                {isSSH(draft) ? (
                  <div className="permissions">
                    <div className="line">
                      <b>{tr('允许的操作')}</b>
                      <span className="spacer" />
                      {!draft.full && (
                        <button
                          type="button"
                          onClick={() =>
                            patch({
                              allowed:
                                allowedTasks(draft).length ===
                                options(draft).length
                                  ? []
                                  : options(draft),
                            })
                          }
                        >
                          {allowedTasks(draft).length === options(draft).length
                            ? tr('取消全选')
                            : tr('全选只读')}
                        </button>
                      )}
                    </div>
                    <label className="full">
                      <input
                        type="checkbox"
                        checked={!!draft.full}
                        onChange={(ev) => patch({ full: ev.target.checked })}
                      />
                      {tr('完全许可')}
                    </label>
                    {draft.full ? (
                      <p className="danger">
                        {tr(
                          '允许以此账号执行任意 SSH 命令，可修改、删除文件。输出会返回助手。',
                        )}
                        {draft.mode === 'auto'
                          ? tr(
                              '获准项目的助手在仓库解锁时均可直接执行，不再询问。',
                            )
                          : tr('每次执行前请核对目标和完整命令。')}
                      </p>
                    ) : (
                      <>
                        {Object.entries(groups).map(([group, keys]) => (
                          <div key={group}>
                            <small>{group}</small>
                            <div className="checks">
                              {keys.map((k) => (
                                <label key={k}>
                                  <input
                                    type="checkbox"
                                    checked={allowedTasks(draft).includes(k)}
                                    onChange={(ev) =>
                                      patch({
                                        allowed: ev.target.checked
                                          ? [...allowedTasks(draft), k]
                                          : allowedTasks(draft).filter(
                                              (v) => v !== k,
                                            ),
                                      })
                                    }
                                  />
                                  {tasks[k]}
                                </label>
                              ))}
                            </div>
                          </div>
                        ))}
                        {!allowedTasks(draft).length && (
                          <p>{tr('未选操作，保存后将设为「仅自己」。')}</p>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <p>
                    {tr('允许的操作 ·')}
                    {tasks[draft.task]}
                  </p>
                )}
                <p>
                  {isSSH(draft)
                    ? draft.full
                      ? tr(
                          '仅支持非交互命令，最长 60 秒。单条 sudo 命令使用 SSH 密码认证前会单独询问。',
                        )
                      : tr('仅执行已勾选的 Linux 只读检查。')
                    : tr('只向此 HTTPS 地址发起一次 GET，不跟随跳转。') +
                      (draft.kind === 'api'
                        ? tr('使用 Bearer 令牌。')
                        : tr('使用 HTTP Basic 认证。')) +
                      tr('仅返回状态码。')}
                </p>
              </>
            )}
            <div className="line">
              {existing && (
                <button
                  type="button"
                  disabled={busy}
                  className="danger"
                  onClick={() =>
                    confirm(tr('永久删除此凭据？')) &&
                    perform(() =>
                      save(entries.filter((e) => e.id !== draft.id)),
                    )
                  }
                >
                  <Trash2 />
                  {tr('删除')}
                </button>
              )}
              <span className="spacer" />
              <button type="button" onClick={() => change(null)}>
                {tr('取消')}
              </button>
              <button className="primary" disabled={busy}>
                {tr('保存')}
              </button>
            </div>
          </form>
        </div>
      )}
      {request && (
        <div className="mask">
          <section className="editor">
            <h2>{tr('助手申请使用凭据')}</h2>
            <p>
              {request.row.name} · {tasks[request.task]}
              <br />
              {request.ctx?.project} · {request.ctx?.agent} ·{' '}
              {request.ctx?.scope === 'session' ? tr('当前会话') : tr('仅本轮')}
              <br />
              {request.ctx?.chat}
            </p>
            {request.task === 'shell' && (
              <>
                <strong className="danger">
                  {tr('完全许可 · 命令输出将返回助手')}
                </strong>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                    maxHeight: '32vh',
                    overflow: 'auto',
                  }}
                >
                  {request.command}
                </pre>
              </>
            )}
            {needsSudo(request) && (
              <p className="danger">
                {tr(
                  '此命令请求管理员权限。允许后将使用这条凭据的 SSH 密码进行 sudo 认证。请确认两个密码相同。',
                )}
              </p>
            )}
            {request.probing ? (
              <p>{tr('正在获取 SSH 主机指纹…')}</p>
            ) : request.observed ? (
              <>
                <p>
                  {(request.fields || request.row).user}@
                  {endpoint({ ...request.row, ...request.fields })}
                </p>
                {request.previous !== request.observed && (
                  <div style={{ overflowWrap: 'anywhere' }}>
                    {request.previous ? (
                      <>
                        <strong className="danger">
                          {tr('主机指纹已变化，请先核实服务器身份。')}
                        </strong>
                        <p>
                          {tr('原指纹')}
                          <code>{request.previous}</code>
                        </p>
                      </>
                    ) : (
                      <strong>{tr('首次连接，请核对主机指纹')}</strong>
                    )}
                    <p>
                      {tr('新指纹')}
                      <code>{request.observed}</code>
                    </p>
                    <p>
                      {tr(
                        '请与服务器控制台显示的指纹核对。不一致时请拒绝。确认后加密保存，并允许本次操作。',
                      )}
                    </p>
                  </div>
                )}
              </>
            ) : request.fields ? (
              <>
                <p>
                  {isSSH(request.row)
                    ? tr(
                        '请补充连接信息。仅允许本次不会保存账号或修改默认地址。',
                      )
                    : tr('请补充本次连接信息，仅用于本次操作。')}
                </p>
                {(isSSH(request.row)
                  ? [
                      ['target', tr('主机')],
                      ['user', tr('账号')],
                      ['port', tr('SSH 端口')],
                    ]
                  : [
                      ['target', tr('HTTPS 地址')],
                      ...(request.row.kind === 'login'
                        ? [['user', tr('账号')]]
                        : []),
                    ]
                ).map(([field, title]) => (
                  <label key={field}>
                    {title}
                    <input
                      autoComplete="off"
                      value={request.fields[field] || ''}
                      onChange={(ev) =>
                        ask({
                          ...request,
                          error: '',
                          fields: {
                            ...request.fields,
                            [field]: ev.target.value,
                          },
                        })
                      }
                    />
                  </label>
                ))}
                <p role="alert">{request.error}</p>
              </>
            ) : (
              <p>
                {isSSH(request.row)
                  ? request.row.user +
                    '@' +
                    request.row.target +
                    ':' +
                    request.row.port
                  : request.row.target}
              </p>
            )}
            {!request.fields && request.error && (
              <p role="alert">{request.error}</p>
            )}
            {request.failed && !request.probing && (
              <p>
                {tr(
                  '如需连接密钥仓库所在的 Ubuntu，请选择“使用本机”（127.0.0.1）。',
                )}
              </p>
            )}
            {request.observed &&
              (request.row.mode === 'ask' || needsSudo(request)) && (
                <p>
                  {tr(
                    '“始终允许”会保存连接信息，仅对该账号和这项操作免确认，仅对当前项目和助手生效，可在凭据中撤销。',
                  )}
                </p>
              )}
            <div className="line">
              <button disabled={busy} onClick={() => answer(request, false)}>
                {tr('拒绝')}
              </button>
              {isSSH(request.row) && !request.observed ? (
                !request.probing && (
                  <>
                    {request.failed && !request.fields && (
                      <button onClick={() => fixAddress(request)}>
                        {tr('修改地址')}
                      </button>
                    )}
                    {(request.failed || request.fields) && (
                      <button onClick={() => fixAddress(request, true)}>
                        {tr('使用本机')}
                      </button>
                    )}
                    <button
                      className="primary"
                      onClick={() => inspect(request)}
                    >
                      {request.failed ? tr('重试') : tr('获取指纹')}
                    </button>
                  </>
                )
              ) : (
                <>
                  {request.observed &&
                    (request.row.mode === 'ask' ||
                      needsSudo(request) ||
                      request.fields) && (
                      <button
                        disabled={busy}
                        onClick={() => perform(() => trust(request, true))}
                      >
                        {request.row.mode === 'ask' || needsSudo(request)
                          ? tr('始终允许')
                          : tr('保存连接并执行')}
                      </button>
                    )}
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      request.observed && request.previous !== request.observed
                        ? perform(() => trust(request))
                        : answer(request, true)
                    }
                  >
                    {request.observed && request.previous !== request.observed
                      ? request.previous
                        ? tr('确认更换并执行')
                        : tr('信任并执行')
                      : tr('仅允许本次')}
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
