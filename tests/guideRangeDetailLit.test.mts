// GuideRangeDetail's lit row: a heatmap cell click lights that zone's row in the picked range's list
// (owner, 2026-12-07). Rendered to static markup, as guideJourneyHeatmap.test.mts does.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { registerHooks } from 'node:module'
// Resolve the renderer's Vite alias for this isolated component render.
const aliases = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
} })
const { default: GuideRangeDetail } = await import('../src/renderer/src/features/leveling/guide/GuideRangeDetail')
aliases.deregister()
import { buildGuide, type GuideData } from '../src/shared/levelingGuide'
import { withReactGlobal } from './reactGlobal.mts'

const data: GuideData = { levels: [['Zone A', 3, 'S', 1, 0.5], ['Zone B', 4, 'G', 1, 0.25]], gold: [
  ['Zone A', 3, 'S', 0.5, 0, 0], ['Zone B', 4, 'G', 0.25, 0, 0]
], motes: [], dc: [] }
const table = buildGuide(data, { view: 'levels', pick: 'A', by: 10, kept: false, minHours: 0, minLevels: 0, minDrops: 0, bestOnly: false, alternates: false, rateMode: 'all' })
const render = (lit?: string | null): string => renderToStaticMarkup(createElement(GuideRangeDetail, { table, view: 'levels', col: '1-10', marks: false, lit }))
const litRows = (html: string): string[] => html.match(/data-testid="guide-detail-row" data-lit="true"/g) ?? []

test('the zone a cell click lit is the one lit row in the range list', (t) => {
  withReactGlobal(t)
  const html = render('Zone B')
  assert.equal((html.match(/data-testid="guide-detail-row"/g) ?? []).length, 2)
  assert.equal(litRows(html).length, 1)
  // emotion writes each style tag just before its element
  assert.match(html, /data-lit="true">(?:<style[^<]*<\/style>)?<p[^>]*>Zone B</)
})

test('no light, or a zone with no row in this range, lights nothing and the list still draws', (t) => {
  withReactGlobal(t)
  for (const lit of [undefined, null, 'Zone Elsewhere']) {
    const html = render(lit)
    assert.equal((html.match(/data-testid="guide-detail-row"/g) ?? []).length, 2)
    assert.equal(litRows(html).length, 0)
  }
})
