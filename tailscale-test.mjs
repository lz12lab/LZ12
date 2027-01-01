import { test } from 'node:test'
import assert from 'node:assert/strict'
import { owned, devices, sameAccount } from './tailscale.mjs'

const ip = (n) => '100.100.10.' + n
const self = { UserID: 7, TailscaleIPs: [ip(1)] }
const status = {
  BackendState: 'Running',
  Self: self,
  Peer: {
    mine: { UserID: 7, TailscaleIPs: [ip(2)], HostName: 'phone' },
    shared: { UserID: 8, TailscaleIPs: [ip(3)] },
    tagged: { UserID: 7, Tags: ['tag:ci'], TailscaleIPs: [ip(4)] },
    expired: { UserID: 7, Expired: true, TailscaleIPs: [ip(5)] },
  },
}
const whois = (n, extra = {}) => ({ Node: { User: 7, Addresses: [ip(n) + '/32'], ...extra } })

test('Only devices of the same account', () => {
  assert.equal(owned(status, whois(2), ip(2)), true)
  assert.equal(owned(status, whois(2, { User: 8 }), ip(2)), false)
  assert.equal(owned(status, whois(2, { Tags: ['tag:ci'] }), ip(2)), false)
  assert.equal(owned(status, whois(2), ip(3)), false)
  assert.equal(owned({ ...status, BackendState: 'Stopped' }, whois(2), ip(2)), false)
  assert.equal(owned({ ...status, Self: { ...self, Tags: ['tag:server'] } }, whois(2), ip(2)), false)
  assert.deepEqual(devices(status).map((p) => p.HostName), ['phone'])
})
test('A failing Tailscale command denies access', () => {
  assert.equal(sameAccount(ip(9), () => { throw Error('down') }), false)
  assert.equal(sameAccount(ip(2), (a) => (a[0] === 'status' ? status : whois(2))), true)
})
