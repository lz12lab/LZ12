import { translateUI } from './i18n.mjs'
import { gadget } from './muse.mjs'
import { randomUUID } from 'node:crypto'

export function relayService({
  live,
  projects,
  save,
  inbound,
  send = gadget,
  interval = 6000,
}) {
  const polling = new Set(),
    sending = new Set()
  let closed = false
  const muse = (r) => r.members.find((x) => !x.left && x.agent === 'muse')
  const current = (r, l) => !closed && !r.archive && r.museLink === l && l?.all
  async function history(sid) {
    const res = await send({ op: 'room_history', session_id: sid }, 12000)
    if (!res.ok || !Array.isArray(res.events))
      throw Error(translateUI('Muse App 暂时无法连接'))
    return res.events
      .filter(
        (x) =>
          Number.isSafeInteger(x.seq) &&
          x.turn &&
          typeof x.text === 'string' &&
          x.text.trim(),
      )
      .sort((a, b) => a.seq - b.seq)
  }
  async function enable(r, list) {
    const m = muse(r),
      stamp = r.updated,
      old = r.museLink
    if (live.has(r) || old?.all)
      throw Error(translateUI('请先结束当前讨论或刷新房间'))
    const rows = m?.native ? await history(m.native) : []
    if (
      !list.includes(r) ||
      r.archive ||
      r.updated !== stamp ||
      r.museLink !== old ||
      live.has(r) ||
      m !== muse(r)
    )
      throw Error(translateUI('房间状态已变化'))
    if (m) m.native ??= randomUUID()
    r.museLink = { all: true, i: m?.i ?? -1, after: rows.at(-1)?.seq || 0 }
    if (r.status === 'stopped') r.status = 'idle'
    save(r)
  }
  function mark(r, msg) {
    const link = r.museLink
    if (
      !current(r, link) ||
      link.i < 0 ||
      msg.i === link.i ||
      msg.phone ||
      msg.error ||
      msg.partial
    )
      return
    if (
      /\/(?:home|Users|root)\/|-----BEGIN .*PRIVATE KEY|Bearer\s+\S+|sk-[\w-]{20,}/i.test(
        msg.text,
      )
    ) {
      msg.delivery = 'blocked'
      return
    }
    msg.delivery = 'pending'
  }
  function cancel(r) {
    delete r.museLink
    for (const msg of r.messages)
      if (['pending', 'sending'].includes(msg.delivery))
        msg.delivery = 'unknown'
  }
  async function flush(r) {
    const l = r.museLink,
      m = muse(r)
    if (!current(r, l) || !m || m.i !== l.i || !m.native || sending.has(r))
      return
    sending.add(r)
    try {
      while (current(r, l)) {
        const run = live.get(r)
        if (run?.tasks?.has(m.i) || run?.i === m.i) break
        const msg = r.messages.find((x) => x.delivery === 'pending')
        if (!msg) break
        const name = msg.i < 0 ? translateUI('用户') : r.members[msg.i].role
        msg.delivery = 'sending'
        save(r)
        let ok = true
        const lines = Array.from(msg.text)
        for (let n = 0; n < lines.length; n += 3200) {
          if (!current(r, l)) return
          const message =
            '[LZ12 · ' +
            name +
            ']\n' +
            lines.slice(n, n + 3200).join('') +
            translateUI('\n（群聊同步，仅供阅读，无需回复或转发。）')
          const ack = await send(
            { session_id: m.native, message },
            20000,
          ).catch(() => null)
          if (!ack?.ok) {
            ok = false
            break
          }
        }
        if (!current(r, l)) return
        msg.delivery = ok ? 'sent' : 'unknown'
        save(r)
      }
    } finally {
      sending.delete(r)
    }
  }
  async function poll(r) {
    const l = r.museLink,
      m = muse(r)
    if (!current(r, l) || !m?.native || m.i !== l.i || polling.has(r)) return
    polling.add(r)
    try {
      const rows = await history(m.native)
      if (!current(r, l) || m !== muse(r)) return
      const run = live.get(r)
      if (run && (!run.tasks || !run.left)) return
      const fresh = rows.filter((x) => x.seq > l.after)
      const users = fresh.filter((x) => x.role === 'user' && x.phone)
      const messages = []
      for (const u of users) {
        const a = rows.find(
          (x) => x.role === 'assistant' && x.turn === u.turn && x.seq > u.seq,
        )
        if (!a && Date.now() - u.time < 20000) return
        messages.push({ i: -1, text: u.text, time: u.time, phone: true })
        if (a)
          messages.push({ i: m.i, text: a.text, time: a.time, phone: true })
      }
      if (fresh.length) l.after = fresh.at(-1).seq
      if (l.offline) {
        delete l.offline
        save(r)
      }
      if (messages.length) inbound(r, messages)
    } catch {
      if (current(r, l) && !l.offline) {
        l.offline = true
        save(r)
      }
    } finally {
      polling.delete(r)
    }
  }
  const timer = setInterval(() => {
    for (const list of projects.values())
      for (const r of list)
        if (r.museLink?.all) {
          void poll(r).catch(() => {})
          void flush(r).catch(() => {})
        }
  }, interval)
  timer.unref()
  return {
    enable,
    mark,
    cancel,
    flush,
    poll,
    close() {
      closed = true
      clearInterval(timer)
    },
  }
}
