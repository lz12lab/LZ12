import { tr } from './locale.mjs'
import { mask } from './redact.mjs'
import { Client } from 'ssh2'
import { createHash, randomUUID } from 'node:crypto'
import { validate, isSSH, validCommand, sudoArgs } from './policy.mjs'
const fingerprint = (key) =>
  'SHA256:' +
  createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
export function probe(target, port) {
  if (
    typeof target !== 'string' ||
    !/^[a-zA-Z0-9._-]{1,253}$/.test(target) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw Error()
  return new Promise((resolve, reject) => {
    const c = new Client()
    const fail = () => {
      clearTimeout(timer)
      reject(Error('Handshake failed'))
    }
    const timer = setTimeout(() => {
      fail()
      c.destroy()
    }, 9000)
    c.on('error', fail).on('close', fail)
    c.connect({
      host: target,
      port,
      username: 'host-verification',
      readyTimeout: 8000,
      hostVerifier: (key) => {
        clearTimeout(timer)
        resolve(fingerprint(key))
        return false
      },
    })
  })
}
export const commands = {
  memory:
    "awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{if(t>0) print int(t/1024),int(a/1024)}' /proc/meminfo",
  swap: "awk '/^SwapTotal:/{t=$2} /^SwapFree:/{a=$2} END{print int(t/1024),int(a/1024)}' /proc/meminfo",
  cpu: "LC_ALL=C vmstat 1 2 | awk 'END{if(NF>=15 && $15~/^[0-9]+$/) print 100-$15}'",
  cores: 'nproc',
  processes: "ps -e -o pid= | awk 'END{if(NR)print NR}'",
  inode: "LC_ALL=C df -Pi / | awk 'NR==2{print $2,$4}'",
  storage:
    'lsblk -bdno TYPE,SIZE | awk \'$1=="disk"{n++;s+=$2} END{if(n)print n,int(s/1073741824)}\'',
  traffic:
    'awk \'NR>2 && $1!="lo:"{r+=$2;t+=$10} END{print int(r/1048576),int(t/1048576)}\' /proc/net/dev',
  tcp: 'ss -Htan | awk \'BEGIN{n=0} $1=="ESTAB"{n++} END{if(NR)print n}\'',
  services:
    "failed=$(systemctl --failed --type=service --no-legend --no-pager --plain) && printf '%s\\n' \"$failed\" | awk 'NF{n++}END{print n+0}'",
  reboot: 'if test -f /run/reboot-required; then echo 1; else echo 0; fi',
  containers:
    "states=$(docker ps -a --format '{{.State}}') && printf '%s\\n' \"$states\" | awk 'NF{n++} $1==\"running\"{r++} END{print n+0,r+0}'",
  clock: 'date -u +%s',
  sessions: 'who | wc -l',
  disk: 'LC_ALL=C df -Pk /',
  load: 'cat /proc/loadavg',
  uptime: 'cat /proc/uptime',
}
const reports = {
  memory: tr('内存共 $1 MiB，可用 $2 MiB'),
  swap: tr('交换空间共 $1 MiB，可用 $2 MiB'),
  cpu: tr('CPU 使用率 $1%'),
  cores: tr('可用逻辑 CPU $1 个'),
  processes: tr('进程 $1 个'),
  inode: tr('根分区 inode 共 $1，可用 $2'),
  storage: tr('磁盘 $1 块，总容量 $2 GiB'),
  traffic: tr('非回环接口累计接收 $1 MiB，发送 $2 MiB'),
  tcp: tr('已建立 TCP 连接 $1 个'),
  services: tr('异常服务 $1 个'),
  reboot: '',
  containers: tr('Docker 容器共 $1 个，运行中 $2 个'),
  clock: '',
  sessions: tr('登录会话 $1 个'),
}
export function summary(task, output) {
  const words = output.trim().split(/\s+/)
  if (Object.hasOwn(reports, task)) {
    const template = reports[task]
    if (
      words.length !== (template.includes('$2') ? 2 : 1) ||
      !words.every((w) => /^\d{1,15}$/.test(w))
    )
      throw Error('Invalid report')
    if (task === 'clock')
      return tr('系统时间 ') + new Date(Number(words[0]) * 1000).toISOString()
    if (task === 'reboot')
      return words[0] === '1'
        ? tr('存在系统重启提示')
        : tr('未发现系统重启提示')
    return template.replace(/\$(\d)/g, (_, i) => words[i - 1])
  }
  if (task === 'disk') {
    const m = output
      .trim()
      .split('\n')
      .at(-1)
      .match(/\s(\d+)\s+(\d+)\s+(\d+)\s+(\d+)%\s+\/$/)
    if (m)
      return (
        tr('根分区共 ') +
        (+m[1] / 1048576).toFixed(2) +
        tr(' GiB，可用 ') +
        (+m[3] / 1048576).toFixed(2) +
        tr(' GiB，已用 ') +
        Number(m[4]) +
        '%'
      )
  }
  if (
    task === 'load' &&
    words.length >= 3 &&
    words.slice(0, 3).every((w) => /^\d+\.\d+$/.test(w))
  )
    return (
      tr('系统负载（1/5/15 分钟） ') + words.slice(0, 3).map(Number).join(' / ')
    )
  if (task === 'uptime' && /^\d+\.\d+$/.test(words[0]))
    return tr('运行时间 ') + Math.floor(+words[0] / 60) + tr(' 分钟')
  throw Error('Unexpected response')
}
export async function execute(e, command) {
  const result = await runAction(e, command)
  return mask(result, e)
}
async function runAction(e, command) {
  const custom = e.task === 'shell'
  if (custom && !validCommand(command)) throw Error('Missing command')
  const marker = 'LZ12_' + randomUUID().replaceAll('-', '')
  let run = custom ? command : commands[e.task]
  if (e.sudoAuth) {
    const args = custom && sudoArgs(command)
    if (!args || e.kind !== 'ssh' || /[\r\n\0]/.test(e.secret))
      throw Error('Invalid sudo request')
    // Only sudo validation has access to stdin. Never pass it on to the requested program.
    run =
      '/usr/bin/sudo -S -p ' +
      marker +
      ' -v && /usr/bin/sudo -n -- ' +
      args.map((a) => "'" + a + "'").join(' ') +
      ' </dev/null; rc=$?; /usr/bin/sudo -k </dev/null; exit "$rc"'
  }
  validate(e)
  if (e.mode === 'private') throw Error()
  if (!isSSH(e)) {
    const authorization =
      e.kind === 'api'
        ? 'Bearer ' + e.secret
        : 'Basic ' + Buffer.from(e.user + ':' + e.secret).toString('base64')
    const r = await fetch(e.target, {
      headers: { authorization },
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    await r.body?.cancel()
    return 'HTTP ' + Number(r.status)
  }
  return new Promise((resolve, reject) => {
    const client = new Client()
    let done = false
    const timer = setTimeout(() => finish(), custom ? 60000 : 16000)
    function finish(value) {
      if (done) return
      done = true
      clearTimeout(timer)
      client.destroy()
      if (value) resolve(value)
      else reject(Error('SSH unavailable'))
    }
    client
      .on('error', () => finish())
      .on('close', () => finish())
      .on('ready', () => {
        client.exec(run, (err, s) => {
          if (err) return finish()
          if (custom) {
            let buf = '',
              truncated = false
            const append = (data) => {
              if (buf.length + data.length > 32768) {
                truncated = true
                buf = ''
              } else if (!truncated) buf += data
            }
            let sent = false,
              challenge = ''
            if (e.sudoAuth)
              s.stderr.on('data', (chunk) => {
                if (sent || done) return
                challenge = challenge + chunk
                if (challenge.includes(marker)) {
                  sent = true
                  s.end(e.secret + '\n')
                }
                challenge = challenge.slice(-marker.length)
              })
            for (const stream of [s, s.stderr])
              stream
                .setEncoding('utf8')
                .on('data', append)
                .on('error', () => finish())
            s.on('close', (code) =>
              finish(
                tr('退出码 ') +
                  (code ?? tr('未知')) +
                  '\n' +
                  buf

                    .replaceAll('[sudo: ' + marker + '] Password: ', '')
                    .replaceAll('[sudo: ' + marker + tr('] 密码： '), '')
                    .replaceAll(marker, '')
                    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '') +
                  (truncated ? tr('\n[输出超过限制，已省略]') : ''),
              ),
            )
            if (!e.sudoAuth) s.end()
            return
          }
          let output = ''
          s.on('data', (chunk) => {
            output += chunk.toString()
            if (output.length > 8192) finish()
          })
          s.stderr.resume()
          s.on('error', () => finish()).on('close', (code) => {
            if (code !== 0) return finish()
            try {
              finish(summary(e.task, output))
            } catch {
              finish()
            }
          })
        })
      })
    try {
      client.connect({
        host: e.target,
        port: Number(e.port),
        username: e.user,
        readyTimeout: 9000,
        hostVerifier: (key) => fingerprint(key) === e.pin,
        ...(e.kind === 'key'
          ? { privateKey: e.secret }
          : { password: e.secret }),
      })
    } catch {
      finish()
    }
  })
}
