// The Currencies table (owner, 2026-12-06: "we add currencies tab to the loot ... everything that normally shows up in
// the currencies tab, and also, class/race/reincarnation tokens"; void motes "based on completing the weekly raids (3
// max per week)"): shared/currencyWindow.ts. Numbers from the owner's own window and log that day (MEASURED.md).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrivalMoves, CURRENCY_WINDOW, currencyHint, currencyRows, currencySourceText, currencyUse, VOID_BEYOND, VOID_MOTE, type CurrencyInputs } from '../src/shared/currencyWindow'
import { itemCountKey } from '../src/renderer/src/lib/itemName'

const T = 1_765_000_000_000
const H = 3_600_000
const base: CurrencyInputs = { screen: {}, runes: {}, exported: null, voidGiven: [], raidsDone: [], weekStart: T }
/** A given line is a raid task done (shared/weeklyRaids.ts), so a test that states only given motes gets them as its raids. */
const rows = (x: Partial<CurrencyInputs>) => currencyRows({ ...base, raidsDone: x.voidGiven ?? [], ...x }, itemCountKey)
const row = (x: Partial<CurrencyInputs>, item: string) => rows(x).find((r) => r.item === item)

test('the window lists 15 runes, 10 motes, 10 fragments, reclamation tokens and delivery vouchers', () => {
  assert.equal(CURRENCY_WINDOW.length, 37)
  assert.equal(CURRENCY_WINDOW.filter((c) => c.group === 'rune').length, 15)
  assert.ok(CURRENCY_WINDOW.some((c) => c.shown === 'Motes of Potential' && c.item === 'Mote of Potential'))
  assert.ok(CURRENCY_WINDOW.some((c) => c.shown === 'Fragments of Infinitesimal Potential'))
})

test('a mote no read has seen is unknown, never a log guess (0.1.65 said 1,057, the game 0)', () => {
  const r = row({}, 'Mote of Major Potential')
  assert.equal(r?.count, null)
  assert.equal(r?.source, 'unknown')
})

test('a rune with no read is the ledger: looted less handed in', () => {
  const r = row({ runes: { 'wind rune caza': { held: 9, in: 10, moves: [{ ts: T, n: 10 }, { ts: T + H, n: -1 }] } } }, 'Wind Rune Caza')
  assert.deepEqual([r?.count, r?.source, r?.at], [9, 'ledger', T + H])
})

test('a read is the game number: a rune adds the ledger moves after it, a mote adds nothing', () => {
  const x = {
    screen: { 'wind rune caza': { count: 10, at: T + 2 * H }, 'mote of lesser potential': { count: 3, at: T + 2 * H } },
    runes: { 'wind rune caza': { held: 9, in: 10, moves: [{ ts: T, n: 10 }, { ts: T + H, n: -1 }, { ts: T + 3 * H, n: 1 }] } }
  }
  assert.deepEqual([row(x, 'Wind Rune Caza')?.count, row(x, 'Wind Rune Caza')?.source], [11, 'screen'])
  assert.deepEqual([row(x, 'Mote of Lesser Potential')?.count, row(x, 'Mote of Lesser Potential')?.source], [3, 'screen'])
})

test('tokens read the export, unknown with none loaded', () => {
  assert.equal(row({}, 'Token of Reincarnation')?.source, 'unknown')
  const x = { exported: { 'token of reincarnation': 2, 'dungeon crawlers reincarnation token': 1 }, exportAt: T }
  assert.deepEqual([row(x, 'Token of Reincarnation')?.count, row(x, 'Token of Reincarnation')?.source], [2, 'export'])
  assert.equal(row(x, 'Race Unlock Token')?.count, 0)
})

test('void motes: the week counts given lines since the reset; held is the export plus given since, at most 3', () => {
  const given = [T - 5 * H, T + H, T + 2 * H]
  const r = row({ exported: { 'void-touched potential': 3 }, exportAt: T - H, voidGiven: given }, VOID_MOTE)
  assert.equal(r?.source, 'estimate')
  assert.equal(r?.count, 3, 'capped at three')
  assert.match(r?.note ?? '', /Raid tasks this week: 2 of 3/)
  const quiet = row({ exported: { 'void-touched potential': 1 }, exportAt: T + 3 * H, voidGiven: given }, VOID_MOTE)
  assert.deepEqual([quiet?.count, quiet?.source], [1, 'export'])
})

test('a read updates only the rows it saw, and an older read never overwrites a newer one', async () => {
  const { mergeCurrencyRead, parseCurrencyReads } = await import('../src/renderer/src/features/loot/currencyReads')
  const first = mergeCurrencyRead({}, { 'wind rune azia': 7, 'mote of lesser potential': 3 }, T)
  const second = mergeCurrencyRead(first, { 'wind rune neza': 13, 'mote of lesser potential': 2 }, T + H)
  assert.deepEqual(second, { 'wind rune azia': { count: 7, at: T }, 'mote of lesser potential': { count: 2, at: T + H }, 'wind rune neza': { count: 13, at: T + H } })
  assert.deepEqual(mergeCurrencyRead(second, { 'mote of lesser potential': 9 }, T)['mote of lesser potential'], { count: 2, at: T + H })
  assert.deepEqual(parseCurrencyReads(JSON.stringify({ a: { count: 1, at: T }, b: { count: -1, at: T }, c: 'x' })), { a: { count: 1, at: T } })
})

test('a read taken before the character was known goes over its stored reads, the newer row winning (review of 0.1.66)', async () => {
  const { joinCurrencyReads } = await import('../src/renderer/src/features/loot/currencyReads')
  const stored = { 'wind rune azia': { count: 7, at: T }, 'mote of lesser potential': { count: 5, at: T + 2 * H } }
  const early = { 'wind rune azia': { count: 9, at: T + H }, 'mote of lesser potential': { count: 1, at: T + H } }
  assert.deepEqual(joinCurrencyReads(stored, early), { 'wind rune azia': { count: 9, at: T + H }, 'mote of lesser potential': { count: 5, at: T + 2 * H } })
  assert.deepEqual(joinCurrencyReads({}, early), early)
})

test('void motes at the boundaries: one given at the reset instant is this week; one given at the export instant is in it', () => {
  const atReset = row({ exported: { 'void-touched potential': 0 }, exportAt: T - H, voidGiven: [T] }, VOID_MOTE)
  assert.match(atReset?.note ?? '', /Raid tasks this week: 1 of 3/)
  const atExport = row({ exported: { 'void-touched potential': 1 }, exportAt: T + H, voidGiven: [T + H] }, VOID_MOTE)
  assert.deepEqual([atExport?.count, atExport?.source], [1, 'export'], 'the export already holds it')
})

test('the words are plain (owner, 2026-12-06: "what the heck does looted less handed in mean")', () => {
  const unknown = row({}, 'Mote of Major Potential')
  assert.ok(unknown)
  assert.equal(currencySourceText(unknown), '', 'an unknown row says Unknown in its count cell, nothing beside it')
  assert.equal(currencyHint(unknown), 'Paste a screenshot of your Currencies window to fill this in')
  const token = row({}, 'Token of Reincarnation')
  assert.ok(token)
  assert.match(currencyHint(token) ?? '', /outputfile inventory/)
  const rune = row({ runes: { 'wind rune caza': { held: 9, in: 10, moves: [{ ts: T, n: 9 }] } } }, 'Wind Rune Caza')
  assert.ok(rune)
  assert.equal(currencySourceText(rune), 'From your log')
  assert.equal(currencyHint(rune), 'Counted from loot and hand-ins. Paste a screenshot to correct it.')
  const read = row({ screen: { 'mote of lesser potential': { count: 3, at: T } } }, 'Mote of Lesser Potential')
  assert.ok(read)
  assert.deepEqual([currencySourceText(read), currencyHint(read), read.note], ['Screen read', undefined, undefined])
  for (const r of rows({ exported: {}, exportAt: T })) assert.doesNotMatch(currencySourceText(r), /looted less handed in/)
})

test('what each row is for, in a few words', () => {
  const use = (item: string): string => currencyUse(row({}, item) ?? CURRENCY_WINDOW[0])
  assert.equal(use('Wind Rune Azia'), 'Plane of Sky tests')
  assert.equal(use('Fragment of Major Potential'), 'Spell and gear upgrades')
  assert.equal(use('Dungeon Crawlers Reincarnation Token'), 'Reincarnation')
  assert.equal(use('Primary Class Unlock Token'), 'Unlocks a class')
  assert.equal(use(VOID_MOTE), 'Lifts an item a full tier')
  assert.equal(use(VOID_BEYOND), 'Lifts an item a full tier, and +10 to +11')
  assert.equal(row({ exported: { 'void fragment of the beyond': 2 }, exportAt: T - H }, VOID_BEYOND).count, 2, "the export's count")
})

test('the void estimate says its sum in the hover, the week under the name', () => {
  const r = row({ exported: { 'void-touched potential': 1 }, exportAt: T - H, voidGiven: [T + H] }, VOID_MOTE)
  assert.ok(r)
  assert.equal(r.note, 'Raid tasks this week: 1 of 3')
  assert.equal(currencyHint(r), 'Your export had 1, plus 1 given since. Spending one prints nothing.')
})

test('Kunark raid tasks print no given line: both void motes say the week in tasks, and an older export says to run a new one', () => {
  // the owner's Dec 15: three tasks done, the export of 21:57 before the third, no given line
  const x = { exported: { 'void-touched potential': 2, 'void fragment of the beyond': 2 }, exportAt: T + 3 * H, voidGiven: [T - 14 * 24 * H], raidsDone: [T - 14 * 24 * H, T + H, T + 2 * H, T + 4 * H] }
  for (const item of [VOID_MOTE, VOID_BEYOND]) {
    const r = row(x, item)
    assert.ok(r)
    assert.deepEqual([r.note, r.count, r.source], ['Raid tasks this week: 3 of 3', 2, 'export'], item)
    assert.equal(currencyHint(r), '1 raid task done since this export. Run /outputfile inventory in game to count its motes.')
  }
  assert.deepEqual([row(x, VOID_MOTE)?.acquired, row(x, VOID_MOTE)?.acquiredAtLeast], [1, true], 'the total is a floor')
  const after = row({ ...x, exportAt: T + 5 * H }, VOID_MOTE)
  assert.ok(after)
  assert.equal(currencyHint(after), undefined, 'an export after the last task holds its motes')
})

test('the paste line: received, then the result', async () => {
  const { pasteStateText } = await import('../src/renderer/src/features/loot/currencyReads')
  assert.equal(pasteStateText({ kind: 'busy' }), 'Image received, processing…')
  assert.equal(pasteStateText({ kind: 'done', rows: 18 }), 'Currencies updated: 18 rows')
  assert.equal(pasteStateText({ kind: 'done', rows: 1 }), 'Currencies updated: 1 row')
  assert.equal(pasteStateText({ kind: 'failed', text: "Couldn't read a Currencies window in that image" }), "Couldn't read a Currencies window in that image")
  assert.equal(pasteStateText({ kind: 'idle' }), '')
})

test('the search box keeps rows by window name, item name or use', async () => {
  const { searchCurrencyRows } = await import('../src/shared/currencyWindow')
  const { matchWords } = await import('../src/shared/searchTerms')
  const all = rows({})
  assert.equal(searchCurrencyRows(all, null).length, all.length)
  const runes = searchCurrencyRows(all, matchWords(['sky'], 'any'))
  assert.equal(runes.length, 15, 'Plane of Sky tests: the 15 runes')
  assert.deepEqual(searchCurrencyRows(all, matchWords(['azia'], 'any')).map((r) => r.item), ['Wind Rune Azia'])
})

test("the owner's three void motes of Tue Dec 1 (Alaska time) are this week's: 3 of 3", async () => {
  const { lockoutWindow } = await import('../src/renderer/src/features/bosses/lockout')
  const given = ['2026-12-01T20:34:34-09:00', '2026-12-01T20:47:58-09:00', '2026-12-01T21:10:14-09:00'].map((s) => Date.parse(s))
  const weekStart = lockoutWindow(Date.parse('2026-12-06T15:00:00-09:00')).start
  assert.equal(new Date(weekStart).toISOString(), '2026-12-01T16:00:00.000Z', 'the week began Tue Dec 1, 08:00 Pacific')
  const r = row({ exported: { 'void-touched potential': 3 }, exportAt: Date.parse('2026-12-06T01:06:00-09:00'), voidGiven: given, weekStart }, VOID_MOTE)
  assert.deepEqual([r?.note, r?.count, r?.source], ['Raid tasks this week: 3 of 3', 3, 'export'])
})

test('total acquired (owner, 2026-12-06: "Add total looted or acquired if we can calculate from log, if not leave it with a dash")', () => {
  const x: Partial<CurrencyInputs> = {
    runes: {
      'wind rune azia': { held: 7, in: 15, moves: [{ ts: T, n: 15 }] },
      'mote of major potential': { held: 0, in: 1149, moves: [] }
    },
    screen: { 'mote of major potential': { count: 0, at: T } },
    exported: { 'void-touched potential': 3 },
    exportAt: T,
    voidGiven: Array.from({ length: 48 }, (_, i) => T - (48 - i) * H)
  }
  const acquired = (item: string): number | null | undefined => row(x, item)?.acquired
  assert.equal(acquired('Wind Rune Azia'), 15, 'a rune: the ledger in')
  assert.equal(acquired('Mote of Major Potential'), 1149, 'a mote: every one looted, whatever the window holds now')
  assert.equal(acquired('Fragment of Grand Potential'), 0, 'a tier the log loots but never saw: 0')
  assert.equal(acquired(VOID_MOTE), 48, 'the void mote: its given lines')
  assert.equal(acquired('Token of Reclamation'), null, 'no line tells how it is earned: a dash')
  assert.equal(acquired('Expedient Delivery Voucher'), null)
  assert.equal(acquired('Token of Reincarnation'), null)
})

test('arrival lines count too (owner, 2026-12-06: "Are you sure you looked in archive for these missing currencies in log messages?")', () => {
  // The owner's log: `Token of Reclamation has been placed in your inventory!` (1), the Recover tab's
  // `You receive Bixie Stinger from Klok Lagnoz for the 1 Token of Reclamation.` (1 out), `Primary Class Unlock Token
  // has been placed in your inventory!`, `You have been given: Dungeon Crawlers Reincarnation Token`.
  const arrivals = arrivalMoves(
    {
      gotTs: [T, T + H, T + 2 * H, T + 3 * H],
      gotItem: ['Token of Reclamation', 'Primary Class Unlock Token', 'Dungeon Crawlers Reincarnation Token', 'Bixie Stinger'],
      gotCount: [1, 1, 1, 1],
      spendTs: [T + 3 * H],
      spendCurrency: ['Token of Reclamation'],
      spendAmount: [1]
    },
    itemCountKey
  )
  assert.deepEqual(arrivals['token of reclamation'], [{ ts: T, n: 1 }, { ts: T + 3 * H, n: -1 }])
  const x: Partial<CurrencyInputs> = { arrivals, exported: { 'primary class unlock token': 0, 'dungeon crawlers reincarnation token': 1 }, exportAt: T + 4 * H }
  const acquired = (item: string): number | null | undefined => row(x, item)?.acquired
  assert.equal(acquired('Token of Reclamation'), 1, 'placed in your inventory: acquired, the spend is not')
  assert.equal(acquired('Primary Class Unlock Token'), 1)
  assert.equal(acquired('Dungeon Crawlers Reincarnation Token'), 1, 'given')
  assert.equal(acquired('Expedient Delivery Voucher'), null, 'still no line: a dash')
  assert.equal(acquired('Token of Reincarnation'), null)
  // a read before the buy: the spend after it comes off
  const read = row({ ...x, screen: { 'token of reclamation': { count: 2, at: T + 2 * H } } }, 'Token of Reclamation')
  assert.deepEqual([read?.count, read?.source], [1, 'screen'])
})

test('a parcel counts its stack; no columns, no arrivals', () => {
  const a = arrivalMoves({ gotTs: [T], gotItem: ['Bone Chips'], gotCount: [4] }, itemCountKey)
  assert.deepEqual(a['bone chips'], [{ ts: T, n: 4 }])
  assert.deepEqual(arrivalMoves(null, itemCountKey), {})
  assert.deepEqual(arrivalMoves({}, itemCountKey), {})
})
