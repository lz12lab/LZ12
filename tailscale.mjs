// Tailscale access: only devices signed in to the same account as this host.
import { execFileSync } from 'node:child_process'
import { isIPv4 } from 'node:net'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'

export const tailnetIP = (node) =>
  node?.TailscaleIPs?.find(
    (a) =>
      isIPv4(a) &&
      /^100\./.test(a) &&
      +a.split('.')[1] >= 64 &&
      +a.split('.')[1] <= 127,
  )

// Tagged nodes belong to no person, so they never count as the same account.
export function owned(status, whois, address) {
  const self = status?.Self,
    node = whois?.Node
  return !!(
    status?.BackendState === 'Running' &&
    self?.UserID &&
    !self.Tags?.length &&
    node &&
    !node.Tags?.length &&
    node.User === self.UserID &&
    node.Addresses?.includes(address + '/32')
  )
}

// Other devices of this account, for the installer.
export function devices(status) {
  if (status.BackendState !== 'Running' || !status.Self?.UserID) return []
  if (status.Self.Tags?.length) return []
  return Object.values(status.Peer || {}).filter(
    (p) =>
      p.UserID === status.Self.UserID && !p.Tags?.length && !p.Expired && tailnetIP(p),
  )
}

const cache = new Map()
const query = (bin, args) =>
  JSON.parse(
    execFileSync(bin, args, {
      timeout: 2000,
      maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  )
export function sameAccount(address, run = (args) => query('tailscale', args)) {
  const hit = cache.get(address)
  if (hit?.until > Date.now()) return hit.ok
  let ok = false
  try {
    ok = owned(run(['status', '--json']), run(['whois', '--json', address]), address)
  } catch {}
  if (cache.size > 500) cache.clear()
  cache.set(address, { ok, until: Date.now() + 15000 })
  return ok
}

// Used by install.sh: node tailscale.mjs state|ip|tagged|peers <status.json>
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, file] = process.argv.slice(2)
    const status = JSON.parse(readFileSync(file, 'utf8'))
    if (mode === 'state') console.log(status.BackendState)
    else if (mode === 'ip') console.log(tailnetIP(status.Self) || '')
    else if (mode === 'tagged') console.log(status.Self?.Tags?.length ? 'yes' : 'no')
    else if (mode === 'peers')
      for (const p of devices(status))
        console.log(tailnetIP(p), String(p.HostName).replace(/[^A-Za-z0-9_.-]/g, '_'))
    else throw Error('Unknown operation')
  } catch (e) {
    console.error(e instanceof SyntaxError ? 'Invalid Tailscale status' : e.message)
    process.exitCode = 1
  }
}
