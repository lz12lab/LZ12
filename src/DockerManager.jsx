import { translateUI, language } from './i18n.mjs'
import React, { useState as use, useEffect, useRef } from 'react'
import {
  Container,
  Box,
  Layers,
  Network,
  HardDrive,
  RefreshCw,
  PanelLeft,
  ArrowLeft,
  Plus,
  Search,
  X,
  ArrowUpRight,
  Server,
  Activity,
  History,
  Archive,
  ChevronRight,
  Bot,
  Cloud,
} from 'lucide-react'
import { api, Shell } from './panels'
import './docker.css'
const zh = language === 'zh'
const sections = {
  [translateUI('概览')]: Activity,
  [translateUI('容器')]: Container,
  [translateUI('镜像')]: Box,
  Compose: Layers,
  [translateUI('网络')]: Network,
  [translateUI('存储卷')]: HardDrive,
  [translateUI('镜像仓库')]: Cloud,
  [translateUI('备份')]: Archive,
  [translateUI('审计')]: History,
}
const levels = {
  read: translateUI('只读'),
  ask: translateUI('每次确认'),
  edit: translateUI('可编辑'),
  full: translateUI('完全许可'),
}
const pretty = (v) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2))
const download = (data, name) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
const fmt = (n) => new Date(n).toLocaleString()
const template =
  'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "127.0.0.1:8080:80"\n'
export default function DockerManager(props) {
  const [ctx, setCtx] = use('local'),
    [contexts, setContexts] = use([])
  useEffect(() => {
    api('docker', { op: 'contexts' })
      .then((r) => setContexts(r.result))
      .catch(() => {})
  }, [])
  return (
    <div className="workspace dk">
      <header>
        <button onClick={props.side} title={translateUI('切换边栏')}>
          <PanelLeft />
        </button>
        <button onClick={props.back} title={translateUI('返回聊天')}>
          <ArrowLeft />
        </button>
        <b>{translateUI('Docker 管理器')}</b>
        <span style={{ flex: 1 }} />
        <Server />
        <select
          aria-label={translateUI('Docker 主机')}
          value={ctx}
          onChange={(e) => setCtx(e.target.value)}
        >
          <option value="local">{translateUI('本机引擎')}</option>
          {contexts
            .filter((x) => x !== 'local' && x !== 'default')
            .map((x) => (
              <option key={x}>{x}</option>
            ))}
        </select>
      </header>
      <Engine key={ctx} ctx={ctx} {...props} />
    </div>
  )
}
function Engine({ ctx, send, cwd }) {
  const [data, set] = use(),
    [tab, choose] = use(translateUI('概览')),
    [err, fail] = use(''),
    [busy, wait] = use(''),
    [q, filter] = use(''),
    [detail, pick] = use(null),
    [sub, show] = use(translateUI('详情')),
    [stats, sample] = use([]),
    [hist, series] = use({}),
    [logs, log] = use(''),
    [out, result] = use(''),
    [form, fields] = use({}),
    [rows, list] = use([]),
    [auto, setAuto] = use(true)
  const seq = useRef(0),
    current = useRef(0)
  const call = (op, b = {}) =>
    api('docker', { ...b, ctx, op }).then((x) => x.result)
  const target = detail?.ID
  const refresh = async () => {
    const n = ++seq.current
    try {
      const o = await call('overview')
      if (n === seq.current) {
        set(o)
        if (tab === translateUI('备份') || tab === translateUI('审计')) {
          const r = await call(
            tab === translateUI('备份') ? 'backups' : 'audit',
          )
          if (n === seq.current) list(r)
        }
      }
    } catch (e) {
      if (n === seq.current) fail(e.message)
    }
  }
  useEffect(() => {
    refresh()
    const t = setInterval(() => {
      if (!document.hidden && auto) refresh()
    }, 12000)
    return () => {
      clearInterval(t)
      seq.current++
    }
  }, [tab, auto])
  useEffect(() => {
    let stop = false,
      t
    async function poll() {
      if (!document.hidden)
        try {
          const r = await call('stats')
          if (stop) return
          sample(r)
          series((h) =>
            Object.fromEntries(
              r.map((x) => [
                x.ID,
                [
                  ...(h[x.ID] || []),
                  Math.max(0, parseFloat(x.CPUPerc) || 0),
                ].slice(-32),
              ]),
            ),
          )
        } catch (e) {
          if (!stop) fail(e.message)
        }
      if (!stop && auto) t = setTimeout(poll, 4000)
    }
    if (data) poll()
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [!!data, auto])
  useEffect(() => {
    if (!target || sub !== translateUI('日志')) return
    let stop = false,
      t
    async function poll() {
      try {
        if (!document.hidden) {
          const v = await call('logs', { target })
          if (!stop) log(v)
        }
      } catch (e) {
        if (!stop) fail(e.message)
      }
      if (!stop && auto) t = setTimeout(poll, 2500)
    }
    poll()
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [target, sub, auto])
  function reset() {
    current.current++
    result('')
    fail('')
    fields({})
    filter('')
    log('')
  }
  function goto(k) {
    reset()
    pick(null)
    choose(k)
    list([])
  }
  function open(c, k = translateUI('详情')) {
    reset()
    pick(c)
    show(k)
    if (k === translateUI('详情')) run('status', { target: c.ID })
  }
  async function run(op, b = {}, question, cb) {
    if (question && !window.confirm(ctx + ' · ' + question)) return
    const n = current.current
    wait(op)
    fail('')
    result('')
    try {
      const r = await call(op, { target, ...b })
      if (n !== current.current) return
      if (cb) cb(r)
      else result(pretty(r) || translateUI('操作完成'))
      if (
        [
          'delete',
          'stop',
          'restart',
          'start',
          'run',
          'deploy',
          'rollback',
          'pull',
          'rmi',
          'down',
          'connect',
          'disconnect',
          'prune',
          'build',
          'commit',
          'networkNew',
          'networkDelete',
          'volumeNew',
          'volumeDelete',
          'restore',
        ].includes(op)
      )
        await refresh()
      if (op === 'delete') goto(translateUI('容器'))
    } catch (e) {
      if (n === current.current) fail(e.message)
    } finally {
      wait('')
    }
  }
  function field(key, hint, initial = '', kind = 'text') {
    const props = {
      placeholder: hint,
      'aria-label': hint,
      value: form[key] ?? initial,
      onChange: (e) => fields({ ...form, [key]: e.target.value }),
    }
    return kind === 'area' ? (
      <textarea spellCheck={false} {...props} />
    ) : (
      <input autoComplete="off" type={kind} {...props} />
    )
  }
  const f = (key, def = '') => form[key] ?? def
  const act = (label, op, b, ask, cb) => (
    <button disabled={!!busy} onClick={() => run(op, b, ask, cb)}>
      {label}
    </button>
  )
  const view = (items) =>
    items.filter(
      (x) => !q || JSON.stringify(x).toLowerCase().includes(q.toLowerCase()),
    )
  const containers = data?.containers || [],
    running = containers.filter((x) => x.State === 'running').length
  const db = { engine: f('engine', 'postgres'), db: f('db') }
  const level = f('level', 'read')
  const item = containers.find((x) => x.ID === target) || detail
  const tabs = [
    translateUI('详情'),
    translateUI('日志'),
    translateUI('终端'),
    translateUI('文件'),
    translateUI('数据库'),
    translateUI('交给 AI'),
  ]
  const row = (key, title, desc, buttons) => (
    <div key={key} className="dk-row">
      <div>
        <b>{title}</b>
        <small>{desc}</small>
      </div>
      <div className="dk-bar">{buttons}</div>
    </div>
  )
  const actions = (c) => (
    <>
      {c.State === 'running' ? (
        <>
          {act(
            translateUI('重启'),
            'restart',
            { target: c.ID },
            translateUI('重启 ') + c.Names + (zh ? '？' : '?'),
          )}
          {act(
            translateUI('停止'),
            'stop',
            { target: c.ID },
            translateUI('停止 ') + c.Names + (zh ? '？' : '?'),
          )}
        </>
      ) : (
        <>
          {act(
            translateUI('启动'),
            'start',
            { target: c.ID },
            translateUI('启动 ') + c.Names + (zh ? '？' : '?'),
          )}
          {act(
            translateUI('删除'),
            'delete',
            { target: c.ID },
            translateUI('删除 ') +
              c.Names +
              translateUI(' 及其可写层？此操作不可恢复。'),
          )}
        </>
      )}
    </>
  )
  const path = f('path', '/')
  const table = (items) => (
    <div className="dk-table">
      {view(items).map((c) => {
        const stat = stats.find((x) => c.ID.startsWith(x.ID)),
          points = hist[stat?.ID] || []
        return (
          <div key={c.ID} className="dk-row">
            <button className="dk-name" onClick={() => open(c)}>
              <i className={c.State === 'running' ? 'up' : ''} />
              <div>
                <b>{c.Names}</b>
                <small>
                  {c.Image} · {c.Status}
                </small>
              </div>
            </button>
            <div className="dk-spark">
              <svg viewBox="0 0 96 24">
                <polyline
                  points={points
                    .map(
                      (y, i) =>
                        96 -
                        (points.length - 1 - i) * 3 +
                        ',' +
                        (23 - (y * 22) / Math.max(5, ...points)),
                    )
                    .join(' ')}
                  stroke="currentColor"
                  fill="none"
                  strokeWidth="1.5"
                />
              </svg>
              <small>
                {stat
                  ? stat.CPUPerc + ' · ' + stat.MemUsage.split('/')[0]
                  : '—'}
              </small>
            </div>
            <div className="dk-bar">
              <button onClick={() => open(c, translateUI('交给 AI'))}>
                <Bot />
                {translateUI('交给 AI')}
              </button>
              <button onClick={() => open(c, translateUI('日志'))}>
                {translateUI('日志')}
              </button>
              <button onClick={() => open(c)}>
                {translateUI('管理')}
                <ChevronRight />
              </button>
            </div>
          </div>
        )
      })}
      {!view(items).length && (
        <div className="dk-empty">
          <Container />
          <b>{q ? translateUI('没有匹配结果') : translateUI('暂无容器')}</b>
          <span>
            {translateUI('从镜像启动容器，或用 Compose 部署一组服务。')}
          </span>
          <button onClick={() => goto(translateUI('新建容器'))}>
            {translateUI('新建容器')}
          </button>
        </div>
      )}
    </div>
  )
  const file = f('file', '/tmp/example.txt')
  const tip = translateUI(
    '容器内使用自带客户端和环境变量。执行前自动备份，备份失败会中止。请勿输入密码。',
  )
  return (
    <>
      <div className="dk-nav">
        {Object.entries(sections).map(([k, I]) => (
          <button
            key={k}
            className={
              (detail ? k === translateUI('容器') : tab === k) ? 'active' : ''
            }
            onClick={() => goto(k)}
          >
            <I />
            {k}
          </button>
        ))}
      </div>
      <div className="dk-scroll">
        <div className="dk-inner">
          <div className="dk-bar title">
            {detail && (
              <button onClick={() => goto(translateUI('容器'))}>
                <ArrowLeft />
              </button>
            )}
            <h2>{item?.Names || tab}</h2>
            {data && (
              <small>{item ? item.State : 'Docker ' + data.version}</small>
            )}
            <span style={{ flex: 1 }} />
            <button
              title={translateUI('自动刷新')}
              aria-pressed={auto}
              onClick={() => setAuto(!auto)}
            >
              <i className={auto ? 'up' : ''} />
              {auto ? translateUI('实时') : translateUI('已暂停')}
            </button>
            <button
              title={translateUI('刷新')}
              onClick={() => {
                fail('')
                refresh()
                if (sub === translateUI('日志') && target)
                  run('logs', {}, null, log)
              }}
            >
              <RefreshCw />
            </button>
            {!detail &&
              [translateUI('容器'), translateUI('概览')].includes(tab) && (
                <button
                  className="primary"
                  onClick={() => goto(translateUI('新建容器'))}
                >
                  <Plus />
                  {translateUI('新建容器')}
                </button>
              )}
          </div>
          {err && (
            <div className="dk-error">
              {err}
              <button onClick={() => fail('')}>
                <X />
              </button>
            </div>
          )}
          {busy && (
            <small>
              {translateUI('正在执行') + ' '}
              {busy}…
            </small>
          )}
          {!data && !err && <small>{translateUI('正在连接引擎…')}</small>}
          {detail ? (
            <>
              <div className="dk-bar dk-sub">
                {tabs.map((x) => (
                  <button
                    key={x}
                    className={sub === x ? 'active' : ''}
                    onClick={() => open(item, x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {sub === translateUI('详情') && (
                <>
                  <div className="dk-bar">
                    {actions(item)}
                    {field('image', translateUI('保存为镜像名称:标签'))}
                    {act(
                      translateUI('保存镜像'),
                      'commit',
                      { image: f('image') },
                      translateUI(
                        '保存容器可写层？不包含挂载卷，可能包含敏感文件。',
                      ),
                    )}
                  </div>
                  <div className="dk-bar">
                    {field('network', translateUI('网络名称'))}
                    {act(
                      translateUI('连接'),
                      'connect',
                      { network: f('network') },
                      translateUI('连接该容器到指定网络？'),
                    )}
                    {act(
                      translateUI('断开'),
                      'disconnect',
                      { network: f('network') },
                      translateUI('断开指定容器网络？'),
                    )}
                  </div>
                </>
              )}
              {sub === translateUI('日志') && (
                <>
                  <div className="dk-bar">
                    {field('search', translateUI('过滤最近 200 行'))}
                    <button onClick={() => download(logs, 'container.log')}>
                      {translateUI('下载日志')}
                    </button>
                  </div>
                  <pre>
                    {logs
                      .split('\n')
                      .filter((x) => x.includes(f('search')))
                      .join('\n') || translateUI('暂无日志')}
                  </pre>
                </>
              )}
              {sub === translateUI('终端') && (
                <div className="dk-terminal">
                  <Shell
                    mode={
                      'container&target=' +
                      target +
                      '&ctx=' +
                      encodeURIComponent(ctx)
                    }
                  />
                </div>
              )}
              {sub === translateUI('文件') && (
                <>
                  <div className="dk-bar">
                    {field('path', translateUI('目录'), '/')}
                    {act(translateUI('列出目录'), 'ls', { file: path })}
                  </div>
                  <div className="dk-bar">
                    {field('file', translateUI('绝对文件路径'), file)}
                    {act(translateUI('读取'), 'read', { file }, null, (r) =>
                      fields({ ...form, body: r }),
                    )}
                    {act(translateUI('下载'), 'download', { file }, null, (r) =>
                      download(
                        Uint8Array.from(atob(r), (x) => x.charCodeAt(0)),
                        file.split('/').pop(),
                      ),
                    )}
                    <label>
                      {translateUI('上传至此')}
                      <input
                        type="file"
                        hidden
                        onChange={(e) => {
                          const x = e.target.files[0]
                          if (!x) return
                          if (x.size > 10 << 20)
                            return fail(translateUI('文件上限 10 MiB'))
                          const r = new FileReader()
                          r.onload = () =>
                            run(
                              'upload',
                              { file, data: r.result.split(',')[1] },
                              (zh ? '将 ' : 'Upload ') +
                                x.name +
                                translateUI(' 写入 ') +
                                file +
                                (zh ? '？' : '?'),
                            )
                          r.readAsDataURL(x)
                        }}
                      />
                    </label>
                  </div>
                  {field('body', translateUI('UTF-8 文件内容'), '', 'area')}
                  <div className="dk-bar">
                    {act(
                      translateUI('保存文件'),
                      'write',
                      { file, data: f('body') },
                      translateUI('写入 ') +
                        file +
                        translateUI('？已有文件将先备份。'),
                    )}
                    {field('mode', translateUI('权限，例如 644'))}
                    {act(
                      translateUI('修改权限'),
                      'chmod',
                      { file, mode: f('mode') },
                      translateUI('修改 ') + file + translateUI(' 权限？'),
                    )}
                  </div>
                </>
              )}
              {sub === translateUI('数据库') && (
                <>
                  <p>{tip}</p>
                  <div className="dk-bar">
                    <select
                      value={db.engine}
                      onChange={(e) => fields({ engine: e.target.value })}
                    >
                      <option value="postgres">PostgreSQL</option>
                      <option value="mysql">MySQL / MariaDB</option>
                      <option value="sqlite">SQLite</option>
                      <option value="mongo">MongoDB</option>
                      <option value="redis">
                        {translateUI('Redis · 概览')}
                      </option>
                    </select>
                    {field(
                      'db',
                      db.engine === 'sqlite'
                        ? translateUI('数据库绝对路径')
                        : translateUI('数据库名（留空使用默认值）'),
                    )}
                    {act(translateUI('查看结构'), 'schema', db)}
                    {db.engine !== 'redis' &&
                      act(
                        translateUI('备份'),
                        'backup',
                        db,
                        translateUI('备份到 LZ12 服务器？'),
                      )}
                  </div>
                  {db.engine !== 'redis' && (
                    <>
                      {field(
                        'query',
                        db.engine === 'mongo'
                          ? translateUI('mongosh 命令')
                          : translateUI('SQL 语句'),
                        '',
                        'area',
                      )}
                      {act(
                        translateUI('备份并执行'),
                        'sql',
                        { ...db, query: f('query') },
                        translateUI(
                          '将以容器内数据库账号执行。备份只覆盖指定数据库，无法撤销其他操作。继续？',
                        ),
                      )}
                    </>
                  )}
                </>
              )}
              {sub === translateUI('交给 AI') && (
                <>
                  <p>
                    {translateUI(
                      '选择本轮授权。只读允许查看状态、资源、近期日志和数据库结构。每次确认会在执行其他操作前请求批准。可编辑允许直接读写文件、修改权限、备份和执行数据库命令。完全许可还允许容器内任意命令、启停和保存镜像。',
                    )}
                  </p>
                  <div className="dk-bar">
                    {Object.entries(levels).map(([k, v]) => (
                      <button
                        className={level === k ? 'active' : ''}
                        key={k}
                        onClick={() => fields({ ...form, level: k })}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <p>
                    {translateUI(
                      '数据库命令可能拥有管理员权限，任意命令不会自动备份。工具授权不限制同账号的宿主机终端。工具输出会发给所选模型，日志脱敏无法覆盖所有敏感内容。',
                    )}
                  </p>
                  {field(
                    'task',
                    translateUI('告诉 AI 要做什么'),
                    translateUI('检查运行状态和近期日志，分析异常并给出建议。'),
                    'area',
                  )}
                  <div className="dk-bar">
                    <small>
                      {cwd?.split('/').pop()}
                      {translateUI('· 发送前仍可修改')}
                    </small>
                    <button
                      className="primary"
                      onClick={() => {
                        if (
                          ['edit', 'full'].includes(level) &&
                          !confirm(
                            translateUI('允许在本轮直接执行 ') +
                              levels[level] +
                              translateUI(' 操作？'),
                          )
                        )
                          return
                        send(
                          {
                            target,
                            ctx,
                            level,
                            name: item.Names,
                            label: levels[level],
                          },
                          translateUI('使用 docker_manage 管理容器 ') +
                            item.Names +
                            (zh ? '（' : ' (') +
                            item.Image +
                            (zh ? '，' : ', ') +
                            item.Status +
                            (zh ? '，' : ', ') +
                            levels[level] +
                            translateUI(
                              '）。仅使用该工具，禁止通过宿主机绕过授权。',
                            ) +
                            f(
                              'task',
                              translateUI(
                                '检查运行状态和近期日志，分析异常并给出建议。',
                              ),
                            ),
                        )
                      }}
                    >
                      {translateUI('带入对话')}
                      <ArrowUpRight />
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              {tab === translateUI('概览') && (
                <div className="dk-cards">
                  {[
                    [
                      translateUI('容器'),
                      containers.length,
                      running + translateUI(' 运行中'),
                    ],
                    [
                      translateUI('镜像'),
                      data?.images.length,
                      translateUI('本地镜像'),
                    ],
                    [
                      translateUI('存储卷'),
                      data?.volumes.length,
                      translateUI('持久存储'),
                    ],
                    [
                      translateUI('网络'),
                      data?.networks.length,
                      translateUI('容器网络'),
                    ],
                  ].map(([k, n, label]) => (
                    <button key={k} onClick={() => goto(k)}>
                      <small>{k}</small>
                      <strong>{n ?? '—'}</strong>
                      <small>{label}</small>
                    </button>
                  ))}
                </div>
              )}
              {[
                translateUI('概览'),
                translateUI('容器'),
                translateUI('镜像'),
                translateUI('网络'),
                translateUI('存储卷'),
              ].includes(tab) && (
                <div className="dk-bar">
                  <Search />
                  <input
                    placeholder={translateUI('按名称或状态筛选')}
                    value={q}
                    onChange={(e) => filter(e.target.value)}
                  />
                </div>
              )}
              {[translateUI('概览'), translateUI('容器')].includes(tab) &&
                table(containers)}
              {tab === translateUI('新建容器') && (
                <>
                  <p>
                    {translateUI(
                      '镜像使用默认启动命令，端口仅绑定回环地址。环境变量、复杂挂载和重建请使用 Compose。',
                    )}
                  </p>
                  <div className="dk-grid">
                    {field('name', translateUI('容器名称'))}
                    {field('image', translateUI('镜像，例如 nginx:alpine'))}
                    {field('port', translateUI('主机端口:容器端口（可选）'))}
                    {field('volume', translateUI('卷名:/路径（可选）'))}
                    {field('network', translateUI('网络名称（可选）'))}
                  </div>
                  {act(
                    translateUI('启动容器'),
                    'run',
                    form,
                    translateUI('从所填镜像启动容器？'),
                    () => goto(translateUI('容器')),
                  )}
                </>
              )}
              {tab === translateUI('镜像') && (
                <>
                  <div className="dk-bar">
                    {field('image', translateUI('镜像名称:标签'))}
                    {act(translateUI('搜索'), 'search', { image: f('image') })}
                    {act(
                      translateUI('拉取 / 更新'),
                      'pull',
                      { image: f('image') },
                      translateUI('下载镜像？运行中的容器不会被重建。'),
                    )}
                    {act(
                      translateUI('清理悬空镜像'),
                      'prune',
                      {},
                      translateUI('删除未使用的悬空镜像？'),
                    )}
                  </div>
                  <details>
                    <summary>{translateUI('使用 Dockerfile 构建')}</summary>
                    {field(
                      'dockerfile',
                      translateUI('Dockerfile，无本地构建上下文'),
                      '',
                      'area',
                    )}
                    {act(
                      translateUI('构建镜像'),
                      'build',
                      form,
                      translateUI('执行此 Dockerfile？仅使用可信内容。'),
                    )}
                  </details>
                  {view(data?.images || []).map((x, i) => {
                    const ref =
                      x.Repository === '\u003cnone>' || x.Tag === '\u003cnone>'
                        ? x.ID
                        : x.Repository + ':' + x.Tag
                    return row(
                      i,
                      ref,
                      x.Size + ' · ' + x.CreatedSince,
                      <>
                        {act(
                          translateUI('更新'),
                          'pull',
                          { image: ref },
                          translateUI('拉取 ') + ref + (zh ? '？' : '?'),
                        )}
                        {act(
                          translateUI('删除'),
                          'rmi',
                          { image: ref },
                          translateUI('删除 ') + ref + (zh ? '？' : '?'),
                        )}
                      </>,
                    )
                  })}
                </>
              )}
              {tab === 'Compose' && (
                <>
                  <p>
                    {translateUI(
                      '管理由 LZ12 创建的服务栈。回滚只恢复上一版配置，不能恢复数据或已改变的镜像标签。请勿粘贴密钥或不可信配置。',
                    )}
                  </p>
                  <div className="dk-bar">
                    {act(translateUI('查看所有项目'), 'composeList')}
                    {(data?.stacks || []).map((name) => (
                      <button
                        key={name}
                        onClick={() =>
                          run('composeRead', { name }, null, (yaml) =>
                            fields({ name, yaml }),
                          )
                        }
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  <div className="dk-bar">
                    {field('name', translateUI('服务栈名称（小写英文）'))}
                    {act(translateUI('验证'), 'validate', {
                      name: f('name'),
                      yaml: f('yaml', template),
                    })}
                    {act(
                      translateUI('部署 / 更新'),
                      'deploy',
                      { name: f('name'), yaml: f('yaml', template) },
                      translateUI('部署 ') +
                        f('name') +
                        translateUI('？配置可能挂载主机文件或对外开放端口。'),
                    )}
                    {act(
                      translateUI('回滚'),
                      'rollback',
                      { name: f('name') },
                      translateUI('重新部署上一版配置？'),
                    )}
                    {act(
                      translateUI('停止并移除'),
                      'down',
                      { name: f('name') },
                      translateUI('移除该栈容器和网络，保留命名卷？'),
                    )}
                  </div>
                  {field('yaml', 'Compose YAML', template, 'area')}
                </>
              )}
              {[translateUI('网络'), translateUI('存储卷')].includes(tab) && (
                <>
                  <div className="dk-bar">
                    {field('name', zh ? tab + '名称' : 'Name')}
                    {act(
                      translateUI('创建'),
                      tab === translateUI('网络') ? 'networkNew' : 'volumeNew',
                      { target: f('name') },
                      translateUI('创建 ') + f('name') + (zh ? '？' : '?'),
                    )}
                  </div>
                  {view(
                    (tab === translateUI('网络')
                      ? data?.networks
                      : data?.volumes) || [],
                  ).map((x) =>
                    row(
                      x.Name,
                      x.Name,
                      x.Driver,
                      <>
                        {tab === translateUI('存储卷') &&
                          act(
                            translateUI('备份'),
                            'volumeBackup',
                            { target: x.Name },
                            translateUI(
                              '将使用 Alpine 只读挂载此卷，运行中的数据库请使用专用备份。',
                            ),
                          )}
                        {act(
                          translateUI('删除'),
                          tab === translateUI('网络')
                            ? 'networkDelete'
                            : 'volumeDelete',
                          { target: x.Name },
                          translateUI('永久删除 ') + x.Name + (zh ? '？' : '?'),
                        )}
                      </>,
                    ),
                  )}
                </>
              )}
              {tab === translateUI('镜像仓库') && (
                <>
                  <p>
                    {translateUI(
                      '支持 Docker Hub、GHCR 和兼容的镜像仓库。登录由本机 Docker CLI 保存，未配置凭据助手时凭据仅经 Base64 编码。请使用最小权限的访问令牌。',
                    )}
                  </p>
                  <div className="dk-grid">
                    {field('registry', translateUI('镜像仓库'), 'docker.io')}
                    {field('user', translateUI('用户名'))}
                    {field('password', translateUI('访问令牌'), '', 'password')}
                  </div>
                  <div className="dk-bar">
                    {act(
                      translateUI('登录'),
                      'login',
                      { ...form, registry: f('registry', 'docker.io') },
                      translateUI('将凭据保存到服务器的 Docker 客户端？'),
                      () => {
                        fields({})
                        result(translateUI('登录成功'))
                      },
                    )}
                    {act(
                      translateUI('退出'),
                      'logout',
                      { registry: f('registry', 'docker.io') },
                      translateUI('退出该仓库？'),
                    )}
                  </div>
                </>
              )}
              {tab === translateUI('备份') && (
                <>
                  <p>
                    {translateUI(
                      '备份保存在服务器当前用户的私有目录，未额外加密。恢复前请停止业务写入，卷恢复会覆盖同名文件。',
                    )}
                  </p>
                  {rows.map((x) =>
                    row(
                      x.key,
                      (x.engine || x.file || translateUI('存储卷')) +
                        ' · ' +
                        x.target.slice(0, 14),
                      fmt(x.time) +
                        ' · ' +
                        (x.size / 1024).toFixed(1) +
                        ' KiB ' +
                        (x.db || ''),
                      act(
                        translateUI('恢复'),
                        'restore',
                        { target: x.target, key: x.key },
                        translateUI('确认恢复到原容器或卷？将先备份当前内容。'),
                      ),
                    ),
                  )}
                </>
              )}
              {tab === translateUI('审计') && (
                <>
                  <p>
                    {translateUI(
                      '最近 150 条操作，记录发起人和目标，不记录 SQL、密码或命令正文。',
                    )}
                  </p>
                  {rows.map((x, i) =>
                    row(
                      i,
                      x.actor + ' · ' + x.op,
                      fmt(x.time) + ' · ' + (x.target || ctx).slice(0, 24),
                      x.state,
                    ),
                  )}
                </>
              )}
              {[translateUI('备份'), translateUI('审计')].includes(tab) &&
                !rows.length && <p>{translateUI('暂无记录')}</p>}
            </>
          )}
          {out && <pre>{out}</pre>}
        </div>
      </div>
    </>
  )
}
