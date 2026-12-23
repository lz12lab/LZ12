export function tag(m, members) {
  return (
    '@' +
    m.role +
    (members.filter((x) => x.role.toLowerCase() === m.role.toLowerCase())
      .length > 1
      ? '#' + (m.i + 1)
      : '')
  )
}
export function mentions(text, members) {
  const choices = members
    .flatMap((m) =>
      [
        tag(m, members),
        '@' + m.agent,
        '@' + m.model,
        ...(m.agent === 'agy' ? ['@Antigravity'] : []),
      ].map((t) => ({ id: m.i, t: t.toLowerCase() })),
    )
    .sort((a, b) => b.t.length - a.t.length)
  const hits = []
  for (const match of text.matchAll(/[@＠]/g)) {
    const start = match.index
    if (start && /[\w.+-]/.test(text[start - 1])) continue
    const tail = '@' + text.slice(start + 1).toLowerCase()
    const found = choices.find(
      (x) =>
        tail.startsWith(x.t) && !/[a-z0-9_#-]/.test(tail[x.t.length] || ''),
    )
    if (!found) continue
    const ids = choices.filter((x) => x.t === found.t).map((x) => x.id)
    hits.push({ start, end: start + found.t.length, ids: [...new Set(ids)] })
  }
  return hits
}
