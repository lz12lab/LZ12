import { createTeams } from './teams.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
const path = fs.mkdtempSync(os.homedir() + '/.roomtest-')
const jobs = [],
  models = [{ id: 'test' }]
const auth = async () => ({
  codex: true,
  agy: true,
  muse: true,
  models,
  agyModels: models,
  museModels: models,
})
const launch = (chat, opts, update, done) => {
  const entry = {
    opts,
    stop() {
      entry.stopped = true
      done('stopped')
    },
    reply(text) {
      chat.messages.push({ type: 'assistant', text })
      update()
      done()
    },
  }
  jobs.push(entry)
  return entry
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const make = () => createTeams({ dir: path, auth, launch })
let app = make()
const api = async (op, room, extra = {}) =>
  (await app.api(path, { op, room, ...extra })).room
const members = ['codex', 'agy', 'muse'].map((agent) => ({
  agent,
  model: 'test',
  mode: 'read',
  role: agent,
  effort: 'none',
}))
const create = async (name) =>
  (await api('roomCreate', null, { name, members })).id
const send = (id) => api('roomSend', id, { text: 'hello', free: true })
try {
  const a = await create('A'),
    b = await create('B')
  await api('roomLimits', a, { limit: 0, minutes: 0 })
  const r = await send(a)
  assert.equal(r.current.left, null)
  assert.equal(r.current.tasks.length, 3)
  await send(b)
  await api('roomInterject', a, {
    discussion: r.current.discussion,
    text: 'new user message',
  })
  jobs[0].reply('first')
  jobs[1].reply('PASS')
  jobs[2].reply('PASS')
  await sleep(1050)
  assert.equal(jobs.length, 9)
  assert(
    jobs[7].opts.text.includes('first') &&
      jobs[7].opts.text.includes('new user message'),
  )
  await api('roomStop', a)
  assert(jobs.slice(6).every((x) => x.stopped))
  assert(!jobs[3].stopped)
  jobs[7].reply('late')
  await api('roomStopAll', b)
  assert(jobs.slice(3, 6).every((x) => x.stopped))
  assert(!(await api('roomList', a)).messages.some((m) => m.text === 'late'))
  const z = await send(a)
  await api('roomLimits', a, { limit: 8, minutes: 5 })
  assert.equal((await api('roomList', a)).current.left, 5)
  jobs.slice(-3).forEach((x) => x.reply('PASS'))
  await sleep(30)
  assert.equal((await api('roomList', a)).status, 'done')
  await send(b)
  app.shutdown()
  app = make()
  assert.equal((await api('roomList', b)).status, 'stopped')
  assert.equal((await api('roomList', a)).limit, 8)
  await api('roomSend', a, { text: 'Hi', rounds: 2 })
  const n = jobs.length
  await api('roomStop', a)
  jobs.at(-1).reply('late')
  await sleep(50)
  assert.equal(jobs.length, n)
  const pointed = await api('roomSend', a, {
    text: '@Muse 你怎么看？',
    free: true,
  })
  assert.deepEqual(
    pointed.current.tasks.map((t) => t.i),
    [2],
  )
  assert(jobs.at(-1).opts.text.includes('You were mentioned'))
  jobs.at(-1).reply('opinion')
  await sleep(1020)
  assert.deepEqual(
    (await api('roomList', a)).current.tasks.map((t) => t.i),
    [0, 1],
  )
  assert(jobs.at(-1).opts.text.includes('opinion'))
  await api('roomInterject', a, {
    discussion: pointed.current.discussion,
    text: '@agy 请确认',
  })
  jobs.slice(-2).forEach((j) => j.reply('PASS'))
  await sleep(1020)
  assert.deepEqual(
    (await api('roomList', a)).current.tasks.map((t) => t.i),
    [1],
  )
  await api('roomStop', a)
  const multi = await api('roomSend', a, { text: '@Muse @codex', free: true })
  assert.deepEqual(
    multi.current.tasks.map((t) => t.i),
    [2, 0],
  )
  await api('roomStop', a)
  const testRoom = (
    await api('roomCreate', null, {
      name: 'Live',
      members: [{ agent: 'codex', mode: 'read' }],
    })
  ).id
  const control = await send(testRoom)
  const old = jobs.at(-1)
  const add = await api('roomJoin', testRoom, {
    person: { agent: 'muse', mode: 'read' },
  })
  assert.equal(add.current.tasks.length, 2)
  const joined = jobs.at(-1)
  await api('roomKick', testRoom, { member: 0 })
  assert(old.stopped && !joined.stopped)
  old.reply('ignore after kick')
  const current = await api('roomList', testRoom)
  assert.equal(current.current.tasks.length, 1)
  assert.equal(current.messages.length, 1)
  await api('roomArchive', testRoom, { archive: true })
  assert(joined.stopped)
  app = make()
  await assert.rejects(api('roomSend', testRoom, { text: 'blocked' }))
  await api('roomArchive', testRoom, { archive: false })
  const restored = await api('roomList', testRoom)
  assert(restored.members[0].left && !restored.members[1].left)
  await assert.rejects(api('roomDelete', testRoom, { confirm: false }))
  await api('roomDelete', testRoom, {
    confirm: true,
    updated: restored.updated,
  })
  assert(!fs.existsSync(path + '/LZ12/Rooms/' + testRoom + '.json'))
  assert((await api('roomList', a)).id === a)
  console.log('PASS live join, kick, late reply, archive, restore and delete')
  console.log(
    'PASS rooms: parallel, interjection, silence, controls, cancellation, restart',
  )
} finally {
  app.shutdown()
  fs.rmSync(path, { recursive: true, force: true })
}
