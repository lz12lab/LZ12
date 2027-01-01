// lz12-doctor: check an installation and say how to fix what is wrong.
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { authStore } from './auth.mjs'
import { addresses } from './network.mjs'
import { devices } from './tailscale.mjs'

const zh = /^zh/i.test(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '')
const say = (en, cn) => (zh ? cn : en)
const dir = os.homedir() + '/.local/state/lz12'
const port = Number(process.env.PORT || 3002)
const run = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}
let problems = 0
const ok = (text) => console.log('  ✔ ' + text)
const bad = (text, fix) => {
  problems++
  console.log('  ✖ ' + text + '\n      → ' + fix)
}
const note = (text) => console.log('  · ' + text)
const read = (file) => {
  try {
    return fs.readFileSync(dir + '/' + file, 'utf8')
  } catch {
    return ''
  }
}
const reach = async (address) => {
  try {
    const r = await fetch(`http://${address}:${port}/`, { signal: AbortSignal.timeout(3000) })
    return r.ok
  } catch {
    return false
  }
}

console.log(say('Panel', '面板'))
if (await reach('127.0.0.1')) ok(say(`answering on port ${port}`, `端口 ${port} 正常响应`))
else bad(say('not answering on this computer', '本机访问不到面板'), 'systemctl --user restart lz12 ; journalctl --user -u lz12 -n 50')
if (run('loginctl', ['show-user', os.userInfo().username, '-p', 'Linger', '--value'])?.trim() === 'yes') ok(say('starts at boot', '开机自动启动'))
else bad(say('stops when you log out', '退出登录后会停止'), 'sudo loginctl enable-linger ' + os.userInfo().username)

console.log(say('\nSign-in and network', '\n登录与网络'))
const auth = authStore(dir).load()
let network = {}
try {
  network = JSON.parse(read('network.json') || '{}')
} catch {
  bad('network.json', say('Delete it and set network access again in Settings', '删除该文件，在设置里重新开启网络访问'))
}
if (auth.hash) ok(say('password set', '已设密码'))
else if (network.lan || network.tailscale) bad(say('no password, so remote access is closed', '没设密码，远程入口保持关闭'), '~/.local/bin/lz12-passwd')
else note(say('no password (this computer only)', '未设密码（仅本机）'))
if (auth.pausedUntil > Date.now() || Object.values(auth.fails || {}).some((f) => f.until > Date.now()))
  bad(say('sign-in is locked after wrong attempts', '多次输错，登录被锁定'), '~/.local/bin/lz12-passwd unlock')
const found = addresses()
if (network.lan) {
  if (!found.lan.length) bad(say('no home network address', '没有局域网地址'), say('Check the network connection (ip -br a)', '检查网络连接（ip -br a）'))
  for (const a of found.lan)
    if (auth.hash && (await reach(a.address))) ok(`http://${a.address}:${port}/`)
    else if (auth.hash) bad(say('home network entry not answering: ', '局域网入口没有响应：') + a.address, 'systemctl --user restart lz12')
}
if (network.tailscale) {
  let status
  try {
    status = JSON.parse(run('tailscale', ['status', '--json']))
  } catch {}
  if (!status) bad(say('Tailscale is not installed or not running', 'Tailscale 未安装或未运行'), 'sudo systemctl enable --now tailscaled')
  else if (status.BackendState !== 'Running') bad('Tailscale: ' + status.BackendState, 'sudo tailscale up --qr')
  else if (status.Self.Tags?.length) bad(say('this host is a tagged node', '本机是带标签的节点'), say('Sign in to Tailscale with your own account', '改用个人账号登录 Tailscale'))
  else {
    const others = devices(status).length
    if (others) ok(say(`${others} other device(s) on your account`, `同账号另有 ${others} 台设备`))
    else note(say('Install Tailscale on your phone and sign in with the same account', '请在手机上安装 Tailscale 并登录同一账号'))
    for (const a of found.tailscale)
      if (auth.hash && (await reach(a.address))) ok(`http://${a.address}:${port}/`)
      else if (auth.hash) bad(say('Tailscale entry not answering: ', 'Tailscale 入口没有响应：') + a.address, 'systemctl --user restart lz12')
  }
}

console.log(say('\nAssistants and tools', '\n助手与工具'))
const rerun = say('Run the installer again', '重新运行安装脚本')
for (const [name, cmd, status, login] of [
  ['Codex', 'codex', ['login', 'status'], 'codex login --device-auth'],
  ['Claude Code', 'claude', ['auth', 'status'], 'claude auth login'],
  ['Antigravity', 'agy', null, 'agy login --no-browser'],
]) {
  if (run(cmd, ['--version']) === null) bad(name + say(' is not installed', ' 未安装'), rerun)
  else if (status && run(cmd, status) === null) bad(name + say(' is not signed in', ' 未登录'), login)
  else ok(name + (status ? '' : say(` installed (sign in: ${login})`, ` 已安装（登录：${login}）`)))
}
if (fs.existsSync('/usr/bin/google-chrome-stable')) ok('Google Chrome')
else bad(say('Google Chrome is missing, so the browser tool is unavailable', '缺少 Google Chrome，浏览器功能不可用'), rerun)
const skipped = read('skipped').trim()
if (skipped) note(say('Skipped during the last installation: ', '上次安装跳过：') + skipped)

console.log(problems ? say(`\n${problems} problem(s). Install log: ${dir}/install.log`, `\n发现 ${problems} 个问题。安装日志：${dir}/install.log`) : say('\nAll good.', '\n一切正常。'))
process.exitCode = problems ? 1 : 0
