import assert from 'node:assert/strict'
import { compact, pressure, background, roomContext } from './compact.mjs'
import { summary } from './digest.mjs'
import { createRooms } from './rooms.mjs'
import os from 'node:os'
import fs from 'node:fs'
const c = {
  context: 10000,
  usage: 6999,
  messages: [
    { type: 'user', text: '最初目标 KEEP。必须保留 README。' },
    { type: 'assistant', text: '已完成开发。下一步运行测试。' },
    { type: 'tool', text: 'private_tool' },
  ],
}
assert(!compact(c))
c.usage = 7000
const before = JSON.stringify(c.messages)
assert(compact(c) && c.resumeDigest)
assert(c.digest.tasks[0].includes('运行测试'))
assert(
  background(c).includes('KEEP') && !background(c).includes('private_tool'),
)
assert.equal(before, JSON.stringify(c.messages))
assert(!compact(c, true))
c.messages.push({ type: 'user', text: '新决定。' + 'x'.repeat(35000) })
assert(pressure(c).needed)
c.autoCompact = false
assert(!compact(c))
assert(compact(c, true))
assert.equal(c.digest.count, 2)
assert(c.digest.text.includes('KEEP') && c.digest.text.includes('新决定'))
assert(background(c).length < 8000)
for (const agent of ['claude', 'codex', 'agy']) {
  const own = {
    agent,
    messages: [{ type: 'user', text: 'KEEP ' + 'x'.repeat(60000) }],
    native: 'n',
    resumeDigest: true,
  }
  assert(!compact(own) && !compact(own, true))
  assert(own.native === 'n' && !own.resumeDigest && !own.digest)
  assert(summary(own, (k) => k).includes('KEEP') && !own.digest)
}
const words = {
  messages: [
    { type: 'user', text: 'task-scheduler-config sk-abcdefgh12345678' },
  ],
}
compact(words, true)
assert(words.digest.text.includes('task-scheduler-config'))
assert(!words.digest.text.includes('abcdefgh'))
const path = fs.realpathSync(fs.mkdtempSync(os.homedir() + '/.test-context-'))
let prompt = '',
  svc
const make = () =>
  createRooms({
    key: () => path,
    auth: async () => true,
    validate: (x) => x,
    launch(chat, opts, update, done) {
      prompt = opts.text
      chat.native = 'native'
      chat.messages.push({ type: 'assistant', text: '已完成。待办：复核。' })
      done()
      return { stop() {} }
    },
  })
const api = async (op, room, extra = {}) =>
  (await svc.api(path, { op, room, ...extra })).room
try {
  svc = make()
  const members = [{ role: 'dev', i: 0, mode: 'read', agent: 'codex' }]
  const a = (await api('roomCreate', null, { name: 'Demo', members })).id
  const b = (await api('roomCreate', null, { name: 'other', members })).id
  for (let i = 0; i < 12; i++)
    await api('roomSend', a, { text: i ? 'message ' + i : '必须保留 EARLY' })
  let r = await api('roomList', a)
  assert.equal(r.messages.length, 24)
  assert(prompt.includes('EARLY'))
  assert.equal(r.digest.count, 1)
  assert(JSON.stringify(roomContext(r)).length <= 12500)
  assert(!(await api('roomList', b)).digest)
  await api('roomSend', a, { text: '/compact' })
  svc.shutdown()
  svc = make()
  r = await api('roomList', a)
  assert.equal(r.digest.count, 2)
  assert.equal(r.messages.length, 24)
  const dir = path + '/LZ12/Rooms/' + a + '/'
  assert.equal(
    JSON.parse(fs.readFileSync(dir + 'history.json')).messages.length,
    24,
  )
  for (const name of ['MEMORY', 'CONTEXT', 'TASKS'])
    assert(fs.statSync(dir + name + '.md').size > 15)
  await api('roomClearDigests')
  assert(!(await api('roomList', a)).digest)
  assert(!fs.readFileSync(dir + 'CONTEXT.md', 'utf8').includes('EARLY'))
  console.log(
    'PASS 70% boundary, incremental, disabled, manual, room memory, isolation, reload, history, clear',
  )
} finally {
  svc.shutdown()
  fs.rmSync(path, { recursive: true, force: true })
}
