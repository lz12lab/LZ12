// Claude, Codex and AGY compact their own sessions, so their single chats are never compacted here.
export const selfManaged = (c) =>
  !c.members && ['claude', 'codex', 'agy'].includes(c.agent)
export function pressure(c) {
  const d = c.digest
  const start = d?.through ?? c.memoryStart ?? 0
  let chars = d?.text?.length || 0,
    count = 0
  for (let i = start; i < c.messages.length; i++) {
    const m = c.messages[i]
    if (m.partial || m.error) continue
    chars += (m.text?.length || 0) + 32
    count++
  }
  const actual = !c.members && c.context > 0 && c.usage > 0
  const fraction = actual
    ? c.usage / c.context
    : c.members
      ? Math.max(chars / 12500, count / 20)
      : chars / 48000
  return {
    percent: Math.min(100, Math.round(100 * fraction)),
    actual,
    needed: fraction >= 0.7,
  }
}
