// The Gaps tab's "Mark as player" has a way back (owner, 2026-12-15: nothing is hidden without a way back): the
// Shown line counts the Mobs rows the marks alone keep off the list on screen, "N hidden: marked as player · Show",
// and Unmark takes a name off the list so its row returns.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { doneKey, type GapRow } from '../src/shared/gaps'
import { markedPlayerNames, markedPlayerRows, playerNames, unmarkedPlayers, withoutPlayers } from '../src/shared/gapPlayers'
import { gapLaterRules, markedHiddenCount } from '../src/shared/gapPlayersHidden'
import { HiddenByFiltersNote } from '../src/renderer/src/components/HiddenByFiltersNote'
import { withReactGlobal } from './reactGlobal.mts'

const row = (domain: GapRow['domain'], name: string, zone = 'Qeynos Hills'): GapRow => ({
  domain,
  name,
  kinds: ['considered'],
  count: 1,
  first: '2026-12-15 20:00:00',
  last: '2026-12-15 20:00:00',
  details: { samples: [], zones: { all: [zone], entries: [{ name: zone, n: 1 }], distinct: 1 } } as unknown as GapRow['details']
})

const ROWS = [row('mob', 'Kamas'), row('mob', 'Bobbo', 'Befallen'), row('mob', 'a kobold'), row('mob', 'Drywrought'), row('item', 'Kamas')]

test('the count is the Mobs rows only the marks keep off; an own character is not counted', () => {
  const players = playerNames(['kamas', 'bobbo', 'drywrought'], ['Drywrought'])
  assert.deepEqual(markedPlayerRows(ROWS, players).map((r) => `${r.domain} ${r.name}`), ['mob Kamas', 'mob Bobbo'])
  assert.deepEqual(markedPlayerRows(ROWS, playerNames([], ['Drywrought'])), [])
  const shown = withoutPlayers(ROWS, players)
  assert.equal(ROWS.length - shown.length - 1, markedPlayerRows(ROWS, players).length, 'what the marks hide, less the own character')
})

test('Unmark brings the row back, and the marked list spells names as the data does', () => {
  const names = ['kamas', 'bobbo']
  const after = unmarkedPlayers(names, 'Kamas')
  assert.deepEqual(after, ['bobbo'])
  assert.equal(unmarkedPlayers(after, 'nobody'), after, 'an absent name leaves the list as it is')
  assert.ok(withoutPlayers(ROWS, playerNames(after, [])).some((r) => r.domain === 'mob' && r.name === 'Kamas'))
  assert.deepEqual(markedPlayerNames(names, ROWS), [
    { id: 'bobbo', name: 'Bobbo' },
    { id: 'kamas', name: 'Kamas' }
  ])
  assert.deepEqual(markedPlayerNames(['gone'], ROWS), [{ id: 'gone', name: 'gone' }])
})

test('the Shown line says "N hidden: marked as player · Show" for the domain on screen, and nothing at 0', (t) => {
  withReactGlobal(t)
  const players = playerNames(['kamas', 'bobbo'], [])
  assert.equal(markedHiddenCount(ROWS, players, { domain: 'mob', query: '', zone: null }), 2)
  assert.equal(markedHiddenCount(ROWS, players, { domain: 'item', query: '', zone: null }), 0, 'marks hide no Items row')
  assert.equal(markedHiddenCount(ROWS, players, { domain: 'mob', query: 'bob', zone: null }), 1, 'the search still applies')
  assert.equal(markedHiddenCount(ROWS, players, { domain: 'mob', query: '', zone: 'Befallen' }), 1, "Zone I'm in still applies")
  assert.equal(markedHiddenCount(ROWS, playerNames(unmarkedPlayers(['kamas', 'bobbo'], 'kamas'), []), { domain: 'mob', query: '', zone: null }), 1, 'Unmark lowers the count')
  const note = (count: number): string =>
    renderToStaticMarkup(createElement(HiddenByFiltersNote, { count, reason: 'marked as player', onShow: () => undefined, testId: 'gaps-players-hidden' }))
  assert.ok(note(2).includes('2 hidden: marked as player'), note(2))
  assert.ok(note(2).includes('data-testid="gaps-players-hidden-show"'), note(2))
  assert.equal(note(0), '')
  // The line is the one MarkedPlayers.tsx draws.
  const src = readFileSync(join(import.meta.dirname, '../src/renderer/src/features/gaps/MarkedPlayers.tsx'), 'utf8')
  assert.ok(src.includes('reason="marked as player"') && src.includes('testId="gaps-players-hidden"') && src.includes("label: 'Unmark'"))
})

test('the marked count leaves out a row the list\'s later rules hide anyway: Done, Show (review 2026-12-16)', () => {
  const players = playerNames(['kamas', 'bobbo'], [])
  const view = { domain: 'mob' as const, query: '', zone: null }
  const rules = { show: 'all' as const, ctx: {}, held: null, hideUncertain: false }
  const kamas = ROWS[0]!
  const done = { ...view, later: (r: readonly GapRow[]) => gapLaterRules(r, { ...rules, done: new Set([doneKey(kamas)]) }) }
  assert.equal(markedHiddenCount(ROWS, players, done), 1, 'Kamas is done: Unmark would not bring it back')
  assert.equal(markedHiddenCount(ROWS, players, { ...view, later: (r: readonly GapRow[]) => gapLaterRules(r, { ...rules, done: null }) }), 2, 'Show done on')
})
