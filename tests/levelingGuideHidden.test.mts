// levelingGuideHidden.test.mts — NOTHING IS HIDDEN WITHOUT A WAY BACK on the Leveling guide (owner, 2026-12-15): each
// rule (the Era menu, "Only zones with my wishlist drops", "Exclude raid instances", the minimums, "Best only") counts
// the heatmap zones it alone keeps off (src/shared/levelingGuideHidden.ts), switching it off lists exactly those, and
// the line says so with a Show per switchable rule (GuideHiddenLine.tsx).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { registerHooks } from 'node:module'
// Resolve the renderer's Vite alias for this isolated component render.
const aliases = registerHooks({ resolve(specifier, context, next) {
  return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
} })
const { default: GuideHiddenLine } = await import('../src/renderer/src/features/leveling/guide/GuideHiddenLine')
aliases.deregister()
import { eraView, UNKNOWN_ERA } from '../src/shared/eraView'
import { buildGuide, DEFAULT_GUIDE_PREFS, type GuideData, type GuideOptions } from '../src/shared/levelingGuide'
import { guideHidden } from '../src/shared/levelingGuideHidden'
import { filterGuideData, guideRaidZones, wishZoneIndex, type GuideZoneFilter } from '../src/shared/levelingGuideZones'
import type { RaidTarget } from '../src/shared/types'
import bossesJson from '../src/renderer/src/data/eqlegends/bosses.json'
import { withReactGlobal } from './reactGlobal.mts'

const source: GuideData = {
  levels: [
    // ranks: 2 levels/hr
    ['Befallen', 3, 'S', 1, 0.5],
    // 3 minutes: under "Time in zone: 5+ min"
    ['Blackburrow', 3, 'S', 1, 0.05],
    // 0.3 levels: under "Levels gained: 0.5+"
    ['The Ruins of Old Guk', 4, 'S', 0.3, 0.5],
    // ranks, but never the fastest of its range
    ['Qeynos Hills', 4, 'S', 1, 2],
    // a raid boss's instance
    ['The Plane of Hate - Group', 45, 'G', 1, 0.5],
    // of no known release
    ['Nowhere Glade', 12, 'S', 1, 0.5]
  ],
  gold: [],
  motes: [],
  dc: []
}
const RAID = guideRaidZones((bossesJson as unknown as { targets: RaidTarget[] }).targets)
const WISHES = wishZoneIndex([{ item: 'Bone Chips', sources: [{ mob: 'a skeleton', zones: ['Befallen'] }] }])
const FILTER: GuideZoneFilter = { hidden: [], wishOnly: false, wishes: WISHES, merge: false, excludeRaid: true, raidZones: RAID, era: eraView(false, [UNKNOWN_ERA]) }
const OPTIONS: GuideOptions = { view: 'levels', pick: 'A', by: 5, kept: false, minHours: 5 / 60, minLevels: 0.5, minDrops: 3, bestOnly: false, alternates: false, rateMode: 'all' }

const zones = (f: GuideZoneFilter, o: GuideOptions): string[] => buildGuide(filterGuideData(source, f), o).zones
const hiddenOf = (f: GuideZoneFilter, o: GuideOptions): ReturnType<typeof guideHidden> => {
  const data = filterGuideData(source, f)
  return guideHidden({ source, data, filter: f, options: o, listed: new Set(buildGuide(data, o).zones) })
}
/** The zones switching one thing off adds to the heatmap. */
const freed = (f: GuideZoneFilter, o: GuideOptions, f2: GuideZoneFilter, o2: GuideOptions): string[] => {
  const now = new Set(zones(f, o))
  return zones(f2, o2).filter((z) => !now.has(z))
}

test('each rule counts the zones it alone keeps off the heatmap', () => {
  assert.deepEqual(zones(FILTER, OPTIONS).sort(), ['Befallen', 'Qeynos Hills'])
  assert.deepEqual(hiddenOf(FILTER, OPTIONS), { era: 1, wish: 0, raid: 1, minutes: 1, levels: 1, drops: 0, bestOnly: 0 })
})

test('switching a rule off lists the zones it counted', () => {
  assert.deepEqual(freed(FILTER, OPTIONS, { ...FILTER, era: eraView(false) }, OPTIONS), ['Nowhere Glade'])
  assert.deepEqual(freed(FILTER, OPTIONS, { ...FILTER, excludeRaid: false }, OPTIONS), ['The Plane of Hate - Group'])
  assert.deepEqual(freed(FILTER, OPTIONS, FILTER, { ...OPTIONS, minHours: 0 }), ['Blackburrow'])
  assert.deepEqual(freed(FILTER, OPTIONS, FILTER, { ...OPTIONS, minLevels: 0 }), ['The Ruins of Old Guk'])
})

test('Best only counts the zones that win no range; the wishlist counts only what the other rules would list', () => {
  const best = { ...OPTIONS, bestOnly: true }
  assert.equal(hiddenOf(FILTER, best).bestOnly, 1)
  assert.deepEqual(freed(FILTER, best, FILTER, OPTIONS), ['Qeynos Hills'])
  // with the wishlist on, Blackburrow, Old Guk, the raid and Nowhere Glade stay off by their own rules
  const wish = { ...FILTER, wishOnly: true }
  assert.equal(hiddenOf(wish, OPTIONS).wish, 1)
  assert.deepEqual(freed(wish, OPTIONS, FILTER, OPTIONS), ['Qeynos Hills'])
})

test('a rule that is off, or a minimum at "any", counts nothing', () => {
  const off: GuideZoneFilter = { ...FILTER, excludeRaid: false, era: eraView(false) }
  const any: GuideOptions = { ...OPTIONS, minHours: 0, minLevels: 0 }
  assert.deepEqual(hiddenOf(off, any), { era: 0, wish: 0, raid: 0, minutes: 0, levels: 0, drops: 0, bestOnly: 0 })
})

test('the line says each count with its reason, Show on every rule, the Era count ticking every release', (t) => {
  withReactGlobal(t)
  const data = filterGuideData(source, FILTER)
  const table = buildGuide(data, OPTIONS)
  const html = renderToStaticMarkup(
    createElement(GuideHiddenLine, { source, data, filter: FILTER, options: OPTIONS, table, runHours: undefined, prefs: { ...DEFAULT_GUIDE_PREFS, excludeRaid: true }, set: () => undefined, onShowEra: () => undefined })
  )
  assert.match(html, /1 hidden: zones under 5 min in zone/)
  assert.match(html, /1 hidden: zones under 0.5 levels gained/)
  assert.match(html, /1 hidden: raid instances/)
  assert.match(html, /1 hidden: zones of releases unticked in Era/)
  // The Era menu's Show ticks every release (review 2026-12-16).
  for (const id of ['min-minutes', 'min-levels', 'raid', 'era']) assert.match(html, new RegExp(`data-testid="guide-${id}-hidden-show"`))
  assert.match(html, /title="Show ticks every release in the Era menu"/)
})
