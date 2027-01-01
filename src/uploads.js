// Chunked uploads with progress; after a disconnect they resume from the bytes the server holds.
import { useEffect, useState } from 'react'
import { language } from './i18n.mjs'

export const MAX_FILE = 2 * 1024 * 1024 * 1024
const CHUNK = 8 * 1024 * 1024
const jobs = new WeakMap(),
  listeners = new Set()
const notify = () => listeners.forEach((f) => f())

export function useUploads() {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    listeners.add(f)
    return () => listeners.delete(f)
  }, [])
  return (file) => jobs.get(file)
}

export const sameFile = (a, b) =>
  a.name === b.name && a.size === b.size && a.lastModified === b.lastModified

// The same file always gets the same ID, so reselecting it after a reload resumes it.
// (crypto.subtle is unavailable over plain http.)
async function identify(file, key = '') {
  const edge = 65536
  const parts = [
    new TextEncoder().encode(
      file.name + '|' + file.size + '|' + file.lastModified + '|' + key,
    ),
  ]
  for (const blob of [file.slice(0, edge), file.slice(-edge)])
    parts.push(new Uint8Array(await blob.arrayBuffer()))
  let a = 0x811c9dc5,
    b = 0x01000193
  for (const part of parts)
    for (const x of part) {
      a = Math.imul(a ^ x, 0x01000193)
      b = Math.imul(b ^ x, 0x85ebca6b)
    }
  return (
    [a, b].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('') +
    '-' +
    file.size.toString(16)
  )
}

function request(job, method, query, body, progress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    job.xhr = x
    let stall
    const watch = () => {
      clearTimeout(stall)
      stall = setTimeout(() => x.abort(), 45000)
    }
    x.open(method, job.base + '?' + new URLSearchParams(query))
    x.setRequestHeader('X-LZ12', '1')
    x.setRequestHeader('X-LZ12-Language', language)
    x.upload.onprogress = (e) => {
      watch()
      progress?.(e.loaded)
    }
    x.onloadend = () => {
      clearTimeout(stall)
      let data
      try {
        data = JSON.parse(x.responseText)
      } catch {}
      if (x.status === 401) location.reload()
      if (x.status === 200 && data) return resolve(data)
      const error = Error(data?.error || '')
      error.fatal = x.status === 400 && !!data?.error
      reject(error)
    }
    watch()
    x.send(body)
  })
}

const pause = (job, ms) =>
  new Promise((resolve) => {
    const go = () => {
      clearTimeout(timer)
      window.removeEventListener('online', go)
      resolve()
    }
    const timer = setTimeout(go, ms)
    window.addEventListener('online', go)
    job.wake = go
  })

async function run(file, job) {
  let failures = 0
  while (!job.cancelled) {
    try {
      job.id ??= await identify(file, job.key)
      let { offset } = await request(job, 'GET', { id: job.id, ...job.target })
      while (!job.cancelled && offset !== file.size) {
        const from = Math.max(offset, 0)
        Object.assign(job, { status: 'uploading', sent: from })
        notify()
        ;({ offset } = await request(
          job,
          'POST',
          { id: job.id, offset: from, size: file.size },
          file.slice(from, from + CHUNK),
          (n) => {
            job.sent = Math.min(from + n, file.size)
            notify()
          },
        ))
        failures = 0
      }
      if (job.cancelled) return
      Object.assign(job, { status: 'saving', sent: file.size })
      notify()
      await job.commit?.(job)
      job.status = 'done'
      return notify()
    } catch (e) {
      if (job.cancelled) return
      if (e.fatal) {
        Object.assign(job, { status: 'error', error: e.message })
        return notify()
      }
      job.status = 'waiting'
      notify()
      await pause(job, Math.min(1000 * 2 ** failures++, 15000))
    }
  }
}

export function startUpload(file) {
  stop(file)
  const job = { status: 'uploading', sent: 0, base: '/upload-chat' }
  jobs.set(file, job)
  run(file, job)
  notify()
}

function stop(file) {
  const job = jobs.get(file)
  if (!job) return
  job.cancelled = true
  job.xhr?.abort()
  job.wake?.()
  return job
}

export function cancelUpload(file) {
  const job = stop(file)
  jobs.delete(file)
  if (job?.id)
    fetch(job.base + '?' + new URLSearchParams({ id: job.id }), {
      method: 'DELETE',
      headers: { 'X-LZ12': '1' },
    }).catch(() => {})
}

export const uploadRef = (file) => {
  const job = jobs.get(file)
  return job?.status === 'done'
    ? { name: file.name, mime: file.type, size: file.size, upload: job.id }
    : null
}

// File manager queue: one file at a time, and it keeps going when the panel is closed
let queue = [],
  finished = 0,
  active = null

async function commit(job) {
  const r = await fetch(
    '/upload?' +
      new URLSearchParams({ ...job.target, id: job.id, size: job.size }),
    { method: 'POST', headers: { 'X-LZ12': '1', 'X-LZ12-Language': language } },
  )
  if (r.ok) return
  const error = Error((await r.json().catch(() => null))?.error || '')
  error.fatal = r.status === 400
  throw error
}

function next() {
  if (active) return
  const item = queue.find((x) => !jobs.get(x.file))
  if (!item) return notify()
  const { file, path } = item
  const job = {
    status: 'uploading',
    sent: 0,
    base: '/upload-file',
    target: { path, name: file.name },
    key: path,
    size: file.size,
    commit,
  }
  jobs.set(file, job)
  active = job
  run(file, job).finally(() => {
    if (active === job) active = null
    if (job.status === 'done') {
      queue = queue.filter((x) => x !== item)
      jobs.delete(file)
      finished++
    }
    next()
  })
  notify()
}

export function addDriveUploads(files, path) {
  for (const file of files)
    if (!queue.some((x) => x.path === path && sameFile(x.file, file)))
      queue = [...queue, { file, path }]
  next()
}

export function cancelDriveUpload(item) {
  queue = queue.filter((x) => x !== item)
  cancelUpload(item.file)
  notify()
}

export function retryDriveUpload(item) {
  jobs.delete(item.file)
  next()
}

export function useDriveUploads() {
  const job = useUploads()
  return {
    items: queue.map((x) => ({ ...x, item: x, job: job(x.file) })),
    finished,
  }
}
