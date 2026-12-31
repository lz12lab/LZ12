import fs from 'node:fs'
import os from 'node:os'
import http from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chatUploads } from './chat-upload.mjs'
import { createStorage } from './storage.mjs'

test('resumes, caps size, drops late chunks and never overwrites', async (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(os.tmpdir() + '/lz-up-'))
  const uploads = chatUploads(home + '/state-dir', 'partial', 10)
  const server = http.createServer(async (req, res) => {
    try {
      res.end(
        JSON.stringify(await uploads.append(req, new URL(req.url, 'http://x'))),
      )
    } catch (e) {
      res.writeHead(400).end(e.message)
    }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => {
    server.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const id = 'abcdef0123'
  const send = async (offset, body, size = 10) => {
    const r = await fetch(
      `http://127.0.0.1:${server.address().port}/?id=${id}&offset=${offset}&size=${size}`,
      { method: 'POST', body },
    )
    return r.ok ? r.json() : r.status
  }
  assert.deepEqual(await uploads.status(id), { offset: -1 })
  assert.equal(await send(0, 'x', 11), 400)
  assert.deepEqual(await send(0, 'hello'), { offset: 5 })
  assert.deepEqual(await send(0, 'hello'), { offset: 5 })
  assert.throws(() => uploads.claim(id, 10))
  assert.deepEqual(await send(5, 'world'), { offset: 10 })

  const storage = createStorage(home, home + '/state-dir')
  await storage.place(uploads.claim(id, 10), home, 'a.txt')
  assert.equal(fs.readFileSync(home + '/a.txt', 'utf8'), 'helloworld')
  await assert.rejects(storage.target(home, 'a.txt'))

  await send(0, 'hello')
  await uploads.remove(id)
  assert.deepEqual(await send(0, 'hello'), { offset: -1 })
  assert.deepEqual(await uploads.status(id), { offset: -1 })
  assert.deepEqual(await send(0, 'hello'), { offset: 5 })
})
