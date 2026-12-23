import { connectors } from './connectors.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir = fs.mkdtempSync('/tmp/lzhub-')
const realFetch = global.fetch
let writes = 0
const token = 'mock-credential-for-test'
global.fetch = async (u, o) => {
  const url = new URL(u)
  if (url.hostname === 'oauth2.googleapis.com')
    return Response.json({
      access_token: token,
      refresh_token: 'refresh-test',
      expires_in: 3600,
    })
  if (
    url.hostname === 'api.githubcopilot.com' ||
    url.hostname === 'test.invalid'
  ) {
    const h = new Headers(o.headers)
    assert.equal(h.get('authorization'), 'Bearer ' + token)
    if (url.hostname === 'api.githubcopilot.com')
      assert.equal(h.get('X-MCP-Readonly'), 'true')
    if (o.method !== 'POST') return new Response(null, { status: 405 })
    const { id, method, params } = JSON.parse(o.body)
    if (id == null) return new Response(null, { status: 202 })
    const result =
      method === 'initialize'
        ? {
            protocolVersion: params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: 'fake', version: '1.0' },
          }
        : method === 'tools/list'
          ? {
              tools: ['list', 'update'].map((name) => ({
                name,
                inputSchema: { type: 'object' },
                annotations: { readOnlyHint: name === 'list' },
              })),
            }
          : { content: [{ type: 'text', text: 'ok' }] }
    return Response.json({ jsonrpc: '2.0', id, result })
  }
  assert(url.hostname.endsWith('.googleapis.com'))
  assert.equal(o.headers.authorization, 'Bearer ' + token)
  if (o.method === 'POST') writes++
  return Response.json({ ok: true })
}
try {
  const hub = connectors(dir)
  const add = (kind, write = false) =>
    hub.manage('/a', {
      op: 'add',
      kind,
      token,
      write,
      url: 'https://test.invalid/mcp',
    })
  await add('github')
  await add('gmail', true)
  await add('drive')
  await add('mcp')
  const { url } = await hub.manage('/a', {
    op: 'oauth',
    kind: 'calendar',
    client: 'test.apps.googleusercontent.com',
    secret: 'mock-secret',
  })
  const state = new URL(url).searchParams.get('state')
  assert.equal(
    (await realFetch('http://127.0.0.1:34129/callback?code=test&state=bad'))
      .status,
    400,
  )
  assert.equal(
    (
      await realFetch(
        'http://127.0.0.1:34129/callback?code=test&state=' + state,
      )
    ).status,
    200,
  )
  const { items } = await hub.manage('/a', { op: 'list' })
  assert.equal(items.length, 5)
  assert(!JSON.stringify(items).includes(token))
  assert(!fs.readFileSync(dir + '/connectors.enc').includes(token))
  assert.equal(fs.statSync(dir + '/connectors.key').mode & 0o777, 0o600)
  assert(!hub.session('/b'))
  const call = hub.session('/a', false),
    list = { method: 'tools/list' }
  const names = async (f) => (await f(list)).tools.map((t) => t.name)
  assert((await names(call)).includes('calendar__events'))
  assert(!(await names(hub.session('/a', true))).includes('gmail__send'))
  await assert.rejects(call({ name: 'github__update' }, () => true))
  assert.equal((await call({ name: 'github__list' })).content[0].text, 'ok')
  const msg = {
    name: 'gmail__send',
    arguments: { to: 'test@example.com', subject: 'test', body: 'hello' },
  }
  await assert.rejects(call(msg, () => false))
  assert.equal(writes, 0)
  await call(msg, () => true)
  assert.equal(writes, 1)
  await assert.rejects(call({ name: 'mcp__list' }, () => false))
  await hub.manage('/a', { op: 'scope', id: items[0].id, global: true })
  assert(hub.session('/b'))
  await hub.manage('/a', { op: 'remove', id: items[1].id })
  await assert.rejects(call(msg, () => true))
  assert.equal(
    (await connectors(dir).manage('/a', { op: 'list' })).items.length,
    4,
  )
  console.log(
    'PASS 5 connectors / OAuth state / MCP / permissions / isolation / encrypted storage / revocation',
  )
} finally {
  global.fetch = realFetch
  fs.rmSync(dir, { recursive: true })
}
