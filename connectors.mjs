import { translateUI } from './i18n.mjs'
import fs from 'node:fs'
import {
  randomBytes,
  randomUUID,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { google, authorize, catalog, request } from './google.mjs'
function check(ok, m = translateUI('连接器参数无效')) {
  if (!ok) throw Error(m)
}
function address(c) {
  if (c.kind === 'github') return 'https://api.githubcopilot.com/mcp/'
  const url = new URL(c.url)
  check(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.search,
    translateUI('请填写不含密钥、查询参数的 HTTPS MCP 地址'),
  )
  return url.href
}
async function remote(c, work) {
  const client = new Client({ name: 'lz12', version: '1.0.0' })
  const url = address(c)
  const headers = c.token
    ? {
        [c.header]:
          c.header === 'Authorization' ? 'Bearer ' + c.token : c.token,
      }
    : {}
  if (c.kind === 'github' && !c.write) headers['X-MCP-Readonly'] = 'true'
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    fetch: (u, opts) => {
      check(new URL(u).href === url, translateUI('MCP 请求地址已改变'))
      return fetch(u, {
        ...opts,
        redirect: 'error',
        signal: AbortSignal.any([
          AbortSignal.timeout(30000),
          ...(opts?.signal ? [opts.signal] : []),
        ]),
      })
    },
    requestInit: { headers, redirect: 'error' },
  })
  try {
    await client.connect(transport, { timeout: 16000 })
    return await work(client)
  } catch {
    throw Error(
      translateUI('MCP 连接或调用失败，请检查地址、令牌、工具参数与服务权限'),
    )
  } finally {
    await client.close().catch(() => {})
  }
}
async function discover(c) {
  if (google.includes(c.kind)) {
    await request(c)
    return catalog(c.kind)
  }
  return remote(c, async (client) => {
    const tools = []
    let cursor,
      pages = 0
    do {
      check(++pages <= 20)
      const page = await client.listTools({ cursor })
      tools.push(...page.tools)
      cursor = page.nextCursor
      check(tools.length <= 500)
    } while (cursor)
    return tools
  })
}
function usable(c, t, read = false) {
  return (c.write && !read) || t.annotations?.readOnlyHint === true
}
export function connectors(dir) {
  const file = dir + '/connectors.enc',
    keyFile = dir + '/connectors.key'
  let entries = []
  function key() {
    if (!fs.existsSync(keyFile) && !fs.existsSync(file))
      fs.writeFileSync(keyFile, randomBytes(32), { mode: 0o600, flag: 'wx' })
    return fs.readFileSync(keyFile)
  }
  let locked = false
  if (fs.existsSync(file))
    try {
      const raw = fs.readFileSync(file)
      const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12))
      d.setAuthTag(raw.subarray(12, 28))
      entries = JSON.parse(
        Buffer.concat([d.update(raw.subarray(28)), d.final()]),
      )
    } catch {
      locked = true
    }
  function save(next) {
    check(!locked, translateUI('凭据库无法读取，请先恢复密钥'))
    const iv = randomBytes(12),
      enc = createCipheriv('aes-256-gcm', key(), iv)
    const data = Buffer.concat([enc.update(JSON.stringify(next)), enc.final()])
    const tmp = file + '.' + randomUUID()
    fs.writeFileSync(tmp, Buffer.concat([iv, enc.getAuthTag(), data]), {
      mode: 0o600,
      flag: 'wx',
    })
    fs.renameSync(tmp, file)
    entries = next
  }
  function list(p) {
    return entries.map((c) => ({
      id: c.id,
      kind: c.kind,
      name: c.name,
      host: c.url ? new URL(c.url).hostname : undefined,
      enabled: c.enabled,
      global: !c.path,
      here: !c.path || c.path === p,
      write: c.write,
      tools: c.tools.filter((t) => usable(c, t)).map((t) => t.name),
    }))
  }
  async function manage(p, b) {
    check(!locked, translateUI('凭据库无法读取，请先恢复密钥'))
    const existing = entries.find((c) => c.id === b.id)
    if (b.op === 'add' || b.op === 'oauth') {
      const kind = b.kind
      check([...google, 'github', 'mcp'].includes(kind))
      const c = {
        kind,
        id: randomUUID(),
        name: b.name?.trim() || kind,
        path: b.global === true ? '' : p,
        enabled: true,
        write: b.write === true,
        header:
          kind === 'mcp' && b.header === 'X-API-Key'
            ? 'X-API-Key'
            : 'Authorization',
      }
      check(
        /^[a-zA-Z][\w-]{0,19}$/.test(c.name),
        translateUI(
          '名称须以英文字母开头，可含数字、下划线或短横线，最多 20 位',
        ),
      )
      const unique = () =>
        check(
          !entries.some((v) => v.name.toLowerCase() === c.name.toLowerCase()),
          translateUI('此名称已使用，请换一个名称'),
        )
      unique()
      async function add(item) {
        item.tools = await discover(item)
        check(
          item.tools.some((t) => usable(item, t)),
          translateUI('没有适用的工具，只读模式需要服务声明只读工具'),
        )
        unique()
        save([...entries, item])
      }
      if (b.op === 'oauth')
        return authorize(
          { ...c, client: b.client?.trim(), secret: b.secret?.trim() },
          add,
        )
      c.token = b.token?.trim() || ''
      check(kind === 'mcp' || c.token, translateUI('请填写访问令牌'))
      if (kind === 'mcp') c.url = address({ kind, url: b.url })
      await add(c)
    } else if (b.op !== 'list') {
      check(existing, translateUI('连接器不存在'))
      if (b.op === 'remove') save(entries.filter((v) => v !== existing))
      else {
        const c = { ...existing }
        if (b.op === 'test') c.tools = await discover(c)
        else if (b.op === 'enable') c.enabled = b.value === true
        else if (b.op === 'scope') c.path = b.global === true ? '' : p
        else throw Error(translateUI('不支持的操作'))
        check(entries.includes(existing), translateUI('配置已更改'))
        save(entries.map((v) => (v === existing ? c : v)))
      }
    }
    return { items: list(p) }
  }
  function session(p, read) {
    const map = new Map()
    for (const c of entries.filter(
      (c) => c.enabled && (!c.path || c.path === p),
    )) {
      for (const t of c.tools.filter((t) => usable(c, t, read))) {
        const name = c.name + '__' + t.name
        if (/^[\w-]{1,64}$/.test(name) && !map.has(name))
          map.set(name, { c, t })
      }
    }
    if (!map.size) return
    const live = (c) => entries.includes(c) && c.enabled
    return async (b, approve) => {
      if (b.method === 'tools/list')
        return {
          tools: [...map]
            .filter(([, v]) => live(v.c))
            .map(([name, { t }]) => ({
              name,
              description: t.description || t.name,
              inputSchema: t.inputSchema,
              annotations: {
                readOnlyHint: t.annotations?.readOnlyHint === true,
              },
            })),
        }
      const v = map.get(b.name)
      check(v && live(v.c), translateUI('工具未启用或配置已变化'))
      const { c, t } = v,
        a = b.arguments || {}
      if (!t.annotations?.readOnlyHint || c.kind === 'mcp') {
        const message = JSON.stringify(a)
        check(message.length <= 12000, translateUI('审批内容过长，请缩短操作'))
        check(
          await approve(
            translateUI('连接器 ') +
              b.name +
              translateUI(' 请求') +
              (t.annotations?.readOnlyHint
                ? translateUI('调用')
                : translateUI('写入')) +
              '\n' +
              message,
          ),
          translateUI('操作未获批准'),
        )
      }
      check(live(c), translateUI('连接器已关闭'))
      if (google.includes(c.kind)) {
        for (const k of t.inputSchema.required) check(typeof a[k] === 'string')
        return request(c, t.name, a)
      }
      const r = await remote(c, (client) =>
        client.callTool({ name: t.name, arguments: a }),
      )
      return {
        isError: !!r.isError,
        content: r.content.filter(
          (x) => x.type === 'text' || x.type === 'image',
        ),
      }
    }
  }
  return { manage, session }
}
