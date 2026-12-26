import { translateUI } from './i18n.mjs'
import React, { useState as use, useEffect } from 'react'
import {
  PanelsTopLeft,
  Cable,
  CalendarCheck,
  GitPullRequest,
  LayoutGrid,
  Archive,
  Blocks,
  Files,
  Terminal,
  GitBranch,
  Clock,
  Pause,
  Play,
  Trash2,
  Check,
  Box,
  ArrowUpRight,
  Search,
  Plus,
  Minus,
  Globe,
  Keyboard,
  KeyRound,
  FolderSearch,
  Settings,
  SquarePen,
  BookOpen,
  Layers,
} from 'lucide-react'
import { api, Icon, name } from './panels'
import { UsersRound } from 'lucide-react'
export const links = {
  teams: [UsersRound, translateUI('智能体团队')],
  storage: [Files, translateUI('文件管理器')],
  ssh: [Terminal, 'SSH'],
  vault: [KeyRound, translateUI('密钥仓库')],
  review: [GitPullRequest, translateUI('代码审查')],
  plugins: [Blocks, translateUI('插件')],
  store: [Blocks, translateUI('技能商店')],
  connectors: [Cable, translateUI('连接器')],
  sites: [PanelsTopLeft, translateUI('站点')],
  tasks: [CalendarCheck, translateUI('定时任务')],
  skills: [LayoutGrid, translateUI('技能')],
  archive: [Archive, translateUI('已归档')],
}
export const commands = [
  ['new', translateUI('新聊天'), '⌘ ⇧ O', SquarePen],
  ['search', translateUI('搜索聊天'), '⌘ K', Search],
  ['find', translateUI('搜索文件'), '⌘ P', FolderSearch],
  ['folder', translateUI('打开文件夹'), '', Files],
  ['ssh', 'SSH', '', Terminal],
  ['vault', translateUI('密钥仓库'), '', KeyRound],
  ['storage', translateUI('文件管理器'), '', Files],
  ['terminal', translateUI('打开终端'), '⌃ `', Terminal],
  ['browser', translateUI('浏览器'), '', Globe],
  ['diff', translateUI('显示更改'), '', GitPullRequest],
  ['plan', translateUI('切换计划模式'), '⇧ Tab', Layers],
  ['git', translateUI('分支和工作树'), '', GitBranch],
  ['review', translateUI('代码审查'), '/review', GitPullRequest],
  ['connectors', translateUI('连接器'), '', Cable],
  ['plugins', translateUI('插件和技能'), '', Blocks],
  ['store', translateUI('技能商店'), '', Blocks],
  ['tasks', translateUI('定时任务'), '', CalendarCheck],
  ['keys', translateUI('键盘快捷键'), '⌘ /', Keyboard],
  ['account', translateUI('设置'), '⌘ ,', Settings],
]
export function Extras({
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
  openUrl,
  editFile,
  flash,
}) {
  const [text, type] = use(''),
    [title, label] = use(''),
    [hours, frequency] = use(24),
    [results, set] = use([]),
    [git, repo] = use(null),
    [error, warn] = use(''),
    [loading, load] = use(false)
  const [when, time] = use(() => {
    const t = new Date(Date.now() + 3600000)
    return new Date(t - t.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16)
  })
  async function change(op, params = {}) {
    load(true)
    warn('')
    try {
      const r = await api('git', { path: cwd, op, ...params })
      if (r.path) go(null, r.path)
      else {
        repo(r)
        type('')
        label('')
      }
    } catch (e) {
      warn(
        e.message.includes('not a git repository')
          ? translateUI('当前文件夹没有 Git 仓库')
          : e.message,
      )
    } finally {
      load(false)
    }
  }
  useEffect(() => {
    if (modal === 'git') change()
    if (modal === 'plugins' && active === 'codex')
      api('plugins')
        .then(set)
        .catch((e) => warn(e.message))
  }, [modal])
  useEffect(() => {
    if (modal !== 'find') return
    let live = true
    const t = setTimeout(
      () =>
        api('searchFiles', { path: cwd, query })
          .then((v) => {
            if (live) set(v)
          })
          .catch((e) => warn(e.message)),
      130,
    )
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [query])
  const input = (placeholder) => (
    <input
      autoFocus
      value={query}
      onChange={(e) => search(e.target.value)}
      placeholder={placeholder}
      onKeyDown={(e) => {
        if (e.key === 'Enter')
          e.target.parentNode.querySelector('.browse button')?.click()
      }}
    />
  )
  const items = (arr) =>
    arr.filter((v) => v.toLowerCase().includes(query.toLowerCase()))
  if (modal === 'custom')
    return (
      <>
        <h3>{translateUI('自定义边栏')}</h3>
        <p>
          {translateUI('勾选的项目会显示在边栏，其余项目可在“更多”中找到。')}
        </p>
        {Object.entries(links).map(([k, [I, t]]) => (
          <button
            key={k}
            onClick={() =>
              pin(
                pinned.includes(k)
                  ? pinned.filter((v) => v !== k)
                  : [...pinned, k],
              )
            }
          >
            <I />
            {t}
            {pinned.includes(k) && <Check className="end" />}
          </button>
        ))}
      </>
    )
  if (modal === 'commands' || modal === 'keys')
    return (
      <>
        <h3>
          {modal === 'keys'
            ? translateUI('键盘快捷键')
            : translateUI('命令菜单')}
        </h3>
        {input(translateUI('搜索命令'))}
        <div className="browse">
          {commands
            .filter(([k, t]) => items([k, t]).length)
            .map(([k, t, key, I]) => (
              <button key={k} onClick={() => execute(k)}>
                <I />
                {t}
                <kbd className="end">{key}</kbd>
              </button>
            ))}
        </div>
        <small>
          {translateUI('⌘ ⇧ P 打开命令菜单　⌘ B 边栏　⌘ 1–9 切换聊天')}
        </small>
      </>
    )
  if (modal === 'find')
    return (
      <>
        <h3>
          {translateUI('搜索文件 ·')}
          {name(cwd)}
        </h3>
        {input(translateUI('输入文件名或路径'))}
        <div className="browse">
          {results.map((f) => (
            <button key={f} onClick={() => editFile(cwd + '/' + f)}>
              <BookOpen />
              {f}
            </button>
          ))}
          <p className="none">{translateUI('没有匹配文件')}</p>
        </div>
        {error}
      </>
    )
  if (modal === 'plugins')
    return (
      <>
        <h3>{translateUI('插件')}</h3>
        <button onClick={() => show('skills')}>
          <LayoutGrid />
          {translateUI('技能 Skills')}
          <small className="end">
            {skillList.length}
            {translateUI('项 ›')}
          </small>
        </button>
        <hr />
        {input(translateUI('搜索本机缓存的插件'))}
        <div className="browse">
          {results
            .filter((v) => items([v.name]).length)
            .map((v) => (
              <button
                key={v.name + v.source}
                onClick={() => {
                  show('skills')
                  search(v.name)
                }}
              >
                <Box />
                {v.name}
                <small className="end">{v.version}</small>
              </button>
            ))}
          <p className="none">{translateUI('未发现缓存的插件')}</p>
        </div>
        <p>
          {translateUI(
            '显示服务器缓存，点击查看相关技能。账号授权和插件启用状态由 CLI 管理。',
          )}
        </p>
        {error}
      </>
    )
  if (modal === 'sites')
    return (
      <>
        <h3>{translateUI('站点')}</h3>
        <p>
          {translateUI('将常用站点添加到当前项目，点击后在项目浏览器打开。')}
        </p>
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              await post('site', {
                path: cwd,
                url: text.includes('://') ? text : 'https://' + text,
              })
            )
              type('')
          }}
        >
          <input
            required
            autoFocus
            value={text}
            onChange={(e) => type(e.target.value)}
            placeholder={translateUI('网址')}
          />
          <button className="primary">{translateUI('添加')}</button>
        </form>
        {state.sites
          ?.filter((s) => s.path === cwd)
          .map((s) => (
            <div key={s.id} className="inline">
              <button title={s.url} onClick={() => openUrl(s.url)}>
                <Globe />
                {s.title}
              </button>
              <div className="end" />
              <Icon
                icon={Trash2}
                title={translateUI('移除站点')}
                onClick={() => post('site', { remove: s.id })}
              />
            </div>
          ))}
      </>
    )
  if (modal === 'tasks')
    return (
      <>
        <h3>{translateUI('定时任务')}</h3>
        <p>
          {name(cwd)} ·{' '}
          {active === 'custom'
            ? translateUI('自定义模型 · 只读')
            : active === 'muse'
            ? 'Muse AI · Chat'
            : active === 'agy'
              ? 'Antigravity · Plan'
              : active === 'codex'
                ? translateUI('Codex 只读')
                : translateUI('Claude 计划模式')}{' '}
          {translateUI('· 按浏览器本地时间设置')}
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              await post('schedule', {
                agent: active,
                path: cwd,
                text,
                hours,
                next: new Date(when).getTime(),
                model: model.id,
                effort,
              })
            )
              type('')
          }}
        >
          <textarea
            required
            placeholder={translateUI('例如，每天总结仓库最近的提交')}
            value={text}
            onChange={(e) => type(e.target.value)}
          />
          <div className="inline">
            <input
              required
              type="datetime-local"
              value={when}
              onChange={(e) => time(e.target.value)}
            />
            <select value={hours} onChange={(e) => frequency(+e.target.value)}>
              {[1, 6, 24, 168].map((h, i) => (
                <option key={h} value={h}>
                  {
                    [
                      translateUI('每小时'),
                      translateUI('每 6 小时'),
                      translateUI('每天'),
                      translateUI('每周'),
                    ][i]
                  }
                </option>
              ))}
            </select>
            <button className="primary" disabled={!model}>
              {translateUI('创建')}
            </button>
          </div>
        </form>
        {state.tasks
          ?.filter((t) => t.path === cwd)
          .map((t) => (
            <div key={t.id}>
              <hr />
              <div className="inline">
                <span className="clip">{t.text}</span>
                <div className="end" />
                {t.last && (
                  <button
                    onClick={() => go(state.chats.find((v) => v.id === t.last))}
                  >
                    {translateUI('查看')}
                  </button>
                )}
                <Icon
                  icon={t.paused ? Play : Pause}
                  title={t.paused ? translateUI('继续') : translateUI('暂停')}
                  onClick={() => post('schedule', { task: t.id })}
                />
                <Icon
                  icon={Trash2}
                  title={translateUI('移除任务')}
                  onClick={() => {
                    if (confirm(translateUI('移除这个定时任务？')))
                      post('schedule', { remove: t.id })
                  }}
                />
              </div>
              <small>
                {t.paused
                  ? translateUI('已暂停')
                  : new Date(t.next).toLocaleString()}{' '}
                · {name(t.path)}
              </small>
              {t.error && <p>{t.error}</p>}
            </div>
          ))}
      </>
    )
  if (modal === 'git')
    return (
      <>
        <h3>Git · {git?.current || name(cwd)}</h3>
        {error && <div className="problem">{error}</div>}
        {loading && <p>{translateUI('正在读取…')}</p>}
        {git && (
          <>
            <div className="inline">
              <input
                value={text}
                onChange={(e) => type(e.target.value)}
                placeholder={translateUI('新分支名称')}
              />
              {['create', 'worktree'].map((op, i) => (
                <button
                  key={op}
                  disabled={!text || loading}
                  onClick={() => change(op, { branch: text })}
                >
                  {i ? translateUI('新建工作树') : translateUI('新建分支')}
                </button>
              ))}
            </div>
            <p>{translateUI('本地分支')}</p>
            <div className="browse short">
              {git.branches.map((b) => (
                <button
                  key={b}
                  disabled={loading || git.current === b}
                  onClick={() => {
                    if (confirm(translateUI('切换到 ') + b + '？'))
                      change('switch', { branch: b })
                  }}
                >
                  <GitBranch />
                  {b}
                  {git.current === b && <Check />}
                </button>
              ))}
            </div>
            <p>
              {translateUI('更改 ·')}
              {git.changed.length}
            </p>
            {git.changed.map((v) => (
              <div key={v.file} className="inline">
                <small>{v.status}</small>
                <button
                  className="clip"
                  onClick={() => editFile(cwd + '/' + v.file)}
                >
                  {v.file}
                </button>
                <div className="end" />
                {v.status[1] !== ' ' && (
                  <Icon
                    disabled={loading}
                    title={translateUI('暂存')}
                    icon={Plus}
                    onClick={() => change('stage', v)}
                  />
                )}
                {![' ', '?'].includes(v.status[0]) && (
                  <Icon
                    disabled={loading}
                    title={translateUI('取消暂存')}
                    icon={Minus}
                    onClick={() => change('unstage', v)}
                  />
                )}
              </div>
            ))}
            <div className="inline">
              <input
                placeholder={translateUI('提交说明')}
                value={title}
                onChange={(e) => label(e.target.value)}
              />
              <button
                disabled={!title.trim() || loading}
                onClick={() => {
                  if (confirm(translateUI('提交仓库中所有已暂存更改？')))
                    change('commit', { message: title })
                }}
              >
                {translateUI('提交已暂存')}
              </button>
            </div>
          </>
        )}
      </>
    )
  return null
}
