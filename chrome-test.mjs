import assert from 'node:assert/strict'
import { agentAction, stopBrowsers, browser } from './chrome-control.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { EventEmitter } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
let pasted = false,
  manualCookie = false
const dir = mkdtempSync(tmpdir() + '/chrome-qa-'),
  app = createServer((req, res) => {
    if (req.url === '/manual' && req.headers.cookie === 'qa=sample') {
      manualCookie = true
      res.setHeader('Set-Cookie', 'qa=manual; Path=/; HttpOnly; Max-Age=3600')
    }
    if (req.url === '/typed') pasted = true
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (req.url === '/login')
      res.setHeader('Set-Cookie', 'qa=sample; Path=/; HttpOnly; Max-Age=3600')
    res.end(
      '<body style="background:#77aacc">' +
        (req.headers.cookie === 'qa=manual'
          ? 'manual-signed'
          : req.headers.cookie === 'qa=sample'
            ? 'signed'
            : 'guest') +
        ` <input autofocus oninput="if(this.value==='测试 input')fetch('/typed')"></body>`,
    )
  })
await new Promise((r) => app.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + app.address().port
const call = (type, suffix = '', p = 'project1') =>
  agentAction(dir, p, { type, url: url + suffix })
const read = async (p) => (await call('snapshot', '', p)).content[0].text
const w = new EventEmitter()
w.readyState = 1
let frames = 0,
  mode = '',
  error
w.send = (data) => {
  if (typeof data !== 'string') frames++
  else {
    const msg = JSON.parse(data)
    if (msg.mode) mode = msg.mode
    if (msg.error) error = msg.error
  }
}
w.close = () => {
  w.readyState = 3
  w.emit('close')
}
const until = async (fn) => {
  for (let i = 0; i < 180; i++) {
    if (error) throw Error(error)
    if (fn()) return
    await wait(100)
  }
  throw Error('Timeout ' + mode)
}
const send = (a) => w.emit('message', JSON.stringify({ mode, ...a }))
try {
  await call('goto', '/login')
  await call('goto')
  assert.match(await read(), /signed/)
  await call('goto', '', 'project2')
  assert.match(await read('project2'), /guest/)
  console.log('PASS profile isolation')
  if (process.env.TEST_DESKTOP === '1') {
    browser(w, dir, 'project1')
    await until(() => mode === 'ai' && frames > 0)
    send({ type: 'mode', mode: 'manual' })
    assert.throws(() => call('snapshot'), /manual/)
    await until(() => mode === 'manual')
    const count = frames
    send({ type: 'resize', width: 760, height: 740 })
    await until(() => frames > count + 4)
    assert.throws(() => call('screenshot'), /manual/)
    send({ type: 'goto', url: url + '/manual' })
    await wait(1500)
    send({ type: 'text', text: '测试 input' })
    await wait(800)
    assert.ok(manualCookie, 'manual cookie')
    assert.ok(pasted, 'manual input')
    send({ type: 'mode', mode: 'ai' })
    await until(() => mode === 'ai')
    await call('goto')
    assert.match(await read(), /manual-signed/)
    console.log('PASS manual login cookie retained and Chinese text input')
    w.close()
    console.log('PASS both switches, frames, deny AI during manual')
  }
  await stopBrowsers()
  await call('goto')
  assert.match(await read(), /signed/)
  console.log('PASS persistent Chrome cookie after relaunch')
} finally {
  w.close()
  await stopBrowsers()
  app.close()
  rmSync(dir, { recursive: true, force: true })
}
