import { translateUI } from './i18n.mjs'
// 各助手的剩余额度。只做账户查询，不消耗模型 Token。
import { spawn, execFile } from 'node:child_process'
import { createInterface } from 'node:readline'
import { antigravityUsage } from './antigravity.mjs'
import { resolveCustom } from './custom.mjs'

const home = process.env.HOME
const left = (used) => Math.max(0, Math.round((100 - used) * 10) / 10)

export function parseClaude(text) {
  const rows = []
  for (const line of String(text).split('\n')) {
    const m = line.match(/^Current (session|week)(?: \((.+?)\))?: ([\d.]+)% used(?:.*?resets (.+))?/)
    if (!m) continue
    const only = m[2] && m[2] !== 'all models' ? m[2].replace(/ only$/, '') : ''
    rows.push({
      short:
        m[1] === 'session'
          ? '5h'
          : only
            ? only + ' ' + translateUI('周')
            : translateUI('周'),
      name:
        m[1] === 'session'
          ? translateUI('5 小时额度')
          : translateUI('本周额度') + (only ? ' (' + only + ')' : ''),
      only: only.toLowerCase(),
      percent: left(+m[3]),
      resetText: m[4]?.trim(),
    })
  }
  return rows
}

export function parseCodex(result) {
  const limits = result?.rateLimits
  const rows = []
  for (const w of [limits?.primary, limits?.secondary]) {
    if (!w || !Number.isFinite(w.usedPercent)) continue
    const mins = w.windowDurationMins
    const [short, name] =
      !mins ? [translateUI('额度'), translateUI('额度')]
      : mins < 1440 ? [Math.round(mins / 60) + 'h', Math.round(mins / 60) + translateUI(' 小时额度')]
      : mins <= 10080 ? [translateUI('周'), translateUI('本周额度')]
      : [translateUI('月'), translateUI('本月额度')]
    rows.push({ short, name, percent: left(w.usedPercent), reset: w.resetsAt && w.resetsAt * 1000 })
  }
  return rows
}

const claude = () =>
  new Promise((resolve, reject) => {
    const proc = execFile(
      'claude',
      ['-p', '/usage', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', ''],
      { cwd: home, timeout: 30000, maxBuffer: 1000000 },
      (e, out) => {
        if (e) return reject(e)
        try {
          resolve(parseClaude(JSON.parse(out).result))
        } catch (err) {
          reject(err)
        }
      },
    )
    proc.stdin.end()
  })

const codex = () =>
  new Promise((resolve, reject) => {
    const proc = spawn('codex', ['app-server', '--listen', 'stdio://'], { cwd: home })
    const finish = (e, rows) => {
      clearTimeout(timer)
      proc.kill()
      e ? reject(e) : resolve(rows)
    }
    const timer = setTimeout(() => finish(Error('timeout')), 20000)
    const send = (v) => proc.stdin.write(JSON.stringify(v) + '\n')
    proc.on('error', finish)
    proc.stdin.on('error', () => {})
    proc.once('close', () => finish(Error('closed')))
    createInterface({ input: proc.stdout }).on('line', (line) => {
      try {
        const x = JSON.parse(line)
        if (x.id === 1) {
          send({ method: 'initialized' })
          send({ id: 2, method: 'account/rateLimits/read' })
        }
        if (x.id === 2)
          x.error ? finish(Error(x.error.message)) : finish(null, parseCodex(x.result))
      } catch {}
    })
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'lz12', version: '1.0' } } })
  })

// 自定义模型里只有 DeepSeek 官方接口提供余额查询；密钥只发给它自己的主机。
async function deepseek(provider) {
  const res = await fetch('https://api.deepseek.com/user/balance', {
    headers: { Authorization: 'Bearer ' + provider.apiKey },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  return ((await res.json()).balance_infos || []).map((b) => ({
    short: translateUI('余额'),
    name: translateUI('账户余额'),
    value: (b.currency === 'CNY' ? '¥' : b.currency === 'USD' ? '$' : b.currency + ' ') + b.total_balance,
  }))
}

const cache = new Map()
export async function quota({ agent, model, fresh }, exec) {
  let key = agent,
    query
  if (agent === 'claude') query = claude
  else if (agent === 'codex') query = codex
  else if (agent === 'agy')
    query = async () => {
      const r = await antigravityUsage(exec)
      if (r.error) throw Object.assign(Error(r.error), { reason: r.error })
      return r.rows.map((x) => ({
        ...x,
        short: x.window === 'weekly' ? translateUI('周') : x.name,
        name: x.window === 'weekly' ? translateUI('本周额度') : x.name,
      }))
    }
  else if (agent === 'custom') {
    let provider
    try {
      provider = resolveCustom(model).provider
    } catch {
      return { error: 'unsupported' }
    }
    if (new URL(provider.baseURL).hostname !== 'api.deepseek.com')
      return { error: 'unsupported' }
    key = 'custom:' + provider.id
    query = () => deepseek(provider)
  } else return { error: 'unsupported' }
  // 额度名称随界面语言变化，缓存要按语言分开。
  key += '|' + translateUI('额度')
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < (fresh ? 5000 : 45000)) return hit.value
  // 同一账户的并发请求共用一次查询。
  const entry = { at: Date.now() }
  entry.value = query()
    .then((rows) => (rows.length ? { rows, at: Date.now() } : { error: 'unavailable' }))
    .catch((e) => ({ error: e.code === 'ENOENT' ? 'missing' : e.reason || 'unavailable' }))
  cache.set(key, entry)
  return entry.value
}
