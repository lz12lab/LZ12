// 网络访问：主监听之外，按设置开放本机、局域网、Tailscale 入口。
// 没有设置登录密码时，额外入口一律不开。
import fs from 'node:fs'
import os from 'node:os'
import http from 'node:http'
import { sameAccount } from './tailscale.mjs'

export const KINDS = ['local', 'lan', 'tailscale']
const toInt = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0) >>> 0
export const isTailnet = (ip) => {
  const [a, b] = ip.split('.').map(Number)
  return a === 100 && b >= 64 && b <= 127
}
export const isPrivate = (ip) => {
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}
export const sameSubnet = (a, b, netmask) => ((toInt(a) ^ toInt(b)) & toInt(netmask)) >>> 0 === 0
const VIRTUAL = /^(lo|docker|br-|veth|virbr|cni|flannel|tailscale|tun|tap|wg|zt)/

// 每类入口当前可用的地址
export function addresses(interfaces = os.networkInterfaces()) {
  const out = { local: [{ address: '127.0.0.1', netmask: '255.0.0.0' }], lan: [], tailscale: [] }
  for (const [name, list] of Object.entries(interfaces))
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue
      if (name.startsWith('tailscale') && isTailnet(a.address)) out.tailscale.push(a)
      else if (!VIRTUAL.test(name) && isPrivate(a.address)) out.lan.push(a)
    }
  return out
}

export function network({ dir, server, port, host, auth, verifyTailnet = sameAccount, interfaces = os.networkInterfaces, interval = 15000 }) {
  const file = dir + '/network.json'
  const extra = new Map() // 地址 -> { kind, netmask, listener, sockets }
  const marked = new WeakSet()
  const wanted = () => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      return {}
    }
  }
  const primary = () => KINDS.find((k) => addresses(interfaces())[k].some((a) => a.address === host))
  function peerOk(entry, address, peer) {
    if (!peer) return false
    if (entry.kind === 'local') return peer === '127.0.0.1'
    if (entry.kind === 'lan') return sameSubnet(peer, address, entry.netmask)
    return isTailnet(peer) && verifyTailnet(peer)
  }
  function close(address) {
    const entry = extra.get(address)
    extra.delete(address)
    entry.listener.close()
    for (const socket of entry.sockets) socket.destroy()
  }
  function open(address, kind, netmask) {
    const listener = http.createServer(),
      sockets = new Set(),
      entry = { kind, netmask, listener, sockets }
    const current = () => extra.get(address) === entry
    listener.on('connection', (socket) => {
      if (!current() || !peerOk(entry, address, socket.remoteAddress)) return socket.destroy()
      sockets.add(socket)
      socket.once('close', () => sockets.delete(socket))
    })
    for (const event of ['request', 'upgrade'])
      listener.on(event, (req, ...args) => {
        if (!current() || !auth.enabled() || !peerOk(entry, address, req.socket.remoteAddress)) return req.socket.destroy()
        marked.add(req)
        server.emit(event, req, ...args)
      })
    listener.on('error', (e) => {
      console.error('网络入口监听失败', address, e.code)
      if (current()) close(address)
    })
    extra.set(address, entry)
    listener.listen(port, address)
  }
  function apply() {
    // 设备被移出账号后，已建立的连接也断开
    for (const [address, entry] of extra)
      for (const socket of entry.sockets) if (!peerOk(entry, address, socket.remoteAddress)) socket.destroy()
    const config = wanted(),
      all = addresses(interfaces()),
      targets = new Map()
    if (auth.enabled())
      for (const kind of KINDS)
        if (config[kind]) for (const a of all[kind]) if (a.address !== host) targets.set(a.address, { kind, netmask: a.netmask })
    for (const [address, entry] of [...extra]) if (targets.get(address)?.kind !== entry.kind) close(address)
    for (const [address, t] of targets) if (!extra.has(address)) open(address, t.kind, t.netmask)
  }
  apply()
  const timer = setInterval(apply, interval)
  timer.unref()
  return {
    trusted: (req) => marked.has(req),
    apply,
    status(req) {
      const config = wanted(),
        all = addresses(interfaces()),
        main = primary(),
        here = req?.socket.localAddress
      return KINDS.map((kind) => ({
        kind,
        primary: kind === main,
        on: kind === main || !!config[kind],
        active: kind === main || [...extra.values()].some((e) => e.kind === kind),
        current: all[kind].some((a) => a.address === here),
        urls: all[kind].map((a) => 'http://' + a.address + ':' + port),
      }))
    },
    set(kind, on) {
      if (!KINDS.includes(kind) || kind === primary()) return false
      const next = { ...wanted(), [kind]: !!on }
      fs.writeFileSync(file, JSON.stringify(next), { mode: 0o600 })
      // 留出时间把这次请求的回应发出去，再关闭对应入口
      setTimeout(apply, 300).unref()
      return true
    },
    stop() {
      clearInterval(timer)
      for (const address of [...extra.keys()]) close(address)
    },
  }
}
