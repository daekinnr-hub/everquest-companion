// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15: "we need to make sure nothing is ever hidden if we don't have
// a filter to bring it back"). The Plan route's era rules each say how many items they alone keep out
// (`planner/planEraHidden.ts`): Current era (not out yet, or undated) and the Era menu's unticked releases. Switching a
// rule off brings exactly that many back; an item both refuse is counted under neither.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { UNKNOWN_ERA, eraView, type EraView } from '../src/shared/eraView'
import { leftOutHere } from '../src/renderer/src/features/planner/plannerData'
import { candidatePool, type PlanCorpora, type PlanScope } from '../src/shared/planner/progressionPlan'
import { planEraHidden } from '../src/shared/planner/planEraHidden'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlanHiddenLine, type PlanDeity } from '../src/renderer/src/features/plan/PlanHiddenLine'
import { withReactGlobal } from './reactGlobal.mts'

function row(name: string, zone: string): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['CHEST'], classes: ['WAR'], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: { AC: 5 }, effects: [], wikiSources: [{ mob: 'a mob', zone }] }
}

/** Lower Guk is classic, Timorous Deep Kunark, Kael Drakkel Velious (not out), and no table has heard of Nowhere Hollow. */
const CLASSIC = row('Guk Plate', 'Lower Guk')
const KUNARK = row('Tim Plate', 'Timorous Deep')
const VELIOUS = row('Kael Plate', 'Kael Drakkel')
const UNDATED = row('Hollow Plate', 'Nowhere Hollow')
const GEAR = [CLASSIC, KUNARK, VELIOUS, UNDATED]

const corporaFor = (view: EraView): PlanCorpora => ({
  gear: GEAR,
  profiles: new Map(),
  mobLevel: () => 10,
  con: () => 'even',
  owned: new Set(),
  ownedBestBySlot: new Map(),
  leftOut: view.off.size === 0 ? undefined : (r) => leftOutHere(r, view)
})
const scopeFor = (view: EraView): PlanScope => ({ classes: ['WAR'], role: 'tank', eraOnly: view, deity: null })
const names = (view: EraView): string[] => candidatePool(scopeFor(view), corporaFor(view)).map((c) => c.row.name).sort()
function hidden(view: EraView): { notOut: number; releases: number } {
  const later = eraView(true, view.off)
  const corpora = corporaFor(view)
  return planEraHidden(scopeFor(view), corpora, { pool: candidatePool(scopeFor(view), corpora), leftOutLater: later.off.size === 0 ? undefined : (r) => leftOutHere(r, later) })
}

test('Current era alone: the Velious and the undated item are counted, and switched off they are listed', () => {
  const on = eraView(false)
  assert.deepEqual(names(on), ['Guk Plate', 'Tim Plate'])
  assert.deepEqual(hidden(on), { notOut: 2, releases: 0 })
  assert.deepEqual(names(eraView(true)), ['Guk Plate', 'Hollow Plate', 'Kael Plate', 'Tim Plate'], 'the switch off brings both back')
  assert.deepEqual(hidden(eraView(true)), { notOut: 0, releases: 0 }, 'nothing hidden, nothing counted')
})

test('Kunark unticked: its item is counted under the Era menu, and ticked again it is listed', () => {
  const view = eraView(false, ['kunark'])
  assert.deepEqual(names(view), ['Guk Plate'])
  assert.deepEqual(hidden(view), { notOut: 2, releases: 1 })
  assert.ok(names(eraView(false)).includes('Tim Plate'), 'ticked again, it is back')
  // With what is not out yet listed, only the menu still hides: its count stays, Current era says nothing.
  assert.deepEqual(hidden(eraView(true, ['kunark'])), { notOut: 0, releases: 1 })
  assert.deepEqual(names(eraView(true, ['kunark'])), ['Guk Plate', 'Hollow Plate', 'Kael Plate'])
})

test('an item both rules refuse is counted under neither: the undated item with Unknown era unticked', () => {
  const view = eraView(false, ['kunark', UNKNOWN_ERA])
  assert.deepEqual(names(view), ['Guk Plate'])
  // Current era off still leaves the undated item out (Unknown era unticked), and the menu cleared still leaves it out
  // (Current era): neither switch alone brings it back.
  assert.deepEqual(hidden(view), { notOut: 1, releases: 1 })
  assert.deepEqual(names(eraView(true, ['kunark', UNKNOWN_ERA])), ['Guk Plate', 'Kael Plate'])
  assert.deepEqual(names(eraView(false)), ['Guk Plate', 'Tim Plate'])
})

test('what the character owns or cannot wear is never counted: no era switch brings it back', () => {
  const on = eraView(false)
  const corpora = { ...corporaFor(on), owned: new Set([VELIOUS.key]) }
  const pool = candidatePool(scopeFor(on), corpora)
  assert.deepEqual(planEraHidden(scopeFor(on), corpora, { pool, leftOutLater: undefined }), { notOut: 1, releases: 0 })
  const wiz = { ...scopeFor(on), classes: ['WIZ' as const] }
  assert.deepEqual(planEraHidden(wiz, corporaFor(on), { pool: candidatePool(wiz, corporaFor(on)), leftOutLater: undefined }), { notOut: 0, releases: 0 })
})

test('the Plan says the counts under its blurb, Current era with its Show; with no deity and nothing hidden, nothing', (t) => {
  withReactGlobal(t)
  const god: PlanDeity = { known: null, on: true, setOn: () => undefined, deity: null }
  const draw = (notOut: number, releases: number): string =>
    renderToStaticMarkup(createElement(PlanHiddenLine, { god, deityHidden: 0, era: { notOut, releases }, setEraOnly: () => undefined, onShowReleases: () => undefined }))
  assert.equal(draw(0, 0), '', 'the deity unknown and nothing hidden: no row at all')
  const html = draw(2, 1)
  assert.match(html, /data-testid="plan-era-not-out-hidden"[^>]*>2 hidden: not out yet or undated/)
  assert.match(html, /data-testid="plan-era-not-out-hidden-show"/)
  assert.match(html, /data-testid="plan-era-releases-hidden"[^>]*>1 hidden: left out by the Era chip/)
  assert.match(html, /data-testid="plan-era-releases-hidden-show"/, 'Show ticks every release (review 2026-12-16)')
  assert.doesNotMatch(html, /plan-deity-toggle/, 'no deity stated: no Deity chip')
})
