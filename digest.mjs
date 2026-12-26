// Extractive summary shared by the server and the browser; `t` translates fixed labels.
export const clip = (s, n) =>
  s.length <= n
    ? s
    : s.slice(0, Math.floor(n * 0.65)) + ' … ' + s.slice(-Math.floor(n * 0.35))
function clean(s, t) {
  return String(s || '')
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi,
      t('[已隐藏]'),
    )
    .replace(
      /(?:Bearer\s+|\b(?:sk-|ghp_|github_pat_))[\w.\/+=-]{8,}|(?:密码|令牌|api[_-]?key|password|token|secret)\s*[:=：]\s*\S+/gi,
      t('[已隐藏]'),
    )
    .replace(/\s+/g, ' ')
    .trim()
}
export function row(c, m, t) {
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
    m.editPath ? t('修改文件 ') + m.editPath : m.progressText || m.text,
    t,
  )
  if (!text) return
  const from = user
    ? t('用户')
    : c.members?.[m.i]?.role || m.agent || t('助手')
  return { user, from, text }
}
export function extract(c, old, start, t) {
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
    const x = row(c, c.messages[i], t)
    if (!x) continue
    if (x.user && !d.goal) d.goal = clip(x.text, 350)
    const who = clip(clean(x.from, t), 32) + ' · '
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
    if (todo && !x.user) add(d.tasks, who + clip(todo, 160), 4)
    if (x.user) add(d.decisions, who + clip(x.text, 280), 8)
    else {
      if (decision && !c.messages[i].progressText)
        add(d.decisions, who + clip(decision, 190), 8)
      add(d.progress, who + clip(x.text, 220), 6)
    }
  }
  const size = () => [...d.decisions, ...d.progress].join('\n').length
  while (size() > 3600 && d.progress.length > 2) d.progress.shift()
  while (size() > 3600 && d.decisions.length > 2) d.decisions.shift()
  d.text = [
    d.goal && t('最初目标\n') + d.goal,
    d.decisions.length &&
      t('用户原话与决定摘录\n') + d.decisions.join('\n'),
    d.progress.length && t('近期进度\n') + d.progress.join('\n'),
    d.tasks.length &&
      t('待办线索（需核对是否已完成）\n') + d.tasks.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
  return d
}
// One-off extract of a whole chat, used when handing it to another assistant.
export const summary = (c, t) =>
  extract(c, null, c.memoryStart ?? 0, t).text || ''
