import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'

const fromTailnet = new WeakSet()
export const trustedRequest = (req) => fromTailnet.has(req)
const run = promisify(execFile)
const ip = (node) =>
  node?.TailscaleIPs?.find(
    (a) =>
      isIPv4(a) &&
      /^100\./.test(a) &&
      +a.split('.')[1] >= 64 &&
      +a.split('.')[1] <= 127,
  )
const valid = (node) =>
  node && /^[a-zA-Z0-9_-]+$/.test(node.ID || '') && ip(node) && !node.Expired
export function devices(status) {
  if (status.BackendState !== 'Running' || !valid(status.Self))
    throw Error('Tailscale needs a running node with a Tailscale IPv4 address.')
  return Object.values(status.Peer || {}).filter(
    (p) => valid(p) && p.ID !== status.Self.ID && ip(p) !== ip(status.Self),
  )
}
export function select(status, selected) {
  const peers = devices(status)
  const chosen = selected
    .split(',')
    .map((a) => peers.find((p) => ip(p) === a.trim()))
  if (chosen.some((p) => !p))
    throw Error(
      'Select one or more listed device IPv4 addresses, separated by commas.',
    )
  return {
    self: status.Self.ID,
    peers: Object.fromEntries(chosen.map((p) => [ip(p), p.ID])),
  }
}
export function verified(status, config, interfaces) {
  const peers = devices(status)
  const host = ip(status.Self)
  if (
    status.Self.ID !== config.self ||
    !interfaces.tailscale0?.some((a) => a.address === host)
  )
    throw Error('Node or interface unavailable')
  const allowed = new Set(
    peers.filter((p) => config.peers[ip(p)] === p.ID).map(ip),
  )
  if (!allowed.size) throw Error('No trusted peer available')
  return { host, allowed }
}

// Keep the loopback server independent of tailscaled, including at boot.
export function watchTailnet(
  server,
  port,
  config,
  read = async () => {
    const { stdout } = await run(config.bin, ['status', '--json'], {
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024,
    })
    return verified(JSON.parse(stdout), config, networkInterfaces())
  },
) {
  let active,
    timer,
    stopped = false,
    waiting = false
  const close = () => {
    if (!active) return
    active.listener.close()
    for (const socket of active.sockets) socket.destroy()
    active = null
  }
  async function refresh() {
    try {
      const { host, allowed } = await read()
      if (stopped) return
      if (active?.host !== host) {
        close()
        const listener = createServer(),
          sockets = new Set()
        active = { host, allowed, listener, sockets }
        listener.on('connection', (socket) => {
          if (
            active?.listener !== listener ||
            !active.allowed.has(socket.remoteAddress)
          )
            return socket.destroy()
          sockets.add(socket)
          socket.once('close', () => sockets.delete(socket))
        })
        for (const event of ['request', 'upgrade'])
          listener.on(event, (req, ...args) => {
            if (
              active?.listener !== listener ||
              !active.allowed.has(req.socket.remoteAddress)
            )
              return req.socket.destroy()
            fromTailnet.add(req)
            server.emit(event, req, ...args)
          })
        listener.on('error', (err) => {
          console.error('Tailscale listener:', err.code)
          if (active?.listener === listener) close()
        })
        listener.listen(port, host, () =>
          console.log('LZ12 Tailscale listener ready on port ' + port),
        )
      } else {
        active.allowed = allowed
        for (const socket of active.sockets)
          if (!allowed.has(socket.remoteAddress)) socket.destroy()
      }
      waiting = false
    } catch {
      close()
      if (!waiting)
        console.warn(
          'Tailscale access paused. Check node, trusted devices and tailscale0.',
        )
      waiting = true
    } finally {
      if (!stopped) timer = setTimeout(refresh, 15000).unref()
    }
  }
  refresh()
  return {
    ready: () => !!active?.listener.listening,
    stop() {
      stopped = true
      clearTimeout(timer)
      close()
    },
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const [mode, file, selected, bin] = process.argv.slice(2)
    const status = JSON.parse(readFileSync(file, 'utf8'))
    if (mode === 'state') console.log(status.BackendState)
    else if (mode === 'list') {
      const peers = devices(status)
      if (!peers.length)
        throw Error(
          'No visible peers. Connect your client to this tailnet first.',
        )
      for (const p of peers)
        console.log(
          ip(p),
          String(p.HostName).replace(/[^A-Za-z0-9_.-]/g, '_'),
          p.Online ? 'online' : 'offline',
        )
    } else if (mode === 'save' || mode === 'reuse') {
      const cfg =
        mode === 'reuse' ? JSON.parse(selected) : select(status, selected)
      const { host } = verified(status, cfg, networkInterfaces())
      console.log(JSON.stringify({ ...cfg, bin, host }))
    } else throw Error('Unknown operation')
  } catch (e) {
    console.error(
      e instanceof SyntaxError ? 'Invalid Tailscale status' : e.message,
    )
    process.exitCode = 1
  }
}
