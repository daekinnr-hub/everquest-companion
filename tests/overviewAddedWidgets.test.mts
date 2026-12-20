// Overview Phase 2 (shared/overviewLayout.ts, shared/overviewAddable.ts): widgets a player adds
// more than once, each with its own id and saved settings; the version 2 layouts migrated forward
// with nothing lost; Reset that never throws a saved search away. Plan:
// docs/community/plans/2026-11-27-overview-widgets.md, Phase 2.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OVERVIEW_LAYOUT_VERSION,
  addOverviewWidget,
  defaultOverviewLayout,
  isAddedEntry,
  isDefaultOverviewLayout,
  moveOverviewWidgetTo,
  normalizeOverviewLayout,
  overviewAddedRoom,
  overviewBlocks,
  overviewEntry,
  overviewEntryLabel,
  removeOverviewWidget,
  resetOverviewLayout,
  setOverviewWidgetOn,
  setOverviewWidgetSettings,
  setOverviewWidgetWidth,
  shownOverviewWidgets,
  type OverviewLayout
} from '../src/shared/overviewLayout'
import { OVERVIEW_MAX_ADDED } from '../src/shared/overviewAddable'
import { defaultBazaarSavedSearch } from '../src/shared/bazaarSavedSearch'

/** A seeded id source, so ids are known in a test. */
function seq(...values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

function roundTrip(layout: OverviewLayout): OverviewLayout {
  return normalizeOverviewLayout(JSON.parse(JSON.stringify(layout)))
}

test('MIGRATION: every version 2 layout reads back entry for entry, only the version moves', () => {
  const v2 = {
    version: 2,
    widgets: [
      { id: 'coin', on: true, width: 2 },
      { id: 'dps', on: false, width: 1 },
      { id: 'leveling', on: true, width: 4 },
      { id: 'target', on: true, width: 1 },
      { id: 'dpsCurve', on: true, width: 3 },
      { id: 'drops', on: false, width: 2 },
      { id: 'kills', on: true, width: 2 },
      { id: 'buffs', on: true, width: 1 },
      { id: 'respawns', on: false, width: 1 },
      { id: 'motes', on: true, width: 2 }
    ]
  }
  const layout = normalizeOverviewLayout(v2)
  assert.equal(layout.version, OVERVIEW_LAYOUT_VERSION)
  assert.deepEqual(layout.widgets, v2.widgets)
  assert.ok(layout.widgets.every((w) => !isAddedEntry(w)))
  assert.deepEqual(roundTrip(layout), layout)
})

test('add: a new copy goes on, at the end, at its default width, with fresh settings and its own id', () => {
  const d = defaultOverviewLayout()
  const a = addOverviewWidget(d, 'bazaar', undefined, seq(0.5))
  assert.ok(a.id !== null)
  assert.match(a.id, /^bazaar-[0-9a-z]{6}$/)
  const last = a.layout.widgets[a.layout.widgets.length - 1]
  assert.ok(isAddedEntry(last))
  assert.equal(last.id, a.id)
  assert.equal(last.on, true)
  assert.equal(last.width, 2)
  assert.deepEqual(last.settings, defaultBazaarSavedSearch())
  assert.deepEqual(shownOverviewWidgets(a.layout).slice(-1), [a.id])
  assert.equal(d.widgets.length, 10, 'the layout handed in is not changed')
})

test('add: the same type twice gives two widgets with different ids and their own settings', () => {
  let layout = defaultOverviewLayout()
  const one = addOverviewWidget(layout, 'bazaar', { text: 'rapier', minPrice: 1000 }, seq(0.25))
  layout = one.layout
  // The same random draw again: the id is taken, so the next draw is used.
  const two = addOverviewWidget(layout, 'bazaar', { text: 'Velium', dir: 'buy' }, seq(0.25, 0.75))
  layout = two.layout
  assert.notEqual(one.id, two.id)
  const a = overviewEntry(layout, one.id ?? '')
  const b = overviewEntry(layout, two.id ?? '')
  assert.ok(a && isAddedEntry(a) && b && isAddedEntry(b))
  assert.equal(a.settings.text, 'rapier')
  assert.equal(a.settings.minPrice, 1000)
  assert.equal(b.settings.text, 'Velium')
  assert.equal(b.settings.dir, 'buy')
  assert.deepEqual(roundTrip(layout), layout, 'both, with their settings, survive the store')
})

test('settings: replaced through the normalizer; a fixed card has none to replace', () => {
  const { layout, id } = addOverviewWidget(defaultOverviewLayout(), 'bazaar', undefined, seq(0.1))
  const next = setOverviewWidgetSettings(layout, id ?? '', { text: 'Fine Steel', rows: 99, dir: 'sideways', title: 'My rapier' })
  const e = overviewEntry(next, id ?? '')
  assert.ok(e && isAddedEntry(e))
  assert.equal(e.settings.text, 'Fine Steel')
  assert.equal(e.settings.rows, 12, 'rows clamp to the most a widget lists')
  assert.equal(e.settings.dir, 'all', 'junk reads as the default')
  assert.equal(overviewEntryLabel(e), 'My rapier')
  const same = setOverviewWidgetSettings(next, 'dps', { text: 'x' })
  assert.deepEqual(same.widgets.find((w) => w.id === 'dps'), { id: 'dps', on: true, width: 1 })
})

test('remove: an added widget leaves with its settings; a fixed card cannot be removed, only turned off', () => {
  const { layout, id } = addOverviewWidget(defaultOverviewLayout(), 'bazaar', undefined, seq(0.3))
  const gone = removeOverviewWidget(layout, id ?? '')
  assert.equal(overviewEntry(gone, id ?? ''), undefined)
  assert.deepEqual(gone.widgets, defaultOverviewLayout().widgets)
  assert.equal(removeOverviewWidget(layout, 'dps'), layout)
  assert.equal(removeOverviewWidget(layout, 'nope'), layout)
})

test('added widgets move, resize and turn off like any card', () => {
  const { layout: l0, id } = addOverviewWidget(defaultOverviewLayout(), 'bazaar', undefined, seq(0.4))
  const bid = id ?? ''
  let layout = moveOverviewWidgetTo(l0, bid, { id: 'dps', side: 'before' })
  assert.equal(shownOverviewWidgets(layout)[0], bid)
  layout = setOverviewWidgetWidth(layout, bid, 9)
  assert.equal(overviewEntry(layout, bid)?.width, 4)
  layout = setOverviewWidgetWidth(layout, bid, 0)
  assert.equal(overviewEntry(layout, bid)?.width, 1, 'a Bazaar search goes down to one column')
  layout = setOverviewWidgetOn(layout, bid, false)
  assert.ok(!shownOverviewWidgets(layout).includes(bid))
  assert.ok(overviewEntry(layout, bid), 'off keeps it, and its settings')
})

test('reading back: junk ids, unknown types, repeats and a fixed card id worn by an added entry are dropped', () => {
  const ok = { id: 'bazaar-abc123', type: 'bazaar', on: true, width: 2, settings: { text: 'rapier' } }
  const layout = normalizeOverviewLayout({
    version: 3,
    widgets: [
      ok,
      { ...ok, settings: { text: 'second copy, same id' } },
      { id: 'dps', type: 'bazaar', on: true, settings: {} },
      { id: 'has space', type: 'bazaar', on: true },
      { id: 'x'.repeat(49), type: 'bazaar', on: true },
      { id: 'future-1', type: 'someLaterWidget', on: true },
      { id: 42, type: 'bazaar', on: true },
      { id: 'kills', on: true, width: 2 }
    ]
  })
  const added = layout.widgets.filter(isAddedEntry)
  assert.equal(added.length, 1)
  assert.equal(added[0].settings.text, 'rapier')
  assert.deepEqual(shownOverviewWidgets(layout), ['bazaar-abc123', 'kills'])
  // The fixed cards are all still there once.
  assert.equal(layout.widgets.filter((w) => !isAddedEntry(w)).length, 10)
})

test('reading back: settings that are missing or junk read as a fresh copy\'s', () => {
  const layout = normalizeOverviewLayout({ version: 3, widgets: [{ id: 'bazaar-1', type: 'bazaar', on: true, settings: 'junk' }] })
  const e = overviewEntry(layout, 'bazaar-1')
  assert.ok(e && isAddedEntry(e))
  assert.deepEqual(e.settings, defaultBazaarSavedSearch())
  assert.equal(e.width, 2, 'no width: the type default')
})

test('the cap: no more than OVERVIEW_MAX_ADDED added widgets, stored or added', () => {
  const many = Array.from({ length: OVERVIEW_MAX_ADDED + 5 }, (_v, i) => ({ id: `bazaar-${String(i)}`, type: 'bazaar', on: true }))
  const layout = normalizeOverviewLayout({ version: 3, widgets: many })
  assert.equal(layout.widgets.filter(isAddedEntry).length, OVERVIEW_MAX_ADDED)
  assert.equal(overviewAddedRoom(layout), 0)
  const more = addOverviewWidget(layout, 'bazaar')
  assert.equal(more.id, null)
  assert.equal(more.layout, layout)
})

test('RESET: the fixed cards go back to the default page; added widgets stay, turned off, after them', () => {
  let layout = setOverviewWidgetOn(defaultOverviewLayout(), 'coin', true)
  const a = addOverviewWidget(layout, 'bazaar', { text: 'rapier' }, seq(0.6))
  layout = moveOverviewWidgetTo(a.layout, a.id ?? '', { id: 'dps', side: 'before' })
  assert.ok(!isDefaultOverviewLayout(layout))
  const reset = resetOverviewLayout(layout)
  assert.deepEqual(reset.widgets.slice(0, 10), defaultOverviewLayout().widgets)
  const kept = overviewEntry(reset, a.id ?? '')
  assert.ok(kept && isAddedEntry(kept))
  assert.equal(kept.on, false)
  assert.equal(kept.settings.text, 'rapier', 'the saved search is not thrown away')
  assert.ok(isDefaultOverviewLayout(reset), 'Reset again is then a no-op')
  assert.ok(!isDefaultOverviewLayout(setOverviewWidgetOn(reset, a.id ?? '', true)), 'an added widget showing is a customized page')
})

test('hydration: a Bazaar search is history, so it draws during the startup replay', () => {
  const { layout, id } = addOverviewWidget(defaultOverviewLayout(), 'bazaar', undefined, seq(0.7))
  assert.deepEqual(overviewBlocks(layout, true), [
    { kind: 'hydrating' },
    { kind: 'card', id: 'drops', width: 2 },
    { kind: 'card', id: 'kills', width: 2 },
    { kind: 'card', id, width: 2 }
  ])
})

test('labels: a fixed card by its name, an added widget by its own title or its search', () => {
  const { layout, id } = addOverviewWidget(defaultOverviewLayout(), 'bazaar', { text: 'rapier', dir: 'sell', minPrice: 1000 }, seq(0.8))
  const e = overviewEntry(layout, id ?? '')
  assert.ok(e)
  assert.equal(overviewEntryLabel(e), 'Trade chat: rapier, selling, 1K and up')
  const dps = overviewEntry(layout, 'dps')
  assert.ok(dps)
  assert.equal(overviewEntryLabel(dps), 'Damage')
})

test('the three types: timers is live (waits out the replay), loot and bazaar are history', () => {
  let layout = defaultOverviewLayout()
  const t = addOverviewWidget(layout, 'timers', { mobs: ['Gynok Moltor'] }, seq(0.11))
  layout = t.layout
  const l = addOverviewWidget(layout, 'loot', { item: 'Bone Chips' }, seq(0.22))
  layout = l.layout
  const blocks = overviewBlocks(layout, true)
  assert.ok(!blocks.some((b) => b.kind === 'card' && b.id === t.id), 'timers gives way to the placeholder')
  assert.ok(blocks.some((b) => b.kind === 'card' && b.id === l.id), 'loot still draws')
  const te = overviewEntry(layout, t.id ?? '')
  const le = overviewEntry(layout, l.id ?? '')
  assert.ok(te && isAddedEntry(te) && te.type === 'timers')
  assert.deepEqual(te.settings.mobs, ['gynok moltor'])
  assert.equal(te.width, 1)
  assert.ok(le && isAddedEntry(le))
  assert.equal(overviewEntryLabel(le), 'Loot: Bone Chips')
  assert.deepEqual(roundTrip(layout), layout)
})
