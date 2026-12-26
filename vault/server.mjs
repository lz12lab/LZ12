import { tr } from './locale.mjs'
import { trustedPeer } from './peer.mjs'
import { mask } from './redact.mjs'
import http from 'node:http'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { execute, probe } from './actions.mjs'
import { tasks, validCommand } from './policy.mjs'
process.umask(0o077)
const host = '127.0.0.1',
  peer = host,
  dir = process.env.STATE_DIRECTORY
const port = Number(process.env.VAULT_PORT)
if (!dir || !port || !process.send)
  throw Error('Start the vault from the workspace')
fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
const brokerKey = randomUUID(),
  socketDir = fs.mkdtempSync('/tmp/lz12-socket-'),
  socketPath = socketDir + '/broker'
process.once('disconnect', () => process.exit(0))
process.once('exit', () => {
  try {
    fs.unlinkSync(socketPath)
  } catch {}
  try {
    fs.rmdirSync(socketDir)
  } catch {}
})
const origin = 'http://' + host + ':' + port,
  file = dir + '/vault.json'
let current = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, 'utf8'))
  : { box: null, version: '' }
function check(ok) {
  if (!ok) throw Error('invalid')
}
function allowed(req) {
  return (
    req.headers.host === host + ':' + port &&
    req.socket.remoteAddress === peer &&
    (!req.headers.origin || req.headers.origin === origin)
  )
}
async function parse(req, limit) {
  let raw = ''
  req.setEncoding('utf8')
  for await (const s of req) {
    raw += s
    check(raw.length <= limit)
  }
  return JSON.parse(raw)
}
function response(res, obj) {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(obj))
}
let active,
  pending,
  items = [],
  running = false
let projects = []
const bindings = new Map()
const auditFile = dir + '/audit.jsonl'
function audit(ctx, item, status, target = '', id = '') {
  const record = {
    time: new Date().toISOString(),
    id,
    agent: ctx?.agent,
    project: ctx?.project,
    chat: ctx?.chat,
    scope: ctx?.scope,
    alias: item?.name,
    action: tasks[item?.task],
    target,
    status,
  }
  if (fs.existsSync(auditFile) && fs.statSync(auditFile).size > 2097152)
    fs.renameSync(auditFile, auditFile + '.1')
  fs.appendFileSync(auditFile, JSON.stringify(record) + '\n', { mode: 0o600 })
}
function finish(
  result = tr('请求取消、仓库已锁定或操作失败'),
  status = tr('取消或失败'),
) {
  if (!pending) return
  try {
    audit(pending.ctx, pending.item, status, pending.target, pending.id)
  } catch {
    result = tr('审计写入失败')
  }
  clearTimeout(pending.timer)
  pending.resolve(result)
  pending = null
}
function reset() {
  finish()
  items = []
  bindings.clear()
  if (active) {
    active.send(JSON.stringify({ type: 'locked' }))
    active.close()
    active = null
  }
}
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; base-uri 'none'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; form-action 'none'; connect-src 'self' ws://" +
      host +
      ':' +
      port,
  )
  if (!allowed(req)) return res.writeHead(403).end()
  try {
    if (req.method === 'GET') {
      const name = /^\/(?:\?lang=(?:zh|en))?$/.test(req.url) ? 'index.html' : req.url.slice(1)
      check(/^(index\.html|assets\/[A-Za-z0-9_-]+\.(js|css))$/.test(name))
      res.setHeader(
        'Content-Type',
        name.endsWith('.js')
          ? 'application/javascript'
          : name.endsWith('.css')
            ? 'text/css'
            : 'text/html; charset=utf-8',
      )
      return res.end(fs.readFileSync(import.meta.dirname + '/dist/' + name))
    }
    check(
      req.method === 'POST' &&
        req.headers.origin === origin &&
        req.headers['x-vault'] === '1',
    )
    const data = await parse(req, 4000000)
    if (req.url === '/api/projects') return response(res, { projects })
    if (req.url === '/api/audit') {
      if (
        !active?.registered ||
        !active.auditKey ||
        data.key !== active.auditKey
      )
        return res.writeHead(403).end()
      const rows = [auditFile + '.1', auditFile].flatMap((f) =>
        fs.existsSync(f)
          ? fs
              .readFileSync(f, 'utf8')
              .trim()
              .split('\n')
              .filter(Boolean)
              .map((s) => JSON.parse(s))
          : [],
      )
      return response(res, { rows: rows.slice(-300).reverse() })
    }
    if (req.url === '/api/read') return response(res, current)
    if (req.url === '/api/probe') {
      const job = pending
      check(
        job &&
          job.id === data.id &&
          !running &&
          !job.probing &&
          job.item.task !== 'status',
      )
      job.probing = true
      try {
        const pin = await probe(data.target, data.port)
        check(job === pending)
        job.probed = pin
        return response(res, { pin })
      } finally {
        job.probing = false
      }
    }
    check(req.url === '/api/save')
    if (data.trustId)
      check(pending?.id === data.trustId && pending.probed && !running)
    if (data.version !== current.version) return res.writeHead(409).end()
    const box = data.box
    check(
      box.v === 1 &&
        Object.keys(box).sort().join() === 'data,iv,salt,v' &&
        box.salt.length === 24 &&
        box.iv.length === 16 &&
        box.data.length >= 24 &&
        [box.salt, box.iv, box.data].every(
          (x) => typeof x === 'string' && /^[\w+/]+=*$/.test(x),
        ),
    )
    const next = { box, version: randomUUID() }
    const tmp = file + '.' + randomUUID()
    fs.writeFileSync(tmp, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
    fs.renameSync(tmp, file)
    current = next
    if (!data.trustId) {
      if (active) active.registered = false
      finish()
      items = []
    }
    return response(res, { version: current.version })
  } catch {
    res.writeHead(400).end()
  }
})
const wsServer = new WebSocketServer({ noServer: true, maxPayload: 2000000 })
server.on('upgrade', (req, socket, head) => {
  if (!allowed(req) || req.headers.origin !== origin || req.url !== '/session')
    return socket.destroy()
  wsServer.handleUpgrade(req, socket, head, (ws) => {
    reset()
    active = ws
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      if (active === ws) {
        active = null
        items = []
        bindings.clear()
        finish()
      }
    })
    ws.on('message', async (raw) => {
      if (active !== ws) return
      try {
        const data = JSON.parse(raw)
        if (data.type === 'register') {
          check(
            Array.isArray(data.items) &&
              data.items.every(
                (x) =>
                  /^[a-f0-9]{32}$/.test(x.id) &&
                  ['auto', 'ask'].includes(x.mode) &&
                  typeof x.name === 'string' &&
                  x.name.length <= 70 &&
                  Object.hasOwn(tasks, x.task),
              ),
          )
          bindings.clear()
          items = data.items.map((x) => ({
            ...x,
            projects: Array.isArray(x.projects) ? x.projects : [],
            token: randomUUID(),
          }))
          ws.registered = true
          ws.auditKey = randomUUID()
          finish()
          if (data.ack === true)
            ws.send(
              JSON.stringify({
                type: 'registered',
                auditKey: ws.auditKey,
                count: items.filter((x) => x.projects.length).length,
              }),
            )
          return
        }
        if (!pending || data.id !== pending.id || running) return
        const { id, item } = pending
        const e = data.entry
        if (!e) return finish(tr('用户拒绝使用凭据'), tr('拒绝'))
        check(
          item.id === e.id &&
            item.name === e.name &&
            item.task === e.task &&
            item.mode === e.mode,
        )
        check(item.projects.includes(pending.ctx.project))
        pending.target = mask(
          ['ssh', 'key'].includes(e.kind)
            ? e.target + ':' + e.port
            : new URL(e.target).origin,
          e,
        )
        audit(pending.ctx, item, tr('开始执行'), pending.target, id)
        running = true
        try {
          const result = await execute(e, pending.command)
          if (pending?.id === id) {
            finish(
              result,
              /^(?:Exit code|退出码) (?!0\n)/.test(result)
                ? tr('非零退出')
                : tr('完成'),
            )
            ws.send(JSON.stringify({ type: 'result', ok: true }))
          }
        } catch {
          if (pending?.id === id) {
            finish()
            ws.send(JSON.stringify({ type: 'result', ok: false }))
          }
        } finally {
          running = false
        }
      } catch {
        finish()
      }
    })
  })
})
const last = new Map()
const broker = http.createServer(async (req, res) => {
  try {
    check(req.method === 'POST' && req.url === '/')
    if (
      req.headers['x-vault-broker'] !== brokerKey ||
      (process.platform === 'linux' &&
        !trustedPeer(req.socket, process.ppid, true))
    ) {
      audit(null, null, tr('拒绝未授权进程'))
      return res.writeHead(403).end()
    }
    const b = await parse(req, 65536)
    if (b.op === 'projects') {
      check(
        Array.isArray(b.projects) &&
          b.projects.every((p) => typeof p === 'string' && p.startsWith('/')),
      )
      projects = b.projects
      return response(res, { ok: true })
    }
    const ctx = b.ctx
    check(
      typeof ctx?.project === 'string' &&
        ctx.project.startsWith('/') &&
        ['codex', 'claude', 'agy', 'custom'].includes(ctx.agent) &&
        typeof ctx.chat === 'string',
    )
    const visible = items.filter((x) => x.projects.includes(ctx.project))
    const identity = JSON.stringify([
      ctx.project,
      ctx.chat,
      ctx.agent,
      ctx.scope,
      ctx.scope === 'turn' ? ctx.turn : null,
    ])
    if (b.op === 'bind') {
      const item = visible.find((x) => x.token === b.choice)
      check(
        item && ctx.chat && ['turn', 'session'].includes(ctx.scope) && ctx.turn,
      )
      const token = randomUUID()
      audit(ctx, item, tr('授权'))
      bindings.set(token, { identity, item })
      return response(res, { token })
    }
    const grant = bindings.get(ctx.token)
    const permitted = visible.filter(
      (x) => grant?.identity === identity && grant.item === x,
    )
    if (b.op === 'revoke') {
      if (permitted.length) {
        bindings.delete(ctx.token)
        audit(ctx, grant.item, tr('撤销'))
        if (pending?.ctx.token === ctx.token && !running) {
          active?.send(JSON.stringify({ type: 'cancel' }))
          finish()
        }
      }
      return response(res, { ok: true })
    }
    if (b.op === 'catalog' && items.length)
      return response(
        res,
        visible.length
          ? visible.map((x) => ({
              token: x.token,
              alias: x.name,
              action: tasks[x.task],
              mode: x.mode,
            }))
          : {
              result: tr(
                '此项目没有可用凭据。请在密钥仓库中选择允许的项目并保存。',
              ),
            },
      )
    if (b.op === 'list' && items.length && !permitted.length)
      return response(res, {
        result: tr('当前会话没有授权，请用户通过「＋ → 选择密钥」授权。'),
      })
    if (['catalog', 'list'].includes(b.op) && !items.length) {
      const result = !active
        ? tr(
            '密钥仓库未连接。请打开独立仓库页面并保持解锁，已解锁时请检查连接。',
          )
        : !active.registered
          ? tr('仓库页面已连接，正在同步共享列表，请稍后重试。')
          : tr(
              '密钥仓库已解锁，助手可用 0 条。无需重新解锁。请在仓库中编辑要共享的凭据，将助手权限从「仅自己」改为「每次确认」并保存，然后重试。',
            )
      return response(res, { result })
    }
    if (b.op === 'list')
      return response(
        res,
        permitted.map((x) => ({
          alias: x.name,
          action: tasks[x.task],
          mode: x.mode,
        })),
      )
    const item = permitted.find(
      (x) => x.name === b.alias && tasks[x.task] === b.action,
    )
    if (b.op !== 'use' || !active || !item || pending || running) {
      audit(ctx, item, tr('拒绝 · 无授权或忙碌'))
      return res.writeHead(403).end()
    }
    const command = b.command
    if (!(item.task === 'shell' ? validCommand(command) : command == null)) {
      audit(ctx, item, tr('拒绝 · 参数不符'))
      return res.writeHead(403).end()
    }
    const rateKey = item.id + ':' + item.task
    if (
      Date.now() - (last.get(rateKey) || 0) <=
      (item.task === 'shell' ? 500 : 15000)
    ) {
      audit(ctx, item, tr('拒绝 · 频率限制'))
      return res.writeHead(429).end()
    }
    last.set(rateKey, Date.now())
    const id = randomUUID()
    audit(ctx, item, tr('请求'), '', id)
    const result = await new Promise((resolve) => {
      const cancel = () => {
        if (pending?.id === id) {
          active?.send(JSON.stringify({ type: 'cancel' }))
          finish()
        }
      }
      pending = {
        id,
        ctx,
        item,
        command,
        resolve,
        timer: setTimeout(cancel, 75000),
      }
      res.on('close', cancel)
      active.send(
        JSON.stringify({
          id,
          item: item.id,
          task: item.task,
          command,
          ctx: {
            project: ctx.project,
            chat: ctx.chat,
            agent: ctx.agent,
            scope: ctx.scope,
          },
        }),
      )
    })
    response(res, { result })
  } catch {
    res.writeHead(403).end()
  }
})
server.listen(port, host, () =>
  broker.listen(socketPath, () =>
    process.send({ path: socketPath, key: brokerKey }),
  ),
)
