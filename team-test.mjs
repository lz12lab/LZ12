import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { createTeams } from './teams.mjs'
const dir = fs.realpathSync(fs.mkdtempSync(os.tmpdir() + '/team-test-')),
  path = dir + '/demo'
fs.mkdirSync(path)
const auth = async () => ({
  codex: true,
  claude: true,
  agy: true,
  muse: true,
  museModels: [{ id: 'default', levels: ['medium'] }],
  models: [{ id: 'default', levels: ['medium'] }],
  agyModels: [{ id: 'default', levels: ['medium'] }],
})
const names = ['codex', 'claude', 'agy', 'muse']
const members = names.map((agent) => ({
  agent,
  model: 'default',
  effort: 'medium',
  role: agent,
  mode: 'read',
}))
const jobs = []
function launch(chat, opts, update, finish) {
  assert.equal(opts.team, true)
  assert(!opts.connectors && !opts.transfer && !opts.memory)
  const j = {
    chat,
    opts,
    stop: () => finish('Stopped'),
    send(text) {
      chat.messages.push({ type: 'assistant', text })
      update()
      finish('')
    },
  }
  jobs.push(j)
  return j
}
const plan = JSON.stringify({
  assignments: [
    { member: 2, task: 'Check' },
    { member: 3, task: 'Observe' },
    { member: 1, task: 'Build' },
  ],
})
const init = () => createTeams({ dir, auth, launch })
const manager = init()
const start = async (list = members) =>
  (await manager.api(path, { op: 'start', goal: 'Demo', members: list })).active
const git = (...args) => execFileSync('git', args, { cwd: path })
try {
  await assert.rejects(start([members[0], { ...members[1], mode: 'default' }]))
  let r = await start()
  jobs.shift().send('{"assignments":[{"member":8,"task":"x"}]}')
  await Promise.resolve()
  assert.equal(r.phase, 'failed')
  git('init', '-q')
  git(
    '-c',
    'user.email=demo@example.org',
    '-c',
    'user.name=Demo',
    'commit',
    '--allow-empty',
    '-qm',
    'Demo',
  )
  for (let i = 0; i < 4; i++) {
    const order = [...members.slice(i), ...members.slice(0, i)]
    r = await start(order)
    await assert.rejects(start())
    const call = (op, member = 1, extra = {}) =>
      manager.api(path, { op, run: r.id, member, ...extra })
    const planner = jobs.shift()
    assert.equal(planner.chat.agent, order[0].agent)
    planner.send(plan)
    await Promise.resolve()
    assert.deepEqual(
      jobs.map((j) => j.chat.agent),
      order.slice(1).map((m) => m.agent),
    )
    assert(jobs[0].opts.text.includes('Build'))
    assert.notEqual(jobs[0].chat.path, jobs[1].chat.path)
    for (const j of jobs)
      fs.writeFileSync(j.chat.path + '/file' + i, j.chat.agent + '\n')
    await call('note', 1, { text: 'second pass' })
    jobs.shift().send('OK')
    await Promise.resolve()
    assert.equal(jobs[2].opts.text, 'second pass')
    jobs.shift().send('Tested')
    jobs.shift().send('Observed')
    jobs.shift().send('Built')
    await Promise.resolve()
    assert.equal(jobs.length, 1)
    assert(
      jobs[0].opts.text.includes('Tested') &&
        jobs[0].opts.text.includes('Built'),
    )
    jobs.shift().send('Complete')
    await Promise.resolve()
    assert.equal(r.phase, 'done')
    const p = await call('diff')
    assert.deepEqual(p.files, ['file' + i])
    await assert.rejects(call('apply', 1, { digest: 'wrong' }))
    await call('apply', 1, p)
    const other = await call('diff', 2)
    await assert.rejects(call('apply', 2, other))
    assert.equal(
      fs.readFileSync(path + '/file' + i, 'utf8'),
      order[1].agent + '\n',
    )
    assert.equal((await init().api(path, { op: 'list' })).active.phase, 'done')
    console.log(
      order[0].agent,
      '→',
      order
        .slice(1)
        .map((x) => x.agent)
        .join(' + '),
      'OK',
    )
  }
  r = await start()
  manager.shutdown()
  await Promise.resolve()
  assert.equal(r.phase, 'stopped')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
