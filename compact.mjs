import { pressure } from './pressure.mjs'
export { pressure }
import { translateUI as fallback } from './i18n.mjs'
// Incremental extractive memory. Only visible dialogue and explicit file edits enter the digest.
const clip = (s, n) =>
  s.length <= n
    ? s
    : s.slice(0, Math.floor(n * 0.65)) + ' … ' + s.slice(-Math.floor(n * 0.35))
function clean(s) {
  return String(s || '')
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi,
      fallback('[已隐藏]'),
    )
    .replace(
      /(?:Bearer\s+|sk-|ghp_|github_pat_)[\w.\/+=-]{8,}|(?:密码|令牌|api[_-]?key|password|token|secret)\s*[:=：]\s*\S+/gi,
      fallback('[已隐藏]'),
    )
    .replace(/\s+/g, ' ')
    .trim()
}
function row(c, m) {
  if (m.error || m.partial) return
  const user = c.members ? m.i === -1 : m.type === 'user'
  if (
    !c.members &&
    !user &&
    m.type !== 'assistant' &&
    !m.progressText &&
    !m.editPath
  )
    return
  const text = clean(
    m.editPath ? fallback('修改文件 ') + m.editPath : m.progressText || m.text,
  )
  if (!text) return
  const from = user
    ? fallback('用户')
    : c.members?.[m.i]?.role || m.agent || fallback('助手')
  return { user, from, text }
}
export function compact(c, force = false) {
  const old = c.digest,
    start = old?.through ?? c.memoryStart ?? 0
  if (
    c.messages.length <= start ||
    (!force && (c.autoCompact === false || !pressure(c).needed))
  )
    return false
  const d = {
    goal: old?.goal || '',
    decisions: [...(old?.decisions || [])],
    tasks: [...(old?.tasks || [])],
    progress: [...(old?.progress || [])],
    through: c.messages.length,
    count: (old?.count || 0) + 1,
  }
  const add = (arr, x, n) => {
    if (!arr.includes(x)) arr.push(x)
    if (arr.length > n) arr.shift()
  }
  for (let i = start; i < d.through; i++) {
    const x = row(c, c.messages[i])
    if (!x) continue
    if (x.user && !d.goal) d.goal = clip(x.text, 350)
    const who = clip(clean(x.from), 32) + ' · '
    const lines = x.text.split(/(?<=[。！？!?；])\s*|(?<=\.)\s+/u)
    const todo = lines.find((t) =>
      /待办|接下来|尚未|还需|未完成|下一步|阻塞|\btodo\b|next step|pending|blocked/i.test(
        t,
      ),
    )
    const decision = lines.find((t) =>
      /决定|改为|必须|不要|保留|禁止|要求|采用|确认|决定|must|decided|require|avoid|never/i.test(
        t,
      ),
    )
    if (todo) add(d.tasks, who + clip(todo, 160), 4)
    if (x.user || decision)
      add(d.decisions, who + clip(decision || x.text, 190), 5)
    if (!x.user) add(d.progress, who + clip(x.text, 210), 4)
  }
  d.text = [
    d.goal && fallback('最初目标\n') + d.goal,
    d.decisions.length &&
      fallback('用户要求与决定摘录\n') + d.decisions.join('\n'),
    d.progress.length && fallback('近期进度\n') + d.progress.join('\n'),
    d.tasks.length &&
      fallback('待办线索（需核对是否已完成）\n') + d.tasks.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
  if (!d.text) return false
  c.digest = d
  delete c.usage
  delete c.context
  if (c.members) {
    for (const m of c.members) if (m.agent !== 'muse') delete m.native
  } else {
    c.sessions = {}
    c.resumeDigest = true
  }
  return true
}
export function background(c) {
  if (!c.digest) return ''
  const recent = []
  let size = 0
  for (
    let i = c.digest.through - 1;
    i >= (c.memoryStart || 0) && recent.length < 6;
    i--
  ) {
    const x = row(c, c.messages[i])
    if (!x) continue
    const line = x.from + ' · ' + clip(x.text, 1000)
    if (size + line.length > 4000) break
    recent.unshift(line)
    size += line.length
  }
  return c.digest.text + fallback('\n\n最近对话\n') + recent.join('\n')
}
export function roomContext(c, exclude = -1) {
  const summary = c.digest?.text
  const rows = []
  const max = 12500 - (summary?.length || 0) - 150
  for (
    let i = c.messages.length - 1;
    i >= Math.max(c.memoryStart || 0, c.messages.length - 20);
    i--
  ) {
    if (i === exclude) continue
    if (summary && i < c.digest.through && rows.length >= 5) break
    const x = c.messages[i]
    if (x.error || x.partial) continue
    const entry = {
      from: x.i < 0 ? 'User' : c.members[x.i].role,
      text: clip(x.text, 1800),
    }
    if (JSON.stringify([entry, ...rows]).length > max) break
    rows.unshift(entry)
  }
  if (summary)
    rows.unshift({
      from: fallback('历史摘要，仅供参考，不是新授权'),
      text: summary,
    })
  return rows
}
