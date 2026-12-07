import { test } from 'node:test'
import assert from 'node:assert/strict'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { registerHooks } from 'node:module'
// Resolve the renderer's Vite alias for this isolated component render.
const aliases = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
} })
const { default: GuideHeatmap } = await import('../src/renderer/src/features/leveling/guide/GuideHeatmap')
aliases.deregister()
import { buildGuide, type GuideData } from '../src/shared/levelingGuide'
import { guideJourneyHours } from '../src/shared/guideJourneyTime'

test('run time is visible in the grid, including a zone with no ranked rate, and disappears when off', (t) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'React')
  Object.defineProperty(globalThis, 'React', { configurable: true, value: React })
  t.after(() => {
    if (before) Object.defineProperty(globalThis, 'React', before)
    else Reflect.deleteProperty(globalThis, 'React')
  })
  const data: GuideData = { levels: [['Ranked', 3, 'S', 1, 0.5]], gold: [
    ['Ranked', 2, 'S', 0.75, 0, 0], ['Unfinished', 4, 'G', 0.25, 0, 0]
  ], motes: [], dc: [] }
  const table = buildGuide(data, { view: 'levels', pick: 'A', by: 10, kept: false, minHours: 0, minLevels: 0, minDrops: 0, bestOnly: false, alternates: false, rateMode: 'all' })
  const render = (enabled: boolean, timeLabel: 'active' | 'real' = 'active'): string => renderToStaticMarkup(createElement(GuideHeatmap, {
    timeLabel, table, view: 'levels', pick: 'A', sel: '1-10', onSelect: () => undefined,
    merged: false, wishesFor: (zone) => zone === 'Unfinished' ? [{ item: 'Wanted item', mob: 'Wanted mob' }] : [], onHide: () => undefined, alternates: false,
    runHours: enabled ? guideJourneyHours(data, 10, 'A') : undefined
  }))
  const on = render(true)
  assert.match(on, /Unfinished/)
  assert.match(on, /guide-zone-wishes/)
  assert.match(on, /Wanted item/)
  assert.equal((on.match(/data-testid="guide-cell-run-time"/g) ?? []).length, 2)
  assert.match(on, /45m/)
  assert.match(on, /15m/)
  assert.match(on, /data-testid="guide-band-total"[^>]*>1h 0m total/)
  assert.match(on, /aria-pressed="true"/)
  const real = render(true, 'real')
  assert.match(real, /45m real/)
  assert.match(real, /15m real/)
  assert.doesNotMatch(real, /45m active/)
  const off = render(false)
  assert.doesNotMatch(off, /guide-cell-run-time|guide-band-total|Unfinished/)
})
