// Panel password on the host: lz12-passwd [unlock|off2fa|disable|status]
import fs from 'node:fs'
import os from 'node:os'
import readline from 'node:readline'
import { authStore, hashPassword, weak } from './auth.mjs'

const dir = os.homedir() + '/.local/state/lz12'
const store = authStore(dir)
const command = process.argv[2] || 'set'
const zh = /^zh/i.test(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || '')
const say = (en, cn) => (zh ? cn : en)
const PROBLEMS = {
  '密码至少 8 位': 'Use at least 8 characters',
  密码太长: 'That password is too long',
  '这个密码太常见，请换一个': 'That password is too common',
}

function ask(question) {
  if (!process.stdin.isTTY) {
    console.error(say('Run this in a terminal. Piped passwords are not accepted.', '请在终端里直接运行（不支持管道输入密码）'))
    process.exit(1)
  }
  return new Promise((resolve) => {
    let muted = false
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => {
      if (!muted) process.stdout.write(s)
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
    muted = true
  })
}
const clearLocks = (d) => {
  delete d.fails
  delete d.recent
  delete d.pausedUntil
}
// --optional lets the installer skip with an empty line
async function choose(optional) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const first = await ask(
      optional
        ? say('Panel password (8+ characters, hidden; Enter to skip): ', '设置面板密码（至少 8 位，输入时不显示；直接回车跳过）：')
        : say('Panel password (8+ characters, hidden): ', '设置面板密码（至少 8 位，输入时不显示）：'),
    )
    if (!first && optional) return ''
    const problem = weak(first)
    if (problem) {
      console.error(say(PROBLEMS[problem], problem))
      continue
    }
    if ((await ask(say('Repeat it: ', '再输入一次：'))) === first) return first
    console.error(say('The two entries differ.', '两次输入不一致'))
  }
  console.error(say('No password was set.', '密码未设置。'))
  process.exit(1)
}

fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
if (command === 'set') {
  const password = await choose(process.argv.includes('--optional'))
  if (password) {
    const next = await hashPassword(password)
    store.update((d) => {
      Object.assign(d, next)
      d.sessions = {}
      clearLocks(d)
    })
    console.log(say('Password saved. All devices must sign in again.', '密码已设置。所有设备需要重新登录。'))
  }
} else if (command === 'unlock') {
  store.update(clearLocks)
  console.log(say('Sign-in lock cleared.', '已解除登录锁定。'))
} else if (command === 'off2fa') {
  store.update((d) => {
    delete d.totp
    clearLocks(d)
  })
  console.log(say('Two-step verification is off.', '已关闭两步验证。'))
} else if (command === 'disable') {
  store.update((d) => {
    for (const k of ['salt', 'hash', 'totp', 'sessions']) delete d[k]
    clearLocks(d)
  })
  console.log(say('Sign-in is off. Remote entries are closed until a password is set again.', '已关闭面板登录。重新设置密码前，远程入口保持关闭。'))
} else if (command === 'enabled') {
  process.exitCode = store.load().hash ? 0 : 1
} else if (command === 'status') {
  const d = store.load()
  console.log(
    say('Password: ', '登录密码：') + (d.hash ? say('set', '已设置') : say('not set', '未设置')) +
      '\n' + say('Two-step verification: ', '两步验证：') + (d.totp ? say('on', '开启') : say('off', '关闭')),
  )
} else {
  console.log(say('Usage: lz12-passwd [unlock|off2fa|disable|status]\nWithout an argument it sets a new password.', '用法：lz12-passwd [unlock|off2fa|disable|status]\n不带参数则设置或重设密码。'))
}
