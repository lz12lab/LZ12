import { translateUI } from './i18n.mjs'
import { customName } from './custom.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import os from 'node:os'
const hash = (text) => createHash('sha256').update(text).digest('hex')
const memory = translateUI(
  '# 项目记忆\n\n本文件由本项目的 Codex、Claude Code 和 Antigravity 共享。保留长期有效的偏好、决策和待办，避免记录密码和令牌。\n\n## 偏好与约定\n\n## 项目决策\n\n## 待办\n\n项目对话见 LZ12/Chats，相关文件见 LZ12/Attachments 和 LZ12/Screenshots。\n',
)
function regular(file) {
  let s
  try {
    s = fs.lstatSync(file)
  } catch (e) {
    if (e.code === 'ENOENT') return false
    throw e
  }
  if (!s.isFile()) throw Error(translateUI('需要普通文件 ') + file)
  return true
}
function folder(p) {
  try {
    fs.mkdirSync(p, { mode: 0o700 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  if (!fs.lstatSync(p).isDirectory() || fs.realpathSync(p) !== p)
    throw Error(translateUI('项目路径不安全 ') + p)
  return p
}
function write(file, data) {
  if (regular(file) && fs.readFileSync(file, 'utf8') === data) return
  const tmp = path.dirname(file) + '/.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 })
    fs.renameSync(tmp, file)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
function validRoot(p) {
  if (
    !p.startsWith(os.homedir() + '/') ||
    fs.realpathSync(p) !== p ||
    !fs.statSync(p).isDirectory()
  )
    throw Error(translateUI('无法打开项目 ') + p)
}
export function assetDir(p, kind) {
  validRoot(p)
  return folder(folder(p + '/LZ12') + '/' + kind)
}
export function allMemory(paths, expected) {
  const files = [],
    versions = []
  for (const p of new Set(paths)) {
    validRoot(p)
    const file = p + '/MEMORY.md'
    if (!regular(file)) continue
    const st = fs.lstatSync(file, { bigint: true })
    if (!st.size) continue
    files.push(file)
    versions.push([file, String(st.ino), String(st.ctimeNs), String(st.size)])
  }
  const version = hash(JSON.stringify(versions))
  if (expected === undefined) return { files, version }
  if (expected !== version)
    throw Error(translateUI('项目或记忆内容已变化，请重新确认'))
  let cleared = 0
  for (const file of files) {
    try {
      write(file, '')
      cleared++
    } catch (e) {
      throw Error(
        translateUI('已清除 ') +
          cleared +
          translateUI(' 个项目，未能清除 ') +
          file +
          translateUI('。请检查权限后重试。'),
      )
    }
  }
  return { cleared }
}
export function readMemory(p) {
  validRoot(p)
  const file = p + '/MEMORY.md'
  if (!regular(file)) return ''
  if (fs.statSync(file).size > 512000)
    throw Error(translateUI('项目 MEMORY.md 过大，请精简后再试'))
  return fs.readFileSync(file, 'utf8').slice(0, 24000)
}
function transcript(c) {
  const lines = [
    '# ' + c.title,
    '',
    c.messages.some((m) => m.type === 'transfer')
      ? [
          ...new Set(
            c.messages
              .flatMap((m) => [m.from, m.agent])
              .filter(Boolean)
              .map((x) =>
                x === 'custom'
                  ? translateUI('自定义模型')
                  : x === 'muse'
                  ? 'Muse AI'
                  : x === 'agy'
                    ? 'Antigravity'
                    : x === 'claude'
                      ? 'Claude Code'
                      : 'Codex',
              ),
          ),
        ].join(' / ')
      : c.agent === 'custom'
        ? customName(c.model) || translateUI('自定义模型')
        : c.agent === 'muse'
        ? 'Muse AI'
        : c.agent === 'agy'
          ? 'Antigravity'
          : c.agent === 'claude'
            ? 'Claude Code'
            : 'Codex',
    '',
  ]
  for (const m of c.messages) {
    if (m.type === 'transfer')
      lines.push(
        '---',
        translateUI('交接给 ') +
          (m.agent === 'custom'
            ? customName(m.model) || translateUI('自定义模型')
            : m.agent === 'muse'
            ? 'Muse AI'
            : m.agent === 'agy'
              ? 'Antigravity'
              : m.agent === 'claude'
                ? 'Claude Code'
                : 'Codex') +
          ' · ' +
          m.model,
        '',
      )
    if (['user', 'assistant', 'error'].includes(m.type))
      lines.push(
        '## ' +
          {
            user: translateUI('用户'),
            assistant: translateUI('助手'),
            error: translateUI('错误'),
          }[m.type],
        '',
        m.text,
        '',
      )
    for (const f of new Set([...(m.images || []), ...(m.attachments || [])])) {
      if (!f.startsWith(c.path + '/LZ12/')) continue
      const link = path
        .relative(c.path + '/LZ12/Chats', f)
        .split('/')
        .map(encodeURIComponent)
        .join('/')
      const image = m.images?.includes(f)
      lines.push(
        (image
          ? translateUI('![图片]')
          : '[' + path.basename(f).slice(37) + ']') +
          '(' +
          link +
          ')',
        '',
      )
    }
  }
  return lines.join('\n')
}
function migrate(c, dir) {
  const old = dir + '/uploads/'
  for (const m of c.messages) {
    if (
      m.label === 'browser_screenshot' &&
      !m.images?.length &&
      m.id &&
      fs.existsSync(old + 'capture-' + m.id + '.jpg')
    )
      m.images = [old + 'capture-' + m.id + '.jpg']
    const move = (f) => {
      if (
        typeof f !== 'string' ||
        !f.startsWith(old) ||
        path.dirname(f) !== old.slice(0, -1) ||
        !regular(f)
      )
        return f
      const target =
        assetDir(
          c.path,
          path.basename(f).startsWith('capture-')
            ? 'Screenshots'
            : 'Attachments',
        ) +
        '/' +
        path.basename(f)
      if (!regular(target))
        fs.copyFileSync(f, target, fs.constants.COPYFILE_EXCL)
      if (!fs.readFileSync(f).equals(fs.readFileSync(target)))
        throw Error(translateUI('迁移目标冲突'))
      return target
    }
    for (const k of ['images', 'attachments']) if (m[k]) m[k] = m[k].map(move)
    if (m.text?.includes(old))
      m.text = m.text.replace(/\/[^\s()]+\/uploads\/[\w.-]+/g, move)
  }
}
export function projectStore(state, dir) {
  const opened = new Set(),
    cache = new Map()
  const metaCache = new Map()
  function open(p, trusted = false) {
    validRoot(p)
    const base = folder(p + '/LZ12')
    const sessions = folder(base + '/.sessions')
    for (const name of ['Chats', 'Screenshots', 'Attachments'])
      folder(base + '/' + name)
    if (!regular(base + '/.gitignore'))
      fs.writeFileSync(base + '/.gitignore', '*\n', { flag: 'wx' })
    if (!regular(p + '/MEMORY.md'))
      fs.writeFileSync(p + '/MEMORY.md', memory, { flag: 'wx' })
    const metaFile = base + '/.project.json'
    const meta = regular(metaFile)
      ? JSON.parse(fs.readFileSync(metaFile, 'utf8'))
      : { version: 1, tasks: [], sites: [] }
    if (
      meta.version !== 1 ||
      !Array.isArray(meta.tasks) ||
      !Array.isArray(meta.sites)
    )
      throw Error(translateUI('项目配置格式不正确'))
    const imported = []
    for (const f of fs.readdirSync(sessions)) {
      if (!/^[a-zA-Z0-9-]+\.json$/.test(f) || !regular(sessions + '/' + f))
        continue
      const c = JSON.parse(fs.readFileSync(sessions + '/' + f, 'utf8'))
      if (
        !c.id ||
        c.id + '.json' !== f ||
        !Array.isArray(c.messages) ||
        !['codex', 'claude', 'agy', 'muse', 'custom'].includes(c.agent)
      )
        throw Error(translateUI('会话格式无效 ') + f)
      if (state.chats.some((v) => v.id === c.id && v.path === p)) continue
      if (c.path !== p) {
        for (const m of c.messages) {
          for (const k of ['images', 'attachments'])
            if (m[k])
              m[k] = m[k].map((x) =>
                x.startsWith(c.path + '/LZ12/')
                  ? p + x.slice(c.path.length)
                  : x,
              )
          if (m.text)
            m.text = m.text.replaceAll(c.path + '/LZ12/', p + '/LZ12/')
        }
        c.path = p
        delete c.sessions
        delete c.native
        delete c.fork
        delete c.before
      }
      if (state.chats.some((v) => v.id === c.id))
        throw Error(translateUI('检测到重复项目，请先移除原项目'))
      imported.push(c)
    }
    state.chats.push(...imported)
    for (const task of meta.tasks) {
      if (!state.tasks.some((t) => t.id === task.id))
        state.tasks.push({
          ...task,
          path: p,
          paused: !trusted || !!task.paused,
        })
    }
    for (const site of meta.sites) {
      if (!state.sites.some((t) => t.id === site.id))
        state.sites.push({ ...site, path: p })
    }
    for (const c of state.chats.filter((c) => c.path === p)) migrate(c, dir)
    opened.add(p)
  }
  function persist() {
    for (const c of state.chats) {
      if (!opened.has(c.path)) continue
      if (!/^[a-zA-Z0-9-]+$/.test(c.id))
        throw Error(translateUI('无效的会话编号'))
      const raw = JSON.stringify(c)
      if (cache.get(c.id) === raw) continue
      const sessions = assetDir(c.path, '.sessions')
      if (!c.busy) {
        const md = assetDir(c.path, 'Chats') + '/' + c.id + '.md'
        const text = transcript(c)
        const current = regular(md) ? fs.readFileSync(md, 'utf8') : null
        if (
          current === null ||
          current === text ||
          hash(current) === c.exportHash
        ) {
          write(md, text)
          c.exportHash = hash(text)
        } else {
          const alt = md.slice(0, -3) + '-generated.md'
          if (!regular(alt) || hash(fs.readFileSync(alt)) === c.altHash) {
            write(alt, text)
            c.altHash = hash(text)
          }
        }
      }
      const data = JSON.stringify(c)
      write(sessions + '/' + c.id + '.json', data)
      cache.set(c.id, data)
    }
    const result = { ...state }
    for (const p of opened) {
      const meta = JSON.stringify({
        version: 1,
        tasks: state.tasks.filter((t) => t.path === p),
        sites: state.sites.filter((t) => t.path === p),
      })
      if (metaCache.get(p) !== meta) {
        const folderPath = assetDir(p, '.sessions')
        write(path.dirname(folderPath) + '/.project.json', meta)
        metaCache.set(p, meta)
      }
    }
    for (const k of ['chats', 'sites', 'tasks'])
      result[k] = state[k].filter((c) => !opened.has(c.path))
    delete result.storageError
    return result
  }
  function hide(p) {
    persist()
    opened.delete(p)
    metaCache.delete(p)
    for (const c of state.chats.filter((c) => c.path === p)) cache.delete(c.id)
    for (const k of ['chats', 'sites', 'tasks'])
      state[k] = state[k].filter((c) => c.path !== p)
  }
  function removeChat(c) {
    if (
      !opened.has(c.path) ||
      !state.chats.includes(c) ||
      !/^[a-zA-Z0-9-]+$/.test(c.id)
    )
      throw Error(translateUI('项目不可用或对话已删除'))
    const session = assetDir(c.path, '.sessions') + '/' + c.id + '.json'
    if (
      !regular(session) ||
      fs.readFileSync(session, 'utf8') !== cache.get(c.id)
    )
      throw Error(translateUI('会话文件已被修改，请重新加载后再试'))
    const base = assetDir(c.path, 'Chats') + '/' + c.id
    const exports = []
    let kept = 0
    for (const [file, digest] of [
      [base + '.md', c.exportHash],
      [base + '-generated.md', c.altHash],
    ]) {
      if (!regular(file)) continue
      const data = fs.readFileSync(file)
      if (hash(data) === digest) exports.push([file, data])
      else kept++
    }
    const removed = []
    try {
      for (const pair of exports) {
        fs.unlinkSync(pair[0])
        removed.push(pair)
      }
      fs.unlinkSync(session)
    } catch (e) {
      for (const [file, data] of removed)
        fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 })
      throw e
    }
    cache.delete(c.id)
    state.chats = state.chats.filter((v) => v !== c)
    for (const task of state.tasks) if (task.last === c.id) delete task.last
    return { kept }
  }
  return { open, persist, hide, removeChat }
}

// Stable room IDs keep renames and duplicate display names isolated.
export function exportRoomContext(r, remove = false) {
  if (!/^[a-f0-9-]+$/.test(r.id)) throw Error('房间编号无效')
  const base = assetDir(r.path, 'Rooms') + '/' + r.id
  if (remove && !fs.existsSync(base)) return
  folder(base)
  const d = r.digest
  const entries = {
    'history.json': JSON.stringify({
      name: r.name,
      members: r.members.map(({ role, agent }) => ({ role, agent })),
      messages: r.messages,
    }),
    'MEMORY.md':
      '# 目标与决定\n\n' +
      [d?.goal, ...(d?.decisions || [])].filter(Boolean).join('\n\n'),
    'CONTEXT.md': '# 上下文摘要\n\n' + (d?.text || ''),
    'TASKS.md':
      '# 进度与待办（摘录）\n\n' +
      [...(d?.progress || []), ...(d?.tasks || [])].join('\n\n'),
  }
  r.generated ??= {}
  let changed = false
  for (const [name, value] of Object.entries(entries)) {
    const file = base + '/' + name
    const prev = regular(file) ? fs.readFileSync(file, 'utf8') : null
    if (prev !== null && hash(prev) !== r.generated[name] && prev !== value) {
      changed = true
      continue
    }
    if (remove) {
      if (prev !== null) fs.unlinkSync(file)
    } else {
      write(file, value)
      r.generated[name] = hash(value)
    }
  }
  if (remove && !fs.readdirSync(base).length) fs.rmdirSync(base)
  return changed
}
