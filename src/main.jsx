import DockerManager from './DockerManager'
import { Container } from 'lucide-react'
import Resources from './Resources'
import { translateUI } from './i18n.mjs'
import { tr, label as vaultLabel } from '../vault/locale.mjs'
import { language, switchLanguage } from './i18n.mjs'
import { ContextMeter } from './ContextMeter'
import { selfManaged } from '../pressure.mjs'
import { summary } from '../digest.mjs'
import { QuotaDetails, QuotaMeter, useQuota } from './Quota'
import MusePair from './MusePair'
import Connectors from './Connectors'
import Security from './Security'
import {
  MAX_FILE,
  sameFile,
  useUploads,
  startUpload,
  cancelUpload,
  uploadRef,
} from './uploads.js'
import Store from './Store'
import WebSSH from './WebSSH'
import { createPortal } from 'react-dom'
import React, { useState as use, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import highlight from 'rehype-highlight'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  PanelLeft,
  PanelRight,
  SquarePen,
  Search,
  Folder,
  FolderOpen,
  FolderPlus,
  Pin,
  PinOff,
  Archive,
  Trash2,
  ArchiveRestore,
  Settings,
  Ellipsis,
  Plus,
  ChevronRight,
  ChevronDown,
  Terminal,
  Globe,
  Files,
  GitCompare,
  GitBranch,
  ArrowUp,
  Square,
  LoaderCircle,
  X,
  Check,
  Paperclip,
  FileText,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Monitor,
  Copy,
  RefreshCw,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Code,
  Layers,
  MessageSquare,
  Sun,
  Moon,
  Maximize2,
  Minimize2,
  BookOpen,
  ArrowUpRight,
  SlidersHorizontal,
  Brain,
  Unplug,
  CornerDownLeft,
  Command,
  History,
  Pencil,
  Box,
  LayoutGrid,
} from 'lucide-react'
import {
  api,
  socket,
  Icon,
  CopyBtn,
  FolderPicker,
  Files as FilePanel,
  Shell,
  Browser,
  name,
  setAliases,
} from './panels'
import './style.css'
import './desktop.css'
import Storage from './Storage'
import { copy } from './panels'
import { Extras, links } from './Extras'
import {
  ListFilter,
  CircleSmall,
  Keyboard,
  KeyRound,
  Columns2,
  GitFork,
  Pin as Tack,
  Play,
} from 'lucide-react'
import CustomModels from './CustomModels.jsx'
import {
  customName,
  modelName,
  setCustomProviders,
} from './custom-names.js'
const agents = {
    codex: 'Codex',
    claude: 'Claude Code',
    agy: 'Antigravity',
    muse: 'Muse AI',
    custom: translateUI('自定义模型'),
  },
  modes = {
    default: translateUI('默认权限'),
    read: translateUI('只读模式'),
    full: translateUI('完全访问'),
  },
  levels = {
    none: translateUI('自动选择'),
    low: translateUI('低'),
    medium: translateUI('中'),
    high: translateUI('高'),
    xhigh: translateUI('超高'),
    max: translateUI('最高'),
    ultra: translateUI('极高'),
    minimal: translateUI('最低'),
  }
const tools = {
  terminal: [Terminal, translateUI('终端')],
  files: [Files, translateUI('文件')],
  diff: [GitCompare, translateUI('更改')],
  browser: [Globe, translateUI('浏览器')],
}
const hints = [
  [
    translateUI('了解这个项目'),
    translateUI('请阅读当前项目，解释它的用途、目录结构和运行方式。'),
    BookOpen,
  ],
  [
    translateUI('审查代码更改'),
    translateUI('请审查当前 Git 工作区的改动，指出可能的错误和缺失的测试。'),
    GitBranch,
  ],
  [
    translateUI('制定实施计划'),
    translateUI('请帮我制定一份实现以下需求的计划：'),
    Layers,
  ],
]
const agentLabel = (agent, model) =>
  agent === 'custom' ? customName(model) : agents[agent]
function persistent(k, v) {
  const [a, b] = use(() => JSON.parse(localStorage.getItem(k) ?? 'null') ?? v)
  return [
    a,
    (x) => {
      localStorage.setItem(k, JSON.stringify(x))
      b(x)
    },
  ]
}
function ago(t) {
  const m = Math.floor((Date.now() - t) / 60000)
  return m < 1
    ? translateUI('刚刚')
    : m < 60
      ? m + translateUI(' 分钟')
      : m < 1440
        ? Math.floor(m / 60) + translateUI(' 小时')
        : Math.floor(m / 1440) + translateUI(' 天')
}
function openVault() {
  const url = new URL('/vault', location.origin)
  url.searchParams.set('lang', language)
  window.open(url.href, '_blank', 'noopener,noreferrer')
}
function VaultPicker({ choose, path, id, agent }) {
  const [scope, setScope] = use('turn')
  const [data, setData] = use(null),
    [term, setTerm] = use(''),
    [reload, refresh] = use(0)
  useEffect(() => {
    let live = true
    const update = () => refresh((n) => n + 1)
    window.addEventListener('focus', update)
    setData(null)
    api('vaultChoices', { path, id, agent })
      .then((v) => {
        if (live) setData(v)
      })
      .catch(() => {
        if (live)
          setData({ items: [], message: tr('无法连接密钥仓库，请刷新重试。') })
      })
    return () => {
      live = false
      window.removeEventListener('focus', update)
    }
  }, [reload])
  const rows =
    data?.items.filter((x) =>
      (x.alias + ' ' + x.action)
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
    ) || []
  return (
    <>
      <h3>{tr('选择密钥')}</h3>
      <p>
        <span title={path}>{name(path)}</span> · {agents[agent]}
        {tr('。仅列出此项目可用的操作。')}
      </p>
      <div className="below">
        {[
          ['turn', tr('仅本轮')],
          ['session', tr('当前会话')],
        ].map(([k, label]) => (
          <button
            key={k}
            aria-pressed={scope === k}
            className={scope === k ? 'selected' : ''}
            onClick={() => setScope(k)}
          >
            {scope === k && <Check />}
            {label}
          </button>
        ))}
        {data?.session && (
          <button
            onClick={() =>
              api('revokeVault', { path, id, agent }).then(setData)
            }
          >
            {tr('撤销会话授权')}
          </button>
        )}
      </div>
      <p>{tr('授权仅限所选凭据和操作。锁定仓库会终止授权。')}</p>
      {data?.items.length > 0 && (
        <input
          autoFocus
          placeholder={tr('搜索别名或操作')}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      )}
      <div className="skillList">
        {rows.map((x) => (
          <button
            key={JSON.stringify([x.alias, x.action])}
            onClick={() => choose({ ...x, scope })}
          >
            <KeyRound />
            <div>
              {x.alias}
              <p>
                {vaultLabel(x.action)} ·{' '}
                {x.mode === 'auto' ? tr('自动使用') : tr('每次确认')}
              </p>
            </div>
          </button>
        ))}
      </div>
      {!rows.length && (
        <p role="status">
          {!data
            ? tr('正在连接密钥仓库…')
            : vaultLabel(data.message) || tr('未找到匹配的密钥')}
        </p>
      )}
      <div className="below">
        <button onClick={openVault}>
          <ArrowUpRight />
          {tr('打开密钥仓库')}
        </button>
        <button onClick={() => refresh((n) => n + 1)}>{tr('刷新列表')}</button>
      </div>
    </>
  )
}
import Teams, { useDirectory, ArchivedRooms } from './Teams'
import Rooms from './Rooms'
function Modal({ close, children }) {
  return (
    <div className="veil" onMouseDown={close}>
      <section className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cross">
          <Icon title={translateUI('关闭')} icon={X} onClick={close} />
        </div>
        {children}
      </section>
    </div>
  )
}
function plain(node) {
  return typeof node === 'string'
    ? node
    : Array.isArray(node)
      ? node.map(plain).join('')
      : plain(node?.props?.children || '')
}
function localPicture(src, cwd) {
  if (!src || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return null
  let file = src.split(/[?#]/, 1)[0]
  try {
    file = decodeURIComponent(file)
  } catch {
    return null
  }
  if (!/\.(?:svg|png|jpe?g|gif|webp|avif)$/i.test(file)) return null
  return file.startsWith('/') ? file : cwd + '/' + file
}
function PictureLink({ href, children, cwd, title }) {
  const path = localPicture(href, cwd)
  if (!path)
    return (
      <a href={href} title={title} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  return (
    <>
      <Photo key={path} src={path} alt={plain(children)} cwd={cwd} linked />
      <a
        href={'/download?path=' + encodeURIComponent(path)}
        download
        title={title}
      >
        {children}
      </a>
    </>
  )
}
function Photo({ src, alt, cwd, linked }) {
  const [full, expand] = use(false),
    [fail, failed] = use(false)
  useEffect(() => {
    if (!full) return
    const close = (e) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [full])
  if (!src) return alt
  const url = /^https:\/\//i.test(src)
    ? src
    : '/image?path=' +
      encodeURIComponent(src.startsWith('/') ? src : cwd + '/' + src)
  if (fail && linked) return null
  return fail ? (
    <a href={url} target="_blank" rel="noreferrer">
      {alt || translateUI('图片未能加载')}
      {translateUI('· 打开原图')}
    </a>
  ) : (
    <>
      <img
        className="inlinePhoto"
        referrerPolicy="no-referrer"
        loading="lazy"
        src={url}
        alt={alt}
        onError={() => failed(true)}
        onClick={() => expand(true)}
      />
      {full &&
        createPortal(
          <div className="lightbox" onClick={() => expand(false)}>
            <img src={url} referrerPolicy="no-referrer" alt={alt} />
          </div>,
          document.body,
        )}
    </>
  )
}
function Message({ m, retry, revise, cwd }) {
  if (m.type === 'transfer')
    return (
      <div className="transferLine">
        {agentLabel(m.from, m.fromModel)} <ArrowRight />{' '}
      {agentLabel(m.agent, m.model)} · {modelName(m.agent, m.model)}
      </div>
    )
  if (m.type === 'user')
    return (
      <div className="user">
        <div>
          {m.images?.map((src) => (
            <Photo key={src} src={src} cwd={cwd} />
          ))}
          {m.files?.map((n) => (
            <small key={n}>
              <Paperclip />
              {n}
            </small>
          ))}
          {m.text}
        </div>
        <CopyBtn text={m.text} />
        {revise && (
          <Icon
            title={translateUI('编辑并从这里分支')}
            icon={Pencil}
            onClick={revise}
          />
        )}
      </div>
    )
  if (m.type === 'error')
    return (
      <div className="problem">
        {m.text}
        {retry && (
          <button onClick={retry}>
            <RefreshCw />
            {translateUI('重试')}
          </button>
        )}
      </div>
    )
  if (m.type === 'capture' || (m.type === 'tool' && m.images?.length))
    return (
      <div className="capture">
        {m.images.map((src) => (
          <figure key={src}>
            <Photo src={src} alt={translateUI('浏览器截图')} cwd={cwd} />
            <figcaption>
              {translateUI('浏览器截图')}
              <a download href={'/image?path=' + encodeURIComponent(src)}>
                {translateUI('下载原图')}
              </a>
            </figcaption>
          </figure>
        ))}
      </div>
    )
  if (m.type === 'tool' || m.type === 'note')
    return (
      <details>
        <summary>
          <ChevronRight />
          <span className="clip">{m.label || translateUI('正在执行')}</span>
          {m.status === 'failed' && translateUI('失败')}
        </summary>
        <pre>{m.text}</pre>
      </details>
    )
  return <Reply text={m.text} cwd={cwd} />
}
const Reply = React.memo(function Reply({ text, cwd }) {
  const m = {
    text: text.replace(
      /!\[([^\]\n]*)\]\s*\((https:\/\/(?:www\.)?google\.[a-z.]+\/maps[^\s)]*)\)/gi,
      (_, label, url) =>
        '[' +
        (label.replace(translateUI('截图'), '') || translateUI('查看地图')) +
        '](' +
        url +
        ')',
    ),
  }
  return (
    <div className="md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[highlight]}
        components={{
          a: (props) => <PictureLink {...props} cwd={cwd} />,
          img: ({ src, alt }) => (
            <Photo
              key={src}
              src={localPicture(src, cwd) || src}
              alt={alt}
              cwd={cwd}
            />
          ),
          pre: ({ children }) => (
            <div className="code">
              <div>
                {children.props.className?.replace('language-', '') ||
                  translateUI('代码')}
                <CopyBtn text={plain(children.props.children)} />
              </div>
              <pre>{children}</pre>
            </div>
          ),
        }}
      >
        {m.text}
      </Markdown>
      <CopyBtn text={m.text} />
    </div>
  )
})
function Approval({ chat, post }) {
  const [answers, set] = use({}),
    r = chat.request
  const respond = (yes) =>
    post('answer', { id: chat.id, request: r.id, yes, answers })
  return (
    <div className="approval">
      <b>{translateUI('需要你的确认')}</b>
      <pre>{r.label}</pre>
      {r.questions?.map((q) => (
        <div key={q.id}>
          {q.question}
          {q.options?.map((o) => (
            <button
              key={o.label}
              onClick={() => set({ ...answers, [q.id]: o.label })}
            >
              {o.label}
            </button>
          ))}
          <input
            value={answers[q.id] || ''}
            onChange={(e) => set({ ...answers, [q.id]: e.target.value })}
          />
        </div>
      ))}
      <div className="inline">
        <button onClick={() => respond(false)}>{translateUI('拒绝')}</button>
        <button className="primary" onClick={() => respond(true)}>
          {r.questions ? translateUI('提交') : translateUI('允许本次')}
        </button>
      </div>
    </div>
  )
}
const darkMark = fetch('/mark.svg?lz12')
  .then((r) => r.text())
  .then((svg) => {
    const white = svg.replaceAll('#121212', '#ffffff')
    return 'data:image/svg+xml;base64,' + btoa(white)
  })
  .catch(() => '/mark.svg?lz12')
function fullHandoff(c) {
  return c.messages
    .map((m, i) => {
      const speaker = agentLabel(m.agent || c.agent, m.model || c.model)
      const role =
        {
          user: translateUI('用户'),
          assistant: speaker,
          tool: translateUI('工具'),
          note: translateUI('记录'),
          error: translateUI('错误'),
          transfer: translateUI('交接'),
          capture: translateUI('截图'),
        }[m.type] || m.type
      const files = [
        ...new Set(
          [
            ...(m.attachments?.length ? m.attachments : m.files || []),
            ...(m.images || []),
            m.editPath,
          ].filter(Boolean),
        ),
      ]
      return [
        ['#' + (i + 1), role, m.label, m.status].filter(Boolean).join(' · '),
        m.text,
        files.length
          ? translateUI('文件引用：') +
            files.join(language === 'zh' ? '、' : ', ')
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n\n')
}
const transferLimit = (p) => (p?.mode === 'full' ? 200000 : 24000)
function handoffText(c, to, compact = false) {
  const last = c.messages.findLastIndex(
    (m) => m.type === 'transfer' && m.from === to,
  )
  const chunk = c.messages.slice(Math.max(c.memoryStart || 0, last))
  const edits = [
    ...new Set(
      chunk
        .filter(
          (m) =>
            m.type === 'tool' &&
            (m.editPath || /^(Edit |编辑 )/.test(m.label || '')),
        )
        .map((m) => m.editPath || m.label.replace(/^(Edit |编辑 )/, '')),
    ),
  ].slice(-25)
  const context = chunk
    .filter((v) => v.type === 'user' || v.type === 'assistant')
    .slice(-10)
    .map(
      (m) =>
        (m.type === 'user' ? translateUI('用户') : agentLabel(m.agent || c.agent, m.model || c.model)) +
        '：' +
        m.text.slice(0, 2500),
    )
    .join('\n\n')
  const progress = chunk.findLast((m) => m.progress || m.progressText)
  const first =
    c.messages.slice(c.memoryStart || 0).find((m) => m.type === 'user')?.text ||
    ''
  return [
    selfManaged(c)
      ? chunk.filter((m) => m.type === 'user').length > 5 &&
        translateUI('历史摘要（仅供参考）\n') + summary(c, translateUI)
      : c.digest?.text && translateUI('历史摘要（仅供参考）\n') + c.digest.text,
    last < 0 && chunk.filter((m) => m.type === 'user').length > 5
      ? translateUI('最初目标：') + first.slice(0, 1200)
      : '',
    edits.length
      ? translateUI('涉及的文件：') +
        edits.join(language === 'zh' ? '、' : ', ').slice(0, 1600)
      : '',
    progress
      ? translateUI('最近记录的计划（请核实）：') +
        (progress.progressText || progress.text).slice(0, 1800)
      : '',
    compact
      ? chunk
          .filter((m) => ['user', 'assistant'].includes(m.type))
          .slice(-2)
          .map(
            (m) =>
              (m.type === 'user' ? translateUI('用户') : translateUI('助手')) +
              '：' +
              m.text.slice(-600),
          )
          .join('\n')
      : context.slice(-11500),
    chunk.at(-1)?.type === 'error'
      ? translateUI('上一轮中断，请先核对已完成的部分。')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}
function App() {
  const [memories, setMemories] = use(null)
  const [clearing, setClearing] = use(false)
  const [handoff, stage] = use(null),
    [preview, previewSet] = use(null)
  const narrow = () => innerWidth < 820
  const [dockerOn, openDocker] = use(location.hash === '#docker'),
    [dockerGrant, grantDocker] = use(null)
  function dockerView(on) {
    openDocker(on)
    open('')
    dialog('')
    if (on && narrow()) sidebar(false)
    history.replaceState(
      null,
      '',
      on
        ? '#docker'
        : roomView
          ? '#room/' + roomView
          : id
            ? '#chat/' + id
            : location.pathname,
    )
  }
  const [sshOn, setSSH] = use(location.hash === '#ssh'),
    [opened, keepSSH] = use(location.hash === '#ssh')
  function toggleSSH(on) {
    if (on) keepSSH(true)
    setSSH(on)
    history.replaceState(
      null,
      '',
      on
        ? '#ssh'
        : roomView
          ? '#room/' + roomView
          : id
            ? '#chat/' + id
            : location.pathname,
    )
  }
  const [pinned, pin] = persistent('links-v5', [
      ...new Set([
        'teams',
        ...(JSON.parse(localStorage.getItem('links-v4') || 'null') || [
          ...new Set(
            (
              JSON.parse(
                localStorage.getItem('links-v3') ||
                  localStorage.getItem('links-v2') ||
                  localStorage.getItem('links') ||
                  'null',
              ) || ['storage', 'review', 'plugins']
            )
              .flatMap((x) => (x === 'storage' ? [x, 'ssh'] : [x]))
              .concat('ssh', 'connectors')
              .flatMap((x) => (x === 'ssh' ? [x, 'vault'] : [x])),
          ),
        ]),
      ]),
    ]),
    [filter, filterBy] = use(translateUI('全部')),
    [plan, planning] = use(false),
    [matches, results] = use([]),
    [initial, fileOpen] = use(''),
    [destination, dest] = use(null),
    [tabs, setTabs] = persistent('openChats', []),
    [panelWidth, sizePanel] = persistent('panelWidth', 48),
    [sideWidth, sizeSide] = persistent('sideWidth', 245)
  const draftsRef = useRef(new Map())
  const [state, setState] = use({ projects: [], chats: [] }),
    [auth, setAuth] = use({ models: [] }),
    [online, connect] = use(false),
    [side, sidebar] = use(!narrow()),
    [modal, dialog] = use(''),
    [menu, open] = use(''),
    [text, type] = use(''),
    [chosenKey, chooseKey] = use(null),
    [files, attach] = use([]),
    [query, search] = use(''),
    [sending, wait] = use(false),
    [err, warn] = use(''),
    [tab, toggle] = use(''),
    [panes, mount] = use([]),
    [wide, expand] = use(false),
    [login, sign] = use(false),
    [bottom, stick] = use(true),
    [collapsed, fold] = persistent('collapsed', []),
    [theme, paint] = persistent('theme', 'auto'),
    [id, select] = persistent('chat', ''),
    [path, folder] = persistent('folder', ''),
    [agent, provider] = persistent('provider', 'codex'),
    [mode, permission] = persistent('permission', 'default'),
    [prefs, settings] = persistent('prefs', {}),
    [renaming, rename] = use('')
  setAliases(state.projectNames)
  const uploadOf = useUploads()
  const input = useRef(),
    upload = useRef(),
    log = useRef(),
    follow = useRef(true),
    timeout = useRef(),
    stack = useRef([]),
    [future, setFuture] = use([])
  const chat = state.chats.find((c) => c.id === id),
    pending =
      chat && handoff?.id === id && handoff.to !== chat.agent ? handoff : null,
    active = pending?.to || chat?.agent || agent,
    cwd =
      chat?.path || (state.projects.includes(path) ? path : state.projects[0]),
    busy = chat?.busy || sending
  const [roomView, setRoomView] = use(
    () => location.hash.match(/^#room\/(new|[a-f0-9-]+)$/)?.[1] || '',
  )
  const [teamOpen, setTeamOpen] = use(!!roomView)
  const roomDrafts = useRef(new Map())
  function visitRoom(next, record = true, p = cwd) {
    openDocker(false)
    grantDocker(null)
    if (record) {
      stack.current.push({ id, path: cwd, room: roomView })
      setFuture([])
    }
    if (!roomView) draftsRef.current.set(id || cwd, { text, files })
    if (next !== 'new') reloadRooms()
    folder(p)
    select('')
    setRoomView(next)
    setTeamOpen(true)
    if (narrow()) {
      sidebar(false)
      pane('')
    }
    open('')
    dialog('')
    history.replaceState(null, '', '#room/' + next)
  }
  const [directory, reloadRooms] = useDirectory(
    teamOpen || modal === 'archive' || !!roomView,
    roomView,
    state.projects,
  )
  useEffect(() => {
    const match = directory.rooms.find((x) => x.id === roomView && !x.archive)
    if (match && (match.path !== cwd || id)) {
      folder(match.path)
      select('')
    }
  }, [roomView, directory.rooms])
  async function manageRoom(x, action) {
    const deleting = action === 'delete'
    if (
      deleting &&
      !window.confirm(
        translateUI('永久删除房间「') +
          x.name +
          translateUI(
            '」及 LZ12 群聊记录？此操作不可撤销。项目文件夹、附件、手动修改的记录和服务商历史会保留。',
          ),
      )
    )
      return
    if (
      !deleting &&
      x.status === 'running' &&
      !window.confirm(translateUI('归档会停止房间内所有智能体，继续吗？'))
    )
      return
    try {
      const result = await api('teams', {
        path: x.path,
        room: x.id,
        op: deleting ? 'roomDelete' : 'roomArchive',
        confirm: deleting,
        updated: x.updated,
        archive: action === 'archive',
      })
      reloadRooms()
      if (action === 'restore') {
        visitRoom(x.id, true, x.path)
        return
      }
      if (deleting) roomDrafts.current.delete(x.id)
      stack.current = stack.current.filter((v) => v.room !== x.id)
      setFuture(future.filter((v) => v.room !== x.id))
      if (roomView === x.id) go(null, x.path, false)
      if (result.kept) flash(translateUI('已保留手动修改的群聊记录'))
    } catch (e) {
      reloadRooms()
      window.alert(e.message)
    }
  }
  const keyScope = JSON.stringify([id, cwd, active])
  const selectedKey = chosenKey?.scope === keyScope ? chosenKey.item : null
  useEffect(() => {
    chooseKey(null)
    grantDocker(null)
    dialog((m) => (m === 'vaultPicker' ? '' : m))
  }, [keyScope])
  setCustomProviders(auth.customProviders)
  const customProviders = auth.customProviders || []
  const wanted = String(
    (pending?.to === 'custom' && pending.model) || prefs.custom?.model || '',
  ).split('/')[0]
  const custom =
    customProviders.find(
      (p) => p.id === wanted || p.aliases.includes(wanted),
    ) || customProviders[0]
  const activeName =
    active === 'custom' ? custom?.label || agents.custom : agents[active]
  const models =
    active === 'codex'
      ? auth.models
      : active === 'custom'
        ? (auth.customModels || []).filter((m) => m.provider === custom?.id)
        : active === 'muse'
        ? auth.museModels || []
        : active === 'agy'
          ? auth.agyModels || []
          : auth.claudeModels || [
              {
                id: 'default',
                label: translateUI('自动选择'),
                levels: ['low', 'medium', 'high', 'xhigh', 'max'],
              },
            ]
  const pref = prefs[active] || {},
    model = models.find((m) => m.id === pref.model) || models[0],
    effort = model?.levels.includes(pref.effort)
      ? pref.effort
      : model?.levels.includes('medium')
        ? 'medium'
        : model?.levels[0]
  const chats = [...state.chats].sort((a, b) => b.updated - a.updated),
    present = chats.filter(
      (c) =>
        !c.archive &&
        (filter === translateUI('全部') ||
          (filter === translateUI('运行中')
            ? c.busy
            : filter === translateUI('未读')
              ? c.unread
              : c.pin)),
    ),
    ready = auth[active]
  const flash = (t) => {
    warn(t)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => warn(''), 5500)
  }
  async function post(a, b) {
    try {
      return await api(a, b)
    } catch (e) {
      flash(e.message)
    }
  }
  useEffect(() => {
    if (active === 'agy' && !busy) refresh()
  }, [active, busy])
  function refresh() {
    post('auth').then((v) => {
      if (v) setAuth(v)
    })
  }
  useEffect(() => {
    let ws,
      retry,
      closed = false
    const start = () => {
      ws = socket('/events')
      ws.onmessage = (e) => {
        setState(JSON.parse(e.data))
        connect(true)
      }
      ws.onopen = refresh
      ws.onclose = () => {
        connect(false)
        // Back to the sign-in page once the session ends
        fetch('/auth/state')
          .then((r) => r.json())
          .then((s) => s.authed || location.reload())
          .catch(() => {})
        if (!closed) retry = setTimeout(start, 1600)
      }
    }
    start()
    const focus = () => refresh()
    window.addEventListener('focus', focus)
    return () => {
      closed = true
      clearTimeout(retry)
      ws.close()
      window.removeEventListener('focus', focus)
    }
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme
      const icon = document.querySelector('link[rel=icon]')
      if (document.documentElement.dataset.theme === 'dark')
        darkMark.then((url) => {
          if (document.documentElement.dataset.theme === 'dark') icon.href = url
        })
      else icon.href = '/mark.svg?lz12'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    const el = input.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = Math.min(210, el.scrollHeight) + 'px'
    }
  }, [text, tab, id])
  useEffect(() => {
    if (follow.current && log.current)
      log.current.scrollTop = log.current.scrollHeight
  }, [chat, tab])
  useEffect(() => {
    function keys(e) {
      if (sshOn || dockerOn) return
      if (e.target.closest?.('.xterm,.screen') || e.isComposing) return
      if ((e.metaKey || e.ctrlKey) && !modal) {
        const k = e.key.toLowerCase()
        if (
          k === 'p' ||
          k === ',' ||
          k === '/' ||
          k === '\x60' ||
          (k === 'o' && e.shiftKey) ||
          /^[1-9]$/.test(k)
        ) {
          e.preventDefault()
          if (/^[1-9]$/.test(k)) {
            if (present[k - 1]) go(present[k - 1])
            return
          }
          execute(
            k === 'p'
              ? e.shiftKey
                ? 'commands'
                : 'find'
              : k === ','
                ? 'account'
                : k === '/'
                  ? 'keys'
                  : k === 'o'
                    ? 'new'
                    : 'terminal',
          )
          return
        }
      }
      if (e.key === 'Escape') {
        if (menu) open('')
        else if (modal) dialog('')
        else if (wide) expand(false)
        else if (narrow()) sidebar(false)
      }
      if ((e.metaKey || e.ctrlKey) && ['k', 'n', 'b'].includes(e.key)) {
        e.preventDefault()
        if (e.key === 'k') show('search')
        if (e.key === 'n') go(null)
        if (e.key === 'b') sidebar(!side)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  function execute(k) {
    dialog('')
    open('')
    if (k === 'new') return go(null)
    if (k === 'plan') return planning(!plan)
    if (tools[k]) return pane(k)
    show(k)
  }
  function editFile(f) {
    fileOpen(f)
    dialog('storage')
    open('')
  }
  async function fork(c, msg) {
    const r = await post('fork', { id: c.id, before: msg?.turnId })
    if (r) {
      go(r)
      if (msg) type(msg.text)
    }
  }
  function drag(e, isSide = false) {
    const bounds =
      e.currentTarget.parentElement.parentElement.getBoundingClientRect()
    const resize = (v) =>
      isSide
        ? sizeSide(Math.min(410, Math.max(185, v.clientX)))
        : sizePanel(
            Math.min(
              76,
              Math.max(25, ((bounds.right - v.clientX) / bounds.width) * 100),
            ),
          )
    window.addEventListener('pointermove', resize)
    window.addEventListener(
      'pointerup',
      () => window.removeEventListener('pointermove', resize),
      { once: true },
    )
  }
  const selectedLink = (k) => {
    if (k === 'teams' && pinned.includes(k))
      return (
        <Teams
          key="teams"
          data={directory}
          manage={manageRoom}
          selected={roomView}
          choose={visitRoom}
          expanded={teamOpen}
          expand={setTeamOpen}
        />
      )
    const [I, title] = links[k]
    return (
      <button key={k} onClick={() => show(k)}>
        <I />
        {title}
      </button>
    )
  }
  useEffect(() => {
    if (!chat) return
    if (!tabs.includes(id)) setTabs([...tabs, id].slice(-12))
    if (chat.unread && document.visibilityState === 'visible' && !modal)
      post('edit', { id, unread: false })
  }, [id, chat?.unread, !!chat])
  useEffect(() => {
    if (!online) return
    const deep = () => {
      const c = state.chats.find((v) => '#chat/' + v.id === location.hash)
      if (c && c.id !== id) go(c)
    }
    deep()
    window.addEventListener('hashchange', deep)
    return () => window.removeEventListener('hashchange', deep)
  }, [online])
  const [skillList, setSkills] = use([]),
    [loading, load] = use(false),
    [reload, rescan] = use(0),
    [reviewer, setReviewer] = persistent('reviewer', 'user'),
    [depth, setDepth] = persistent('depth', 1),
    [scope, setScope] = use(0),
    [extra, setExtra] = use(''),
    [cursor, move] = use(0)
  const reviews =
    active === 'custom'
      ? {
          user: [translateUI('手动审查'), translateUI('需要批准时询问我')],
          edits: [translateUI('接受编辑'), translateUI('自动允许文件编辑')],
        }
      : active === 'muse'
      ? { user: [translateUI('仅对话'), 'Muse AI'] }
      : active === 'agy'
        ? {
            user: [translateUI('手动审查'), 'Antigravity · Default'],
            edits: [translateUI('接受编辑'), 'Antigravity · Accept edits'],
            auto: [translateUI('自动审查'), 'Antigravity · Auto'],
          }
        : active === 'codex'
          ? {
              user: [translateUI('手动审查'), translateUI('需要批准时询问我')],
              auto: [
                translateUI('自动审查'),
                translateUI('由 Codex 判断操作风险'),
              ],
              strict: [
                translateUI('严格审查'),
                translateUI('不受信任的命令都要确认'),
              ],
            }
          : {
              user: [translateUI('手动审查'), translateUI('需要批准时询问我')],
              auto: [
                translateUI('自动审查'),
                translateUI('由 Claude Code 自动评估'),
              ],
              edits: [translateUI('接受编辑'), translateUI('自动允许文件编辑')],
            }
  const reviewerKey = reviews[reviewer] ? reviewer : 'user'
  const depths = [
    translateUI('仅严重问题'),
    translateUI('标准'),
    translateUI('全面'),
  ]
  const scopes = [
    translateUI('未提交的更改'),
    translateUI('最近一次提交'),
    translateUI('当前分支相对默认分支的更改'),
  ]
  const token = text.match(/(?:^|\s)([@$][^\s]*|\/[^\s/]*)$/)?.[1]
  const quotaModel = model?.id
  const [quota, loadQuota] = useQuota(api, active, quotaModel, !!chat?.busy)
  function showQuota(clear = false) {
    if (clear) type('')
    if (active === 'muse')
      return flash(translateUI('请在 Muse App 中查看用量。'))
    show('quota')
    loadQuota(true)
  }
  const quotaCommand =
    ['agy', 'muse'].includes(active) &&
    /^\/u?s?a?g?e?$/i.test(text.trim()) &&
    '/usage'.startsWith(text.trim().toLowerCase())
  const slash = token?.startsWith('/') && active === 'codex'
  const at = token?.startsWith('@')
  useEffect(() => {
    let live = true
    if (!at || !cwd) return
    const t = setTimeout(
      () =>
        api('searchFiles', { path: cwd, query: token.slice(1) })
          .then((a) => {
            if (live) results(a)
          })
          .catch((e) => flash(e.message)),
      110,
    )
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [token, cwd])
  const matching = skillList
    .filter(
      (v) =>
        v.enabled &&
        v.name.toLowerCase().includes(token?.slice(1).toLowerCase() || ''),
    )
    .slice(0, 8)
  const [connections, setConnections] = use([])
  useEffect(() => {
    let live = true
    setConnections([])
    if (cwd)
      api('connectors', { op: 'list', path: cwd })
        .then((v) => {
          if (live) setConnections(v.items)
        })
        .catch((e) => {
          if (live && modal === 'connectors') flash(e.message)
        })
    return () => {
      live = false
    }
  }, [cwd, modal, at])
  const suggestions = at
    ? [
        ...connections
          .filter(
            (c) =>
              c.enabled &&
              c.here &&
              c.name.toLowerCase().includes(token.slice(1).toLowerCase()),
          )
          .map((c) => ({
            name: c.name,
            description:
              translateUI('连接器 · ') +
              (c.write ? translateUI('读写') : translateUI('只读')),
          })),
        ...matches
          .slice(0, 10)
          .map((f) => ({ name: f, description: translateUI('项目文件') })),
      ]
    : quotaCommand
      ? [
          {
            name: 'usage',
            description:
              active === 'muse'
                ? translateUI('在 Muse App 中查看用量')
                : translateUI('查看 Antigravity 额度'),
          },
        ]
      : slash
        ? [
            { name: 'compact', description: translateUI('压缩本次对话上下文') },
            { name: 'plan', description: translateUI('切换计划模式') },
            { name: 'git', description: translateUI('工作树与分支') },
            { name: 'browser', description: translateUI('打开浏览器') },
            { name: 'tasks', description: translateUI('定时任务') },
            { name: 'terminal', description: translateUI('打开终端') },
            { name: 'plugins', description: translateUI('插件') },
            { name: 'review', description: translateUI('审查代码更改') },
            { name: 'skills', description: translateUI('浏览技能') },
            { name: 'new', description: translateUI('新对话') },
          ].filter(
            (v) =>
              v.name.startsWith(token.slice(1)) &&
              !(v.name === 'compact' && selfManaged(chat || { agent: active })),
          )
        : matching
  const visible = token && !modal && menu !== 'dismiss' && suggestions.length
  useEffect(() => {
    let ignore = false
    setSkills([])
    if (cwd) {
      load(true)
      api('skills', { agent: active, path: cwd })
        .then((v) => {
          if (!ignore) setSkills(v)
        })
        .catch((e) => {
          if (!ignore) flash(e.message)
        })
        .finally(() => {
          if (!ignore) load(false)
        })
    }
    return () => (ignore = true)
  }, [active, cwd, reload])
  function insertSkill(v, fromMenu = false) {
    const prefix = token
      ? text.slice(0, -token.length)
      : text + (text && !/\s$/.test(text) ? ' ' : '')
    type(prefix)
    dialog('')
    open('')
    move(0)
    if (at && fromMenu) {
      type(prefix + '@' + v.name + ' ')
      return
    }
    if (quotaCommand && fromMenu && v.name === 'usage') return showQuota(true)
    if (slash && fromMenu) {
      if (v.name === 'compact') {
        type('')
        return compress()
      }
      if (v.name === 'new') go(null)
      else execute(v.name)
    } else {
      type(prefix + (active === 'codex' ? '$' : '/') + v.name + ' ')
      setTimeout(() => input.current.focus(), 30)
      if (narrow()) sidebar(false)
    }
  }
  function show(x) {
    if (x === 'teams') {
      if (!pinned.includes('teams')) pin(['teams', ...pinned])
      setTeamOpen(true)
      sidebar(true)
      dialog('')
      open('')
      return
    }
    if (x === 'vault') {
      dialog('')
      open('')
      openVault()
      return
    }
    if (x === 'ssh') {
      open('')
      dialog('')
      toggleSSH(true)
      return
    }
    if (x === 'storage') fileOpen('')
    search('')
    dialog(x)
    open('')
  }
  function pane(x, loginMode = false) {
    if (x) {
      mount([...new Set([...panes, x])])
      if (x === 'terminal') sign(loginMode)
      if (narrow()) sidebar(false)
    }
    toggle(x)
    if (!x) expand(false)
    open('')
    dialog('')
  }
  function go(c, p = c?.path || cwd, record = true) {
    openDocker(false)
    grantDocker(null)
    stage(null)
    previewSet(null)
    setRoomView('')
    if (!roomView) draftsRef.current.set(id || cwd, { text, files })
    const pending = draftsRef.current.get(c?.id || p)

    history.replaceState(null, '', c ? '#chat/' + c.id : location.pathname)
    planning(!!c?.plan)
    if (p !== cwd) dest(null)
    if (record) {
      stack.current.push({ id, path: cwd, room: roomView })
      setFuture([])
    }
    if (c) {
      provider(c.agent)
      settings({ ...prefs, [c.agent]: { model: c.model, effort: c.effort } })
      setReviewer(c.reviewer || 'user')
      permission(c.mode || 'default')
    }
    folder(p)
    select(c?.id || '')
    dialog('')
    open('')
    type(pending?.text || '')
    attach(pending?.files || [])
    follow.current = true
    stick(true)
    if (narrow()) {
      sidebar(false)
      pane('')
    }
    setTimeout(() => input.current?.focus(), 80)
  }
  function travel(forward) {
    const dest = forward ? future.at(-1) : stack.current.pop()
    if (!dest) return
    if (forward) {
      stack.current.push({ id, path: cwd, room: roomView })
      setFuture(future.slice(0, -1))
    } else setFuture([...future, { id, path: cwd, room: roomView }])
    if (dest.room) return visitRoom(dest.room, false, dest.path)
    go(
      chats.find((c) => c.id === dest.id),
      dest.path,
      false,
    )
  }
  function chooseCustom(p) {
    const saved = prefs['custom:' + p.id]?.model
    const ref = p.models.some((m) => p.id + '/' + m.id === saved)
      ? saved
      : p.id + '/' + p.models[0].id
    settings({ ...prefs, custom: { model: ref, effort: 'none' } })
    choose('custom', ref)
  }
  function choose(a, ref) {
    open('')
    if (!chat) {
      provider(a)
      return
    }
    if (a === chat.agent) {
      stage(null)
      return
    }
    if (busy || chat.queue?.length)
      return flash(translateUI('请先等待当前任务和队列结束，或停止任务后交接'))
    if (chat.fork) return flash(translateUI('请先在新分支中完成一轮对话'))
    previewSet(
      (pending && ref && pending.to === a
        ? { ...pending, model: ref }
        : pending) || {
        model: ref,
        id,
        from: chat.agent,
        to: a,
        text: handoffText(chat, a),
        updated: chat.updated,
        count: chat.messages.length,
      },
    )
    show('handoff')
  }
  function addFiles(arr) {
    const added = []
    for (const x of arr) {
      if (x.size > MAX_FILE) flash(translateUI('单个文件不能超过 2 GB'))
      else if (![...files, ...added].some((y) => sameFile(x, y))) added.push(x)
    }
    added.forEach(startUpload)
    attach([...files, ...added])
  }
  async function compress(auto) {
    if (chat && selfManaged(chat)) {
      if (text.trim().toLowerCase() === '/compact') type('')
      return flash(translateUI('这个助手会自己压缩上下文，无需手动操作'))
    }
    if (!chat || busy || pending || chat.fork || chat.queue?.length)
      return flash(translateUI('请先完成对话、交接或队列'))
    try {
      const result = await api('compact', { id: chat.id, auto })
      if (auto === undefined)
        flash(
          result.changed
            ? translateUI('已压缩上下文，完整历史已保留')
            : translateUI('没有新的内容需要压缩'),
        )
      if (text.trim().toLowerCase() === '/compact') type('')
    } catch (e) {
      flash(e.message)
    }
  }
  async function send(content = text, review = false, queue = false) {
    if (content.trim().toLowerCase() === '/compact') return compress()
    if (['agy', 'muse'].includes(active) && /^\/usage$/i.test(content.trim()))
      return showQuota(true)
    if (
      pending &&
      (pending.from !== chat.agent ||
        pending.count !== chat.messages.length ||
        pending.updated !== chat.updated)
    ) {
      stage(null)
      return flash(translateUI('对话已变化，请重新交接'))
    }
    if (chat?.busy && content.trim() && !sending) {
      if (dockerGrant?.scope === keyScope)
        return flash(translateUI('请等待当前任务结束再发送容器授权'))
      if (selectedKey)
        return flash(translateUI('请等待当前任务完成后再发送密钥引用'))
      if (files.length)
        return flash(translateUI('请等待当前任务完成后发送附件'))
      wait(true)
      const r = await post(queue || active === 'muse' ? 'queue' : 'steer', {
        id,
        text: content,
        plan,
      })
      if (r) type('')
      if (r?.queued) flash(translateUI('当前无法插话，已排队'))
      wait(false)
      return
    }
    if (busy || (!content.trim() && !files.length)) return
    if (!cwd) return show('folder')
    if (!ready) return show('account')
    if (!model) return flash(translateUI('未获取到模型，请检查登录状态'))
    wait(true)
    open('')
    follow.current = true
    try {
      const payload = files.map(uploadRef)
      if (payload.some((x) => !x))
        throw Error(translateUI('附件还在上传，请稍候'))
      const r = await api('send', {
        dockerGrant:
          !review && content === text && dockerGrant?.scope === keyScope
            ? dockerGrant
            : undefined,
        vaultRef: !review && content === text ? selectedKey : undefined,
        id: chat?.id,
        path: cwd,
        agent: active,
        handoff: pending || undefined,
        model: model.id,
        mode,
        effort,
        review,
        reviewScope: scope,
        plan: plan && !review,
        reviewer: reviewerKey,
        text: content,
        files: payload,
      })
      if (pending) {
        stage(null)
        provider(active)
      }
      draftsRef.current.delete(id || cwd)
      history.replaceState(null, '', '#chat/' + r.id)
      select(r.id)
      grantDocker(null)
      chooseKey(null)
      type('')
      attach([])
      stick(true)
    } catch (e) {
      flash(e.message)
      // The server may have purged a partial file; check again and re-send
      files.filter(uploadRef).forEach(startUpload)
    } finally {
      wait(false)
    }
  }
  async function deleteChat(c) {
    if (c.busy || c.queue?.length)
      return flash(translateUI('请先停止任务并清空待发送队列'))
    if (
      !window.confirm(
        translateUI('永久删除「') +
          c.title +
          translateUI(
            '」？\n\n将删除 LZ12 会话和自动生成的聊天 Markdown，无法撤销。手动修改的文档、附件、项目记忆、分支和 CLI 原生历史将保留。',
          ),
      )
    )
      return
    const result = await post('deleteChat', {
      id: c.id,
      confirm: true,
      updated: c.updated,
      count: c.messages.length,
    })
    if (!result) return
    if (id === c.id) go(null, c.path, false)
    draftsRef.current.delete(c.id)
    stack.current = stack.current.filter((t) => t.id !== c.id)
    setFuture(future.filter((t) => t.id !== c.id))
    setTabs(tabs.filter((t) => t !== c.id))
    if (modal !== 'archive' && modal !== 'search') dialog('')
    flash(
      result.kept
        ? translateUI('对话已删除，已保留手动修改的文档')
        : translateUI('对话已删除'),
    )
  }
  function edit(c, b) {
    open('')
    post('edit', { id: c.id, ...b })
    if (b.archive && id === c.id) go(null)
  }
  const row = (c) => (
    <div
      key={c.id}
      onContextMenu={(e) => {
        e.preventDefault()
        rename(c.title)
        show('edit' + c.id)
      }}
      className={'row ' + (c.id === id ? 'selected' : '')}
    >
      <button onClick={() => go(c)}>
        {c.unread && c.id !== id && <i className="unread" />}
        {c.busy && <LoaderCircle className="spin" />}
        <span className="clip">{c.title}</span>
        <small>{ago(c.updated)}</small>
      </button>
      <Icon
        title={translateUI('对话选项')}
        icon={Ellipsis}
        onClick={() => {
          rename(c.title)
          show('edit' + c.id)
        }}
      />
    </div>
  )
  const target = chats.find((c) => modal === 'edit' + c.id)
  const picker = (k, title, body) => (
    <div className="pick">
      <button
        className={menu === k ? 'active' : ''}
        onClick={() => open(menu === k ? '' : k)}
      >
        {title}
      </button>
      {menu === k && <div className={'popup ' + k}>{body}</div>}
    </div>
  )
  const option = (key, title, chosen, click) => (
    <button
      key={key}
      onClick={() => {
        click()
        open('')
      }}
    >
      {title}
      {chosen && <Check className="end" />}
    </button>
  )
  const projectSelect = picker(
    'projects',
    <>
      <Folder />
      {name(cwd) || translateUI('选择项目')}
      <ChevronDown />
    </>,
    <>
      {state.projects.map((p) =>
        option(p, name(p), p === cwd, () => go(null, p)),
      )}
      <hr />
      <button onClick={() => show('folder')}>
        <FolderPlus />
        {translateUI('打开文件夹')}
      </button>
    </>,
  )
  const modeSelect = picker(
    'perms',
    <>
      {mode === 'full' ? (
        <ShieldAlert />
      ) : mode === 'read' ? (
        <Eye />
      ) : (
        <ShieldCheck />
      )}
      {!['codex', 'muse', 'custom'].includes(active) && mode === 'read'
        ? translateUI('计划模式')
        : modes[mode]}
      <ChevronDown />
    </>,
    Object.keys(modes).map((k) =>
      option(
        k,
        k === 'read' && !['codex', 'muse', 'custom'].includes(active)
          ? translateUI('计划模式')
          : modes[k],
        mode === k,
        () => permission(k),
      ),
    ),
  )
  const reviewSelect =
    mode === 'default'
      ? picker(
          'reviewer',
          <>
            <SlidersHorizontal />
            {reviews[reviewerKey][0]}
            <ChevronDown />
          </>,
          <>
            <small>{translateUI('操作审查等级')}</small>
            {Object.entries(reviews).map(([k, [title, info]]) =>
              option(
                k,
                <div>
                  {title}
                  <small>{info}</small>
                </div>,
                k === reviewerKey,
                () => setReviewer(k),
              ),
            )}
          </>,
        )
      : null
  const MainIcon = active === 'claude' ? Box : Code
  const tail = chat?.messages.at(-1)
  return (
    <div
      style={{
        '--panel-width': panelWidth + '%',
        '--side-width': sideWidth + 'px',
      }}
      className={
        'app ' +
        (side ? 'withside ' : '') +
        (tab ? 'withpanel ' : '') +
        (wide ? 'wide ' : '')
      }
      onMouseDown={(e) => {
        if (!e.target.closest('.pick')) open('')
      }}
    >
      {opened && <WebSSH visible={sshOn} back={() => toggleSSH(false)} />}
      {side && (
        <>
          <div className="shade" onClick={() => sidebar(false)} />
          <aside>
            <div className="brand">
              {picker(
                'brandmenu',
                <>
                  <img src="/mark.svg?lz12" alt="" />
                  LZ12
                  <ChevronDown />
                </>,
                <>
                  <button onClick={() => show('commands')}>
                    <Command />
                    {translateUI('命令菜单')}
                  </button>
                  <button onClick={() => show('account')}>
                    <Settings />
                    {translateUI('设置')}
                  </button>
                  <button onClick={() => sidebar(false)}>
                    <PanelLeft />
                    {translateUI('隐藏边栏')}
                  </button>
                </>,
              )}
              <div className="end" />
              {picker(
                'filtermenu',
                <ListFilter aria-label={translateUI('筛选聊天')} />,
                [
                  translateUI('全部'),
                  translateUI('运行中'),
                  translateUI('未读'),
                  translateUI('置顶'),
                ].map((k) => option(k, k, filter === k, () => filterBy(k))),
              )}
              <Icon
                icon={Search}
                title={translateUI('搜索聊天')}
                onClick={() => show('search')}
              />
            </div>
            <nav>
              <button onClick={() => go(null)}>
                <SquarePen />
                {translateUI('新聊天')}
              </button>
              <button
                className={dockerOn ? 'dk-active' : ''}
                onClick={() => dockerView(true)}
              >
                <Container />
                {translateUI('Docker 管理器')}
              </button>
              {pinned.filter((k) => links[k]).map(selectedLink)}
              {picker(
                'moremenu',
                <>
                  <LayoutGrid />
                  {translateUI('更多')}
                </>,
                <>
                  {Object.keys(links)
                    .filter((k) => !pinned.includes(k))
                    .map(selectedLink)}
                  <hr />
                  <button onClick={() => show('custom')}>
                    <SlidersHorizontal />
                    {translateUI('自定义边栏')}
                  </button>
                </>,
              )}
            </nav>
            {filter !== translateUI('全部') && (
              <button onClick={() => filterBy(translateUI('全部'))}>
                {filter}
                <X />
              </button>
            )}
            <i className="grip sideGrip" onPointerDown={(e) => drag(e, true)} />
            <div className="threads">
              {present.some((c) => c.pin) && (
                <>
                  <div className="section">{translateUI('置顶')}</div>
                  {present.filter((c) => c.pin).map(row)}
                </>
              )}
              <div className="section">
                {translateUI('项目')}
                <div className="end" />
                <Icon
                  title={translateUI('打开项目')}
                  icon={FolderPlus}
                  onClick={() => show('folder')}
                />
              </div>
              {state.projects.map((p) => {
                const group = present.filter((c) => c.path === p && !c.pin),
                  closed = collapsed.includes(p)
                return (
                  <div className="group" key={p}>
                    <div className="proj">
                      <button
                        title={p}
                        onClick={() =>
                          fold(
                            closed
                              ? collapsed.filter((q) => q !== p)
                              : [...collapsed, p],
                          )
                        }
                      >
                        {closed ? <Folder /> : <FolderOpen />}
                        <span className="clip">{name(p)}</span>
                      </button>
                      <Icon
                        title={translateUI('项目选项')}
                        icon={Ellipsis}
                        onClick={() => {
                          rename(p)
                          show('project')
                        }}
                      />
                      <Icon
                        title={translateUI('在此项目中新建对话')}
                        icon={SquarePen}
                        onClick={() => go(null, p)}
                      />
                    </div>
                    {!closed && (
                      <div className="groupitems">
                        {group.map(row)}
                        {!group.length && (
                          <button
                            className="emptyrow"
                            onClick={() => go(null, p)}
                          >
                            {translateUI('开始新对话')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="account">
              <button onClick={() => show('account')}>
                <span className="avatar">L</span>
                <div>
                  {translateUI('本地用户')}
                  <small>
                    <i className={online ? 'dot' : 'dot off'} />
                    {translateUI('本地主机')}
                  </small>
                </div>
              </button>
              <Icon
                title={translateUI('设置')}
                icon={Settings}
                onClick={() => show('account')}
              />
            </div>
            <Resources online={online} />
          </aside>
        </>
      )}
      {dockerOn && (
        <DockerManager
          cwd={cwd}
          back={() => dockerView(false)}
          side={() => sidebar(!side)}
          send={(g, t) => {
            if (!cwd) return flash(translateUI('请先选择项目'))
            if (plan) return flash(translateUI('请先退出计划模式，再选择容器'))
            if (chat?.busy)
              return flash(translateUI('请等待当前对话结束或新建对话'))
            if (roomView || active === 'muse')
              return flash(
                translateUI('请先打开 Codex、Claude 或 Antigravity 普通对话'),
              )
            grantDocker({ ...g, scope: keyScope })
            type(text ? text + '\n' + t : t)
            dockerView(false)
            setTimeout(() => input.current?.focus(), 100)
          }}
        />
      )}
      <div
        className="workspace"
        style={dockerOn ? { display: 'none' } : undefined}
      >
        <header>
          {!side && (
            <Icon
              title={translateUI('显示侧边栏')}
              icon={PanelLeft}
              onClick={() => sidebar(true)}
            />
          )}
          <div className="history">
            {side && (
              <Icon
                title={translateUI('收起边栏')}
                icon={PanelLeft}
                onClick={() => sidebar(false)}
              />
            )}
            <Icon
              title={translateUI('后退')}
              disabled={!stack.current.length}
              icon={ArrowLeft}
              onClick={() => travel(false)}
            />
            <Icon
              title={translateUI('前进')}
              disabled={!future.length}
              icon={ArrowRight}
              onClick={() => travel(true)}
            />
          </div>
          {roomView ? (
            <div className="team-title">
              {translateUI('智能体团队')}
              <ChevronRight size={15} />
              <span>
                {roomView === 'new'
                  ? translateUI('新建房间')
                  : translateUI('群聊房间')}
              </span>
              <small className="clip">{name(cwd || '')}</small>
            </div>
          ) : (
            <button
              className="headtitle"
              onClick={() => {
                if (chat) {
                  rename(chat.title)
                  show('edit' + chat.id)
                } else open('projects')
              }}
            >
              <span className="clip">
                {chat?.title || translateUI('新对话')}
              </span>
              {chat && <ChevronDown />}
            </button>
          )}
          <div className="end" />
          {!online && <small>{translateUI('正在连接…')}</small>}
          <div className="tools">
            {cwd && (
              <Icon
                icon={BookOpen}
                title={translateUI('项目记忆 MEMORY.md')}
                onClick={() => editFile(cwd + '/MEMORY.md')}
              />
            )}
            <Icon
              title={translateUI('命令菜单')}
              icon={Command}
              onClick={() => show('commands')}
            />
            <Icon
              title={translateUI('分支和工作树')}
              icon={GitBranch}
              onClick={() => show('git')}
            />
            {Object.entries(tools).map(([k, [icon, title]]) => (
              <Icon
                key={k}
                title={title}
                icon={icon}
                active={tab === k}
                onClick={() => pane(tab === k ? '' : k)}
              />
            ))}
          </div>
          <i className="divider" />
          <Icon
            icon={PanelRight}
            title={translateUI('切换侧面板')}
            active={!!tab}
            onClick={() => pane(tab ? '' : 'files')}
          />
        </header>
        {!roomView &&
          tabs.filter((t) => chats.some((c) => c.id === t && !c.archive))
            .length > 1 && (
            <div className="tabstrip">
              {tabs.map((t) => {
                const c = present.find((v) => v.id === t)
                return (
                  c && (
                    <div key={t} className={id === t ? 'selected' : ''}>
                      <button className="clip" onClick={() => go(c)}>
                        {c.title}
                      </button>
                      <button
                        title={translateUI('关闭标签页')}
                        onClick={() => {
                          const a = tabs.filter((v) => v !== t)
                          setTabs(a)
                          if (t === id) go(chats.find((v) => v.id === a.at(-1)))
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                )
              })}
              <button onClick={() => go(null)}>＋</button>
            </div>
          )}
        <div className="body">
          {roomView ? (
            (cwd || roomView === 'new') && (
              <Rooms
                key={roomView}
                path={cwd}
                auth={auth}
                selected={roomView}
                draftsRef={roomDrafts}
                choose={visitRoom}
                cancel={() => go(null)}
                Approval={Approval}
                Reply={Reply}
              />
            )
          ) : (
            <main
              className={chat ? 'conversation' : 'welcome'}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                addFiles(e.dataTransfer.files)
              }}
            >
              {chat ? (
                <div
                  className="log"
                  ref={log}
                  onScroll={(e) => {
                    const a = e.target
                    follow.current =
                      a.scrollHeight - a.scrollTop - a.clientHeight < 90
                    stick(follow.current)
                  }}
                >
                  <article>
                    {chat.messages.map((m, i) => (
                      <Message
                        key={m.id || i}
                        m={m}
                        cwd={cwd}
                        revise={
                          m.turnId &&
                          chat.agent === 'codex' &&
                          (!m.agent || m.agent === 'codex') &&
                          !busy &&
                          chat.native
                            ? () => fork(chat, m)
                            : null
                        }
                        retry={
                          m === tail && m.type === 'error' && !busy
                            ? () =>
                                send(
                                  chat.messages.findLast(
                                    (x) => x.type === 'user',
                                  )?.text || translateUI('重试'),
                                )
                            : null
                        }
                      />
                    ))}
                    {busy && !chat.request && (
                      <div className="working">
                        <LoaderCircle className="spin" />
                        {translateUI('正在处理')}
                      </div>
                    )}
                  </article>
                </div>
              ) : (
                <div className="headline">
                  <h1>{translateUI('想做点什么？')}</h1>
                </div>
              )}
              <div className="composerWrap">
                {pending && (
                  <div className="queue">
                    <ArrowRight />
                    {pending.mode === 'full'
                      ? translateUI('完全交接给')
                      : translateUI('交接给')}{' '}
                    {agentLabel(pending.to, pending.model)}
                    <div className="end" />
                    <button onClick={() => choose(pending.to)}>
                      {translateUI('编辑交接内容')}
                    </button>
                    <button onClick={() => stage(null)}>
                      {translateUI('取消')}
                    </button>
                  </div>
                )}
                {chat?.queue?.map((v, i) => (
                  <div className="queue" key={v.key}>
                    <History />
                    <span className="clip">{v.text}</span>
                    <div className="end" />
                    {i > 0 && (
                      <Icon
                        title={translateUI('向上移动')}
                        icon={ArrowUp}
                        onClick={() =>
                          post('queue', { id, key: v.key, op: 'up' })
                        }
                      />
                    )}
                    <Icon
                      title={translateUI('编辑排队消息')}
                      icon={Pencil}
                      disabled={!!text}
                      onClick={async () => {
                        if (
                          await post('queue', { id, key: v.key, op: 'remove' })
                        )
                          type(v.text)
                      }}
                    />
                    <Icon
                      title={translateUI('取消排队')}
                      icon={X}
                      onClick={() =>
                        post('queue', { id, key: v.key, op: 'remove' })
                      }
                    />
                  </div>
                ))}
                {plan && (
                  <div className="queue">
                    <Layers />
                    {translateUI('计划模式')}
                    <div className="end" />
                    {chat && !busy && (
                      <button
                        onClick={() => {
                          planning(false)
                          type(translateUI('请按上述计划开始执行。'))
                        }}
                      >
                        {translateUI('执行计划')}
                      </button>
                    )}
                    <Icon
                      icon={X}
                      title={translateUI('关闭计划模式')}
                      onClick={() => planning(false)}
                    />
                  </div>
                )}
                {chat && !bottom && (
                  <button
                    className="down"
                    onClick={() =>
                      (log.current.scrollTop = log.current.scrollHeight)
                    }
                  >
                    <ArrowDown />
                  </button>
                )}
                {chat?.request && (
                  <Approval key={chat.request.id} chat={chat} post={post} />
                )}
                {ready === false && (
                  <button
                    className="warning"
                    onClick={() =>
                      show(active === 'muse' ? 'musePair' : 'account')
                    }
                  >
                    <Unplug />
                    {activeName}{' '}
                    {active === 'muse'
                      ? translateUI('尚未连接，点击配对')
                      : translateUI('尚未登录，点击连接')}
                    <ArrowUpRight />
                  </button>
                )}
                <div className="composer">
                  {dockerGrant?.scope === keyScope && (
                    <button
                      className="dk-tag"
                      onClick={() => grantDocker(null)}
                    >
                      <Container size={15} />
                      {dockerGrant.name}
                      {translateUI('· 仅本轮 ·')}
                      {mode === 'read'
                        ? translateUI('只读')
                        : dockerGrant.label}{' '}
                      ×
                    </button>
                  )}
                  {selectedKey && (
                    <div className="attachments">
                      <button
                        title={translateUI('移除密钥引用')}
                        onClick={() => chooseKey(null)}
                      >
                        <KeyRound />
                        <span className="clip">
                          {selectedKey.alias} · {selectedKey.action} ·{' '}
                          {selectedKey.scope === 'session'
                            ? translateUI('当前会话')
                            : translateUI('仅本轮')}
                        </span>
                        <X />
                      </button>
                    </div>
                  )}
                  {!!files.length && (
                    <div className="attachments">
                      {files.map((f, i) => {
                        const job = uploadOf(f)
                        const percent = f.size
                          ? Math.floor(((job?.sent || 0) / f.size) * 100)
                          : 0
                        return (
                          <span className="upload" key={i}>
                            <button
                              title={job?.error || f.name}
                              onClick={() => {
                                cancelUpload(f)
                                attach(files.filter((_, j) => j !== i))
                              }}
                            >
                              <FileText />
                              <span className="clip">{f.name}</span>
                              {job?.status === 'uploading' && (
                                <small>{percent}%</small>
                              )}
                              {job?.status === 'waiting' && (
                                <small>{translateUI('等待网络')}{' '}{percent}%</small>
                              )}
                              {job?.status === 'error' && (
                                <small className="failed">{job.error || translateUI('上传失败')}</small>
                              )}
                              <X />
                              {job && job.status !== 'done' && (
                                <i style={{ width: percent + '%' }} />
                              )}
                            </button>
                            {job?.status === 'error' && (
                              <button onClick={() => startUpload(f)}>{translateUI('重试')}</button>
                            )}
                          </span>
                        )
                      })}
                    </div>
                  )}
                  {!!visible && (
                    <div className="popup suggestions">
                      {suggestions.map((v, i) => (
                        <button
                          key={v.path || v.name}
                          className={i === cursor ? 'selected' : ''}
                          onMouseDown={(e) => {
                            e.preventDefault()
                            insertSkill(v, true)
                          }}
                        >
                          <Command />
                          {token[0]}
                          {v.name}
                          <span className="clip">{v.description}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={input}
                    rows={1}
                    placeholder={
                      chat
                        ? translateUI('继续对话，@ 引用文件，/ 查看命令')
                        : translateUI('向 ') +
                          activeName +
                          translateUI(' 描述任务，@ 引用文件，/ 查看命令')
                    }
                    value={text}
                    onChange={(e) => {
                      move(0)
                      open('')
                      type(e.target.value)
                    }}
                    onPaste={(e) => {
                      if (e.clipboardData.files.length) {
                        e.preventDefault()
                        addFiles(e.clipboardData.files)
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return
                      if (visible && !e.shiftKey) {
                        if (e.key === 'Escape') {
                          e.preventDefault()
                          e.stopPropagation()
                          open('dismiss')
                          return
                        }
                        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
                          e.preventDefault()
                          move(
                            (cursor +
                              suggestions.length +
                              (e.key === 'ArrowDown' ? 1 : -1)) %
                              suggestions.length,
                          )
                          return
                        }
                        if (['Enter', 'Tab'].includes(e.key)) {
                          e.preventDefault()
                          insertSkill(
                            suggestions[cursor] || suggestions[0],
                            true,
                          )
                          return
                        }
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        send(text, false, e.ctrlKey || e.metaKey)
                      }
                      if (e.key === 'Tab' && e.shiftKey) {
                        e.preventDefault()
                        planning(!plan)
                      }
                      if (e.key === 'ArrowUp' && !text && chat) {
                        e.preventDefault()
                        type(
                          chat.messages.findLast((v) => v.type === 'user')
                            ?.text || '',
                        )
                      }
                    }}
                  />
                  <input
                    hidden
                    type="file"
                    multiple
                    ref={upload}
                    onChange={(e) => {
                      addFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  <div className="composebar">
                    {picker(
                      'add',
                      <Plus aria-label={translateUI('附件')} />,
                      <>
                        <button
                          onClick={() => {
                            upload.current.click()
                            open('')
                          }}
                        >
                          <Paperclip />
                          {translateUI('添加照片和文件')}
                        </button>
                        {active !== 'muse' && (
                          <button onClick={() => show('vaultPicker')}>
                            <KeyRound />
                            {translateUI('选择密钥')}
                          </button>
                        )}
                        <button onClick={() => show('skills')}>
                          <LayoutGrid />
                          {translateUI('技能')}
                        </button>
                        <button onClick={() => show('review')}>
                          <GitCompare />
                          {translateUI('代码审查')}
                        </button>
                        <button onClick={() => pane('files')}>
                          <FileText />
                          {translateUI('引用项目文件')}
                        </button>
                        <button onClick={() => show('folder')}>
                          <FolderPlus />
                          {translateUI('打开其他项目')}
                        </button>
                      </>,
                    )}
                    {picker(
                      'provider',
                      <>
                        <MainIcon />
                        {activeName}
                        <ChevronDown />
                      </>,
                      <>
                        {Object.entries(agents)
                          .filter(
                            ([k]) => k !== 'custom' || !customProviders.length,
                          )
                          .map(([k, v]) =>
                            option(k, v, active === k, () => choose(k)),
                          )}
                        {customProviders.map((p) =>
                          option(
                            'custom:' + p.id,
                            p.label,
                            active === 'custom' && custom?.id === p.id,
                            () => chooseCustom(p),
                          ),
                        )}
                        <hr />
                        <small>
                          {chat
                            ? translateUI(
                                '在当前聊天中交接，发送前可编辑上下文',
                              )
                            : translateUI('通过服务器上的 CLI 运行')}
                        </small>
                      </>,
                    )}
                    <div className="end" />
                    {picker(
                      'models',
                      <>
                        {model?.label || translateUI('选择模型')}
                        <ChevronDown />
                      </>,
                      <>
                        <small>{translateUI('模型')}</small>
                        {models.map((v) =>
                          option(v.id, v.label, model?.id === v.id, () =>
                            settings({
                              ...prefs,
                              [active]: { model: v.id, effort },
                              ...(active === 'custom' && {
                                ['custom:' + v.provider]: { model: v.id },
                              }),
                            }),
                          ),
                        )}
                      </>,
                    )}
                    {(!['agy', 'muse', 'custom'].includes(active) ||
                      model?.levels.length > 1) &&
                      picker(
                        'effort',
                        <>
                          <span>{levels[effort] || effort}</span>
                          <ChevronDown />
                        </>,
                        <>
                          <small>{translateUI('推理强度')}</small>
                          {model?.levels.map((v) =>
                            option(v, levels[v] || v, v === effort, () =>
                              settings({
                                ...prefs,
                                [active]: { model: model.id, effort: v },
                              }),
                            ),
                          )}
                        </>,
                      )}
                    {chat?.busy && text.trim() && (
                      <>
                        {active !== 'muse' && (
                          <button onClick={() => send()}>
                            {translateUI('插话')}
                          </button>
                        )}
                        <button onClick={() => send(text, false, true)}>
                          {translateUI('排队')}
                        </button>
                      </>
                    )}
                    <button
                      title={
                        chat?.busy
                          ? translateUI('停止生成')
                          : translateUI('发送')
                      }
                      aria-label={
                        chat?.busy
                          ? translateUI('停止生成')
                          : translateUI('发送')
                      }
                      className="send"
                      disabled={
                        !online ||
                        sending ||
                        (!chat?.busy && !text.trim() && !files.length)
                      }
                      onClick={() =>
                        chat?.busy ? post('stop', { id }) : send()
                      }
                    >
                      {chat?.busy ? (
                        <Square fill="currentColor" size={12} />
                      ) : (
                        <ArrowUp size={19} />
                      )}
                    </button>
                  </div>
                </div>
                <div className="below">
                  {!chat ? (
                    projectSelect
                  ) : (
                    <span title={cwd}>
                      <Folder />
                      {name(cwd)}
                    </span>
                  )}
                  <Icon
                    icon={Layers}
                    title={translateUI('计划模式 ⇧ Tab')}
                    active={plan}
                    onClick={() => planning(!plan)}
                  />
                  {active === 'muse' ? (
                    <small>{translateUI('仅对话 · 无本机权限')}</small>
                  ) : (
                    <>
                      {modeSelect}
                      {reviewSelect}
                    </>
                  )}
                  <QuotaMeter data={quota} agent={active} model={quotaModel} onClick={() => showQuota()} />
                  <div className="end" />
                  {chat && (
                    <ContextMeter
                      value={chat}
                      disabled={
                        !!(busy || pending || chat.fork || chat.queue?.length)
                      }
                      onChange={compress}
                    />
                  )}
                  <span className="host">
                    <Monitor />
                    {translateUI('本地主机')}
                  </span>
                </div>
              </div>
              {!chat && (
                <div className="hints">
                  {hints.map(([title, t, I]) => (
                    <button
                      key={title}
                      onClick={() => {
                        if (I === GitBranch) return show('review')
                        type(t)
                        input.current.focus()
                      }}
                    >
                      <I />
                      {title}
                    </button>
                  ))}
                </div>
              )}
            </main>
          )}
          {panes.map((k) => (
            <section hidden={tab !== k} key={k + cwd} className="panel">
              <i className="grip panelGrip" onPointerDown={drag} />
              <div className="panelhead">
                {tools[k][1]}
                <div className="end" />
                <Icon
                  icon={wide ? Minimize2 : Maximize2}
                  title={translateUI('切换宽度')}
                  onClick={() => expand(!wide)}
                />
                <Icon
                  title={translateUI('关闭面板')}
                  icon={X}
                  onClick={() => {
                    pane('')
                    mount(panes.filter((t) => t !== k))
                    if (k === 'terminal') sign(false)
                  }}
                />
              </div>
              {k === 'terminal' ? (
                <Shell path={cwd} login={login} refresh={refresh} />
              ) : k === 'browser' ? (
                <Browser path={cwd} destination={destination} />
              ) : (
                <FilePanel
                  edit={editFile}
                  path={cwd}
                  diff={k === 'diff'}
                  attach={(file) => {
                    type(text + '@' + file + ' ')
                    if (narrow() || wide) pane('')
                    input.current?.focus()
                  }}
                />
              )}
            </section>
          ))}
        </div>
      </div>
      {modal === 'storage' && !auth.home && (
        <Modal close={() => dialog('')}>
          <p>{translateUI('正在连接文件管理器…')}</p>
          <button onClick={refresh}>{translateUI('重试')}</button>
        </Modal>
      )}
      {modal === 'storage' && auth.home && (
        <Storage
          home={auth.home}
          projects={state.projects}
          cwd={cwd}
          initial={initial}
          close={() => dialog('')}
          attach={(p) => {
            type(text + ' @' + p + ' ')
            dialog('')
          }}
          choose={async (p) => {
            if (await post('add', { path: p })) go(null, p)
          }}
        />
      )}
      {modal && modal !== 'storage' && (
        <Modal close={() => dialog('')}>
          <Extras
            key={modal}
            {...{
              modal,
              state,
              post,
              show,
              cwd,
              model,
              active,
              effort,
              go,
              query,
              search,
              execute,
              pinned,
              pin,
              skillList,
              editFile,
              flash,
            }}
            openUrl={(url) => {
              dest({ url })
              pane('browser')
            }}
          />
          {modal === 'vaultPicker' && (
            <VaultPicker
              path={cwd}
              id={chat?.id}
              agent={active}
              choose={(item) => {
                chooseKey({ scope: keyScope, item })
                dialog('')
                setTimeout(() => input.current?.focus(), 30)
              }}
            />
          )}
          {modal === 'store' && (
            <Store
              cwd={cwd}
              active={active}
              changed={() => rescan((n) => n + 1)}
              openUrl={(url) => {
                dialog('')
                dest({ url })
                pane('browser')
              }}
            />
          )}
          {modal === 'connectors' &&
            (cwd ? (
              <Connectors
                username={auth.home ? name(auth.home) : translateUI('用户名')}
                key={cwd}
                cwd={cwd}
                items={connections}
                setItems={setConnections}
              />
            ) : (
              <p>{translateUI('请先打开项目')}</p>
            ))}
          {modal === 'handoff' && preview && chat && (
            <>
              <h3>
                {translateUI('交接给')}
                {agentLabel(preview.to, preview.model)}
              </h3>
              <p>
                {translateUI('继续在「')}
                {name(cwd)}
                {translateUI('」的同一条聊天里工作。')}
                {chat.sessions?.[preview.to]?.native
                  ? translateUI('将恢复该助手上次的会话。')
                  : translateUI('将为该助手建立独立会话。')}
              </p>
              <div className="transferModes">
                {[
                  ['default', translateUI('默认交接')],
                  ['compact', translateUI('精简交接')],
                  ['full', translateUI('完全交接')],
                  ['empty', translateUI('清空上下文')],
                ].map(([mode, label]) => (
                  <button
                    key={mode}
                    aria-pressed={(preview.mode || 'default') === mode}
                    onClick={() =>
                      previewSet({
                        ...preview,
                        mode,
                        text:
                          mode === 'full'
                            ? (!selfManaged(chat) && chat.digest?.text
                                ? translateUI('历史摘要（仅供参考）\n') +
                                  chat.digest.text +
                                  '\n\n'
                                : '') + fullHandoff(chat)
                            : mode === 'empty'
                              ? ''
                              : handoffText(
                                  chat,
                                  preview.to,
                                  mode === 'compact',
                                ),
                      })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {preview.mode === 'full' && (
                <p role="status">
                  {translateUI(
                    '包含本聊天从头至今的对话、计划、已保存的工具输入输出和改动记录。日志可能含密钥或私人信息，请检查后发送。长记录消耗更多 Token，可能超出模型上下文。',
                  )}
                </p>
              )}
              <label>
                {translateUI('交接内容 · 可编辑 ·')}
                {preview.text.length.toLocaleString()} /{' '}
                {transferLimit(preview).toLocaleString()}
                {translateUI('字符')}
              </label>
              <textarea
                aria-label={translateUI('交接内容')}
                className="transferText"
                value={preview.text}
                onChange={(e) =>
                  previewSet({ ...preview, text: e.target.value })
                }
              />
              {preview.text.length > transferLimit(preview) && (
                <p role="alert">
                  {translateUI(
                    '超出交接上限，请删减或换用其他模式。内容未截断。',
                  )}
                </p>
              )}
              {preview.to === 'muse' ? (
                <p>
                  {translateUI(
                    'Muse AI 会收到上方确认交接的内容和本次消息，不会自动读取项目记忆或本机文件。',
                  )}
                </p>
              ) : (
                <p>
                  {translateUI('发送下一条消息时，')}
                  {agentLabel(preview.to, preview.model)}
                  {translateUI(
                    '会收到上面的内容、项目 MEMORY.md 和本次消息及附件。历史附件',
                  )}
                  {preview.mode === 'full'
                    ? translateUI('只提供文件引用')
                    : translateUI('不会自动附加')}
                  {translateUI('，助手可按权限读取项目文件。')}
                </p>
              )}
              {!auth[preview.to] && (
                <p>{translateUI('该助手尚未登录，可先准备交接。')}</p>
              )}
              <div className="inline">
                <div className="end" />
                <button onClick={() => dialog('')}>
                  {translateUI('取消')}
                </button>
                <button
                  className="primary"
                  disabled={
                    !!busy || preview.text.length > transferLimit(preview)
                  }
                  onClick={() => {
                    stage(preview)
                    dialog('')
                    const last = chat.sessions?.[preview.to]
                    if (last && !preview.model)
                      settings({
                        ...prefs,
                        [preview.to]: {
                          model: last.model,
                          effort: last.effort,
                        },
                      })
                    if (!text.trim())
                      type(
                        translateUI(
                          '请接着之前的工作继续，先检查当前进度，再完成剩余任务。',
                        ),
                      )
                    input.current?.focus()
                  }}
                >
                  {translateUI('准备交接')}
                </button>
              </div>
            </>
          )}
          {modal === 'skills' && (
            <>
              <h3>
                {translateUI('技能')}
                <small>Skills</small>
              </h3>
              <p>
                {activeName} · {name(cwd)} · {skillList.length}
                {translateUI('项')}
              </p>
              <div className="inline">
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder={translateUI('搜索技能')}
                />
                <Icon
                  title={translateUI('重新扫描')}
                  icon={RefreshCw}
                  onClick={() => rescan(reload + 1)}
                />
              </div>
              <div className="browse skillList">
                {loading ? (
                  <p>{translateUI('正在读取技能…')}</p>
                ) : (
                  skillList
                    .filter((v) =>
                      (v.name + ' ' + v.description)
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .map((v) => (
                      <button
                        key={v.path}
                        title={v.description + '\n' + v.path}
                        disabled={!v.enabled}
                        onClick={() => insertSkill(v)}
                      >
                        <Box />
                        <div>
                          <b>{v.name}</b>{' '}
                          <small>
                            {v.pluginId
                              ? translateUI('插件')
                              : {
                                  user: translateUI('用户'),
                                  repo: translateUI('项目'),
                                  system: translateUI('系统'),
                                }[v.scope] || v.scope}
                            {!v.enabled ? translateUI(' · 已停用') : ''}
                          </small>
                          <p>
                            {v.interface?.shortDescription ||
                              v.shortDescription ||
                              v.description}
                          </p>
                        </div>
                        <Plus className="end" />
                      </button>
                    ))
                )}
                <p className="none">{translateUI('没有匹配的技能')}</p>
              </div>
              <p>
                {translateUI('选择技能插入对话，或输入')}
                {active === 'codex' ? '$' : '/'} {translateUI('快速调用。')}
              </p>
            </>
          )}
          {modal === 'review' && (
            <>
              <h3>{translateUI('代码审查')}</h3>
              <p>
                {activeName} · {name(cwd)}
              </p>
              <p>{translateUI('审查范围')}</p>
              {scopes.map((v, i) =>
                option(v, v, scope === i, () => setScope(i)),
              )}
              <hr />
              <p>{translateUI('审查等级')}</p>
              <div className="inline">
                {depths.map((v, i) => (
                  <button
                    key={v}
                    className={depth === i ? 'selected' : ''}
                    onClick={() => setDepth(i)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p>
                {
                  [
                    translateUI('只报告 P0 和 P1 问题'),
                    translateUI('报告 P0 至 P2 的缺陷和回归'),
                    translateUI('包含 P3、边界情况和缺失的测试'),
                  ][depth]
                }
              </p>
              <input
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder={translateUI('补充审查重点（可选）')}
              />
              <hr />
              <button
                className="primary"
                disabled={busy || !!files.length || !!text.trim()}
                onClick={() => {
                  dialog('')
                  send(
                    translateUI('请审查') +
                      scopes[scope] +
                      translateUI('。审查等级为') +
                      depths[depth] +
                      '，' +
                      [
                        translateUI('只报告 P0 和 P1 问题'),
                        translateUI('报告 P0 至 P2 的缺陷和回归'),
                        translateUI('包含 P0 至 P3、边界情况和缺失的测试'),
                      ][depth] +
                      translateUI(
                        '。按严重程度排序，给出文件位置和修复建议。不修改文件。',
                      ) +
                      extra,
                    active === 'codex' || active === 'custom',
                  )
                }}
              >
                {translateUI('开始审查')}
                <ArrowUp />
              </button>
              {(text.trim() || files.length > 0) && (
                <p>{translateUI('请先发送或清空草稿。')}</p>
              )}
            </>
          )}
          {modal === 'folder' && (
            <FolderPicker home={auth.home} choose={(p) => go(null, p)} />
          )}
          {modal === 'project' && (
            <>
              <h3>{name(renaming)}</h3>
              <p>{renaming}</p>
              <form
                className="inline"
                key={renaming}
                onSubmit={async (e) => {
                  e.preventDefault()
                  const title = e.target.elements.title.value
                  if (
                    await post('renameProject', { path: renaming, name: title })
                  )
                    dialog('')
                }}
              >
                <input
                  name="title"
                  maxLength={60}
                  aria-label={translateUI('项目名称')}
                  defaultValue={name(renaming)}
                />
                <button className="primary">{translateUI('保存')}</button>
              </form>
              <p>{translateUI('只改面板里显示的名称，文件夹不变。留空恢复原名。')}</p>
              <hr />
              <button
                onClick={async () => {
                  if (await post('hide', { path: renaming }))
                    go(
                      null,
                      state.projects.find((p) => p !== renaming),
                    )
                }}
              >
                {translateUI('从侧边栏移除（保留文件）')}
              </button>
            </>
          )}
          {target && (
            <>
              <h3>{translateUI('对话选项')}</h3>
              <form
                className="inline"
                onSubmit={(e) => {
                  e.preventDefault()
                  edit(target, { title: renaming })
                  dialog('')
                }}
              >
                <input
                  value={renaming}
                  onChange={(e) => rename(e.target.value)}
                />
                <button className="primary">{translateUI('保存')}</button>
              </form>
              <hr />
              <button
                onClick={() => {
                  edit(target, { pin: !target.pin })
                  dialog('')
                }}
              >
                <Pin />
                {target.pin ? translateUI('取消置顶') : translateUI('置顶')}
              </button>
              <button
                disabled={!target.native || target.busy}
                onClick={() => fork(target)}
              >
                <GitFork />
                {translateUI('在新聊天中分支')}
              </button>
              <button
                onClick={() => {
                  copy(location.origin + '/#chat/' + target.id)
                  dialog('')
                  flash(translateUI('已复制聊天链接'))
                }}
              >
                <Copy />
                {translateUI('复制聊天链接')}
              </button>
              <button
                onClick={() => {
                  copy(target.path)
                  dialog('')
                  flash(translateUI('已复制工作目录'))
                }}
              >
                <Folder />
                {translateUI('复制工作目录')}
              </button>
              <button
                onClick={() =>
                  window.open('/#chat/' + target.id, '_blank', 'noopener')
                }
              >
                <ArrowUpRight />
                {translateUI('在新窗口打开')}
              </button>
              <button
                onClick={() => {
                  edit(target, { archive: !target.archive })
                  dialog('')
                }}
              >
                <Archive />
                {target.archive ? translateUI('恢复') : translateUI('归档')}
              </button>
              <button
                style={{ color: '#dc4747' }}
                onClick={() => deleteChat(target)}
              >
                <Trash2 />
                {translateUI('删除对话')}
              </button>
            </>
          )}
          {['search', 'archive'].includes(modal) && (
            <>
              <h3>
                {modal === 'search'
                  ? translateUI('搜索对话')
                  : translateUI('已归档')}
              </h3>
              <input
                autoFocus
                value={query}
                placeholder={translateUI('搜索标题或对话内容')}
                onChange={(e) => search(e.target.value)}
              />
              <div className="browse">
                {modal === 'archive' && (
                  <ArchivedRooms
                    data={directory}
                    query={query}
                    manage={manageRoom}
                  />
                )}
                {chats
                  .filter(
                    (c) =>
                      (modal === 'search' || c.archive) &&
                      [c.title, ...c.messages.map((m) => m.text)]
                        .join(' ')
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                  )
                  .map((c) => (
                    <div key={c.id} className="chatResult">
                      <button
                        style={{ flex: 1, minWidth: 0 }}
                        onClick={() => {
                          if (c.archive) edit(c, { archive: false })
                          go(c)
                        }}
                      >
                        <MessageSquare />
                        <span className="clip">{c.title}</span>
                        <small className="end">
                          {name(c.path)}
                          {c.archive ? translateUI(' · 恢复') : ''}
                        </small>
                      </button>{' '}
                      <Icon
                        title={translateUI('删除对话')}
                        icon={Trash2}
                        onClick={() => deleteChat(c)}
                      />
                    </div>
                  ))}
                <p className="none">{translateUI('暂无对话')}</p>
              </div>
            </>
          )}
          {modal === 'clearMemory' && memories && (
            <>
              <h3>{translateUI('清除所有记忆？')}</h3>
              <p>
                {translateUI(
                  '将永久清空 LZ12 项目列表中所有项目的共享记忆文件，共',
                )}{' '}
                {memories.files.length}
                {translateUI(
                  '个。同时清除所有对话与群聊的自动摘要，并重置本地会话上下文。此操作无法撤销。',
                )}
              </p>
              <div
                style={{
                  maxHeight: '30vh',
                  overflow: 'auto',
                  overflowWrap: 'anywhere',
                }}
              >
                {memories.files.map((file) => (
                  <p key={file}>{file}</p>
                ))}
              </div>
              <p>
                {translateUI(
                  '保留聊天、附件、项目代码和 CLI 原生历史。已有对话仍可能记得之前的内容，清除后可新建聊天。',
                )}
              </p>
              <div className="inline">
                <div className="end" />
                <button disabled={clearing} onClick={() => show('account')}>
                  {translateUI('取消')}
                </button>
                <button
                  className="primary"
                  style={{ background: '#bf3030', color: 'white' }}
                  disabled={clearing}
                  onClick={async () => {
                    setClearing(true)
                    const r = await post('clearAllMemory', {
                      version: memories.version,
                      confirm: true,
                    })
                    setClearing(false)
                    show('account')
                    if (r)
                      flash(
                        translateUI('已清除 ') +
                          r.cleared +
                          translateUI(' 个项目的共享记忆'),
                      )
                  }}
                >
                  {translateUI('确认清除所有记忆')}
                </button>
              </div>
            </>
          )}
          {modal === 'musePair' && <MusePair refresh={refresh} />}
          {modal === 'quota' && (
            <QuotaDetails data={quota} title={activeName || active} refresh={loadQuota} />
          )}
          {modal === 'account' && (
            <>
              <h3>{translateUI('设置')}</h3>
              <p>{language === 'zh' ? tr('语言') : 'Language'}</p>
              <div className="inline">
                {[
                  ['en', 'English'],
                  ['zh', tr('简体中文')],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={key === language}
                    className={key === language ? 'active' : ''}
                    onClick={() => switchLanguage(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <hr />
              <p>{translateUI('外观')}</p>
              <div className="inline">
                {['auto', 'light', 'dark'].map((v, i) => (
                  <button
                    key={v}
                    className={theme === v ? 'selected' : ''}
                    onClick={() => paint(v)}
                  >
                    {
                      [
                        translateUI('跟随系统'),
                        translateUI('浅色'),
                        translateUI('深色'),
                      ][i]
                    }
                  </button>
                ))}
              </div>
              <hr />
              <div className="inline">
                {translateUI('助手账号')}
                <div className="end" />
                <Icon
                  title={translateUI('检查登录')}
                  icon={RefreshCw}
                  onClick={refresh}
                />
              </div>
              {Object.entries(agents).filter(([k]) => k !== 'custom').map(([k, v]) => (
                <div className="auth" key={k}>
                  {v}
                  <small className="end">
                    {k === 'muse'
                      ? auth.muse
                        ? translateUI('已连接')
                        : !auth.museInstalled
                          ? translateUI('服务离线')
                          : auth.musePaired
                            ? translateUI('等待连接')
                            : translateUI('未配对')
                      : k === 'agy' && auth.agyInstalled === false
                        ? 'agy · ' + translateUI('未安装')
                        : auth[k]
                          ? translateUI('已连接')
                          : translateUI('未登录')}
                  </small>
                  {k === 'muse' && (
                    <button onClick={() => show('musePair')}>
                      {auth.musePaired
                        ? translateUI('管理配对')
                        : translateUI('连接 Muse AI')}
                    </button>
                  )}
                  {k === 'agy' && auth[k] && (
                    <button onClick={() => showQuota()}>/usage</button>
                  )}
                  {!auth[k] && k !== 'muse' && (
                    <button
                      className="primary"
                      onClick={() =>
                        pane('terminal', k === 'agy' ? 'agy' : k === 'claude')
                      }
                    >
                      {k !== 'codex'
                        ? translateUI('登录')
                        : translateUI('打开终端')}
                    </button>
                  )}
                </div>
              ))}
              <hr />
              <CustomModels
                providers={customProviders}
                installed={auth.customInstalled !== false}
                post={post}
                changed={(v) => setAuth((a) => ({ ...a, ...v }))}
              />
              <hr />
              <button onClick={() => show('custom')}>
                <SlidersHorizontal />
                {translateUI('自定义边栏')}
              </button>
              <button onClick={() => show('keys')}>
                <Keyboard />
                {translateUI('键盘快捷键')}
              </button>
              <hr />
              <Security />
              <hr />
              <button
                style={{ color: '#dc4747' }}
                onClick={async () => {
                  const r = await post('memoryPreview', {})
                  if (!r) return

                  setMemories(r)
                  show('clearMemory')
                }}
              >
                <Trash2 />
                {translateUI('清除所有记忆')}
              </button>
              <small>
                {translateUI('清空所有已添加项目的 MEMORY.md，保留聊天记录。')}
              </small>
              <p>{translateUI('本地主机')}</p>
              <small>
                {translateUI(
                  '完全访问允许助手用当前用户的权限运行命令、读写文件和访问网络。',
                )}
              </small>
            </>
          )}
        </Modal>
      )}
      {state.unavailable?.[cwd] && (
        <div className="toast">
          {translateUI('项目不可用，请重新打开文件夹。')}
          {state.unavailable[cwd]}
        </div>
      )}
      {state.storageError && <div className="toast">{state.storageError}</div>}
      {err && (
        <button className="toast" onClick={() => warn('')}>
          {err}
          <X />
        </button>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
