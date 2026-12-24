import { test } from 'node:test'
import assert from 'node:assert/strict'
import { select, verified, trustedRequest } from './tailscale.mjs'
const device = (n) => ({
  ID: 'node' + n,
  TailscaleIPs: ['100.100.10.' + n, 'fd00::' + n],
})
const state = {
  BackendState: 'Running',
  Self: device(1),
  Peer: { a: device(2), b: device(3), c: device(4) },
}
const nic = { tailscale0: [{ address: '100.100.10.1' }] }
const config = select(state, '100.100.10.2, 100.100.10.3')
test('Explicit peers only', () => {
  assert.deepEqual(
    [...verified(state, config, nic).allowed],
    ['100.100.10.2', '100.100.10.3'],
  )
  for (const bad of [
    '',
    '*',
    '0.0.0.0',
    '127.0.0.1',
    '100.100.10.1',
    '100.100.10.7',
    '100.100.10.2,',
  ])
    assert.throws(() => select(state, bad))
  assert.equal(
    trustedRequest({ headers: { 'x-forwarded-for': '100.100.10.2' } }),
    false,
  )
})
test('Pause on lost interface, changed node, reassignment, logout or expiry', () => {
  for (const update of [
    { Self: device(5) },
    { BackendState: 'Stopped' },
    { Self: { ...device(1), ID: 'new' } },
    { Peer: { a: { ...device(2), ID: 'other' } } },
    { Peer: { a: { ...device(2), Expired: true } } },
  ])
    assert.throws(() => verified({ ...state, ...update }, config, nic))
  assert.throws(() => verified(state, config, { eth0: nic.tailscale0 }))
})
