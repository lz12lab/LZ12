import { translateUI } from './i18n.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const ok = (v, msg = translateUI('参数无效')) => {
  if (!v) throw Error(msg)
}
const valid = (s, re = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/) => {
  ok(typeof s === 'string' && re.test(s))
  return s
}
const image = (s) => valid(s, /^[a-zA-Z0-9][a-zA-Z0-9_./:@-]{0,320}$/)
const cid = (s) => valid(s, /^[0-9a-f]{64}$/)
const lines = (s) =>
  s.trim()
    ? s
        .trim()
        .split('\n')
        .map((x) => JSON.parse(x))
    : []
const text = (x) =>
  String(x ?? '')
    .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
    .replace(
      /(bearer\s+|(?:password|passwd|secret|token|api[_-]?key|authorization|cookie)["']?\s*[:=]\s*["']?)[^\r\n]+/gi,
      translateUI('$1[已隐藏]'),
    )
    .replace(/(\w+:\/\/)[^\s/]+@/g, '$1***@')
    .replace(
      /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,
      translateUI('[已隐藏]'),
    )
const localSocket = '/run/user/' + process.getuid() + '/docker.sock'
export function dockerTarget(ctx = 'local') {
  if (ctx === 'local')
    return process.platform === 'linux'
      ? [
          '--host',
          'unix://' +
            (fs.existsSync(localSocket) ||
            fs.existsSync(
              process.env.HOME + '/.config/systemd/user/lz12-docker.service',
            )
              ? localSocket
              : '/var/run/docker.sock'),
        ]
      : []
  return ['--context', valid(ctx)]
}
function run(
  args,
  {
    input = '',
    signal,
    timeout = 30000,
    limit = 4 << 20,
    raw = false,
    both = false,
    output,
  } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, {
      signal,
      timeout,
      killSignal: 'SIGKILL',
      env: { ...process.env, DOCKER_CLI_HINTS: 'false' },
      stdio: ['pipe', output ?? 'pipe', 'pipe'],
    })
    let size = 0,
      buf = [],
      errors = []
    const push = (to, x) => {
      if ((size += x.length) > limit) {
        child.kill('SIGKILL')
        return
      }
      to.push(x)
    }
    child.stdout?.on('data', (x) => push(buf, x))
    child.stderr.on('data', (x) => push(both ? buf : errors, x))
    child.stdin.on('error', () => {})
    if (input?.pipe)
      input
        .on('error', (e) => {
          child.kill()
          reject(e)
        })
        .pipe(child.stdin)
    else child.stdin.end(input)
    child.on('error', (e) =>
      reject(
        Error(
          e.code === 'ENOENT' ? translateUI('未安装 Docker CLI') : e.message,
        ),
      ),
    )
    child.on('close', (n, sig) => {
      if (size > limit)
        return reject(Error(translateUI('输出过大，已中止，请缩小范围')))
      if (n !== 0)
        return reject(
          Error(
            text(
              Buffer.concat([...errors, ...buf])
                .toString()
                .slice(-1300),
            ) ||
              (sig
                ? translateUI('操作超时或已取消，请核对容器实际状态')
                : translateUI('执行失败 ') + n),
          ),
        )
      resolve(raw ? Buffer.concat(buf) : Buffer.concat(buf).toString())
    })
  })
}
const drivers = {
  postgres: {
    cmd: 'export PGPASSWORD="${POSTGRES_PASSWORD:-}"; exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "${1:-${POSTGRES_DB:-${POSTGRES_USER:-postgres}}}"',
    dump: 'export PGPASSWORD="${POSTGRES_PASSWORD:-}"; exec pg_dump --clean --if-exists -U "${POSTGRES_USER:-postgres}" -d "${1:-${POSTGRES_DB:-${POSTGRES_USER:-postgres}}}"',
    schema: '\\dt\n',
  },
  mysql: {
    cmd: 'export MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-${MARIADB_ROOT_PASSWORD:-}}"; c=mysql; command -v mysql >/dev/null || c=mariadb; exec "$c" --binary-mode -uroot -D "${1:-${MYSQL_DATABASE:-${MARIADB_DATABASE:-mysql}}}"',
    dump: 'export MYSQL_PWD="${MYSQL_ROOT_PASSWORD:-${MARIADB_ROOT_PASSWORD:-}}"; c=mysqldump; command -v mysqldump >/dev/null || c=mariadb-dump; exec "$c" --single-transaction -uroot --databases "${1:-${MYSQL_DATABASE:-${MARIADB_DATABASE:-mysql}}}"',
    schema: 'SHOW TABLES;',
  },
  sqlite: {
    cmd: 'exec sqlite3 -bail "$1"',
    dump: 'exec sqlite3 -bail "$1" .dump',
    schema: '.tables\n',
  },
  mongo: {
    cmd: 'exec mongosh --quiet "${1:-test}"',
    dump: 'exec mongodump --archive --db "${1:-test}"',
    restore: 'exec mongorestore --drop --archive',
    schema: 'show collections\n',
  },
  redis: {
    cmd: 'exec redis-cli --raw -n "${1:-0}"',
    schema: 'DBSIZE\nINFO keyspace\n',
  },
}
const readOps = ['status', 'logs', 'stats', 'schema']
const scoped = [
  ...readOps,
  'start',
  'stop',
  'restart',
  'exec',
  'sql',
  'backup',
  'read',
  'write',
  'commit',
  'chmod',
]
const busy = new Set()
export function dockerService(dir) {
  const base = path.join(dir, 'docker'),
    audit = path.join(base, 'audit.jsonl')
  fs.mkdirSync(base, { recursive: true, mode: 0o700 })
  const record = (data) =>
    fs.appendFileSync(
      audit,
      JSON.stringify({ time: Date.now(), ...data }) + '\n',
      { mode: 0o600 },
    )
  return async function handle(body, agent) {
    const b = structuredClone(body),
      op = valid(b.op),
      ctx = b.ctx || 'local',
      args = dockerTarget(ctx)
    const docker = (a, opt) =>
      run([...args, ...a], { ...opt, signal: agent?.signal })
    const json = async (a) =>
      lines(await docker([...a, '--format', '{{json .}}']))
    const scope = path.join(base, valid(ctx)),
      snapshot = path.join(scope, 'backups')
    fs.mkdirSync(snapshot, { recursive: true, mode: 0o700 })
    const id = b.target
    const exec = (cmd, input, opt) =>
      docker(['exec', '-i', cid(id), ...cmd], { input, ...opt })
    const describe = async () =>
      JSON.parse(
        await docker([
          'inspect',
          '--type',
          'container',
          '-f',
          '{"id":{{json .Id}},"name":{{json .Name}},"image":{{json .Config.Image}},"state":{{json .State.Status}},"restart":{{json .RestartCount}},"ports":{{json .NetworkSettings.Ports}},"mounts":{{json .Mounts}},"networks":{{json .NetworkSettings.Networks}}}',
          cid(id),
        ]),
      )
    const event = {
      op,
      ctx,
      actor: agent?.actor || 'WebUI',
      target: String(id || b.name || b.image || b.registry || '').slice(0, 128),
    }
    let lock
    try {
      if (agent) {
        ok(
          scoped.includes(op) && agent.ctx === ctx && agent.target === cid(id),
          translateUI('没有该容器的授权'),
        )
        if (!readOps.includes(op)) {
          ok(
            ['ask', 'edit', 'full'].includes(agent.level),
            translateUI('本次只读'),
          )
          if (agent.level === 'edit')
            ok(
              ['read', 'write', 'sql', 'backup', 'chmod'].includes(op),
              translateUI('可编辑仅允许文件和数据库操作'),
            )
          const info = await describe()
          if (agent.level !== 'full') {
            const detail = JSON.stringify({ ...b, target: info.name })
            ok(detail.length <= 6000, translateUI('审批内容过长，请拆分操作'))
            ok(
              await agent.approve(
                'Docker · ' +
                  ctx +
                  ' · ' +
                  info.name +
                  ' · ' +
                  op +
                  '\n' +
                  detail,
              ),
              translateUI('未批准操作'),
            )
          }
        }
        ok(!agent.signal.aborted, translateUI('授权已结束'))
      }
      const filePath = () => valid(b.file, /^\/[^\x00\r\n]{0,1024}$/)
      const engine = () => {
        ok(Object.hasOwn(drivers, b.engine), translateUI('请指定数据库类型'))
        if (b.engine === 'sqlite') valid(b.db, /^\/[a-zA-Z0-9_.\/-]+$/)
        else if (b.db) valid(b.db)
        return drivers[b.engine]
      }
      const dbArgs = (cmd) => ['sh', '-ec', cmd, 'db', b.db || '']
      const backup = async (kind) => {
        const key = Date.now() + '-' + randomUUID(),
          f = path.join(snapshot, key)
        let cmd
        if (kind === 'volume')
          cmd = [
            'run',
            '--rm',
            '--network',
            'none',
            '-v',
            valid(id) + ':/data:ro',
            'alpine:3.22',
            'tar',
            '-C',
            '/data',
            '-czf',
            '-',
            '.',
          ]
        else if (kind === 'file') cmd = ['exec', cid(id), 'cat', filePath()]
        else {
          const driver = engine()
          ok(driver.dump, translateUI('该数据库需使用原生备份工具'))
          cmd = ['exec', cid(id), ...dbArgs(driver.dump)]
        }
        const fd = fs.openSync(f, 'wx', 0o600)
        try {
          await docker(cmd, { output: fd, timeout: 300000 })
          const meta = {
            key,
            kind,
            target: id,
            engine: b.engine,
            db: b.db,
            file: b.file,
            size: fs.statSync(f).size,
            time: Date.now(),
          }
          ok(
            kind === 'file' || meta.size > 0,
            translateUI('备份为空，未执行修改'),
          )
          fs.writeFileSync(f + '.json', JSON.stringify(meta), {
            flag: 'wx',
            mode: 0o600,
          })
          return meta
        } catch (e) {
          fs.rmSync(f, { force: true })
          throw e
        } finally {
          fs.closeSync(fd)
        }
      }
      const stacks = path.join(scope, 'stacks')
      fs.mkdirSync(stacks, { recursive: true })
      const perform = async () => {
        if (!readOps.includes(op) && scoped.includes(op)) {
          lock = ctx + ':' + cid(id)
          if (busy.has(lock)) {
            lock = null
            throw Error(translateUI('容器正在执行其他操作'))
          }
          busy.add(lock)
        }
        switch (op) {
          case 'overview': {
            const [version, containers, images, volumes, networks] =
              await Promise.all([
                docker(['version', '--format', '{{.Server.Version}}']),
                json(['ps', '-a', '--no-trunc']),
                json(['images', '--no-trunc']),
                json(['volume', 'ls']),
                json(['network', 'ls']),
              ])
            return {
              version: version.trim(),
              containers: containers.map(
                ({ ID, Names, Image, Status, Ports, State, Networks }) => ({
                  ID,
                  Names,
                  Image,
                  Status,
                  Ports,
                  State,
                  Networks,
                }),
              ),
              images: images.map(
                ({ ID, Repository, Tag, Size, CreatedSince }) => ({
                  ID,
                  Repository,
                  Tag,
                  Size,
                  CreatedSince,
                }),
              ),
              volumes: volumes.map(({ Name, Driver }) => ({ Name, Driver })),
              networks: networks.map(({ Name, Driver, Scope }) => ({
                Name,
                Driver,
                Scope,
              })),
              stacks: fs
                .readdirSync(stacks)
                .filter((x) => x.endsWith('.yaml'))
                .map((x) => x.slice(0, -5)),
            }
          }
          case 'contexts':
            return (await json(['context', 'ls']))
              .filter((x) => /^(ssh|unix):/.test(x.DockerEndpoint))
              .map((x) => x.Name)
          case 'audit':
            return fs.existsSync(audit)
              ? fs
                  .readFileSync(audit, 'utf8')
                  .trim()
                  .split('\n')
                  .slice(-150)
                  .map(JSON.parse)
                  .filter((x) => x.ctx === ctx)
                  .reverse()
              : []
          case 'backups':
            return fs
              .readdirSync(snapshot)
              .filter((x) => x.endsWith('.json'))
              .map((x) => JSON.parse(fs.readFileSync(path.join(snapshot, x))))
              .sort((a, b) => b.time - a.time)
          case 'stats':
            return json(['stats', '--no-stream', ...(id ? [cid(id)] : [])])
          case 'status': {
            const x = await describe()
            x.networks = Object.keys(x.networks || {})
            x.mounts = x.mounts.map((m) => ({
              type: m.Type,
              destination: m.Destination,
              rw: m.RW,
            }))
            return x
          }
          case 'logs':
            return text(
              await docker(['logs', '--tail', '200', cid(id)], {
                both: true,
                limit: 1 << 20,
              }),
            )
          case 'start':
          case 'stop':
          case 'restart':
            return docker([op, cid(id)], { timeout: 60000 })
          case 'delete':
            return docker(['rm', cid(id)])
          case 'commit':
            return docker(['commit', cid(id), image(b.image)], {
              timeout: 180000,
            })
          case 'exec':
            return text(
              await exec(
                ['sh', '-c', valid(b.command, /^[\s\S]{1,32000}$/)],
                '',
                { both: true, timeout: 120000 },
              ),
            )
          case 'ls':
            return exec(['ls', '-la', filePath()])
          case 'read':
            return exec(['cat', filePath()])
          case 'download':
            return (
              await exec(['cat', filePath()], '', {
                raw: true,
                limit: 10 << 20,
              })
            ).toString('base64')
          case 'chmod':
            return exec(['chmod', valid(b.mode, /^[0-7]{3,4}$/), filePath()])
          case 'write':
          case 'upload': {
            ok(typeof b.data === 'string', translateUI('请提供文件内容'))
            const f = filePath()
            const exists = (
              await exec([
                'sh',
                '-c',
                'if test -f "$1"; then echo yes; fi',
                'check',
                f,
              ])
            ).trim()
            const saved = exists ? await backup('file') : null
            await exec(
              ['sh', '-ec', 'cat > "$1"', 'write', f],
              op === 'upload' ? Buffer.from(b.data, 'base64') : String(b.data),
            )
            return { saved: saved?.key, path: f }
          }
          case 'schema': {
            const d = engine()
            return exec(
              dbArgs(
                b.engine === 'sqlite'
                  ? 'exec sqlite3 -readonly -bail "$1"'
                  : d.cmd,
              ),
              d.schema,
            )
          }
          case 'backup':
            return backup('database')
          case 'sql': {
            const d = engine()
            ok(typeof b.query === 'string' && b.query.trim())
            const saved = await backup('database')
            const result = await exec(dbArgs(d.cmd), b.query + '\n', {
              timeout: 120000,
            })
            return { backup: saved.key, result: text(result) }
          }
          case 'restore': {
            const file = path.join(
                snapshot,
                valid(b.key, /^[0-9]+-[0-9a-f-]+$/),
              ),
              meta = JSON.parse(fs.readFileSync(file + '.json'))
            ok(
              meta.target === id && meta.size === fs.statSync(file).size,
              translateUI('备份不匹配'),
            )
            Object.assign(b, {
              engine: meta.engine,
              db: meta.db,
              file: meta.file,
            })
            const input = fs.createReadStream(file)
            try {
              if (meta.kind === 'volume') {
                await backup('volume')
                return await docker(
                  [
                    'run',
                    '--rm',
                    '-i',
                    '--network',
                    'none',
                    '-v',
                    valid(id) + ':/data',
                    'alpine:3.22',
                    'tar',
                    '-C',
                    '/data',
                    '-xzf',
                    '-',
                  ],
                  { input, timeout: 300000 },
                )
              }
              if (meta.kind === 'file') {
                await backup('file')
                return await exec(
                  ['sh', '-ec', 'cat > "$1"', 'write', filePath()],
                  input,
                )
              }
              const d = engine()
              await backup('database')
              if (meta.engine === 'sqlite')
                return await exec(
                  [
                    'sh',
                    '-ec',
                    't=$(mktemp "$1.restore.XXXXXX"); sqlite3 -bail "$t" && mv "$t" "$1"',
                    'restore',
                    b.db,
                  ],
                  input,
                )
              return await exec(dbArgs(d.restore || d.cmd), input, {
                timeout: 300000,
              })
            } finally {
              input.destroy()
            }
          }
          case 'pull':
            return docker(['pull', image(b.image)], { timeout: 300000 })
          case 'rmi':
            return docker(['rmi', image(b.image)])
          case 'search':
            return json(['search', '--limit', '20', valid(b.image)])
          case 'prune':
            return docker(['image', 'prune', '-f'])
          case 'run': {
            const a = ['run', '-d', '--name', valid(b.name)]
            if (b.port)
              a.push('-p', '127.0.0.1:' + valid(b.port, /^\d{1,5}:\d{1,5}$/))
            if (b.volume)
              a.push(
                '-v',
                valid(b.volume, /^[a-zA-Z0-9_.-]+:\/[a-zA-Z0-9_.\/-]+$/),
              )
            if (b.network) a.push('--network', valid(b.network))
            return docker([...a, image(b.image)], { timeout: 300000 })
          }
          case 'volumeNew':
          case 'volumeDelete':
            return docker([
              'volume',
              op === 'volumeNew' ? 'create' : 'rm',
              valid(id),
            ])
          case 'volumeBackup':
            await docker(['volume', 'inspect', valid(id)])
            return backup('volume')
          case 'networkNew':
          case 'networkDelete':
            return docker([
              'network',
              op === 'networkNew' ? 'create' : 'rm',
              valid(id),
            ])
          case 'connect':
          case 'disconnect':
            return docker(['network', op, valid(b.network), cid(id)])
          case 'composeList':
            return docker(['compose', 'ls', '-a'])
          case 'composeRead':
          case 'deploy':
          case 'rollback':
          case 'down':
          case 'validate': {
            const name = valid(b.name, /^[a-z0-9][a-z0-9_-]{0,60}$/),
              file = path.join(stacks, name + '.yaml'),
              old = file + '.previous'
            const compose = (f, ...a) =>
              docker(['compose', '-p', 'lz12-' + name, '-f', f, ...a], {
                timeout: 300000,
                both: true,
              })
            if (op === 'composeRead') return fs.readFileSync(file, 'utf8')
            ok(!busy.has(file), translateUI('正在部署'))
            busy.add(file)
            const tmp = file + '.' + randomUUID()
            try {
              if (op === 'down') return await compose(file, 'down')
              const content =
                op === 'rollback' ? fs.readFileSync(old, 'utf8') : b.yaml
              ok(content?.trim(), translateUI('请填写 Compose YAML'))
              fs.writeFileSync(tmp, content, { mode: 0o600, flag: 'wx' })
              await compose(tmp, 'config', '-q')
              if (op === 'validate') return translateUI('配置校验通过')
              const has = fs.existsSync(file)
              const previous = has ? fs.readFileSync(file) : null
              fs.renameSync(tmp, file)
              let result
              try {
                result = await compose(
                  file,
                  'up',
                  '-d',
                  '--wait',
                  '--wait-timeout',
                  '90',
                )
              } catch (e) {
                if (!has)
                  throw Error(
                    translateUI('首次部署失败，已保留配置以便排查或移除。') +
                      e.message,
                  )
                fs.writeFileSync(tmp, previous, { mode: 0o600, flag: 'wx' })
                fs.renameSync(tmp, file)
                try {
                  await compose(file, 'up', '-d', '--wait')
                } catch {
                  throw Error(
                    translateUI(
                      '部署失败，旧配置恢复失败，请检查 Compose 状态',
                    ),
                  )
                }
                throw Error(
                  translateUI('部署失败，已重新应用上一份配置。') + e.message,
                )
              }
              if (has) fs.writeFileSync(old, previous, { mode: 0o600 })
              return result
            } finally {
              busy.delete(file)
              fs.rmSync(tmp, { force: true })
            }
          }
          case 'build':
            return docker(['build', '-t', image(b.image), '-'], {
              input: b.dockerfile,
              timeout: 300000,
              both: true,
            })
          case 'login':
            return docker(
              [
                'login',
                image(b.registry),
                '-u',
                valid(b.user, /^[^\s-][^\s]{0,160}$/),
                '--password-stdin',
              ],
              { input: b.password + '\n' },
            )
          case 'logout':
            return docker(['logout', image(b.registry)])
          default:
            throw Error(translateUI('未知操作'))
        }
      }
      const log =
        agent ||
        ![
          'contexts',
          'overview',
          'audit',
          'backups',
          'stats',
          'logs',
          'composeRead',
        ].includes(op)
      if (log) record({ ...event, state: translateUI('开始') })
      const result = await perform()
      if (log) record({ ...event, state: translateUI('完成') })
      return {
        result: agent ? text(JSON.stringify(result)).slice(0, 16000) : result,
      }
    } catch (e) {
      if (agent || !['overview', 'contexts', 'stats', 'logs'].includes(op))
        record({ ...event, state: translateUI('失败或拒绝') })
      throw Error(text(e.message))
    } finally {
      if (lock) busy.delete(lock)
    }
  }
}
