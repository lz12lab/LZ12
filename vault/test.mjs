import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { once } from 'node:events'
import { generate, decrypt } from './crypto.mjs'
import { summary } from './actions.mjs'
const dir = fs.mkdtempSync('/tmp/vault-test-')

const home = 'http://127.0.0.1:19291/'
const child = spawn(
  process.execPath,
  [
    '--import',
    'data:text/javascript,' +
      encodeURIComponent(
        "global.fetch=async(url,opts)=>{if(url!=='https://example.invalid/'||!opts.headers.authorization)throw Error('bad target');return new Response('not for model',{status:202})}",
      ),
    new URL('./server.mjs', import.meta.url).pathname,
  ],
  {
    env: {
      LZ12_TEST_LANGUAGE: 'zh',

      STATE_DIRECTORY: dir,
      VAULT_PORT: '19291',
    },
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  },
)
const [{ path: socketPath, key: brokerKey }] = await once(child, 'message')
import { mask } from './redact.mjs'
const fixture = 'aP+/?咖啡!23'
for (const encoded of [
  fixture,
  Buffer.from(fixture).toString('base64'),
  Buffer.from(fixture).toString('base64url'),
  Buffer.from(fixture).toString('hex'),
  encodeURIComponent(fixture),
  Buffer.from('demo:' + fixture).toString('base64'),
])
  assert.equal(mask(encoded, { secret: fixture, user: 'demo' }), '[已隐藏]')
const context = {
  project: '/demo',
  chat: 'A',
  agent: 'codex',
  turn: 'one',
  scope: 'turn',
}
async function rpc(op, data = {}) {
  if (op === 'list') return direct('catalog', { ctx: context })
  const items = await direct('catalog', { ctx: context })
  const entry = items.find(
    (v) => v.alias === data.alias && v.action === data.action,
  )
  const bound = await direct('bind', { ctx: context, choice: entry?.token })
  return direct(op, { ...data, ctx: { ...context, token: bound.token } })
}
function direct(op, data = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request(
      { socketPath, method: 'POST', headers: { 'X-Vault-Broker': brokerKey } },
      (s) => {
        let raw = ''
        s.on('data', (v) => (raw += v))
        s.on('end', () => {
          try {
            resolve(JSON.parse(raw))
          } catch {
            reject(Error('denied'))
          }
        })
      },
    )
    r.on('error', reject)
    r.end(JSON.stringify({ op, ...data }))
  })
}
import ssh2 from 'ssh2'
const { Server, utils: sshutils } = ssh2
import { generateKeyPairSync, createHash } from 'node:crypto'
import { allowedTasks, options, sudoArgs } from './policy.mjs'
assert.deepEqual(allowedTasks({ kind: 'ssh', task: 'load' }), ['load'])
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
})
const hostKey = privateKey.export({ format: 'pem', type: 'pkcs1' })
const pin =
  'SHA256:' +
  createHash('sha256')
    .update(sshutils.parseKey(hostKey).getPublicSSH())
    .digest('base64')
    .replace(/=+$/, '')
assert.deepEqual(sudoArgs("sudo -S -p '' id -u"), [
  'id',
  '-u',
])
for (const bad of [
  'sudo cat | sh',
  'sudo id;pwd',
  'sudo -S env >out',
  'sudo id\nwhoami',
  'echo sudo id',
])
  assert.equal(sudoArgs(bad), null)
let sudoInputs = 0
let authentications = 0
const sshServer = new Server({ hostKeys: [hostKey] }, (client) => {
  client
    .on('error', () => {})
    .on('authentication', () => authentications++)
    .on('authentication', (ctx) =>
      ctx.method === 'password' ? ctx.accept() : ctx.reject(),
    )
    .on('ready', () =>
      client.on('session', (accept) =>
        accept().on('exec', (accept, reject, info) => {
          const stream = accept()
          const challenge = info.command.match(
            /^\/usr\/bin\/sudo -S -p (LZ12_[a-f0-9]+) -v/,
          )
          if (challenge) {
            assert.match(
              info.command,
              /sudo -n -- 'id' '-u' <\/dev\/null/,
            )
            let input = ''
            stream.on('data', (chunk) => {
              input += chunk
              if (input.includes('\n')) {
                sudoInputs++
                const value = input.trimEnd()
                const encoded = Buffer.from(value).toString('base64')
                stream.write('mock-status ' + value + ' ' + encoded.slice(0, 4))
                stream.write(encoded.slice(4))
                stream.exit(0)
                stream.end()
              }
            })
            stream.stderr.write('[sudo: ' + challenge[1].slice(0, 10))
            stream.stderr.write(challenge[1].slice(10) + '] Password: ')
            return
          }
          stream.write(
            info.command === 'cat /proc/uptime'
              ? '900.00 100.00'
              : info.command === 'printf demo'
                ? 'demo'
                : 'unexpected',
          )
          stream.exit(0)
          stream.end()
        }),
      ),
    )
})
sshServer.listen(0, '127.0.0.1')
await once(sshServer, 'listening')
let b, p
try {
  b = await chromium.launch({ channel: 'chrome' })
  p = await b.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => console.log(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 100))
  })
  const btn = (name) => p.getByRole('button', { name, exact: true }).first()
  const f = (name) => p.getByLabel(name, { exact: true }).first()
  await p.goto(home + '?lang=zh')
  await direct('projects', { projects: ['/demo', '/other'] })
  const pass = generate().slice(0, 8),
    secret = generate()
  for (const [first, second] of [
    [pass.slice(1), pass.slice(1)],
    [pass, pass + 'x'],
  ]) {
    await p.locator('[name=password]').fill(first)
    await p.locator('[name=again]').fill(second)
    await btn('创建仓库').click()
    await p.getByText('主密码至少 8 位，且两次输入须一致').waitFor()
    assert.equal(fs.existsSync(dir + '/vault.json'), false)
    await p.reload()
  }
  await p.locator('[name=password]').fill(pass)
  await p.locator('[name=again]').fill(pass)
  await btn('创建仓库').click()
  await p.getByText(/助手可用 0 条/).waitFor()
  assert.match((await rpc('list')).result, /已解锁/)
  for (const [k, title] of [
    ['private', 'Private'],
    ['ask', 'Prompt'],
    ['auto', 'Automatic'],
  ]) {
    await btn('新增凭据').click()
    await f('名称').fill(title)
    await p.locator('select').nth(1).selectOption('custom')
    assert.equal(
      await p.locator('.editor select').last().inputValue(),
      'private',
    )
    if (k === 'ask') assert.match((await rpc('list')).result, /无需重新解锁/)
    if (k !== 'private')
      assert.equal(
        await p.locator('#custom-kinds option').first().getAttribute('value'),
        'Cloud Demo',
      )
    await f('自定义分类名称').fill(k === 'auto' ? 'Lab Demo' : 'Cloud Demo')
    await p.locator('.editor select').nth(1).selectOption('api')
    await f('密码或密钥').fill(secret)
    await p.locator('.editor summary').click()
    await f('目标地址').fill('https://example.invalid/')
    if (k !== 'private') {
      await p.locator('.editor select').last().selectOption(k)
      await f('/demo').check()
      p.once('dialog', (d) => d.accept())
    }
    await btn('保存').click()
    await p.getByText(title, { exact: true }).first().waitFor()
  }
  await p.locator('select').first().selectOption('custom:Cloud Demo')
  assert.equal(await p.locator('.row').count(), 2)
  await p.locator('select').first().selectOption('')
  const onDisk = fs.readFileSync(dir + '/vault.json', 'utf8')
  assert(
    !onDisk.includes(pass) &&
      !onDisk.includes(secret) &&
      !onDisk.includes('Private') &&
      !onDisk.includes('Cloud Demo'),
  )
  const { box } = JSON.parse(onDisk)
  await assert.rejects(decrypt(box, 'incorrect'))
  await assert.rejects(
    decrypt(
      { ...box, data: (box.data[0] === 'A' ? 'B' : 'A') + box.data.slice(1) },
      pass,
    ),
  )
  await p.getByText(/助手可用 2 条/).waitFor()
  const list = await rpc('list')
  assert.equal(list.length, 2)
  const other = { ...context, project: '/other' }
  assert.match((await direct('catalog', { ctx: other })).result, /没有可用/)
  await assert.rejects(direct('bind', { ctx: other, choice: list[0].token }))
  const binding = await direct('bind', { ctx: context, choice: list[0].token })
  const ctx = { ...context, token: binding.token }
  assert.equal((await direct('list', { ctx })).length, 1)
  for (const patch of [
    { project: '/other' },
    { chat: 'B' },
    { agent: 'claude' },
    { turn: 'two' },
  ]) {
    await assert.rejects(
      direct('use', { ...list[0], ctx: { ...ctx, ...patch } }),
    )
  }
  const scoped = { ...context, scope: 'session' }
  const session = await direct('bind', { ctx: scoped, choice: list[0].token })
  assert.equal(
    (
      await direct('list', {
        ctx: { ...scoped, token: session.token, turn: 'two' },
      })
    ).length,
    1,
  )
  await assert.rejects(
    direct('use', {
      ...list[0],
      ctx: { ...scoped, token: session.token, chat: 'other' },
    }),
  )
  await direct('revoke', { ctx })
  await assert.rejects(direct('use', { ...list[0], ctx }))
  const bridgeSource = fs
    .readFileSync(new URL('../vault-bridge.mjs', import.meta.url), 'utf8')
    .replace(
      './vault/locale.mjs',
      new URL('./locale.mjs', import.meta.url).href,
    )
    .replace(
      /let socketPath\s*=\s*''[\s\S]*?address\s*=\s*''/,
      'let socketPath=' +
        JSON.stringify(socketPath) +
        ',brokerKey=' +
        JSON.stringify(brokerKey) +
        ',address=""',
    )
  const bridge = await import(
    'data:text/javascript;base64,' +
      Buffer.from(bridgeSource).toString('base64')
  )
  const controller = new AbortController()
  const scope = { project: '/demo', agent: 'codex', chat: 'exact' }
  const catalog = await bridge.vaultChoices(scope)
  const chosen = catalog.items[0]
  const turn = await bridge.bindVault(scope, chosen, controller.signal)
  const getList = async (c) =>
    (await bridge.withVault(null, undefined, c)({ name: 'vault_list' }))
      .content[0].text
  assert.equal(JSON.parse(await getList(turn))[0].alias, chosen.alias)
  assert.match(await getList({ ...turn, project: '/other' }), /没有授权/)
  controller.abort()
  await p.waitForTimeout(80)
  assert.match(await getList(turn), /没有授权/)
  const persist = await bridge.bindVault(
    scope,
    { ...chosen, scope: 'session' },
    new AbortController().signal,
  )
  assert.equal((await bridge.bindVault(scope)).token, persist.token)
  assert.match(
    await getList(await bridge.bindVault({ ...scope, chat: 'other' })),
    /没有授权/,
  )
  await bridge.revokeVault(scope)
  assert.match(await getList(persist), /没有授权/)
  assert(!JSON.stringify(list).includes('Private'))
  await assert.rejects(
    rpc('use', { alias: 'Private', action: '检查 HTTPS 状态' }),
  )
  const ask = rpc(
    'use',
    list.find((x) => x.mode === 'ask'),
  )
  await btn('拒绝').click()
  assert.match((await ask).result, /拒绝/)
  const auto = await rpc(
    'use',
    list.find((x) => x.mode === 'auto'),
  )
  assert.equal(auto.result, 'HTTP 202')
  assert(!JSON.stringify(auto).includes(secret))
  for (const [title, kind, mode] of [
    ['Minimal', '', 'private'],
    ['Deferred', 'ssh', 'ask'],
    ['Temporary', 'api', 'auto'],
  ]) {
    await btn('新增凭据').click()
    await f('名称').fill(title)
    await f('密码或密钥').fill(secret)
    if (kind) {
      await p.locator('.editor select').first().selectOption(kind)
      await p.locator('.editor select').last().selectOption(mode)
      await f('/demo').check()
      p.once('dialog', (d) => d.accept())
    }
    await btn('保存').click()
    await p.getByText(title, { exact: true }).first().waitFor()
  }
  const aliases = await rpc('list')
  assert.equal(aliases.length, 4)
  const ssh = rpc(
    'use',
    aliases.find((x) => x.alias === 'Deferred'),
  )
  await f('主机').waitFor()
  await p.locator('.mask .primary').click()
  await p.getByRole('alert').waitFor()
  await btn('拒绝').click()
  assert.match((await ssh).result, /拒绝/)
  const temp = rpc(
    'use',
    aliases.find((x) => x.alias === 'Temporary'),
  )
  await f('HTTPS 地址').fill('https://example.invalid/')
  await btn('仅允许本次').click()
  assert.equal((await temp).result, 'HTTP 202')
  for (const mode of ['ask', 'auto']) {
    const name = 'Shell ' + mode
    await btn('新增凭据').click()
    await f('名称').fill(name)
    await f('密码或密钥').fill(secret)
    await p.locator('.editor select').first().selectOption('ssh')
    await p.locator('.editor select').last().selectOption(mode)
    await f('/demo').check()
    await p.locator('.editor summary').click()
    await f('主机').fill('127.0.0.1')
    await f('账号').fill('demo')
    await f('SSH 端口').fill(String(sshServer.address().port))
    if (mode === 'ask')
      await f('SSH 主机指纹（选填）').fill('SHA256:' + 'A'.repeat(43))
    await btn('全选只读').click()
    assert.equal(
      await p.locator('.checks input:checked').count(),
      options({ kind: 'ssh' }).length,
    )
    await btn('取消全选').click()
    await f('查看运行时间').check()
    await f('查看内存').check()
    const saveChoice = async () => {
      p.once('dialog', (d) => d.accept())
      await btn('保存').click()
      await p.getByText(name, { exact: true }).waitFor()
      await p.getByText(/助手可用 [0-9]+ 条操作/).waitFor()
    }
    await saveChoice()
    const list = (await rpc('list')).filter((x) => x.alias === name)
    assert.equal(list.length, 2)
    await assert.rejects(rpc('use', { ...list[0], command: 'printf demo' }))
    const beforeAuth = authentications
    const rejectProbe = rpc(
      'use',
      list.find((x) => x.action === '查看内存'),
    )
    await p.getByText(pin, { exact: true }).waitFor()
    await btn('拒绝').click()
    assert.match((await rejectProbe).result, /拒绝/)
    assert.equal(authentications, beforeAuth)
    const result = rpc(
      'use',
      list.find((x) => x.action === '查看运行时间'),
    )
    await p.getByText(pin, { exact: true }).waitFor()
    assert.equal(authentications, beforeAuth)
    await btn(mode === 'ask' ? '确认更换并执行' : '信任并执行').click()
    assert.match((await result).result, /15 分钟/)
    await p.getByText(name, { exact: true }).click()
    assert.equal(await f('SSH 主机指纹（选填）').inputValue(), pin)
    await f('完全许可').check()
    await saveChoice()
    // The catalog is republished over a separate socket after a save.
    let catalog = await rpc('list')
    for (let i = 0; i < 50 && catalog.result?.includes('正在同步共享列表'); i++) {
      await p.waitForTimeout(40)
      catalog = await rpc('list')
    }
    assert.ok(Array.isArray(catalog))
    const full = catalog.find((x) => x.alias === name)
    assert.match(full.action, /完全许可/)
    await assert.rejects(rpc('use', full))
    if (mode === 'ask')
      await p.route(
        '**/api/probe',
        (route) => route.fulfill({ status: 400, body: '' }),
        { times: 1 },
      )
    const out = rpc('use', { ...full, command: 'printf demo' })
    if (mode === 'ask') {
      await p.getByText('printf demo', { exact: true }).waitFor()
      await btn('修改地址').waitFor()
      assert.equal(await btn('仅允许本次').count(), 0)
      assert.equal(await btn('始终允许').count(), 0)
      await btn('使用本机').click()
      assert.equal(await f('主机').inputValue(), '127.0.0.1')
      await btn('获取指纹').click()
      p.once('dialog', (d) => d.accept())
      await btn('始终允许').click()
    }
    assert.match((await out).result, /demo/)
    if (mode === 'auto') {
      const run = () =>
        rpc('use', { ...full, command: 'sudo id -u' })
      await p.waitForTimeout(600)
      const reject = run()
      await p.getByText(/此命令请求管理员权限/).waitFor()
      await btn('拒绝').click()
      assert.match((await reject).result, /拒绝/)
      assert.equal(sudoInputs, 0)
      await p.waitForTimeout(600)
      const approved = run()
      p.once('dialog', (d) => d.accept())
      await btn('始终允许').click()
      const filtered = (await approved).result
      assert.match(filtered, /mock-status/)
      assert(
        !filtered.includes(secret) &&
          !filtered.includes(Buffer.from(secret).toString('base64')),
      )
      assert.equal(filtered.split('[已隐藏]').length, 3)
      await p.waitForTimeout(600)
      assert.match((await run()).result, /mock-status/)
      assert.equal(sudoInputs, 2)
    }
  }
  await btn('锁定').click()
  await btn('解锁').waitFor()
  assert.match((await rpc('list')).result, /未连接/)
  await p.locator('[name=password]').fill(pass)
  await btn('解锁').click()
  await p.getByText('Private', { exact: true }).waitFor()
  await p.getByText('Shell ask', { exact: true }).waitFor()
  const grant = (await rpc('list')).find((x) => x.alias === 'Shell ask')
  assert.match(
    (await rpc('use', { ...grant, command: 'printf demo' })).result,
    /demo/,
  )
  await p.waitForTimeout(600)
  const changed = rpc('use', { ...grant, command: 'printf other' })
  await btn('拒绝').click()
  assert.match((await changed).result, /拒绝/)
  await p.getByText('Shell ask', { exact: true }).click()
  await p.getByText(/始终允许的操作/).click()
  await btn('撤销').click()
  p.once('dialog', (d) => d.accept())
  await btn('保存').click()
  await p.waitForTimeout(650)
  const revoked = rpc('use', { ...grant, command: 'printf demo' })
  await btn('仅允许本次').click()
  assert.match((await revoked).result, /demo/)
  for (const title of ['Shell ask', 'Shell auto']) {
    await p.getByText(title, { exact: true }).click()
    assert.equal(await f('SSH 主机指纹（选填）').inputValue(), pin)
    await btn('关闭').click()
  }
  for (const title of ['Minimal', 'Temporary', 'Deferred']) {
    await p.getByText(title, { exact: true }).click()
    await p.locator('.editor summary').click()
    assert.equal(
      await f(title === 'Deferred' ? '主机' : '目标地址').inputValue(),
      '',
    )
    assert.equal(await f('密码或密钥').inputValue(), secret)
    await btn('关闭').click()
  }
  await p.getByText('Private', { exact: true }).click()
  assert.equal(await f('自定义分类名称').inputValue(), 'Cloud Demo')
  await btn('显示').click()
  assert.equal(await f('密码或密钥').inputValue(), secret)
  await btn('关闭').click()
  await btn('审计日志').click()
  await btn('关闭日志').waitFor()
  const log = fs.readFileSync(dir + '/audit.jsonl', 'utf8')
  assert(
    log.includes('example.invalid') &&
      log.includes('/demo') &&
      log.includes('拒绝') &&
      !log.includes(secret) &&
      !log.includes('printf demo'),
  )
  await btn('关闭日志').click()
  const response = await fetch(home + 'api/read', {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:3002', 'X-Vault': '1' },
  })
  assert.equal(response.status, 403)
  assert(summary('disk', 'sample 1048576 524288 524288 50% /').includes('50%'))
  assert.throws(() => summary('load', secret))
  console.log(
    'PASS unlock / persistence / tamper / private / approval denial / auto / lock / origin checks',
  )
} finally {
  await b?.close()
  sshServer.close()
  child.kill()
  if (child.exitCode === null && child.signalCode === null)
    await once(child, 'exit')
  fs.rmSync(dir, { recursive: true, maxRetries: 3 })
}
