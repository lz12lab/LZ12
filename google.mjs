import { translateUI } from './i18n.mjs'
import { randomBytes, createHash } from 'node:crypto'
import http from 'node:http'
const scopes = {
  gmail: ['gmail.readonly', 'gmail.send'],
  drive: ['drive.readonly', 'drive.file'],
  calendar: ['calendar.events.readonly', 'calendar.events'],
}
export const google = Object.keys(scopes)
const id = () => randomBytes(32).toString('base64url')
const redirect = 'http://127.0.0.1:34129/callback'
async function exchange(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams(params),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!r.ok)
    throw Error(
      translateUI('Google 授权失败或已过期，请检查客户端设置并重新授权'),
    )
  const v = await r.json()
  if (!v.access_token) throw Error(translateUI('未取得访问令牌'))
  return {
    token: v.access_token,
    expires: Date.now() + v.expires_in * 1000,
    ...(v.refresh_token ? { refresh: v.refresh_token } : {}),
  }
}
export async function refresh(c) {
  if (c.expires && c.expires < Date.now() + 90000) {
    if (!c.refresh) throw Error(translateUI('授权已过期，请重新连接'))
    Object.assign(
      c,
      await exchange({
        client_id: c.client,
        client_secret: c.secret,
        grant_type: 'refresh_token',
        refresh_token: c.refresh,
      }),
    )
  }
}
let cancel
export async function authorize(c, save) {
  if (
    !google.includes(c.kind) ||
    !c.client?.endsWith('.apps.googleusercontent.com') ||
    !c.secret
  )
    throw Error(translateUI('需要 Google 桌面应用的客户端 ID 和密钥'))
  cancel?.()
  const state = id(),
    verifier = id(),
    params = {
      client_id: c.client,
      redirect_uri: redirect,
      response_type: 'code',
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      scope: scopes[c.kind]
        .slice(0, c.write ? 2 : 1)
        .map((s) => 'https://www.googleapis.com/auth/' + s)
        .join(' '),
    }
  let used = false
  const listener = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    const url = new URL(req.url, redirect)
    if (
      used ||
      req.headers.host !== '127.0.0.1:34129' ||
      url.pathname !== '/callback' ||
      url.searchParams.get('state') !== state
    )
      return res.writeHead(400).end('Invalid request')
    used = true
    try {
      const code = url.searchParams.get('code')
      if (!code) throw Error()
      const tokens = await exchange({
        client_id: c.client,
        client_secret: c.secret,
        code_verifier: verifier,
        redirect_uri: redirect,
        grant_type: 'authorization_code',
        code,
      })
      if (cancel !== stop) throw Error()
      await save({ ...c, ...tokens })
      res.end(translateUI('授权完成，请返回 LZ12。'))
    } catch {
      res
        .writeHead(400)
        .end(translateUI('授权失败或已取消，请返回 LZ12 重试。'))
    } finally {
      stop()
    }
  })
  const stop = () => {
    clearTimeout(timer)
    listener.close()
    if (cancel === stop) cancel = null
  }
  const timer = setTimeout(stop, 300000).unref()
  cancel = stop
  await new Promise((ok, bad) =>
    listener
      .once('error', () => {
        stop()
        bad(Error(translateUI('本机 34129 端口不可用')))
      })
      .listen(34129, '127.0.0.1', ok),
  )
  return {
    url:
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams(params),
  }
}
const mail = 'https://gmail.googleapis.com/gmail/v1/users/me/',
  drive = 'https://www.googleapis.com/drive/v3/files',
  events = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const defs = {
  gmail: [
    [
      'search',
      'Search Gmail with a Gmail query. Returns message IDs.',
      'query',
      (a) => [mail + 'messages?maxResults=20&q=' + encodeURIComponent(a.query)],
    ],
    [
      'read',
      'Get Gmail message by ID.',
      'id',
      (a) => [mail + 'messages/' + part(a.id)],
    ],
    [
      'send',
      'Send plain text email to one recipient.',
      'to subject body',
      (a) => {
        if (!/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(a.to))
          throw Error(translateUI('收件人无效'))
        return [
          mail + 'messages/send',
          {
            raw: Buffer.from(
              'To: ' +
                a.to +
                '\r\nSubject: =?UTF-8?B?' +
                Buffer.from(a.subject).toString('base64') +
                '?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' +
                Buffer.from(a.body).toString('base64'),
            ).toString('base64url'),
          },
        ]
      },
      true,
    ],
  ],
  drive: [
    [
      'search',
      'Search Drive by file name or pass empty string.',
      'query',
      (a) => [
        drive +
          '?fields=nextPageToken,files(id,name,mimeType,webViewLink)&q=' +
          encodeURIComponent(
            "trashed = false and name contains '" +
              a.query.replaceAll('\\', '\\\\').replaceAll("'", "\\'") +
              "'",
          ),
      ],
    ],
    [
      'read',
      'Read plain text from an uploaded text file.',
      'id',
      (a) => [drive + '/' + part(a.id) + '?alt=media'],
    ],
    [
      'export',
      'Export a Google Doc as plain text.',
      'id',
      (a) => [drive + '/' + part(a.id) + '/export?mimeType=text%2Fplain'],
    ],
    [
      'create',
      'Create a new Drive folder.',
      'name',
      (a) => [
        drive,
        { name: a.name, mimeType: 'application/vnd.google-apps.folder' },
      ],
      true,
    ],
  ],
  calendar: [
    [
      'events',
      'List primary calendar events, RFC3339 timestamps with offset.',
      'start end',
      (a) => [
        events +
          '?' +
          new URLSearchParams({
            timeMin: a.start,
            timeMax: a.end,
            singleEvents: 'true',
            orderBy: 'startTime',
            maxResults: '30',
          }),
      ],
    ],
    [
      'create',
      'Create a primary calendar event, RFC3339 timestamps with offset.',
      'title start end',
      (a) => [
        events,
        {
          summary: a.title,
          start: { dateTime: a.start },
          end: { dateTime: a.end },
        },
      ],
      true,
    ],
  ],
}
function part(v) {
  if (!/^[a-zA-Z0-9_-]+$/.test(v))
    throw Error(translateUI('文件或邮件编号无效'))
  return v
}
export function catalog(kind) {
  return defs[kind].map(([name, description, keys, , write]) => {
    const required = keys.split(' ')
    return {
      name,
      description,
      annotations: { readOnlyHint: !write },
      inputSchema: {
        type: 'object',
        properties: Object.fromEntries(
          required.map((k) => [k, { type: 'string' }]),
        ),
        required,
        additionalProperties: false,
      },
    }
  })
}
export async function request(c, tool, a) {
  await refresh(c)
  const [url, body] = tool
    ? defs[c.kind].find((d) => d[0] === tool)[3](a)
    : [
        {
          gmail: mail + 'profile',
          drive: drive + '?pageSize=1',
          calendar: events + '?maxResults=1',
        }[c.kind],
      ]
  const r = await fetch(url, {
    headers: {
      authorization: 'Bearer ' + c.token,
      'content-type': 'application/json',
    },
    redirect: 'error',
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
  })
  if (!r.ok) {
    await r.body?.cancel()
    throw Error(
      'Google API ' +
        r.status +
        translateUI('，请检查 API 开通状态、授权范围与参数'),
    )
  }
  if (!tool) {
    await r.body?.cancel()
    return
  }
  let text = ''
  for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
    text += chunk
    if (text.length > 50000) {
      text = text.slice(0, 50000) + '\n[truncated]'
      break
    }
  }
  if (c.kind === 'gmail' && tool === 'read' && !text.endsWith('[truncated]')) {
    const m = JSON.parse(text),
      parts = []
    function read(v) {
      if (v.mimeType === 'text/plain' && v.body?.data)
        parts.push(Buffer.from(v.body.data, 'base64').toString())
      v.parts?.forEach(read)
    }
    read(m.payload)
    text = JSON.stringify({
      headers: m.payload.headers.filter((h) =>
        /^(subject|from|date|to)$/i.test(h.name),
      ),
      snippet: m.snippet,
      body: parts.join('\n'),
    })
  }
  return { content: [{ type: 'text', text }] }
}
