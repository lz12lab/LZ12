import { dockerService, dockerTarget } from './docker.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
const d = mkdtempSync(tmpdir() + '/lz12-docker-test-'),
  app = dockerService(d)
const run = (...args) =>
  execFileSync('docker', [...dockerTarget(), ...args], {
    encoding: 'utf8',
  }).trim()
const prefix = 'lz12test-' + randomUUID().slice(0, 10)
const ids = []
try {
  const id = run(
    'run',
    '-d',
    '--network',
    'none',
    '--name',
    prefix,
    'alpine:3.22',
    'sleep',
    '500',
  )
  ids.push(id)
  const op = (op, data = {}, a) =>
    app({ op, target: id, ...data }, a).then((r) => r.result)
  const a = {
    ctx: 'local',
    target: id,
    level: 'read',
    actor: 'mock',
    signal: new AbortController().signal,
    approve: async () => false,
  }
  assert.ok((await op('overview')).containers.some((c) => c.ID === id))
  assert.equal((await op('status')).state, 'running')
  await assert.rejects(op('exec', { command: 'true' }, a))
  await assert.rejects(op('status', { target: '0'.repeat(64) }, a))
  await assert.rejects(op('overview', {}, a))
  a.level = 'ask'
  await assert.rejects(op('exec', { command: 'true' }, a))
  a.approve = async () => true
  assert.equal(
    JSON.parse(await op('exec', { command: 'echo hello' }, a)).trim(),
    'hello',
  )
  await op('write', { file: '/tmp/x', data: 'hello' }, a)
  const { saved } = await op('write', { file: '/tmp/x', data: 'changed' })
  await op('restore', { key: saved })
  assert.equal(await op('read', { file: '/tmp/x' }), 'hello')
  await op('stop')
  await op('start')
  await op('restart')
  assert.ok((await op('stats')).length)
  console.log(
    'PASS lifecycle, stats, scoped approvals, file edits and recovery',
  )
  const pg = run(
    'run',
    '-d',
    '--network',
    'none',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    '--name',
    prefix + '-pg',
    'postgres:17-alpine',
  )
  ids.push(pg)
  for (let i = 0; i < 50; i++) {
    await sleep(500)
    try {
      if (run('exec', pg, 'pg_isready', '-U', 'postgres').includes('accepting'))
        break
    } catch {}
  }
  await sleep(1500)
  a.target = pg
  const query = (query) =>
    op('sql', { target: pg, engine: 'postgres', query }, a)
  await query(
    'create table example (value int); insert into example values (12345);',
  )
  const backup = JSON.parse(await query('update example set value=9;')).backup
  assert.match(await query('select * from example;'), /9/)
  await op('restore', { target: pg, key: backup })
  assert.match(await query('select * from example;'), /12345/)
  assert.ok((await op('audit')).some((x) => x.state === 'Failed or denied'))
  console.log('PASS PostgreSQL backup, edit, restore and audit')
} finally {
  for (const id of ids) run('rm', '-fv', id)
  rmSync(d, { force: true, recursive: true })
}
