import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { skillStore } from './skillstore.mjs'
import { upload, uploadFile } from './upload.mjs'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lz12-store-'))
const skill = '---\nname: demo\ndescription: Demo\n---\nBody\n'
const b64 = (s) => Buffer.from(s).toString('base64')

test('installs and removes a store skill without touching others', async () => {
  const home = tmp(),
    source = tmp()
  fs.mkdirSync(source + '/skills/demo', { recursive: true })
  fs.writeFileSync(source + '/skills/demo/SKILL.md', skill)
  const sha256 = createHash('sha256').update(skill).digest('hex')
  fs.writeFileSync(
    source + '/index.json',
    JSON.stringify({
      version: 1,
      skills: [{ id: 'demo', files: [{ path: 'SKILL.md', sha256 }] }],
      connectors: [],
    }),
  )
  const shop = skillStore({ home, source })
  const p = await shop({ op: 'preview', id: 'demo' })
  const request = { ...p, op: 'install', targets: ['claude', 'agy'] }
  await assert.rejects(shop({ ...request, digest: 'changed' }))
  assert.equal((await shop(request)).installed.length, 2)
  await shop({ op: 'uninstall', id: 'demo', agent: 'claude' })
  assert.ok(!fs.existsSync(home + '/.claude/skills/demo'))

  fs.mkdirSync(home + '/.codex/skills/demo', { recursive: true })
  await assert.rejects(shop({ ...request, targets: ['codex'] }))
  await assert.rejects(shop({ op: 'uninstall', id: 'demo', agent: 'codex' }))
  for (const bad of ['../x', '.env', '/etc/passwd'])
    await assert.rejects(
      shop({
        op: 'importPreview',
        files: [
          { path: 'SKILL.md', data: b64(skill) },
          { path: bad, data: b64('x') },
        ],
      }),
    )
})

test('uploads only confirmed, visible project files', async () => {
  const project = tmp(),
    outside = tmp()
  fs.writeFileSync(project + '/a.txt', 'a')
  fs.writeFileSync(project + '/.env', 'x')
  fs.writeFileSync(outside + '/b', 'b')
  fs.symlinkSync(outside + '/b', project + '/link')
  for (const bad of ['link', '.env', outside + '/b', '.'])
    assert.throws(() => uploadFile(project, bad), bad)
  const sent = []
  const run = (approved) =>
    upload({
      request: { project, arguments: { selector: 'input', path: 'a.txt' } },
      owner: { busy: true, path: project },
      job: { confirmConnector: async () => approved },
      alive: () => true,
      act: async (a) => {
        sent.push(a.type)
        return { content: [{ text: 'https://example.com/' }] }
      },
    })
  await assert.rejects(run(false))
  assert.ok(!sent.includes('upload'))
  await run(true)
  assert.ok(sent.includes('upload'))
})
