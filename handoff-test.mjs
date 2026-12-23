import en from './src/en.json' with { type: 'json' }
const english = process.argv.includes('--en')
const label = (s) => (english ? (en[s] ?? s) : s)
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const home = fs.realpathSync(fs.mkdtempSync('/tmp/lz-test-'))
fs.mkdirSync(home + '/.codex')
fs.writeFileSync(
  home + '/.codex/models_cache.json',
  JSON.stringify({
    models: [
      {
        visibility: 'list',
        slug: 'test',
        display_name: 'test',
        supported_reasoning_levels: [{ effort: 'medium' }],
      },
    ],
  }),
)
function mock() {
  const send = (x) => console.log(JSON.stringify(x)),
    log = (x) =>
      require('fs').appendFileSync(
        process.env.HOME + '/log',
        JSON.stringify(x) + '\n',
      )
  if (process.argv[1].endsWith('/agy')) {
    if (process.argv[2] === 'usage')
      return send({
        command: {
          data: {
            groups: [
              {
                name: 'Demo',
                buckets: [
                  {
                    name: 'Week',
                    window: 'weekly',
                    remaining_fraction: 0.71,
                    reset_time: '2030-01-01T00:00:00Z',
                  },
                ],
              },
            ],
          },
        },
      })
    if (process.argv[2] === 'login') return
    if (process.argv[2] === 'models') return console.log('gemini-demo')
    const sessionId = 'agy-session'
    require('readline')
      .createInterface({ input: process.stdin })
      .on('line', (line) => {
        const { id, method, params } = JSON.parse(line)
        const reply = (result) => send({ jsonrpc: '2.0', id, result })
        if (method === 'initialize') return reply({ protocolVersion: 1 })
        if (method === 'session/new' || method === 'session/resume') {
          log([method, params.sessionId, params.mcpServers.map((s) => s.name)])
          return reply({
            sessionId,
            modes: { currentModeId: 'default' },
            configOptions: [
              {
                id: 'model',
                currentValue: 'gemini-demo',
                options: [{ name: 'Gemini Demo', value: 'gemini-demo' }],
              },
            ],
          })
        }
        if (method === 'session/prompt') {
          log(['agy-prompt', params.prompt[0].text.includes('allowed-context')])
          for (const text of ['AGY_', 'DONE'])
            send({
              jsonrpc: '2.0',
              method: 'session/update',
              params: {
                sessionId,
                update: {
                  sessionUpdate: 'agent_message_chunk',
                  content: { type: 'text', text },
                },
              },
            })
          return reply({ stopReason: 'end_turn' })
        }
        reply({})
      })
    return
  }
  function testBridge(claude, write = false) {
    const args = claude
      ? JSON.parse(process.argv[process.argv.indexOf('--mcp-config') + 1])
          .mcpServers.lz12.args
      : JSON.parse(
          process.argv
            .find((x) => x.startsWith('mcp_servers.lz12.args='))
            .split('=')[1],
        )
    const output = require('child_process').execFileSync(
      process.execPath,
      args,
      {
        input:
          [
            { id: 1, method: 'tools/list' },
            {
              id: 2,
              method: 'tools/call',
              params: {
                name: write ? 'drive__create' : 'drive__search',
                arguments: write ? { name: 'demo' } : { query: 'demo' },
              },
            },
          ]
            .map((v) => JSON.stringify(v))
            .join('\n') + '\n',
        encoding: 'utf8',
        timeout: 5000,
      },
    )
    if (
      !output.includes('drive__search') ||
      !output.includes('mock-result') ||
      output.includes('mock-credential')
    )
      throw Error('Bridge failed')
  }
  if (process.argv[2] === 'login') process.exit()
  if (process.argv[2] === 'auth') {
    send({ loggedIn: true })
    process.exit()
  }
  require('readline')
    .createInterface({ input: process.stdin })
    .on('line', (line) => {
      const x = JSON.parse(line),
        { id, method, params } = x
      if (x.type === 'user') {
        testBridge(true)
        log(x.message.content)
        send({ type: 'system', subtype: 'init', session_id: 'claude-session' })
        send({ type: 'result', result: 'CLAUDE_DONE', is_error: false })
        return
      }
      if (id == null) return
      log([method, params?.threadId, params?.input])
      send({
        id,
        result: { data: [{ skills: [] }], thread: { id: 'codex-session' } },
      })
      if (method === 'turn/start') {
        testBridge(false, params.input?.[0]?.text?.endsWith('temporary'))
        send({ method: 'turn/started', params: { turn: { id: 'turn' } } })
        send({
          method: 'item/completed',
          params: {
            item: {
              id: 'diff',
              type: 'fileChange',
              status: 'completed',
              changes: [
                {
                  path: 'demo.js',
                  diff: 'PATCH_BEGIN' + 'x'.repeat(2600) + 'PATCH_END',
                },
              ],
            },
          },
        })
        send({
          method: 'turn/plan/updated',
          params: {
            turnId: 'turn',
            plan: [{ step: 'verify', status: 'pending' }],
          },
        })
        send({
          method: 'item/completed',
          params: {
            item: { id: 'reply', type: 'agentMessage', text: 'CODEX_DONE' },
          },
        })
        send({
          method: 'turn/completed',
          params: { turn: { status: 'completed' } },
        })
      }
    })
}
for (const tool of ['codex', 'claude', 'agy'])
  fs.writeFileSync(
    home + '/' + tool,
    '#!/usr/bin/env node\n(' + mock.toString() + ')()',
    { mode: 0o700 },
  )
fs.writeFileSync(
  home + '/mock.mjs',
  `global.fetch=async (url,opts)=>{if(!url.startsWith('https://www.googleapis.com/drive/v3/files')||opts.headers.authorization!=='Bearer mock-credential')throw Error('unexpected request');return Response.json({files:['mock-result']})}`,
)
const server = spawn(
  process.execPath,
  ['--import', home + '/mock.mjs', 'server.mjs'],
  {
    env: { HOME: home, PATH: home + ':' + process.env.PATH, PORT: '19286' },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
let b, p
try {
  await once(server.stdout, 'data')
  b = await chromium.launch(
    fs.existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
  )
  p = await b.newPage()
  p.setDefaultTimeout(15000)
  await p.goto('http://127.0.0.1:19286/')
  const uiLabel = p
    .getByRole('button', { name: 'Settings', exact: true })
    .first()
  await uiLabel.click()
  assert.equal(await p.locator('html').getAttribute('lang'), 'en')
  await p.getByText('English', { exact: true }).waitFor()
  if (!english) {
    p.once('dialog', (d) => d.accept())
    await p.getByRole('button', { name: '简体中文' }).click()
    await p.locator('html[lang=zh-CN]').waitFor()
  } else await p.keyboard.press('Escape')
  console.log('PASS language', english ? 'en' : 'zh')

  const btn = (name) =>
      p.getByRole('button', { name: label(name), exact: true }).first(),
    txt = (t) => p.getByText(t, { exact: true }).first()
  await txt('test').waitFor()
  const input = p.locator('.composer textarea').first()
  await btn('连接器').click()
  await p.locator('.provider').filter({ hasText: 'Google Drive' }).click()
  await p.locator('.hub select').first().selectOption('token')
  await p.locator('input[name=token]').fill('mock-credential')
  await p.locator('select[name=access]').selectOption('write')
  await btn('测试并连接').click()
  await txt('@drive').waitFor()
  await p.keyboard.press('Escape')
  await input.fill('@dr')
  await p
    .locator('.suggestions button')
    .filter({ hasText: english ? 'Connector ·' : '连接器' })
    .first()
    .click()
  assert.equal(await input.inputValue(), '@drive ')
  console.log('PASS connector setup and mention')
  await input.fill('initial' + 'a'.repeat(25000) + 'first_end')
  await btn('发送').click()
  await txt('CODEX_DONE').waitFor()
  const url = p.url()
  async function change(from, to, prev) {
    await input.fill('continue')
    await p
      .locator('.composebar')
      .getByText(from, { exact: true })
      .first()
      .click()
    await txt(to).click()
    const box = p.getByLabel(label('交接内容'), { exact: true })
    assert((await box.inputValue()).includes(prev))
    if (from === 'Codex') assert((await box.inputValue()).includes('verify'))
    await btn('精简交接').click()
    assert(!(await box.inputValue()).includes('PATCH_BEGIN'))
    await btn('完全交接').click()
    const full = await box.inputValue()
    for (const str of [
      'initial',
      'first_end',
      'PATCH_BEGIN',
      'PATCH_END',
      'demo.js',
      'verify',
      'CODEX_DONE',
    ])
      assert(full.includes(str), str)
    if (from === 'Codex') {
      await box.fill('0123456789 '.repeat(18183))
      assert(await btn('准备交接').isDisabled())
      await btn('默认交接').click()
      await box.fill('allowed-context')
    } else assert(full.includes('CLAUDE_DONE'))
    await btn('准备交接').click()
    assert.equal(p.url(), url)
    assert.equal(await input.inputValue(), 'continue')
    await btn('发送').click()
  }
  await change('Codex', 'Claude Code', 'CODEX_DONE')
  await txt('CLAUDE_DONE').waitFor()
  await change('Claude Code', 'Codex', 'CLAUDE_DONE')
  await p.getByText('CODEX_DONE', { exact: true }).nth(1).waitFor()
  const log = fs.readFileSync(home + '/log', 'utf8')
  assert(
    log
      .split('\n')
      .some(
        (line) =>
          line.includes('turn/start') &&
          line.includes('CLAUDE_DONE') &&
          line.includes('first_end') &&
          line.includes('PATCH_END'),
      ),
  )
  assert(log.includes('"thread/resume","codex-session"'))
  const sent = log.split('\n').find((v) => v.startsWith('[{'))
  assert(sent.includes('allowed-context') && !sent.includes('initial'))
  assert.equal(p.url(), url)
  assert.equal(
    fs.readdirSync(home + '/Documents/LZ12/LZ12/.sessions').length,
    1,
  )
  console.log('PASS handoff, preview, resume, single project session')
  await change('Codex', 'Antigravity', 'CODEX_DONE')
  await txt('AGY_DONE').waitFor()
  const calls = []
  p.on('request', (r) => calls.push(new URL(r.url()).pathname))
  for (const submit of [
    () => input.press('Enter'),
    () => btn('发送').click(),
  ]) {
    await input.fill('/usage')
    await submit()
    await p.locator('progress[value="71"]').waitFor()
    await p.keyboard.press('Escape')
  }
  assert.equal(calls.filter((x) => x === '/api/agyUsage').length, 2)
  assert(!calls.includes('/api/send'))
  console.log('PASS /usage without sending a chat message')
  await input.fill('continue agy')
  await btn('发送').click()
  await p.getByText('AGY_DONE', { exact: true }).nth(1).waitFor()
  const agyLog = fs.readFileSync(home + '/log', 'utf8')
  assert(agyLog.includes('"session/resume","agy-session"'))
  assert(agyLog.includes('"agy-prompt",true'))
  assert(agyLog.includes('_browser"'))
  await change('Antigravity', 'Claude Code', 'AGY_DONE')
  await p.getByText('CLAUDE_DONE', { exact: true }).nth(1).waitFor()
  await change('Claude Code', 'Codex', 'CLAUDE_DONE')
  await p.getByText('CODEX_DONE', { exact: true }).nth(2).waitFor()
  console.log('PASS Antigravity streaming, resume and three-way handoff')

  const base = home + '/Documents/LZ12/LZ12/',
    sessions = base + '.sessions/',
    md = base + 'Chats/'
  const session = fs.readdirSync(sessions)[0]
  const openOptions = async () => {
    await p.locator('.row').first().hover()
    await p.locator('.row').getByTitle(label('对话选项')).first().click()
  }
  await openOptions()
  p.once('dialog', (d) => d.dismiss())
  await btn('删除对话').click()
  assert(fs.existsSync(sessions + session))
  await btn('归档').click()
  await btn('更多').click()
  await btn('已归档').click()
  await p.locator('.chatResult').getByTitle(label('删除对话')).waitFor()
  await p.keyboard.press('Escape')
  await input.fill('temporary')
  await btn('发送').click()
  await btn('允许本次').click()
  await txt('CODEX_DONE').waitFor()
  const other = fs.readdirSync(sessions).find((f) => f !== session)
  assert(other)
  const doc = md + other.replace('.json', '.md')
  fs.appendFileSync(doc, 'edited by user')
  await openOptions()
  p.once('dialog', (d) => d.accept())
  await btn('删除对话').click()
  await p.locator('.row').first().waitFor({ state: 'detached' })
  assert(!fs.existsSync(sessions + other))
  assert(fs.readFileSync(doc, 'utf8').endsWith('edited by user'))
  assert(fs.existsSync(sessions + session))
  await btn('更多').click()
  await btn('已归档').click()
  p.once('dialog', (d) => d.accept())
  await p.locator('.chatResult').getByTitle(label('删除对话')).click()
  await p.locator('.chatResult').waitFor({ state: 'detached' })
  assert.equal(fs.readdirSync(sessions).length, 0)
  assert(!fs.existsSync(md + session.replace('.json', '.md')))
  await p.reload()
  await txt('test').waitFor()
  assert.equal(await p.locator('.row').count(), 0)
  console.log('PASS cancel, direct delete, edited markdown, archive, reload')
  const api = async (action, data) =>
    fetch('http://127.0.0.1:19286/api/' + action, {
      method: 'POST',
      headers: { 'X-LZ12': '1' },
      body: JSON.stringify(data),
    })
  assert((await api('add', { path: home, name: 'other' })).ok)
  const a = home + '/Documents/LZ12/MEMORY.md',
    otherMemory = home + '/other/MEMORY.md'
  fs.writeFileSync(a, 'first')
  fs.writeFileSync(otherMemory, 'second')
  await btn('设置').click()
  await btn('清除所有记忆').click()
  await txt(a).waitFor()
  await txt(otherMemory).waitFor()
  await btn('取消').click()
  assert.equal(fs.readFileSync(a, 'utf8'), 'first')
  const { version } = await (await api('memoryPreview', {})).json()
  assert(!(await api('clearAllMemory', { version })).ok)
  fs.writeFileSync(otherMemory, 'changed')
  assert(!(await api('clearAllMemory', { confirm: true, version })).ok)
  assert.equal(fs.readFileSync(a, 'utf8'), 'first')
  await btn('清除所有记忆').click()
  await btn('确认清除所有记忆').click()
  await p
    .getByText(
      english ? /Cleared shared memory for 2 projects/ : /已清除 2 个项目/,
    )
    .waitFor()
  for (const f of [a, otherMemory]) assert.equal(fs.statSync(f).size, 0)
  assert(fs.readFileSync(doc, 'utf8').endsWith('edited by user'))
  console.log(
    'PASS global memory, cancel, changed-file guard, preserved document',
  )
} catch (e) {
  console.log((await p?.locator('body').innerText())?.slice(-380))
  throw e
} finally {
  await b?.close()
  server.kill()
  await once(server, 'exit')
  fs.rmSync(home, { recursive: true, maxRetries: 3 })
}
