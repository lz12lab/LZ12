import { translateUI } from './i18n.mjs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
function assert(ok, why = translateUI('路径无效')) {
  if (!ok) throw Error(why)
}
function leaf(n) {
  assert(
    typeof n === 'string' &&
      n.trim() &&
      !['.', '..'].includes(n) &&
      !/[\/\x00-\x1f]/.test(n),
    translateUI('名称无效'),
  )
  return n
}
function version(s) {
  return [s.ino, s.mtimeMs, s.ctimeMs, s.size].join('-')
}
export function createStorage(home, state) {
  const bin = state + '/trash',
    guard = (p) => {
      assert(
        (p === home || p.startsWith(home + '/')) &&
          p !== state &&
          !p.startsWith(state + '/'),
        translateUI('超出资料空间范围'),
      )
      return p
    }
  async function resolve(file) {
    const p = guard(path.resolve(home, file || '.'))
    if (p === home) return p
    const parent = guard(await fs.realpath(path.dirname(p)))
    assert(parent === path.dirname(p), translateUI('不能进入符号链接'))
    const stat = await fs.lstat(p)
    assert(
      !stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()),
      translateUI('不支持链接或特殊文件'),
    )
    return p
  }
  let serial = Promise.resolve()
  async function move(src, dest) {
    guard(dest)
    await fs.lstat(dest).then(
      () => {
        throw Error(translateUI('目标已存在'))
      },
      (e) => {
        if (e.code !== 'ENOENT') throw e
      },
    )
    await fs.rename(src, dest)
  }
  async function act(b) {
    await fs.mkdir(bin, { recursive: true })
    if (b.op === 'trash') {
      const entries = []
      for (const id of await fs.readdir(bin)) {
        try {
          const meta = JSON.parse(
            await fs.readFile(bin + '/' + id + '/meta', 'utf8'),
          )
          await fs.access(bin + '/' + id + '/data')
          entries.push({ ...meta, id })
        } catch {}
      }
      return { entries: entries.sort((a, b) => b.time - a.time) }
    }
    if (b.op === 'purge') {
      assert(
        b.confirm === true && Array.isArray(b.ids) && b.ids.length > 0,
        translateUI('未确认删除'),
      )
      const ids = [...new Set(b.ids)]
      for (const id of ids) {
        assert(
          typeof id === 'string' &&
            /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id),
          translateUI('回收站编号无效'),
        )
        const root = bin + '/' + id
        assert(
          (await fs.lstat(root)).isDirectory() &&
            (await fs.realpath(root)) === root,
          translateUI('回收站路径异常'),
        )
        assert(
          (await fs.lstat(root + '/meta')).isFile(),
          translateUI('记录异常'),
        )
        await fs.lstat(root + '/data')
      }
      for (const id of ids) {
        const root = bin + '/' + id
        await fs.rm(root + '/data', { recursive: true })
        await fs.unlink(root + '/meta')
        await fs.rmdir(root)
      }
      return { deleted: ids.length }
    }
    if (b.op === 'restore') {
      const root = bin + '/' + leaf(b.id)
      const { src } = JSON.parse(await fs.readFile(root + '/meta', 'utf8'))
      await resolve(path.dirname(src))
      await move(root + '/data', src)
      await fs.unlink(root + '/meta')
      await fs.rmdir(root)
      return { path: path.dirname(src) }
    }
    const p = await resolve(b.path),
      s = await fs.lstat(p)
    if (b.op === 'list') {
      assert(s.isDirectory())
      const entries = []
      for await (const ent of await fs.opendir(p)) {
        if (
          (!b.hidden && ent.name.startsWith('.')) ||
          !(ent.isFile() || ent.isDirectory()) ||
          p + '/' + ent.name === state
        )
          continue
        try {
          const v = await fs.lstat(p + '/' + ent.name)
          entries.push({
            name: ent.name,
            dir: v.isDirectory(),
            size: v.size,
            mtime: v.mtimeMs,
            version: version(v),
          })
        } catch {}
      }
      return {
        path: p,
        entries: entries.sort(
          (a, b) =>
            b.dir - a.dir ||
            a.name.localeCompare(b.name, 'zh', { numeric: true }),
        ),
      }
    }
    if (['folder', 'new', 'upload'].includes(b.op)) {
      assert(s.isDirectory())
      const dest = guard(p + '/' + leaf(b.name))
      if (b.op === 'folder') await fs.mkdir(dest)
      else
        await fs.writeFile(
          dest,
          b.op === 'upload' ? Buffer.from(b.data, 'base64') : '',
          { flag: 'wx' },
        )
      return {}
    }
    if (b.op === 'read') {
      assert(
        s.isFile() && s.size <= 2e6,
        translateUI('仅在线编辑 2 MB 以内的文本文件'),
      )
      const raw = await fs.readFile(p)
      assert(
        !raw.includes(0) && Buffer.from(raw.toString()).equals(raw),
        translateUI('只支持 UTF-8 文本'),
      )
      return { text: raw.toString(), version: version(s) }
    }
    assert(
      p !== home && p !== state && !state.startsWith(p + '/'),
      translateUI('无法移动或修改此目录'),
    )
    assert(
      b.version === version(s),
      translateUI('文件已发生变化，请刷新后重试'),
    )
    if (b.op === 'save') {
      assert(
        s.isFile() &&
          typeof b.text === 'string' &&
          Buffer.byteLength(b.text) <= 2e6,
        translateUI('文件大小超过限制'),
      )
      const tmp = path.dirname(p) + '/.lz12-' + randomUUID()
      try {
        await fs.writeFile(tmp, b.text, { flag: 'wx' })
        await fs.chmod(tmp, s.mode & 0o777)
        assert(
          version(await fs.lstat(p)) === b.version,
          translateUI('磁盘文件已更改'),
        )
        await fs.rename(tmp, p)
      } finally {
        await fs.rm(tmp, { force: true })
      }
      return { version: version(await fs.stat(p)) }
    }
    if (b.op === 'delete') {
      const root = bin + '/' + randomUUID()
      await fs.mkdir(root)
      await fs.writeFile(
        root + '/meta',
        JSON.stringify({ src: p, time: Date.now() }),
      )
      await fs.rename(p, root + '/data')
      return {}
    }
    if (b.op === 'move' || b.op === 'copy') {
      const dest = guard((await resolve(b.dest)) + '/' + leaf(b.name))
      assert(!dest.startsWith(p + '/'))
      if (b.op === 'copy')
        await fs.cp(p, dest, {
          recursive: true,
          errorOnExist: true,
          force: false,
          verbatimSymlinks: true,
          filter: (src) => !src.startsWith(state + '/') && src !== state,
        })
      else await move(p, dest)
      return {}
    }
    throw Error(translateUI('未知操作'))
  }
  async function target(folder, name) {
    const parent = await resolve(folder),
      dest = guard(parent + '/' + leaf(name))
    assert((await fs.lstat(parent)).isDirectory())
    await fs.lstat(dest).then(
      () => {
        throw Error(translateUI('目标已存在'))
      },
      (e) => {
        if (e.code !== 'ENOENT') throw e
      },
    )
    return dest
  }
  return {
    target,
    // Move a finished upload into the folder without replacing anything
    async place(source, folder, name) {
      const dest = await target(folder, name)
      await fs.chmod(source, 0o644)
      try {
        await fs.link(source, dest)
      } catch (e) {
        if (e.code !== 'EXDEV') throw e
        const tmp = path.dirname(dest) + '/.ray-upload-' + randomUUID()
        try {
          await fs.copyFile(source, tmp)
          await fs.link(tmp, dest)
        } finally {
          await fs.rm(tmp, { force: true })
        }
      }
      await fs.rm(source, { force: true })
    },
    action(b) {
      const r = serial.then(() => act(b))
      serial = r.catch(() => {})
      return r
    },
    async download(file, res) {
      const p = await resolve(file),
        s = await fs.stat(p)
      assert(s.isFile())
      res.writeHead(200, {
        'Content-Disposition':
          "attachment; filename*=UTF-8''" +
          encodeURIComponent(path.basename(p)),
        'Content-Type': 'application/octet-stream',
        'Content-Length': s.size,
      })
      await pipeline(createReadStream(p), res).catch(() => {})
    },
  }
}
