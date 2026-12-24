import test from 'node:test'
import assert from 'node:assert/strict'
import { resources } from './resources.mjs'

test('server meters share one sample and return only aggregate usage', async () => {
  const first = resources()
  assert.equal(resources(), first)
  const stats = await first
  assert.deepEqual(Object.keys(stats), ['cpu', 'memory', 'disk'])
  for (const [name, metric] of Object.entries(stats)) {
    assert.deepEqual(
      Object.keys(metric),
      name === 'cpu' ? ['percent'] : ['percent', 'free', 'total'],
    )
    assert.ok(
      Number.isInteger(metric.percent) &&
        metric.percent >= 0 &&
        metric.percent <= 100,
    )
    if (name !== 'cpu')
      assert.ok(
        metric.total > 0 && metric.free >= 0 && metric.free <= metric.total,
      )
  }
})
