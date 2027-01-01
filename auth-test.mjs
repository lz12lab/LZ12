import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import { createAuth, authStore, hashPassword, totp, LIMITS } from './auth.mjs'
import { network, addresses, sameSubnet } from './network.mjs'

const PASSWORD = 'correct-horse-battery'
async function start(limits = {}) {
  const dir = fs.mkdtempSync(os.tmpdir() + '/lz12-auth.')
  const auth = createAuth(dir, { ...LIMITS, delay: 0, ...limits })
  const server = http.createServer((req, res) =>
    auth.handle(req, res, new URL(req.url, 'http://x'), 'http://x'),
  )
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const call = (action, body, headers = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}/auth/${action}`, {
      method: 'POST',
      headers: { 'X-LZ12': '1', ...headers },
      body: JSON.stringify(body || {}),
    })
  const set = async () => {
    const hashed = await hashPassword(PASSWORD)
    authStore(dir).update((d) => Object.assign(d, hashed))
  }
  const close = () => {
    server.close()
    fs.rmSync(dir, { recursive: true })
  }
  return { dir, auth, server, call, set, close }
}
const cookie = (r) => r.headers.get('set-cookie').split(';')[0]

test('Open without a password, required once one is set', async () => {
  const t = await start()
  assert.equal(t.auth.valid(null), true)
  await t.set()
  assert.equal(t.auth.valid(null), false)
  assert.equal((await t.call('info')).status, 401)
  assert.equal((await t.call('login', { password: PASSWORD }, { 'X-LZ12': '0' })).status, 403)
  assert.equal((await t.call('login', { password: PASSWORD }, { Origin: 'http://evil' })).status, 403)
  const r = await t.call('login', { password: PASSWORD, remember: true })
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/)
  assert.equal((await t.call('info', {}, { Cookie: cookie(r) })).status, 200)
  await t.call('logout', {}, { Cookie: cookie(r) })
  assert.equal((await t.call('info', {}, { Cookie: cookie(r) })).status, 401)
  t.close()
})
test('Concurrent guesses are counted and the lock persists', async () => {
  const t = await start()
  await t.set()
  const all = await Promise.all(Array.from({ length: 8 }, () => t.call('login', { password: 'wrong-guess' })))
  assert.equal(all.filter((r) => r.status === 401).length, 4)
  assert.equal(all.filter((r) => r.status === 429).length, 4)
  const again = createAuth(t.dir)
  assert.equal(again.enabled(), true)
  assert.equal((await t.call('login', { password: PASSWORD })).status, 429)
  t.close()
})
test('Two-step codes are required and cannot be replayed', async () => {
  const t = await start({ tries: 100 })
  await t.set()
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
  authStore(t.dir).update((d) => (d.totp = { secret, used: 0 }))
  const code = totp(secret, Math.floor(Date.now() / 30000))
  assert.equal((await t.call('login', { password: PASSWORD })).status, 401)
  assert.equal((await t.call('login', { password: PASSWORD, code })).status, 200)
  assert.equal((await t.call('login', { password: PASSWORD, code })).status, 401)
  t.close()
})
test('Extra entries stay closed until a password exists', async () => {
  const t = await start()
  fs.writeFileSync(t.dir + '/network.json', '{"lan":true}')
  // An address this host does not have: nothing may open without a password
  const interfaces = () => ({
    eth0: [{ family: 'IPv4', address: '192.168.77.1', netmask: '255.255.255.0' }],
  })
  const port = t.server.address().port
  const net = network({ dir: t.dir, server: t.server, port, host: '127.0.0.1', auth: t.auth, interfaces })
  assert.equal(net.status().find((n) => n.kind === 'lan').active, false)
  assert.equal(net.status().find((n) => n.kind === 'local').primary, true)
  assert.equal(net.set('local', false), false)
  net.stop()
  t.close()
})
test('Address classes', () => {
  const found = addresses({
    eth0: [{ family: 'IPv4', address: '192.168.1.5' }],
    docker0: [{ family: 'IPv4', address: '172.17.0.1' }],
    wan: [{ family: 'IPv4', address: '8.8.8.8' }],
    tailscale0: [{ family: 'IPv4', address: '100.100.1.1' }],
  })
  assert.deepEqual(found.lan.map((a) => a.address), ['192.168.1.5'])
  assert.deepEqual(found.tailscale.map((a) => a.address), ['100.100.1.1'])
  assert.equal(sameSubnet('192.168.1.9', '192.168.1.5', '255.255.255.0'), true)
  assert.equal(sameSubnet('192.168.2.9', '192.168.1.5', '255.255.255.0'), false)
})
