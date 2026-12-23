import assert from 'node:assert/strict'
import { antigravityStatus, acpClient } from './antigravity.mjs'
const missing = await antigravityStatus(async () => {
  throw Object.assign(Error(), { code: 'ENOENT' })
})
assert.equal(missing.agyInstalled, false)
assert.equal(
  (
    await antigravityStatus(async () => {
      throw Error()
    })
  ).agy,
  false,
)
assert.equal(
  (await antigravityStatus(async () => 'gemini-demo')).agyModels[1].id,
  'gemini-demo',
)
for (const mode of ['default', 'read', 'full']) {
  const out = [],
    chat = { path: '/demo', fork: 'source' },
    opts = { mode, model: 'gemini-demo', effort: 'high', files: [] }
  let askCount = 0,
    finish = false
  const client = acpClient({
    chat,
    opts,
    send: (x) => out.push(x),
    emit() {},
    ask(label, answer) {
      askCount++
      answer(true)
    },
    update() {},
    done(err) {
      assert(!err)
      finish = true
    },
    ready() {},
    servers: { tools: { command: 'node', args: ['bridge'] } },
    instructions: 'demo',
  })
  const running = client.run('test')
  async function reply(method, result) {
    const x = out.shift()
    assert.equal(x.method, method)
    client.receive({ id: x.id, result })
    await new Promise((r) => setImmediate(r))
    return x.params
  }
  await reply('initialize', {})
  const fork = await reply('session/fork', {
    sessionId: 'fork-id',
    modes: { currentModeId: 'other' },
    configOptions: [
      {
        id: 'model',
        currentValue: 'other',
        options: [{ value: 'gemini-demo' }],
      },
    ],
  })
  assert.equal(fork.sessionId, 'source')
  assert.equal(fork.mcpServers[0].name, 'tools')
  assert.equal(
    (
      await reply('session/set_config_option', {
        configOptions: [
          { id: 'thought_level', options: [{ name: 'High', value: 'h' }] },
        ],
      })
    ).value,
    'gemini-demo',
  )
  assert.equal((await reply('session/set_config_option', {})).value, 'h')
  assert.equal(
    (await reply('session/set_mode', {})).modeId,
    mode === 'read' ? 'plan' : 'default',
  )
  function request(sessionId) {
    client.receive({
      id: 88,
      method: 'session/request_permission',
      params: {
        sessionId,
        options: [
          { kind: 'allow_always', optionId: 'all' },
          { kind: 'allow_once', optionId: 'once' },
        ],
      },
    })
    return out.pop().result.outcome
  }
  assert.equal(request('wrong').outcome, 'cancelled')
  const r = request(chat.native)
  assert.equal(askCount, mode === 'read' ? 0 : 1)
  assert.equal(
    mode === 'read' ? r.outcome : r.optionId,
    mode === 'read' ? 'cancelled' : 'once',
  )
  await reply('session/prompt', { stopReason: 'end_turn' })
  await running
  assert(finish)
}
console.log(
  'PASS Antigravity account, model, fork, MCP, permission scope and plan',
)
