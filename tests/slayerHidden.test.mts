// slayerHidden.test.mts — NOTHING IS HIDDEN WITHOUT A WAY BACK on the Slayer plan's "Where to go" (owner, 2026-12-15):
// each rule ("Mobs up to level", "No faction hits", what is not out yet, the Era chip's unticked releases) counts the
// zones it alone keeps off (src/shared/slayer/slayerHidden.ts), and switching it off lists exactly those. Hand-made
// fixtures; the levels are not the catalog's.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eraView, UNKNOWN_ERA } from '../src/shared/eraView'
import type { MobEntry } from '../src/shared/mobTypes'
import { planZones, slayerMobs, slayerTarget, type PlanOptions } from '../src/shared/slayer/slayerPlan'
import { slayerHidden } from '../src/shared/slayer/slayerHidden'

const mob = (name: string, zone: string, level: string, out = false): MobEntry => ({
  page: name,
  name,
  level,
  zones: [zone],
  loc: [{ ns: 1, ew: 1 }],
  ...(out ? { outOfEra: true as const } : {})
})

const DRAKES = slayerTarget({ group: 'Skill', achievement: 'Here Be Drakes', label: 'Drakes', have: 0, need: 100 })

const CATALOG: MobEntry[] = [
  mob('a wrath drake', 'Plane of Hate', '42-44'),
  mob('a hatebone drake', 'Plane of Hate', '60', true),
  // not out yet, and the zone's only drake
  mob('a fearbone drake', 'Plane of Fear', '40', true),
  // above the cap
  mob('a lava drake', "Nagafen's Lair", '50'),
  // costs faction
  mob('a mountain drake', 'Lavastorm Mountains', '30'),
  // above the cap AND costs faction: neither switch alone brings it back
  mob('an eye drake', "Solusek's Eye", '55'),
  // a zone of no known release
  mob('a nowhere drake', 'Nowhere Glade', '20'),
  // counts toward nothing picked
  mob('a bat', "Nagafen's Lair", '10')
]
const FACTION = new Set(['a mountain drake', 'an eye drake'])
const MOBS = slayerMobs(CATALOG, () => undefined, (page) => FACTION.has(page))

const OPTS: PlanOptions = { maxLevel: 45, outOfEra: false, noFactionHits: true, era: eraView(false, [UNKNOWN_ERA]) }
const names = (opts: PlanOptions): string[] => planZones(MOBS, [DRAKES], opts).map((z) => z.name).sort()

test('each rule counts the zones it alone keeps off the list', () => {
  assert.deepEqual(names(OPTS), ['The Plane of Hate'])
  assert.deepEqual(slayerHidden(MOBS, [DRAKES], OPTS), { level: 1, faction: 1, notOut: 1, releases: 1 })
})

test('switching a rule off lists the zones it counted, no more', () => {
  const now = new Set(names(OPTS))
  const freed = (opts: PlanOptions): string[] => names(opts).filter((z) => !now.has(z))
  assert.deepEqual(freed({ ...OPTS, maxLevel: null }), ["Nagafen's Lair"])
  assert.deepEqual(freed({ ...OPTS, noFactionHits: false }), ['The Lavastorm Mountains'])
  assert.deepEqual(freed({ ...OPTS, outOfEra: true, era: eraView(true, [UNKNOWN_ERA]) }), ['The Plane of Fear'])
  assert.deepEqual(freed({ ...OPTS, era: eraView(false) }), ['Nowhere Glade'])
  // the zone both the level and the faction rules refuse comes back only with both off
  assert.ok(freed({ ...OPTS, maxLevel: null, noFactionHits: false }).some((z) => z.includes('Eye')))
})

test('a rule that is off counts nothing, and nothing picked counts nothing', () => {
  const off: PlanOptions = { maxLevel: null, outOfEra: true, noFactionHits: false, era: eraView(true) }
  assert.deepEqual(slayerHidden(MOBS, [DRAKES], off), { level: 0, faction: 0, notOut: 0, releases: 0 })
  assert.deepEqual(slayerHidden(MOBS, [], OPTS), { level: 0, faction: 0, notOut: 0, releases: 0 })
})

test('the list says each count with its reason, Show on every switch, the Era count naming the chip', async (t) => {
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { registerHooks } = await import('node:module')
  const aliases = registerHooks({ resolve(specifier, context, next) {
    return next(specifier.startsWith('@shared/') ? new URL(`../src/shared/${specifier.slice(8)}`, import.meta.url).href : specifier, context)
  } })
  const { HiddenNotes } = await import('../src/renderer/src/features/slayer/ZoneList')
  aliases.deregister()
  const { withReactGlobal } = await import('./reactGlobal.mts')
  withReactGlobal(t)
  const noop = (): void => undefined
  const bundle = {
    zones: [], names: new Map(), picked: 0, maxLevel: 45, outOfEra: false, noFactionHits: true, order: 'matches' as const,
    onMaxLevel: noop, onOutOfEra: noop, onNoFactionHits: noop, onShowReleases: noop, onOrder: noop, onOpenZone: noop, kills: new Map(),
    hidden: slayerHidden(MOBS, [DRAKES], OPTS)
  }
  const html = renderToStaticMarkup(createElement(HiddenNotes, bundle))
  assert.match(html, /1 hidden: zones above level 45/)
  assert.match(html, /1 hidden: zones of faction hits only/)
  assert.match(html, /1 hidden: zones not out yet/)
  assert.match(html, /1 hidden: zones of releases unticked in Era/)
  // The Era chip's Show ticks every release (review 2026-12-16).
  for (const id of ['level', 'faction', 'not-out', 'era']) assert.match(html, new RegExp(`data-testid="slayer-${id}-hidden-show"`))
  assert.equal(renderToStaticMarkup(createElement(HiddenNotes, { ...bundle, hidden: { level: 0, faction: 0, notOut: 0, releases: 0 } })), '')
})
