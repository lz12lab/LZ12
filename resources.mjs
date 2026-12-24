import os from 'node:os'
import { readFile, statfs } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'

const percent = (used, total) =>
  total > 0
    ? Math.max(0, Math.min(100, Math.round((used * 100) / total)))
    : null

async function ticks() {
  if (process.platform === 'linux') {
    const times = (await readFile('/proc/stat', 'utf8'))
      .split('\n', 1)[0]
      .trim()
      .split(/\s+/)
      .slice(1, 9)
      .map(Number)
    return {
      idle: times[3] + times[4],
      total: times.reduce((a, b) => a + b, 0),
    }
  }
  let idle = 0,
    total = 0
  for (const { times } of os.cpus()) {
    idle += times.idle
    total += Object.values(times).reduce((a, b) => a + b, 0)
  }
  return { idle, total }
}
let last
async function cpu() {
  let now = await ticks()
  if (!last || performance.now() - last.at > 12000) {
    last = now
    await wait(400)
    now = await ticks()
  }
  const delta = now.total - last.total
  const value = percent(delta - (now.idle - last.idle), delta)
  last = { ...now, at: performance.now() }
  return { percent: value }
}
async function memory() {
  const total = os.totalmem()
  let free = os.freemem()
  if (process.platform === 'linux') {
    const match = (await readFile('/proc/meminfo', 'utf8')).match(
      /^MemAvailable:\s+(\d+)/m,
    )
    if (match) free = Number(match[1]) * 1024
  }
  return { percent: percent(total - free, total), free, total }
}
async function disk() {
  const { blocks, bsize, bfree, bavail } = await statfs(os.homedir())
  const used = blocks - bfree
  return {
    percent: percent(used, used + bavail),
    free: bavail * bsize,
    total: blocks * bsize,
  }
}
let pending,
  expires = 0
export function resources() {
  if (!pending || performance.now() >= expires) {
    expires = Infinity
    pending = Promise.all(
      [cpu(), memory(), disk()].map((p) => p.catch(() => null)),
    )
      .then(([cpu, memory, disk]) => ({ cpu, memory, disk }))
      .finally(() => {
        expires = performance.now() + 1800
      })
  }
  return pending
}
