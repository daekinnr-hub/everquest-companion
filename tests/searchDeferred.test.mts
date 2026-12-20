// Three search boxes the 2026-12-13 app review found re-filtering on every keystroke, put on the house search
// pattern (AGENTS.md: "input echoes instantly; filter on `useDeferredValue`"), as alertSearch.test.mts pins the
// alerts box. Each pin names the text the box shows and the deferred text the work reads.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = (p: string): string => readFileSync(`src/renderer/src/${p}`, 'utf8')

test('AA tab: the box echoes the query, every count and list reads the deferred one, once per query', () => {
  const aa = src('features/aa/AaView.tsx')
  assert.match(aa, /const asked = useDeferredValue\(query\)/)
  assert.match(aa, /<TabRow [^>]*query=\{query\} asked=\{asked\}/, 'the box must keep the live text and the counts the deferred')
  assert.match(aa, /<Body [^>]*query=\{asked\}/, 'the list must read the deferred query')
  assert.match(aa, /const labels = useMemo\(/, 'the tab counts are built per query, not per render')
  assert.match(aa, /const total = useMemo\(/)
  assert.match(aa, /const searched = useMemo\(/, 'the Summary search list is built per query, not per render')
})

test('zone loot overlay: the filter box echoes, the zone view reads the deferred filter', () => {
  const zl = src('overlay/ZoneLootOverlay.tsx')
  assert.match(zl, /const asked = useDeferredValue\(filter\)/)
  assert.match(zl, /zoneLootView\(pack, cfg, asked,/)
  assert.match(zl, /useZoneLootList\(zone, cfg, asked\)/)
  assert.match(zl, /<ZoneLootTools [^>]*filter=\{filter\}/, 'the box must show the live text')
})

test('Collections tab: the catalogue search reads the deferred query', () => {
  const c = src('features/collections/CollectionsView.tsx')
  assert.match(c, /const asked = useDeferredValue\(s\.query\)/)
  assert.match(c, /searchCollections\(catalogue, asked\)/)
})
