import assert from 'node:assert/strict'
import { createRooms } from './rooms.mjs'
import fs from 'node:fs'
import os from 'node:os'
const path = fs.mkdtempSync(os.homedir() + '/.lz12-rooms-')
const events = new Map(),
  calls = [],
  out = []
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function make() {
  return createRooms({
    key: () => path,
    auth: async () => true,
    validate: (ms) =>
      ms.map((agent, i) => ({
        agent,
        i,
        role: agent,
        mode: i === 1 ? 'default' : 'read',
      })),
    launch(chat, opts, update, done) {
      const job = {
        chat,
        opts,
        reply(text) {
          chat.messages.push({ type: 'assistant', text })
          done()
        },
        stop() {
          job.stopped = true
        },
      }
      calls.push(job)
      return job
    },
    transport: {
      interval: 15,
      send: async ({ op, session_id: sid, message }) => {
        if (!events.has(sid)) events.set(sid, [])
        if (op) return { ok: true, events: events.get(sid) }
        out.push({ sid, message })
        post(sid, message, false)
        return { ok: true }
      },
    },
  })
}
function post(sid, text, phone = true) {
  const a = events.get(sid),
    seq = a.length + 1,
    turn = 't' + seq,
    time = Date.now()
  a.push(
    { seq, turn, time, role: 'user', text, phone },
    { seq: seq + 1, turn, time, role: 'assistant', text: '@codex check' },
  )
}
let svc = make()
const api = async (room, op = 'roomList', extra = {}) =>
  (await svc.api(path, { room, op, ...extra })).room
const add = async (name) =>
  (
    await api(null, 'roomCreate', {
      name,
      members: ['codex', 'claude', 'agy', 'muse'],
    })
  ).id
const enable = (id) => api(id, 'roomLink', { enabled: true })
try {
  const a = await add('A'),
    b = await add('B')
  await enable(a)
  assert.equal((await api(b)).museLink, false)
  await enable(b)
  await delay(100)
  const [one, two] = [a, b].map(
    (id) =>
      JSON.parse(fs.readFileSync(path + '/rooms/' + id + '.json')).members[3]
        .native,
  )
  assert(one && two && one !== two)
  post(one, 'phone')
  await delay(120)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].chat.agent, 'codex')
  assert.equal(calls[0].opts.mode, 'read')
  calls[0].reply('@claude review')
  await delay(1100)
  assert.equal(calls[1].chat.agent, 'claude')
  assert.equal(calls[1].opts.mode, 'default')
  assert(calls[1].opts.text.includes('review'))
  assert.equal(out.length, 1)
  assert.equal(out[0].sid, one)
  assert.equal((await api(b)).messages.length, 0)
  await api(a, 'roomStop')
  assert(calls.slice(1).every((x) => x.stopped))
  calls[1].reply('late')
  post(one, 'pause')
  await enable(a)
  await delay(80)
  assert.equal((await api(a)).messages.length, 3)
  await api(b, 'roomSend', { text: '@agy hello', free: true })
  calls.at(-1).reply('web answer')
  await delay(100)
  assert(out.some((x) => x.sid === two && x.message.includes('web answer')))
  assert(!out.some((x) => x.sid === one && x.message.includes('web answer')))
  svc.shutdown()
  svc = make()
  assert((await api(a)).museLink && (await api(b)).museLink)
  await api(a, 'roomLink', { enabled: false })
  assert(!(await api(a)).museLink && (await api(b)).museLink)
  console.log(
    'PASS full relay: isolation, echo prevention, @, permissions, stop, resume, persistence',
  )
} finally {
  svc.shutdown()
  fs.rmSync(path, { recursive: true, force: true })
}
