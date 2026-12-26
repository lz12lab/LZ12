import { pressure, selfManaged } from './pressure.mjs'
import { clip, row, extract } from './digest.mjs'
export { pressure, selfManaged }
import { translateUI as fallback } from './i18n.mjs'
// Incremental extractive memory. Only visible dialogue and explicit file edits enter the digest.
export function compact(c, force = false) {
  if (selfManaged(c)) {
    // The native session is still intact; do not replace it with an old extract.
    delete c.resumeDigest
    return false
  }
  const old = c.digest,
    start = old?.through ?? c.memoryStart ?? 0
  if (
    c.messages.length <= start ||
    (!force && (c.autoCompact === false || !pressure(c).needed))
  )
    return false
  const d = extract(c, old, start, fallback)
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
    const x = row(c, c.messages[i], fallback)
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
