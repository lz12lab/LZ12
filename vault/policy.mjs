import { tr } from './locale.mjs'
export const kinds = {
  login: tr('网站账号'),
  ssh: tr('SSH 密码'),
  key: tr('SSH 私钥'),
  api: tr('API 密钥'),
  database: tr('数据库'),
  note: tr('安全笔记'),
}
export const modes = {
  private: tr('仅自己'),
  ask: tr('每次确认'),
  auto: tr('自动使用'),
}
export const tasks = {
  shell: tr('完全许可 · 自定义 SSH 命令'),
  memory: tr('查看内存'),
  swap: tr('查看交换空间'),
  cpu: tr('查看 CPU 使用率'),
  cores: tr('查看 CPU 核数'),
  processes: tr('查看进程数量'),
  inode: tr('查看根分区 inode'),
  storage: tr('查看块设备容量'),
  traffic: tr('查看累计网络流量'),
  tcp: tr('查看 TCP 连接数'),
  services: tr('查看异常服务数量'),
  reboot: tr('检查系统重启提示'),
  containers: tr('查看 Docker 容器数量'),
  clock: tr('查看系统时间'),
  sessions: tr('查看登录会话数量'),
  disk: tr('检查磁盘空间'),
  load: tr('查看系统负载'),
  uptime: tr('查看运行时间'),
  status: tr('检查 HTTPS 状态'),
}
export const isSSH = (e) => ['ssh', 'key'].includes(e.kind)
export const groups = {
  [tr('系统性能')]: [
    'load',
    'uptime',
    'cpu',
    'cores',
    'memory',
    'swap',
    'processes',
  ],
  [tr('磁盘与存储')]: ['disk', 'inode', 'storage'],
  [tr('网络与会话')]: ['traffic', 'tcp', 'sessions'],
  [tr('服务与维护')]: ['services', 'containers', 'clock', 'reboot'],
}
export function allowedTasks(e) {
  if (isSSH(e) && e.full === true) return ['shell']
  const chosen = e.allowed ?? [e.task]
  return options(e).filter((t) => chosen.includes(t))
}
export function options(e) {
  return isSSH(e)
    ? [
        'disk',
        ...Object.values(groups)
          .flat()
          .filter((t) => t !== 'disk'),
      ]
    : ['login', 'api'].includes(e.kind)
      ? ['status']
      : []
}
export function validate(e, probing = false) {
  if (
    !Object.hasOwn(kinds, e.kind) ||
    !Object.hasOwn(modes, e.mode) ||
    !e.name?.trim() ||
    !e.secret
  )
    throw Error(tr('请填写名称和密钥内容'))
  if (e.mode === 'private') return
  if (!(isSSH(e) && e.task === 'shell') && !options(e).includes(e.task))
    throw Error(tr('不支持此操作'))
  if (isSSH(e)) {
    if (
      !/^[a-zA-Z0-9._-]+$/.test(e.target) ||
      !e.user ||
      !/^[0-9]{1,5}$/.test(e.port) ||
      +e.port < 1 ||
      +e.port > 65535
    )
      throw Error(tr('请检查主机名、用户名和端口'))
    if (!probing && !/^SHA256:[A-Za-z0-9+/]{43}$/.test(e.pin))
      throw Error(tr('请填写已核对的 SSH 主机指纹，例如 SHA256:…'))
  } else {
    let u
    try {
      u = new URL(e.target)
    } catch {
      throw Error(tr('请输入有效的 HTTPS 地址'))
    }
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.hash ||
      u.search ||
      /[\r\n]/.test(e.secret)
    )
      throw Error(tr('仅支持无查询参数和内嵌账号的 HTTPS 地址'))
    if (e.kind === 'login' && (!e.user || e.user.includes(':')))
      throw Error(tr('请检查用户名'))
  }
}
export const exposed = (e) => ({
  projects: e.projects || [],
  id: e.id,
  name: e.name,
  task: e.task,
  mode: e.mode,
})

export function validCommand(cmd) {
  return (
    typeof cmd === 'string' &&
    !!cmd.trim() &&
    cmd.length <= 8192 &&
    !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(
      cmd,
    )
  )
}

export function sudoArgs(command) {
  if (!validCommand(command) || command.includes('\n')) return null
  const match = command
    .trim()
    .match(
      /^(?:\/usr\/bin\/)?sudo[ \t]+(?:-S[ \t]+(?:-p[ \t]+(?:''|"")[ \t]+)?)?(?:--[ \t]+)?([a-zA-Z0-9_./][a-zA-Z0-9_./+-]*(?:[ \t]+[a-zA-Z0-9_./+:=@,%~-]+)*)$/,
    )
  return match ? match[1].split(/[ \t]+/) : null
}
