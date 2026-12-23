import { launch } from './agents.mjs'
import { museStatus } from './muse.mjs'
import { createTeams } from './teams.mjs'
import { createServer } from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const dir = fs.mkdtempSync(os.homedir() + '/gadget-')
process.env.LZ12_GADGET_SOCKET = dir + '/chat.sock'
const requests = []
const mock = createServer((s) => {
  let b = ''
  s.on('data', (d) => {
    b += d
    if (!b.includes('\n')) return
    const r = JSON.parse(b)
    if (r.op) return s.end('{"ok":true,"paired":true}\n')
    requests.push(r)
    if (r.message === 'picture')
      return s.end(
        JSON.stringify({ ok: true, reply: '', pictures: ['iVBORw0KGgo='] }) +
          '\n',
      )
    const reply = r.message.includes('team planner')
      ? JSON.stringify({ assignments: [{ member: 1, task: 'demo' }] })
      : '模拟回答'
    s.end(JSON.stringify({ ok: true, reply }) + '\n')
  })
})
mock.listen(process.env.LZ12_GADGET_SOCKET)
await once(mock, 'listening')
try {
  const c = { path: dir, agent: 'muse', messages: [] }
  const turn = (opts) =>
    new Promise((resolve, reject) =>
      launch(
        c,
        {
          model: 'muse-ai',
          text: 'hello',
          memory: 'PRIVATE',
          files: [],
          ...opts,
        },
        () => {},
        (e) => (e ? reject(Error(e)) : resolve()),
      ),
    )
  await turn({})
  await turn({ transfer: 'approved' })
  assert.equal(requests[0].message, 'hello')
  assert.equal(requests[0].session_id, requests[1].session_id)
  assert(requests[1].message.includes('approved'))
  assert(!requests[1].message.includes('PRIVATE'))
  await turn({ text: 'picture' })
  const file = c.messages
    .at(-1)
    .text.match(/\((LZ12\/Attachments\/muse-[\w-]+\.png)\)/)[1]
  assert.equal(fs.readFileSync(dir + '/' + file, 'base64'), 'iVBORw0KGgo=')
  const config = {
    role: 'Demo',
    agent: 'muse',
    model: 'muse-ai',
    effort: 'none',
    mode: 'read',
  }
  const mgr = createTeams({ dir, auth: museStatus, launch })
  const { active } = await mgr.api(dir, {
    op: 'start',
    goal: 'Test',
    members: [config, config],
  })
  for (let i = 0; i < 100 && active.phase !== 'done'; i++)
    await new Promise((r) => setTimeout(r, 80))
  assert.equal(active.phase, 'done')
  assert.equal(requests[3].session_id, requests[5].session_id)
  assert.equal(new Set(requests.map((x) => x.session_id)).size, 3)
  console.log(
    'PASS Gadget mock chat, resume, explicit handoff, memory exclusion, leader and worker isolation',
  )
} finally {
  mock.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
