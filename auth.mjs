// 面板登录：密码（scrypt 慢哈希）、可选两步验证、防爆破、会话管理
// Off until a password is set with lz12-passwd in a host terminal
import fs from 'node:fs'
import crypto from 'node:crypto'
import { promisify } from 'node:util'
import qrcode from './qrcode.mjs'

const scrypt = promisify(crypto.scrypt)
const COOKIE = 'lz12_session'
const DAY = 86400000,
  MINUTE = 60000
export const LIMITS = {
  tries: 5, // 单个设备连续错几次后锁定
  lock: 15 * MINUTE, // 首次锁定时长，之后翻倍
  maxLock: DAY,
  globalTries: 20, // 一小时内全部设备累计错几次后暂停新登录
  globalPause: 60 * MINUTE,
  delay: 1000,
}
const COMMON = ['12345678', '123456789', '1234567890', 'password', 'password1', 'passw0rd', 'qwertyui', 'qwerty123', '11111111', '00000000', '88888888', 'abc12345', 'admin123', 'iloveyou', 'lz12lz12', '1qaz2wsx', 'a1234567']
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex')

export function weak(password) {
  if (password.length < 8) return '密码至少 8 位'
  if (password.length > 256) return '密码太长'
  if (COMMON.includes(password.toLowerCase()) || /^(.)\1+$/.test(password))
    return '这个密码太常见，请换一个'
  return ''
}
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  return { salt, hash: (await derive(password, salt)).toString('hex') }
}
const derive = (password, salt) =>
  scrypt(password.normalize('NFKC'), Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function base32(buf) {
  let bits = ''
  for (const b of buf) bits += b.toString(2).padStart(8, '0')
  let out = ''
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
  return out
}
function unbase32(text) {
  let bits = ''
  for (const c of text) bits += ALPHABET.indexOf(c).toString(2).padStart(5, '0')
  return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)))
}
export function totp(secret, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = crypto.createHmac('sha1', unbase32(secret)).update(counter).digest()
  const at = h[h.length - 1] & 15
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, '0')
}
// 返回匹配到的时间步；用过的步不再接受，防止同一验证码重放
function matchStep(secret, code, after = 0) {
  if (!/^\d{6}$/.test(code || '')) return 0
  const now = Math.floor(Date.now() / 30000)
  for (const step of [now, now - 1, now + 1])
    if (step > after && crypto.timingSafeEqual(Buffer.from(totp(secret, step)), Buffer.from(code))) return step
  return 0
}

export function authStore(dir) {
  const file = dir + '/auth.json'
  function load() {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (e) {
      if (e.code === 'ENOENT') return {}
      throw e // 文件损坏时拒绝访问，而不是当作没设密码
    }
  }
  function update(change) {
    const data = load()
    const result = change(data)
    const tmp = file + '.' + process.pid + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 })
    fs.renameSync(tmp, file)
    return result
  }
  return { load, update, file }
}

export function createAuth(dir, limits = LIMITS) {
  let net
  const store = authStore(dir)
  let cache, stamp
  function read() {
    let s
    try {
      s = fs.statSync(store.file)
    } catch (e) {
      if (e.code === 'ENOENT') return {}
      throw e
    }
    const next = s.mtimeMs + ':' + s.ino + ':' + s.size
    if (next !== stamp) {
      cache = store.load()
      stamp = next
    }
    return cache
  }
  const enabled = () => !!read().hash
  function token(req) {
    const m = /(?:^|;\s*)lz12_session=([\w-]{20,})/.exec(req.headers.cookie || '')
    return m ? sha(m[1]) : null
  }
  const valid = (id) => !enabled() || (!!id && read().sessions?.[id]?.expires > Date.now())
  const ipOf = (req) => req.socket.remoteAddress

  function note(data, req, ok, reason) {
    data.log = [{ time: Date.now(), ip: ipOf(req), agent: String(req.headers['user-agent'] || '').slice(0, 160), ok, reason }, ...(data.log || [])].slice(0, 50)
  }
  function blocked(data, ip) {
    const now = Date.now()
    const until = Math.max(data.fails?.[ip]?.until || 0, data.pausedUntil || 0)
    return until > now ? Math.ceil((until - now) / MINUTE) : 0
  }
  function fail(req) {
    return store.update((data) => {
      const now = Date.now(),
        ip = ipOf(req)
      data.fails ??= {}
      for (const [k, v] of Object.entries(data.fails)) if (now - v.last > DAY && v.until < now) delete data.fails[k]
      const f = (data.fails[ip] ??= { count: 0, locks: 0, until: 0 })
      f.last = now
      if (++f.count >= limits.tries) {
        f.count = 0
        f.until = now + Math.min(limits.lock * 2 ** f.locks++, limits.maxLock)
      }
      data.recent = [...(data.recent || []).filter((t) => now - t < 60 * MINUTE), now]
      if (data.recent.length >= limits.globalTries) {
        data.pausedUntil = now + limits.globalPause
        data.recent = []
      }
      note(data, req, false, 'wrong')
      return { left: f.until > now ? 0 : limits.tries - f.count, minutes: blocked(data, ip) }
    })
  }

  // 校验排队执行，避免并发请求绕过次数限制
  let queue = Promise.resolve(),
    waiting = 0
  function attempt(req, check) {
    if (waiting >= 10) return Promise.resolve({ status: 429, body: { error: 'locked', minutes: 1 } })
    waiting++
    const run = queue.then(async () => {
      const minutes = blocked(read(), ipOf(req))
      if (minutes) return { status: 429, body: { error: 'locked', minutes } }
      const result = await check()
      if (result) return result
      const info = fail(req)
      await new Promise((r) => setTimeout(r, limits.delay))
      return info.minutes
        ? { status: 429, body: { error: 'locked', minutes: info.minutes } }
        : { status: 401, body: { error: 'wrong', left: info.left } }
    })
    queue = run.catch(() => {}).finally(() => waiting--)
    return run
  }
  async function passwordOk(password) {
    const data = read()
    if (typeof password !== 'string' || !password || password.length > 256) return false
    const got = await derive(password, data.salt)
    // 校验期间密码被改过则作废
    return read().salt === data.salt && crypto.timingSafeEqual(got, Buffer.from(data.hash, 'hex'))
  }

  function login(req, body) {
    return attempt(req, async () => {
      if (!(await passwordOk(body.password))) return null
      let step = 0
      const data = read()
      if (data.totp) {
        step = matchStep(data.totp.secret, body.code, data.totp.used)
        if (!step) return null
      }
      const value = crypto.randomBytes(32).toString('base64url')
      const life = body.remember ? 30 * DAY : DAY / 2
      store.update((d) => {
        const now = Date.now()
        d.sessions = Object.fromEntries(Object.entries(d.sessions || {}).filter(([, s]) => s.expires > now))
        d.sessions[sha(value)] = { created: now, expires: now + life, ip: ipOf(req) }
        if (d.totp) d.totp.used = step
        delete d.fails?.[ipOf(req)]
        note(d, req, true, data.totp ? '2fa' : 'password')
      })
      return { status: 200, body: {}, cookie: cookie(value, body.remember ? 30 * DAY : 0) }
    })
  }
  const cookie = (value, age) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax` + (age === null ? '; Max-Age=0' : age ? `; Max-Age=${age / 1000}` : '')

  const pending = new Map() // 会话 -> 尚未确认的两步验证密钥
  async function settings(req, action, body, id) {
    if (action === 'info') {
      const data = read()
      const now = Date.now()
      return {
        status: 200,
        body: {
          enabled: !!data.hash,
          totp: !!data.totp,
          devices: Object.values(data.sessions || {}).filter((s) => s.expires > now).length,
          network: net?.status(req) || [],
          log: (data.log || []).slice(0, 10),
        },
      }
    }
    if (!enabled()) return { status: 400, body: { error: 'off' } }
    if (action === 'logout' || action === 'logout-all') {
      store.update((d) => {
        if (action === 'logout') delete d.sessions?.[id]
        else d.sessions = {}
      })
      return { status: 200, body: {}, cookie: cookie('', null) }
    }
    if (action === 'network')
      return attempt(req, async () => {
        if (!(await passwordOk(body.password))) return null
        return net?.set(body.kind, body.on)
          ? { status: 200, body: {} }
          : { status: 400, body: { error: 'network' } }
      })
    // 开关两步验证要重新输密码，避免别人拿着已登录的设备改掉
    if (action === 'totp-start')
      return attempt(req, async () => {
        if (!(await passwordOk(body.password))) return null
        const secret = base32(crypto.randomBytes(20))
        pending.set(id, { secret, expires: Date.now() + 10 * MINUTE })
        const uri = `otpauth://totp/LZ12?secret=${secret}&issuer=LZ12`
        const qr = qrcode(0, 'M')
        qr.addData(uri)
        qr.make()
        return { status: 200, body: { secret, uri, qr: qr.createSvgTag({ cellSize: 4, margin: 8 }) } }
      })
    if (action === 'totp-confirm') {
      const p = pending.get(id)
      const step = p && p.expires > Date.now() ? matchStep(p.secret, body.code) : 0
      if (!step) return { status: 400, body: { error: p ? 'code' : 'expired' } }
      pending.delete(id)
      store.update((d) => {
        d.totp = { secret: p.secret, used: step }
        // 其他设备需要重新登录
        d.sessions = { [id]: d.sessions[id] }
      })
      return { status: 200, body: {} }
    }
    if (action === 'totp-off')
      return attempt(req, async () => {
        const data = read()
        if (!data.totp || !(await passwordOk(body.password))) return null
        const step = matchStep(data.totp.secret, body.code, data.totp.used)
        if (!step) return null
        store.update((d) => delete d.totp)
        return { status: 200, body: {} }
      })
    return { status: 404, body: { error: 'unknown' } }
  }

  // 处理 /auth/*；origin 校验防止别的网页代为提交
  async function handle(req, res, url, origin) {
    const send = (r) => {
      if (r.cookie) res.setHeader('Set-Cookie', r.cookie)
      res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.body))
    }
    const action = url.pathname.slice('/auth/'.length),
      id = token(req)
    if (req.method === 'GET' && action === 'state')
      return send({ status: 200, body: { enabled: enabled(), totp: !!read().totp, authed: valid(id) } })
    if (req.method !== 'POST' || req.headers['x-lz12'] !== '1' || (req.headers.origin && req.headers.origin !== origin))
      return send({ status: 403, body: { error: 'forbidden' } })
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 4000) return send({ status: 413, body: { error: 'large' } })
    }
    let body
    try {
      body = JSON.parse(raw || '{}') || {}
    } catch {
      return send({ status: 400, body: { error: 'format' } })
    }
    if (action === 'login') return send(enabled() ? await login(req, body) : { status: 200, body: {} })
    if (action !== 'info' && !enabled()) return send({ status: 400, body: { error: 'off' } })
    if (!valid(id)) return send({ status: 401, body: { error: 'signin' } })
    return send(await settings(req, action, body, id))
  }

  return { enabled, token, valid, handle, attach: (n) => (net = n) }
}
