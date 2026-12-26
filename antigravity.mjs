import { translateUI } from './i18n.mjs'
import fs from 'node:fs'
import { stripVTControlCharacters } from 'node:util'

const discovered = new Map()
let catalog,
  expires = 0,
  pendingModels
async function fetchCatalog(exec) {
  const rows = stripVTControlCharacters(await exec('agy', ['models'])).split(
    '\n',
  )
  const models = new Map()
  for (const row of rows) {
    const match = row
      .trim()
      .match(/^((?:gemini|claude|gpt|auto)-[\w.-]+)(?:\s+(.+))?$/i)
    if (!match) continue
    const [, slug, label] = match
    const variant = slug.match(/-(low|medium|high|xhigh|max)$/)
    const id = variant ? slug.slice(0, -variant[0].length) : slug
    if (!models.has(id))
      models.set(id, {
        id,
        label: label?.replace(/\s*\((low|medium|high|xhigh|max)\)$/i, '') || id,
        levels: ['none'],
      })
    if (variant) models.get(id).levels.push(variant[1])
  }
  return models
}
export async function antigravityStatus(exec, sendOnly = false) {
  const fallback = {
    id: 'default',
    label: 'Antigravity · Auto',
    levels: ['none'],
  }
  try {
    await exec('agy', ['login', '--status'])
  } catch (e) {
    discovered.clear()
    catalog = null
    expires = 0
    return {
      agy: false,
      agyInstalled: e.code !== 'ENOENT',
      agyModels: [fallback],
    }
  }
  if (!sendOnly && (!catalog || Date.now() > expires)) {
    pendingModels ??= fetchCatalog(exec)
      .then((m) => {
        catalog = m
        expires = Date.now() + 300000
      })
      .catch(() => {})
      .finally(() => {
        pendingModels = null
      })
    await pendingModels
  }
  const models = new Map(catalog)
  for (const [id, entry] of discovered)
    if (!models.has(id)) models.set(id, entry)
  return {
    agy: true,
    agyInstalled: true,
    agyModels: [fallback, ...models.values()],
  }
}
let quotaQuery
export async function antigravityUsage(exec) {
  quotaQuery ??= exec('agy', ['usage', '--json'])
    .then((raw) => {
      const data = JSON.parse(raw)
      const rows = []
      for (const group of data.command?.data?.groups || []) {
        for (const b of group.buckets || []) {
          if (!Number.isFinite(b.remaining_fraction)) continue
          rows.push({
            group: group.name,
            window: b.window,
            name: b.name,
            percent: Math.round(b.remaining_fraction * 1000) / 10,
            reset: b.reset_time,
          })
        }
      }
      if (!rows.length) throw Error('No quota data')
      return { rows }
    })
    .catch((e) => ({
      error:
        e.code === 'ENOENT'
          ? 'missing'
          : /sign in|signed in/i.test(e.stderr || '')
            ? 'login'
            : 'unavailable',
    }))
    .finally(() => {
      quotaQuery = null
    })
  return quotaQuery
}
const flatten = (opts = []) =>
  opts.flatMap((x) => (x.options ? flatten(x.options) : [x]))
function learn(config) {
  const choices = flatten(config.find((x) => x.id === 'model')?.options)
  if (choices.length) {
    discovered.clear()
    for (const o of choices)
      if (o.value && o.value !== 'default')
        discovered.set(o.value, {
          id: o.value,
          label: o.name || o.value,
          levels: ['none'],
        })
  }
  const current = discovered.get(
    config.find((x) => x.id === 'model')?.currentValue,
  )
  if (current) {
    const levels = flatten(
      config.find((x) => x.id === 'thought_level')?.options,
    )
      .map((x) => level(x))
      .filter((x) => ['low', 'medium', 'high', 'xhigh', 'max'].includes(x))
    current.levels = ['none', ...new Set(levels)]
  }
}
function level(o) {
  return String(o.name || o.value)
    .toLowerCase()
    .replace(/^extra(?: high)?$/, 'xhigh')
}
export function acpClient({
  chat,
  opts,
  send,
  emit,
  ask,
  update,
  done,
  ready,
  servers,
  instructions,
  custom,
}) {
  const agent = custom ? translateUI('自定义模型') : 'Antigravity'
  let seq = 0,
    block = 0,
    streaming = false,
    latest = 0,
    steered = false
  const requests = new Map()
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      requests.set(id, { resolve, reject })
      send({ jsonrpc: '2.0', id, method, params })
    })
  }
  function receive(x) {
    if (!x.method) {
      const req = requests.get(x.id)
      if (!req) return
      requests.delete(x.id)
      if (x.error)
        req.reject(
          Error(
            x.error.code === -32000 && !custom
              ? 'Sign in with agy login --no-browser'
              : String(
                  (custom && x.error.data?.message) ||
                    x.error.message ||
                    agent + ' error',
                ).slice(0, 500),
          ),
        )
      else req.resolve(x.result)
      return
    }
    const p = x.params || {}
    if (x.id != null) {
      const cancel = () =>
        send({
          jsonrpc: '2.0',
          id: x.id,
          result: { outcome: { outcome: 'cancelled' } },
        })
      if (x.method !== 'session/request_permission')
        return send({
          jsonrpc: '2.0',
          id: x.id,
          error: { code: -32601, message: 'Unsupported method' },
        })
      if (
        !streaming ||
        p.sessionId !== chat.native ||
        opts.mode === 'read' ||
        opts.review ||
        opts.plan
      )
        return cancel()
      const allow = p.options?.find((o) => o.kind === 'allow_once')
      if (!allow) return cancel()
      const title = String(p.toolCall?.title || 'Antigravity')
      return ask(
        title + ' ' + JSON.stringify(p.toolCall?.rawInput || {}).slice(0, 1500),
        (yes) => {
          if (yes !== true) {
            const reject =
              custom && p.options?.find((o) => o.kind === 'reject_once')
            if (!reject) return cancel()
            // OpenCode ends the turn silently after a rejection.
            send({
              jsonrpc: '2.0',
              id: x.id,
              result: {
                outcome: { outcome: 'selected', optionId: reject.optionId },
              },
            })
            return emit('reject-' + x.id, 'note', title, false, {
              label: translateUI('已拒绝'),
            })
          }
          send({
            jsonrpc: '2.0',
            id: x.id,
            result: {
              outcome: { outcome: 'selected', optionId: allow.optionId },
            },
          })
        },
      )
    }
    if (
      x.method !== 'session/update' ||
      !streaming ||
      p.sessionId !== chat.native
    )
      return
    const u = p.update || {}
    // Start a new bubble when the reply turns to a mid-turn message.
    if (steered && u.sessionUpdate === 'agent_thought_chunk') {
      steered = false
      block++
    }
    if (
      (opts.team || custom) &&
      u.sessionUpdate === 'usage_update' &&
      Number.isFinite(u.used)
    ) {
      chat.usage = u.used
      if (custom) chat.context = u.size || undefined
    }
    if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text')
      emit('agy-' + block, 'assistant', u.content.text, true)
    if (
      u.sessionUpdate === 'tool_call' ||
      u.sessionUpdate === 'tool_call_update'
    ) {
      if (u.sessionUpdate === 'tool_call') block++
      const extra = { status: u.status || 'running' }
      if (u.title) extra.label = u.title
      emit('tool-' + u.toolCallId, 'tool', '', false, extra)
    }
    if (u.sessionUpdate === 'config_option_update') learn(u.configOptions || [])
  }
  // agy folds a prompt sent mid-turn into the running work and resolves the
  // earlier request at once, so only the newest request ends the turn.
  async function ask_agent(content) {
    const n = ++latest
    let r
    try {
      r = await rpc('session/prompt', { sessionId: chat.native, prompt: content })
    } catch (e) {
      if (n === latest) throw e
      return
    }
    if (n !== latest) return
    streaming = false
    done(
      r.stopReason === 'end_turn'
        ? undefined
        : agent + ': ' + (r.stopReason || 'incomplete'),
    )
  }
  function steer(text) {
    if (!streaming) throw Error('当前还不能插话')
    steered = true
    ask_agent([{ type: 'text', text }]).catch((e) => done(e.message))
  }
  const images = () =>
    opts.files
      .filter((f) => f.image)
      .map((f) => ({
        type: 'image',
        data: fs.readFileSync(f.path, 'base64'),
        mimeType: f.mime,
      }))
  async function run(prompt) {
    const info = await rpc('initialize', {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: 'LZ12', version: '1.2.0' },
    })
    const args = {
      cwd: chat.path,
      mcpServers: Object.entries(servers).map(([name, s]) => ({
        name,
        ...s,
        env: [],
      })),
    }
    const method = chat.fork
      ? 'session/fork'
      : chat.native
        ? 'session/resume'
        : 'session/new'
    const result = await rpc(method, {
      ...args,
      ...(chat.fork || chat.native
        ? { sessionId: chat.fork || chat.native }
        : {}),
    })
    const sessionId = result.sessionId || chat.native
    if (!sessionId) throw Error('Missing ' + agent + ' session ID')
    chat.native = sessionId
    delete chat.fork
    update()
    let config = result.configOptions || []
    const set = async (configId, value) => {
      const r = await rpc('session/set_config_option', {
        sessionId,
        configId,
        value,
      })
      config = r.configOptions || config
    }
    if (custom) {
      custom.cleanup()
      await set('model', custom.model)
      const content = [
        {
          type: 'text',
          text:
            instructions +
            '\n\n' +
            (opts.plan ? translateUI('请只制定计划，不要修改任何内容。\n') : '') +
            prompt,
        },
      ]
      if (info.agentCapabilities?.promptCapabilities?.image)
        content.push(...images())
      ready()
      streaming = true
      return ask_agent(content)
    }
    const model = config.find((x) => x.id === 'model')
    if (opts.model !== 'default' && model?.currentValue !== opts.model) {
      const picked = flatten(model?.options).find(
        (o) => o.value === opts.model || o.name === opts.model,
      )
      if (!picked) throw Error('Model unavailable. Refresh Antigravity models.')
      await set('model', picked.value)
    }
    learn(config)
    const thought = config.find((x) => x.id === 'thought_level')
    const effort = flatten(thought?.options).find(
      (o) => level(o) === opts.effort,
    )
    if (
      effort &&
      opts.effort !== 'none' &&
      thought.currentValue !== effort.value
    )
      await set('thought_level', effort.value)
    const mode =
      opts.plan || opts.review || opts.mode === 'read'
        ? 'plan'
        : opts.mode === 'full'
          ? 'default'
          : opts.reviewer === 'edits'
            ? 'accept-edits'
            : opts.reviewer === 'auto'
              ? 'auto'
              : 'default'
    if (
      (result.modes?.currentModeId ||
        config.find((x) => x.id === 'mode')?.currentValue) !== mode
    )
      await rpc('session/set_mode', { sessionId, modeId: mode })
    const content = [{ type: 'text', text: instructions + '\n\n' + prompt }]
    if (info.agentCapabilities?.promptCapabilities?.image)
      content.push(...images())
    ready()
    streaming = true
    await ask_agent(content)
  }
  return { receive, run, steer }
}
