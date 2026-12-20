import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountHook } from './hookHost.mjs'
import { useJourneyRestart } from '../src/renderer/src/features/leveling/guide/useJourneyRestart'

test('no detected run starts immediately; an existing run changes only on confirmation', () => {
  let current: number | null = null
  let writes = 0
  const host = mountHook(() => useJourneyRestart('character:trio', current, () => { writes++; current = 100 }))
  host.act(() => { host.value.request() })
  assert.equal(writes, 1)
  host.render()
  host.act(() => { host.value.request() })
  assert.equal(host.value.confirming, true)
  assert.equal(writes, 1)
  host.act(() => { host.value.cancel() })
  assert.equal(host.value.confirming, false)
  assert.equal(current, 100)
  host.act(() => { host.value.request() })
  host.act(() => { host.value.confirm() })
  assert.equal(writes, 2)
  assert.equal(host.value.confirming, false)
  host.unmount()
})

test('confirmation cannot reset another character, trio or newly detected run', () => {
  let identity = 'first:trio'
  let startTs = 10
  let writes = 0
  const host = mountHook(() => useJourneyRestart(identity, startTs, () => { writes++ }))
  host.act(() => { host.value.request() })
  identity = 'second:trio'
  host.render()
  assert.equal(host.value.confirming, false)
  host.act(() => { host.value.confirm() })
  assert.equal(writes, 0)
  host.act(() => { host.value.request() })
  startTs = 20
  host.render()
  host.act(() => { host.value.confirm() })
  assert.equal(writes, 0)
  host.unmount()
})
