// 从 Claude CLI 读取模型别名、版本和推理档位，缓存 1 小时。
import { spawn } from 'node:child_process'
import os from 'node:os'
import { translateUI } from './i18n.mjs'
const versionName = (id) => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id || '')
  return m && m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] ? '.' + m[3] : '')
}
// CLI 查询失败时使用。
const fallback = ['default', 'sonnet', 'opus', 'haiku'].map((id, i) => ({
  id,
  name: ['', 'Sonnet', 'Opus', 'Haiku'][i],
  levels: ['low', 'medium', 'high', 'xhigh', 'max'],
}))
// 只列别名（当前各系列），带完整版本号的旧模型不列。
function listed(models) {
  return models
    .filter((m) => m.value && !m.value.startsWith('claude-'))
    .map((m) => ({
      id: m.value,
      name:
        (versionName(m.resolvedModel) || m.displayName || m.value) +
        (m.value.includes('[1m]') ? ' (1M)' : ''),
      levels: m.supportedEffortLevels?.length ? m.supportedEffortLevels : ['none'],
    }))
}
// 缓存不含界面语言，返回时按请求语言生成名称。
const format = (models) =>
  models.map(({ id, name, levels }) => ({
    id,
    label:
      id === 'default'
        ? translateUI('自动选择') + (name ? ' (' + name + ')' : '')
        : name,
    levels,
  }))
function query() {
  return new Promise((resolve) => {
    const child = spawn(
      'claude',
      ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
      { cwd: os.homedir(), stdio: ['pipe', 'pipe', 'ignore'] },
    )
    let buffer = ''
    const done = (names) => {
      clearTimeout(timer)
      child.kill()
      resolve(names)
    }
    const timer = setTimeout(done, 15000, [])
    child.on('error', () => done([]))
    child.on('close', () => done([]))
    child.stdin.on('error', () => {})
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        let x
        try {
          x = JSON.parse(line)
        } catch {
          continue
        }
        if (x.type !== 'control_response') continue
        done(listed(x.response?.response?.models || []))
      }
    })
    child.stdin.write(
      JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } }) + '\n',
    )
  })
}
let cache,
  good,
  expires = 0
// 过期后先给上次的结果，后台刷新；wait 限制首次读取让页面等多久。
export function claudeModels(wait) {
  if (Date.now() > expires) {
    expires = Date.now() + 3600000
    cache = query().then((models) => {
      if (models.length) return (good = models)
      expires = Date.now() + 60000
      return good || fallback
    })
  }
  if (good) return Promise.resolve(good).then(format)
  if (!wait) return cache.then(format)
  return Promise.race([
    cache,
    new Promise((r) => setTimeout(r, wait, fallback).unref()),
  ]).then(format)
}
