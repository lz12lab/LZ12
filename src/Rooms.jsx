import { translateUI } from './i18n.mjs'
import { ContextMeter } from './ContextMeter'
import { tag, mentions } from '../mentions.mjs'
import React, { useState as use, useEffect, useRef } from 'react'
import {
  UsersRound,
  Plus,
  Folder,
  ChevronDown,
  Square,
  ArrowUp,
} from 'lucide-react'
import { api, FolderPicker } from './panels'
import './rooms.css'
import { customName, modelName } from './custom-names.js'
const labels = {
  idle: translateUI('等待发言'),
  running: translateUI('讨论中'),
  stopped: translateUI('已停止'),
  done: translateUI('讨论结束'),
  limit: translateUI('已达发言上限'),
  timeout: translateUI('已超时'),
  interrupted: translateUI('已中断'),
}
const providers = {
  codex: 'Codex',
  claude: 'Claude Code',
  agy: 'Antigravity',
  muse: 'Muse AI',
}
// 每个自定义服务商在群聊里是一个独立成员。
const choicesFor = (auth) => [
  ...Object.entries(providers).map(([key, label]) => ({
    key,
    label,
    ready: !!auth[key],
  })),
  ...(auth.customProviders || []).map((p) => ({
    key: 'custom:' + p.id,
    label: p.label,
    ready: !!auth.custom,
    provider: p,
  })),
]
const memberKey = (m) =>
  m.agent === 'custom' ? 'custom:' + m.model.split('/')[0] : m.agent
const providerName = (m) =>
  m.agent === 'custom' ? customName(m.model) : providers[m.agent]
const person = (choice, mode, model) =>
  choice.provider
    ? {
        agent: 'custom',
        model:
          choice.provider.id + '/' + (model || choice.provider.models[0].id),
        effort: 'none',
        mode,
      }
    : { agent: choice.key, mode }
function SubModel({ choice, value, change }) {
  return choice.provider ? (
    <select
      aria-label={choice.label + translateUI(' 模型')}
      value={value || choice.provider.models[0].id}
      onChange={(e) => change(e.target.value)}
    >
      {choice.provider.models.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name || m.id}
        </option>
      ))}
    </select>
  ) : null
}
function Access({ agent, value, change }) {
  return agent === 'muse' ? (
    <small>{translateUI('仅对话')}</small>
  ) : (
    <select
      aria-label={
        (providers[agent] || translateUI('自定义模型')) + translateUI(' 权限')
      }
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      <option value="read">{translateUI('只读')}</option>
      <option value="default">{translateUI('可编辑')}</option>
    </select>
  )
}
function CreateRoom({ auth, choose, cancel }) {
  const [title, rename] = use(''),
    [target, folder] = use(null),
    [browse, open] = use(false),
    [members, set] = use({}),
    [picked, pickModel] = use({}),
    [loading, wait] = use(false),
    [error, fail] = use('')
  async function create() {
    wait(true)
    fail('')
    try {
      const { path } = await api('add', target)
      folder({ path, name: '' })
      const res = await api('teams', {
        op: 'roomCreate',
        path,
        name: title.trim(),
        members: choicesFor(auth)
          .filter((x) => members[x.key])
          .map((x) => person(x, members[x.key], picked[x.key])),
      })
      choose(res.room.id, false, path)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="room-new">
      <h2>{translateUI('新建房间')}</h2>
      <label>
        {translateUI('房间名称')}
        <input
          autoFocus
          placeholder={translateUI('房间名称')}
          value={title}
          onChange={(e) => rename(e.target.value)}
          maxLength={64}
        />
      </label>
      <div>{translateUI('工作文件夹')}</div>
      <button
        className="room-folder"
        disabled={!auth.home}
        onClick={() => open(!browse)}
      >
        <Folder />
        <span className="clip">
          {target
            ? [target.path, target.name].filter(Boolean).join('/')
            : translateUI('选择文件夹')}
        </span>
        <ChevronDown />
      </button>
      {browse && (
        <div className="room-picker">
          <FolderPicker
            room
            home={auth.home}
            choose={(v) => {
              folder(v)
              open(false)
            }}
          />
        </div>
      )}
      <div>{translateUI('智能体')}</div>
      {choicesFor(auth).map((choice) => (
        <div className="room-person" key={choice.key}>
          <label>
            <input
              type="checkbox"
              disabled={!choice.ready}
              checked={!!members[choice.key]}
              onChange={(e) => {
                const next = { ...members }
                if (e.target.checked) next[choice.key] = 'read'
                else delete next[choice.key]
                set(next)
              }}
            />
            {choice.label}
          </label>
          {!choice.ready ? (
            <small>{translateUI('未连接')}</small>
          ) : (
            members[choice.key] && (
              <>
                <SubModel
                  choice={choice}
                  value={picked[choice.key]}
                  change={(v) => pickModel({ ...picked, [choice.key]: v })}
                />
                <Access
                  agent={choice.key}
                  value={members[choice.key]}
                  change={(mode) => set({ ...members, [choice.key]: mode })}
                />
              </>
            )
          )}
        </div>
      ))}
      <small>
        {translateUI(
          '创建时将打开所选项目。可编辑成员的修改会直接保存到工作文件夹。',
        )}
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="room-tools">
        <button onClick={cancel} disabled={loading}>
          {translateUI('取消')}
        </button>
        <button
          className="tm-go"
          disabled={
            loading || !title.trim() || !target || !Object.keys(members).length
          }
          onClick={create}
        >
          {loading ? translateUI('创建中…') : translateUI('创建房间')}
        </button>
      </div>
    </div>
  )
}
export default function Rooms(props) {
  return (
    <main className="teams room-ui">
      {props.selected === 'new' ? (
        <CreateRoom {...props} />
      ) : (
        <ChatRoom {...props} />
      )}
    </main>
  )
}
function ChatRoom({ path, selected, auth, draftsRef, Approval, Reply }) {
  const [manage, toggle] = use(false),
    [permissions, permit] = use({}),
    [picked, pickModel] = use({})
  const [data, set] = use({ rooms: [] }),
    [error, fail] = use(''),
    [loading, busy] = use(false),
    [drafts, type] = use(() => ({
      [selected]: draftsRef.current.get(selected) || '',
    })),
    [mode, change] = use('free'),
    [rounds, count] = use(1)
  const seq = useRef(0),
    scroll = useRef(),
    follow = useRef(true)
  const r = data.room,
    c = r?.current,
    active = data.rooms.filter((x) => x.status === 'running'),
    id = selected,
    text = drafts[id] || ''
  const members = r?.members.filter((m) => !m.left) || []
  const display = (m) =>
    m.role === providerName(m) ? m.role : m.role + ' · ' + providerName(m)
  useEffect(() => {
    draftsRef.current.set(selected, text)
  }, [selected, text])
  const input = useRef(),
    [picker, pick] = use(null),
    [index, highlight] = use(0)
  const suggestions =
    picker && picker.id === id
      ? members.filter((m) =>
          [m.role, providerName(m), m.agent, m.model]
            .join(' ')
            .toLowerCase()
            .includes(picker.query),
        )
      : []
  function suggest(el) {
    const end = el.selectionStart,
      match = el.value.slice(0, end).match(/(?:^|[^\w.+-])([@＠])([^@＠\s]*)$/)
    pick(
      match
        ? {
            id,
            start: end - match[2].length - 1,
            end,
            query: match[2].toLowerCase(),
          }
        : null,
    )
    highlight(0)
  }
  function insert(m) {
    const el = input.current
    const start = picker?.start ?? el.selectionStart,
      end = picker?.end ?? el.selectionEnd
    const str = tag(m, members) + ' '
    type({ ...drafts, [id]: text.slice(0, start) + str + text.slice(end) })
    pick(null)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + str.length, start + str.length)
    })
  }
  function marked(body) {
    const parts = []
    let pos = 0
    for (const h of mentions(body, members)) {
      parts.push(
        body.slice(pos, h.start),
        <strong key={h.start}>{body.slice(h.start, h.end)}</strong>,
      )
      pos = h.end
    }
    return [...parts, body.slice(pos)]
  }
  async function request(op = 'roomList', extra = {}) {
    const n = ++seq.current
    if (op !== 'roomList' || extra.room) {
      busy(true)
      fail('')
    }
    try {
      const res = await api('teams', { path, room: id, op, ...extra })
      if (seq.current !== n) return
      set(res)
      if (op === 'roomList' && error === translateUI('房间已归档或已删除'))
        fail('')
      if (['roomSend', 'roomInterject', 'roomCompact'].includes(op))
        type((prev) => (prev[id] === extra.text ? { ...prev, [id]: '' } : prev))
    } catch (e) {
      if (seq.current === n) fail(e.message)
    } finally {
      if (op !== 'roomList' || extra.room) busy(false)
    }
  }
  useEffect(() => {
    if (loading || !path) return
    let disposed = false,
      timer
    async function refresh() {
      await request()
      if (!disposed) timer = setTimeout(refresh, active.length ? 850 : 4000)
    }
    refresh()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [id, path, loading, active.length])
  useEffect(() => {
    if (scroll.current && follow.current)
      scroll.current.scrollTop = scroll.current.scrollHeight
  }, [data])
  const send = () => {
    if (text.trim().toLowerCase() === '/compact') {
      if (c) return fail(translateUI('请等待讨论结束后再压缩'))
      return request('roomCompact', { text })
    }
    if (!members.length || !text.trim() || loading) return
    follow.current = true
    if (c) {
      if (c.free && c.left !== 0)
        request('roomInterject', { text, discussion: c.discussion })
      return
    }
    request('roomSend', {
      text,
      free: r.museLink || mode === 'free',

      rounds: mode === 'round' ? rounds : 1,
      target: !r.museLink && mode.startsWith('@') ? Number(mode.slice(1)) : -1,
    })
  }
  const tasks = c?.tasks || (c ? [c] : [])
  return (
    <div className="room-body">
      {error && <div role="alert">{error}</div>}
      {!r ? (
        !error && <small>{translateUI('正在打开房间…')}</small>
      ) : (
        <section>
          <header>
            <div>
              <b>{r.name}</b>{' '}
              <small>
                {labels[r.status]}{' '}
                {c?.free
                  ? c.left === null
                    ? translateUI('· 不限次数')
                    : translateUI('· 剩余 ') + c.left + translateUI(' 次调用')
                  : c
                    ? '· ' + c.round + '/' + c.rounds + translateUI(' 轮')
                    : ''}
              </small>
            </div>
            <button onClick={() => toggle(!manage)} aria-expanded={manage}>
              <UsersRound />
              {translateUI('成员 ·')}
              {members.length}
            </button>
            <button
              className="link-switch"
              role="switch"
              aria-checked={r.museLink}
              aria-label={translateUI('全员联动')}
              disabled={loading || (!r.museLink && !!c)}
              title={
                r.museLink
                  ? translateUI('关闭联动并停止本房间讨论')
                  : translateUI('允许群成员互相点名，有 Muse 时同步手机会话')
              }
              onClick={() => {
                if (
                  !r.museLink &&
                  members.some((m) => m.agent === 'muse') &&
                  !window.confirm(
                    translateUI(
                      '本房间后续发言会同步到对应的 Muse App 会话。手机消息可唤起所有成员，可编辑成员能修改项目文件。停止会关闭联动。开启吗？',
                    ),
                  )
                )
                  return
                request('roomLink', { enabled: !r.museLink })
              }}
            >
              <span />
              {translateUI('全员联动')}
            </button>
            {r.museLink && (
              <small>
                {r.linkOffline
                  ? translateUI('Muse 暂时离线')
                  : members.some((m) => m.agent === 'muse')
                    ? translateUI('双向同步')
                    : translateUI('房间内联动')}
              </small>
            )}
            {active.length > 1 && (
              <button className="halt" onClick={() => request('roomStopAll')}>
                {translateUI('停止此项目全部群聊')}
              </button>
            )}
            {(c || r.museLink) && (
              <button className="halt" onClick={() => request('roomStop')}>
                <Square />
                {translateUI('停止')}
              </button>
            )}
          </header>
          <div className="room-members">
            {members.map((m) => (
              <span
                key={m.i}
                className={tasks.some((x) => x.i === m.i) ? 'speaking' : ''}
              >
                {display(m)} ·{' '}
                {m.agent === 'muse'
                  ? translateUI('仅对话')
                  : m.mode === 'read'
                    ? translateUI('只读')
                    : translateUI('可编辑')}
              </span>
            ))}
          </div>
          {(manage || !members.length) && (
            <div className="member-editor">
              {members.map((m) => (
                <div key={m.i} className="room-person">
                  <b>{display(m)}</b>
                  <button
                    disabled={loading}
                    onClick={() => {
                      if (
                        confirm(
                          translateUI('将 ') +
                            display(m) +
                            translateUI(
                              ' 移出房间并停止其当前工作？历史消息将保留。',
                            ),
                        )
                      ) {
                        change('free')
                        request('roomKick', { member: m.i })
                      }
                    }}
                  >
                    {translateUI('移出')}
                  </button>
                </div>
              ))}
              {choicesFor(auth)
                .filter(
                  (x) => !members.some((m) => memberKey(m) === x.key),
                )
                .map((choice) => (
                  <div className="room-person" key={choice.key}>
                    <span>{choice.label}</span>
                    {choice.ready ? (
                      <>
                        <SubModel
                          choice={choice}
                          value={picked[choice.key]}
                          change={(v) =>
                            pickModel({ ...picked, [choice.key]: v })
                          }
                        />
                        <Access
                          agent={choice.key}
                          value={permissions[choice.key] || 'read'}
                          change={(mode) =>
                            permit({ ...permissions, [choice.key]: mode })
                          }
                        />
                        <button
                          disabled={loading}
                          onClick={() =>
                            (!r.museLink ||
                              choice.key !== 'muse' ||
                              window.confirm(
                                translateUI(
                                  '加入 Muse 后，本房间的新消息会同步到 Muse App，手机也能调用已加入的成员。继续吗？',
                                ),
                              )) &&
                            request('roomJoin', {
                              person: person(
                                choice,
                                permissions[choice.key] || 'read',
                                picked[choice.key],
                              ),
                            })
                          }
                        >
                          <Plus />
                          {translateUI('加入')}
                        </button>
                      </>
                    ) : (
                      <small>{translateUI('未连接')}</small>
                    )}
                  </div>
                ))}
              <small>
                {translateUI(
                  '新成员会收到本房间近期消息。移出成员会停止其后续发言，已提交的远端请求可能仍会完成。',
                )}
              </small>
            </div>
          )}
          <div
            className="room-log"
            ref={scroll}
            onScroll={(e) => {
              const x = e.currentTarget
              follow.current =
                x.scrollHeight - x.scrollTop - x.clientHeight < 70
            }}
          >
            {!r.messages.length && (
              <div className="room-empty">
                <UsersRound />
                <b>{translateUI('和团队聊点什么？')}</b>
                <small>
                  {translateUI(
                    '自由发言时，成员可以同时回复、互相接话或保持沉默。',
                  )}
                </small>
              </div>
            )}
            {r.messages.map((m, k) => (
              <article className={m.i < 0 ? 'mine' : ''} key={k}>
                <small>
                  {m.i < 0
                    ? translateUI('我') +
                      (m.target >= 0 ? ' → ' + r.members[m.target].role : '')
                    : display(r.members[m.i])}
                  　{' · '}
                  {new Date(m.time).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  {m.phone ? translateUI(' · 来自 Muse App') : ''}
                  {m.delivery === 'blocked'
                    ? translateUI(' · 敏感内容未同步')
                    : m.delivery === 'sending'
                      ? translateUI(' · 正在回传')
                      : m.delivery === 'sent'
                        ? translateUI(' · 已发往 Muse App')
                        : m.delivery === 'unknown'
                          ? translateUI(' · 回传未确认')
                          : m.delivery === 'pending'
                            ? translateUI(' · 等待回传')
                            : ''}
                  {m.partial ? translateUI(' · 已中断') : ''}
                </small>
                {m.i < 0 || m.error ? (
                  <div className="room-text">{marked(m.text)}</div>
                ) : (
                  <Reply text={m.text} cwd={path} />
                )}
              </article>
            ))}
            {tasks.map((x) => (
              <article key={x.i}>
                <small>
                  {r.members[x.i].role} ·{' '}
                  {x.request
                    ? translateUI('等待确认')
                    : translateUI('正在回应…')}
                </small>
                {x.draft && <div className="room-text">{x.draft.text}</div>}
                {x.request && (
                  <Approval
                    key={x.request.id}
                    chat={{ request: x.request }}
                    post={(_, v) =>
                      request('roomApprove', { ...v, member: x.i })
                    }
                  />
                )}
              </article>
            ))}
            {r.exportError && (
              <small>
                {translateUI('记录已保存在服务端，项目副本写入失败')}
              </small>
            )}
          </div>
          <div className="room-compose">
            <ContextMeter
              value={r}
              disabled={!!c || loading}
              onChange={(auto) => request('roomCompact', { auto })}
            />
            {(!c || c.free) &&
              (r.museLink || mode === 'free') &&
              !r.limit &&
              !r.minutes && (
                <small>
                  {translateUI(
                    '无次数和时间限制，可能持续消耗额度。全员沉默或手动停止时结束。',
                  )}
                </small>
              )}
            {!!suggestions.length && (
              <div className="room-options" role="listbox">
                {suggestions.map((m, k) => (
                  <button
                    key={m.i}
                    role="option"
                    aria-selected={index === k}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert(m)}
                  >
                    <b>{tag(m, members)}</b>
                    <small>
                      {providerName(m)} · {modelName(m.agent, m.model)}
                    </small>
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={input}
              onBlur={() => pick(null)}
              onClick={(e) => suggest(e.target)}
              maxLength={8000}
              value={text}
              placeholder={
                c?.free
                  ? translateUI('随时插话，@ 成员优先回应')
                  : translateUI('发消息，输入 @ 点名成员')
              }
              onChange={(e) => {
                type({ ...drafts, [id]: e.target.value })
                suggest(e.target)
              }}
              onKeyDown={(e) => {
                if (suggestions.length && !e.nativeEvent.isComposing) {
                  if (
                    ['ArrowDown', 'ArrowUp', 'Escape', 'Tab', 'Enter'].includes(
                      e.key,
                    ) &&
                    !e.shiftKey
                  ) {
                    e.preventDefault()
                    e.stopPropagation()
                    if (e.key === 'Escape') pick(null)
                    else if (e.key === 'Enter' || e.key === 'Tab')
                      insert(suggestions[index])
                    else
                      highlight(
                        (index +
                          (e.key === 'ArrowDown' ? 1 : -1) +
                          suggestions.length) %
                          suggestions.length,
                      )
                    return
                  }
                }
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault()
                  send()
                }
              }}
            />
            <div className="room-tools">
              {!c && !r.museLink && (
                <>
                  <select
                    aria-label={translateUI('发言方式')}
                    value={mode}
                    onChange={(e) => change(e.target.value)}
                  >
                    <option value="free">{translateUI('自由发言')}</option>
                    <option value="round">{translateUI('依次发言')}</option>
                    {members.map((m) => (
                      <option key={m.i} value={'@' + m.i}>
                        @{m.role}
                      </option>
                    ))}
                  </select>
                  {mode === 'round' ? (
                    <select
                      value={rounds}
                      onChange={(e) => count(+e.target.value)}
                    >
                      {[1, 2, 3, 5].map((n) => (
                        <option key={n} value={n}>
                          {n}
                          {translateUI('轮')}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </>
              )}
              {(c?.free || (!c && (r.museLink || mode === 'free'))) && (
                <>
                  <select
                    disabled={loading}
                    aria-label={translateUI('发言上限')}
                    value={r.limit}
                    onChange={(e) =>
                      request('roomLimits', {
                        limit: +e.target.value,
                        minutes: r.minutes,
                      })
                    }
                  >
                    {[8, 16, 32, 0].map((n) => (
                      <option key={n} value={n}>
                        {n
                          ? translateUI('最多 ') +
                            n +
                            translateUI(' 次调用').replace(
                              ' calls left',
                              ' calls',
                            )
                          : translateUI('不限次数')}
                      </option>
                    ))}
                  </select>
                  <select
                    disabled={loading}
                    aria-label={translateUI('超时保护')}
                    value={r.minutes}
                    onChange={(e) =>
                      request('roomLimits', {
                        minutes: +e.target.value,
                        limit: r.limit,
                      })
                    }
                  >
                    {[5, 10, 30, 60, 0].map((n) => (
                      <option key={n} value={n}>
                        {n
                          ? n + translateUI(' 分钟后停止')
                          : translateUI('关闭超时')}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {c && <small>{translateUI('离开房间不会停止讨论')}</small>}
              <button
                className="tm-go"
                disabled={
                  loading ||
                  !members.length ||
                  !text.trim() ||
                  (!!c && (!c.free || c.left === 0))
                }
                onClick={send}
              >
                <ArrowUp />
                {c?.free ? translateUI('插话') : translateUI('发送')}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
