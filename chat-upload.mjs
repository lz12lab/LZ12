// Resumable chunked uploads: the server resumes from the bytes it already holds.
// Chat attachments move into <project>/LZ12/Attachments on send; file manager uploads move
// into the chosen folder once complete.
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { translateUI } from './i18n.mjs'

export const MAX_FILE = 2 * 1024 * 1024 * 1024
// Larger images are passed to assistants by path only, to stay within request limits
export const MAX_INLINE_IMAGE = 5 * 1024 * 1024
const KEEP = 3 * 86400000

export function chatUploads(dir, folder = 'partial', max = MAX_FILE) {
  const root = dir + '/' + folder
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const writing = new Map(),
    cancelled = new Set()
  function file(id) {
    if (typeof id !== 'string' || !/^[a-f0-9-]{8,80}$/.test(id))
      throw Error(translateUI('上传编号无效'))
    return root + '/' + id
  }
  function received(id) {
    try {
      return fs.statSync(file(id)).size
    } catch (e) {
      if (e.code === 'ENOENT') return -1
      throw e
    }
  }
  function purge() {
    for (const name of fs.readdirSync(root))
      if (
        !writing.has(name) &&
        Date.now() - fs.statSync(root + '/' + name).mtimeMs > KEEP
      )
        fs.rmSync(root + '/' + name, { force: true })
  }
  purge()
  setInterval(purge, 3600000).unref()
  // A dropped connection can leave the old request open; end it before appending
  async function release(id) {
    const old = writing.get(id)
    if (!old) return
    old.req.destroy()
    await old.done
  }
  return {
    async status(id) {
      file(id)
      cancelled.delete(id)
      await release(id)
      return { offset: received(id) }
    },
    async remove(id) {
      file(id)
      cancelled.add(id)
      await release(id)
      fs.rmSync(file(id), { force: true })
      return {}
    },
    async append(req, url) {
      const id = url.searchParams.get('id'),
        target = file(id),
        offset = Number(url.searchParams.get('offset')),
        size = Number(url.searchParams.get('size'))
      if (!Number.isSafeInteger(size) || size < 0 || size > max)
        throw Error(translateUI('单个文件不能超过 2 GB'))
      await release(id)
      if (cancelled.has(id)) {
        req.resume()
        return { offset: -1 }
      }
      const have = Math.max(received(id), 0)
      if (offset !== have || have > size) {
        if (have > size) fs.rmSync(target, { force: true })
        req.resume()
        return { offset: have > size ? 0 : have }
      }
      let total = have
      const limit = new Transform({
        transform(chunk, _, next) {
          total += chunk.length
          if (total > size) next(Error(translateUI('上传内容超出文件大小')))
          else next(null, chunk)
        },
      })
      const done = pipeline(
        req,
        limit,
        fs.createWriteStream(target, { flags: 'a', mode: 0o600 }),
      )
      writing.set(id, { req, done: done.catch(() => {}) })
      try {
        await done
      } finally {
        writing.delete(id)
      }
      return { offset: total }
    },
    // Only complete files can be sent with a message
    claim(id, size) {
      if (writing.has(id) || received(id) !== size)
        throw Error(translateUI('附件没有传完或已过期，请重新添加'))
      return file(id)
    },
    move(from, to) {
      try {
        fs.renameSync(from, to)
      } catch (e) {
        if (e.code !== 'EXDEV') throw e
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
        fs.rmSync(from)
      }
    },
  }
}
