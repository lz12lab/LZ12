import { translateUI } from './i18n.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright'
import { setTimeout as wait } from 'node:timers/promises'

const root = import.meta.dirname
const pool = new Map()
function desktop(profile, onExit) {
  const child = spawn(
    'xvfb-run',
    [
      '-a',
      '-s',
      '-noreset -screen 0 2560x1920x24 -nolisten tcp',
      '/usr/bin/python3',
      '-I',
      root + '/chrome-desktop.py',
      profile,
      root + '/chrome-wm.xml',
    ],
    { stdio: ['pipe', 'pipe', 'ignore'], detached: true },
  )
  let pending,
    dead = false
  const closed = new Promise((resolve) => {
    function ended() {
      if (dead) return
      dead = true
      if (pending) {
        clearTimeout(pending.timer)
        pending.reject(Error('Chrome closed. Reopen the browser.'))
        pending = null
      }
      onExit()
      resolve()
    }
    child.once('error', ended)
    child.once('close', ended)
  })
  child.stdin.on('error', () => {})
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (!line.startsWith('{')) return
    const job = pending
    if (!job) return
    pending = null
    clearTimeout(job.timer)
    try {
      const response = JSON.parse(line)
      if (response.error)
        throw Error('Desktop operation failed: ' + response.error)
      job.resolve(response.result)
    } catch (e) {
      job.reject(e)
    }
  })
  return {
    request(data) {
      if (dead || pending) throw Error('Chrome unavailable')
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(Error('Desktop timed out'))
          child.stdin.end()
        }, 12000)
        pending = { resolve, reject, timer }
        child.stdin.write(JSON.stringify(data) + '\n')
      })
    },
    async close() {
      child.stdin.end()
      await Promise.race([closed, wait(10000, undefined, { ref: false })])
      if (!dead) throw Error('Wait for Chrome to close and try again.')
    },
  }
}
function session(dir, p) {
  if (pool.has(p)) return pool.get(p)
  const profile = path.join(
    dir,
    'chrome',
    createHash('sha256').update(p).digest('hex'),
  )
  fs.mkdirSync(profile, { recursive: true, mode: 0o700 })
  const marker = path.join(profile, '.manual')
  const s = {
    profile,
    marker,
    mode: fs.existsSync(marker) ? 'manual' : 'ai',
    chain: Promise.resolve(),
    clients: new Set(),
    touched: Date.now(),
    epoch: 0,
  }
  pool.set(p, s)
  return s
}
function queue(s, fn) {
  const r = s.chain.then(fn)
  s.chain = r.catch(() => {})
  return r
}
function broadcast(s, obj) {
  for (const c of s.clients) if (c.readyState === 1) c.send(JSON.stringify(obj))
}
async function release(s) {
  const current = s.context || s.desktop
  if (current) await current.close()
  s.context = s.desktop = s.page = null
}
async function start(s) {
  if (s.context || s.desktop) return
  const closed = (current) => {
    if (s.context !== current && s.desktop !== current) return
    s.context = s.desktop = s.page = null
    if (!s.switching) for (const w of s.clients) w.close(1000, 'Chrome closed')
  }
  if (s.mode === 'manual') {
    const d = desktop(s.profile, () => closed(d))
    s.desktop = d
    await d.request({
      type: 'resize',
      ...(s.size || { width: 1100, height: 800 }),
    })
    return
  }
  const ctx = await chromium.launchPersistentContext(s.profile, {
    channel: 'chrome',
    headless:
      process.env.LZ12_HEADLESS === '1' ||
      (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY),
    chromiumSandbox: process.platform === 'linux',
    args: ['--disable-dev-shm-usage', '--restore-last-session'],
    ignoreDefaultArgs: ['--password-store=basic', '--use-mock-keychain'],
    viewport: s.size || { width: 1280, height: 800 },
  })
  s.context = ctx
  ctx.setDefaultTimeout(7500)
  ctx.on('close', () => closed(ctx))
  const track = (page) => {
    s.page = page
    if (s.size) page.setViewportSize(s.size).catch(() => {})
    page.on('close', () => {
      if (s.context !== ctx) return
      if (s.page === page) s.page = ctx.pages().at(-1)
      if (!s.page) ctx.close().catch(() => {})
    })
  }
  ctx.on('page', track)
  for (const page of ctx.pages()) track(page)
  if (!s.page) await ctx.newPage()
  const restore = ctx
    .pages()
    .filter((p) => !['about:blank', 'chrome://newtab/'].includes(p.url()))
    .at(-1)
  if (restore) {
    s.page = restore
    await restore.bringToFront()
  }
}
async function change(s, mode) {
  if (s.switching || !['ai', 'manual'].includes(mode) || mode === s.mode) return
  s.switching = true
  s.epoch++
  broadcast(s, { switching: true })
  try {
    await queue(s, async () => {
      if (mode === 'manual')
        fs.writeFileSync(s.marker, 'manual', { mode: 0o600 })
      await release(s)
      s.mode = mode
      try {
        await start(s)
        if (mode === 'ai') fs.rmSync(s.marker, { force: true })
      } catch (e) {
        s.mode = 'manual'
        await release(s).catch(() => {})
        fs.writeFileSync(s.marker, 'manual', { mode: 0o600 })
        throw e
      }
    })
  } finally {
    s.switching = false
    broadcast(s, { mode: s.mode, switching: false })
  }
}
function guard(s, epoch) {
  if (s.mode !== 'ai' || s.switching || s.epoch !== epoch)
    throw Error(
      'AI browser access paused during manual control or switching. Wait for the user to enable AI control.',
    )
}
export function agentAction(dir, p, a) {
  const s = session(dir, p),
    epoch = s.epoch
  guard(s, epoch)
  return queue(s, async () => {
    guard(s, epoch)
    await start(s)
    guard(s, epoch)
    const result = await act(s, a)
    guard(s, epoch)
    return result
  })
}
setInterval(() => {
  for (const [p, s] of pool) {
    if (!s.clients.size && !s.switching && Date.now() - s.touched > 1800000)
      queue(s, async () => {
        if (!s.clients.size && !s.switching && Date.now() - s.touched > 1800000)
          await release(s)
      }).catch(() => {})
  }
}, 60000).unref()
export async function stopBrowsers() {
  await Promise.allSettled(
    [...pool.values()].map((s) => queue(s, () => release(s))),
  )
}
export function browser(w, dir, p) {
  const s = session(dir, p)
  let lock = false,
    timer,
    count = 0,
    lastFrame = 0
  const send = (x) => {
    if (w.readyState === 1) w.send(x)
  }
  const report = (e) => send(JSON.stringify({ error: e.message.slice(0, 130) }))
  async function frame() {
    if (lock || s.switching || w.readyState !== 1 || w.bufferedAmount > 500000)
      return
    lock = true
    const epoch = s.epoch
    try {
      if (s.desktop) {
        const jpg = await queue(
          s,
          () => epoch === s.epoch && s.desktop?.request({ type: 'frame' }),
        )
        if (jpg && epoch === s.epoch) send(Buffer.from(jpg, 'base64'))
      } else if (s.page) {
        send(
          JSON.stringify({
            url: s.page.url(),
            tabs: s.context.pages().map((p) => p.url()),
            index: s.context.pages().indexOf(s.page),
          }),
        )
        const img = await s.page.screenshot({
          type: 'jpeg',
          quality: 78,
          timeout: 4000,
        })
        if (epoch === s.epoch) send(img)
      }
    } catch {
    } finally {
      lock = false
    }
  }
  s.clients.add(w)
  w.on('close', () => {
    clearInterval(timer)
    s.clients.delete(w)
    s.touched = Date.now()
  })
  w.on('message', async (data) => {
    if (data.length > 500000 || count > 60) return
    count++
    try {
      const a = JSON.parse(data)
      if (a.type === 'upload') return
      if (a.type === 'mode') {
        await change(s, a.mode)
        return
      }
      if (s.switching || (a.mode && a.mode !== s.mode)) return
      if (s.mode === 'manual' && a.mode !== 'manual')
        return report(Error('Refresh LZ12 to use manual control.'))
      const epoch = s.epoch
      await queue(s, async () => {
        if (epoch !== s.epoch || s.switching) return
        s.touched = Date.now()
        if (s.desktop) {
          if (a.type === 'resize') {
            if (!Number.isFinite(a.width) || !Number.isFinite(a.height)) return
            a.width = Math.min(2560, Math.max(1, Math.round(a.width)))
            a.height = Math.min(1920, Math.max(1, Math.round(a.height)))
            s.size = { width: a.width, height: a.height }
          }
          if (
            [
              'resize',
              'key',
              'text',
              'wheel',
              'click',
              'move',
              'up',
              'down',
              'goto',
            ].includes(a.type)
          )
            await s.desktop.request(a)
        } else if (s.page) await act(s, a)
      })
      if (a.type !== 'move') setTimeout(frame, 70)
    } catch (e) {
      report(e)
    } finally {
      count--
    }
  })
  queue(s, () => start(s))
    .then(() => {
      if (w.readyState !== 1) return
      send(JSON.stringify({ mode: s.mode, switching: s.switching || false }))
      timer = setInterval(() => {
        if (s.mode === 'manual' || Date.now() - lastFrame > 700) {
          lastFrame = Date.now()
          frame()
        }
      }, 220)
      frame()
    })
    .catch((e) => {
      report(e)
      w.close()
    })
}
async function act(s, a) {
  s.touched = Date.now()
  const page = s.page,
    opt = { waitUntil: 'domcontentloaded', timeout: 18000 }
  switch (a.type) {
    case 'resize': {
      if (a.width > 0 && a.height > 0) {
        const scale = Math.min(1, 2560 / a.width, 1920 / a.height)
        s.size = {
          width: Math.max(1, Math.round(a.width * scale)),
          height: Math.max(1, Math.round(a.height * scale)),
        }
        await page.setViewportSize(s.size)
      }
      break
    }
    case 'newTab':
      s.page = await s.context.newPage()
      break
    case 'switchTab':
    case 'closeTab': {
      const p = s.context.pages()[a.index]
      if (p && a.type === 'closeTab' && s.context.pages().length > 1)
        await p.close()
      else if (p) s.page = p
      await s.page.bringToFront()
      if (s.size) await s.page.setViewportSize(s.size)
      break
    }
    case 'goto': {
      const u = new URL(
        /^https?:\/\//i.test(a.url) ? a.url : 'https://' + a.url,
      )
      await page.goto(u.href, opt)
      break
    }
    case 'back':
      await page.goBack(opt)
      break
    case 'forward':
      await page.goForward(opt)
      break
    case 'reload':
      await page.reload(opt)
      break
    case 'click':
      if (a.selector) await page.locator(a.selector).first().click()
      else await page.mouse.click(a.x, a.y)
      break
    case 'fill':
      await page.locator(a.selector).first().fill(a.text)
      break
    case 'location':
      return { content: [{ type: 'text', text: page.url() }] }
    case 'upload':
      // 确认期间页面可能跳转，只传到用户看到的那个来源
      if (new URL(page.url()).origin !== new URL(a.url).origin)
        throw Error(translateUI('页面已跳转，请重新发起上传'))
      await page.locator(a.selector).first().setInputFiles(a.file)
      break
    case 'snapshot': {
      const t = await page.locator('body').innerText(),
        i = Math.max(0, Number(a.offset) || 0)
      return {
        content: [
          {
            type: 'text',
            text:
              (await page.title()) +
              ' ' +
              page.url() +
              '\n' +
              t.slice(i, i + 7000) +
              (t.length > i + 7000 ? '\nNext offset ' + (i + 7000) : ''),
          },
        ],
      }
    }
    case 'screenshot':
      return {
        content: [
          {
            type: 'image',
            mimeType: 'image/jpeg',
            data: (
              await page.screenshot({ type: 'jpeg', quality: 82 })
            ).toString('base64'),
          },
        ],
      }
    case 'wheel':
      await page.mouse.move(a.x, a.y)
      await page.mouse.wheel(a.dx, a.dy)
      break
    case 'key':
      await page.keyboard.press(a.key)
      break
    case 'text':
      await page.keyboard.insertText(a.text)
      break
  }
  return { content: [{ type: 'text', text: s.page.url() }] }
}
