// ============================================================================
// mergeGaps.test.mts — the `gaps` module across an archive and the live log (owner, 2026-10-11:
// the Gaps tab counts the archived history too).
// ============================================================================
//
// Hand-built snapshots in the shape gaps.rs serves: rows most mentioned first, capped per domain,
// each with its tallies (eight entries plus the distinct count), copper sums and last three lines.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { factionFix } from '../src/shared/gapFactions'
import { emoteHeadSpeaker, mergeGaps } from '../src/shared/logArchive/mergeGaps'
import { hasMergeRule, mergeModule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'

interface Tally {
  entries: { name: string; n: number }[]
  distinct: number
  all?: string[]
}
type Details = Record<string, unknown> & { samples: string[] }
interface Row {
  domain: string
  name: string
  kinds: string[]
  count: number
  first: string
  last: string
  details: Details
}
interface Snap {
  rows: Row[]
  totals: Record<string, number>
  seen: Record<string, number>
}

const tally = (...pairs: [string, number][]): Tally => ({ entries: pairs.map(([name, n]) => ({ name, n })), distinct: pairs.length })

function row(domain: string, name: string, count: number, extra: Partial<Row> = {}): Row {
  return { domain, name, kinds: ['looted'], count, first: '2026-09-01 10:00:00', last: '2026-09-01 10:00:00', details: { samples: [] }, ...extra }
}

/** A snapshot whose totals and seen are its own row counts, like a fold with nothing capped. */
function snap(rows: Row[], seen: Record<string, number> = {}): Snap {
  const totals: Record<string, number> = { item: 0, mob: 0, spell: 0 }
  for (const r of rows) totals[r.domain] = (totals[r.domain] ?? 0) + 1
  return { rows, totals, seen: { item: 0, mob: 0, spell: 0, ...seen } }
}

test('gaps: the rule is in the lookup and the module is captured', () => {
  assert.ok(hasMergeRule('gaps'))
  assert.ok(CAPTURED_MODULES.includes('gaps'))
})

test('gaps: a name on both sides adds up, its details merged', () => {
  const older = snap([
    row('item', 'Copper Ring', 12, {
      kinds: ['looted', 'received'],
      first: '2026-08-12 09:00:00',
      last: '2026-10-06 20:00:00',
      details: {
        zones: tally(['Blackburrow', 8], ['Qeynos Hills', 4]),
        sources: tally(['a gnoll pup', 12]),
        sales: tally(['1 gold 2 silver', 10], ['free', 2]),
        salesCopper: 1200,
        samples: ['[1] a', '[2] b', '[3] c']
      }
    })
  ])
  const newer = snap([
    row('item', 'Copper Ring', 2, {
      kinds: ['bought', 'looted'],
      first: '2026-10-07 08:00:00',
      last: '2026-10-08 08:00:00',
      details: {
        zones: tally(['Qeynos Hills', 2]),
        sources: tally(['Merchant Bob', 2]),
        paid: tally(['5 gold', 2]),
        paidCopper: 1000,
        samples: ['[4] d']
      }
    })
  ])
  const m = mergeGaps(older, newer) as Snap
  assert.equal(m.rows.length, 1)
  const r = m.rows[0]
  assert.equal(r.count, 14)
  assert.deepEqual(r.kinds, ['looted', 'received', 'bought'], "older's order, then the newer side's new kinds")
  assert.equal(r.first, '2026-08-12 09:00:00')
  assert.equal(r.last, '2026-10-08 08:00:00')
  assert.deepEqual(r.details.zones, { entries: [{ name: 'Blackburrow', n: 8 }, { name: 'Qeynos Hills', n: 6 }], distinct: 2 })
  assert.deepEqual(r.details.sources, { entries: [{ name: 'a gnoll pup', n: 12 }, { name: 'Merchant Bob', n: 2 }], distinct: 2 })
  assert.deepEqual(r.details.sales, tally(['1 gold 2 silver', 10], ['free', 2]), 'a list on one side only is kept as it was')
  assert.deepEqual(r.details.paid, tally(['5 gold', 2]))
  assert.equal(r.details.salesCopper, 1200)
  assert.equal(r.details.paidCopper, 1000)
  assert.deepEqual(r.details.samples, ['[2] b', '[3] c', '[4] d'], 'the last three lines, oldest first')
  assert.deepEqual(m.totals, { item: 1, mob: 0, spell: 0 }, 'a name on both sides is one name')
})

test('gaps: tallies re-rank by count then name, keep eight, and distinct never shrinks below a side', () => {
  const eight: [string, number][] = [['a', 9], ['b', 8], ['c', 7], ['d', 6], ['e', 5], ['f', 4], ['g', 3], ['h', 2]]
  const older = snap([row('mob', 'a gorgon', 1, { details: { zones: { ...tally(...eight), distinct: 20 }, samples: [] } })])
  const newer = snap([row('mob', 'a gorgon', 1, { details: { zones: tally(['h', 10], ['z', 9]), samples: [] } })])
  const zones = (mergeGaps(older, newer) as Snap).rows[0].details.zones as Tally
  assert.deepEqual(
    zones.entries.map((e) => `${e.name}:${e.n}`),
    ['h:12', 'a:9', 'z:9', 'b:8', 'c:7', 'd:6', 'e:5', 'f:4']
  )
  assert.equal(zones.distinct, 20, "the older side's capped list said 20; the union of what was served is 9")
})

test('gaps: a name on one side is kept, mobs join case-folded with the lowercase spelling winning', () => {
  const older = snap([row('mob', 'A gorgon', 3, { kinds: ['considered'] }), row('spell', 'Minor Shielding', 1, { kinds: ['cast'] })], { mob: 5, spell: 2 })
  const newer = snap([row('mob', 'a gorgon', 2, { kinds: ['killed'] }), row('item', 'Rusty Dagger', 1)], { mob: 4, spell: 7 })
  const m = mergeGaps(older, newer) as Snap
  assert.deepEqual(
    m.rows.map((r) => [r.domain, r.name, r.count, r.kinds]),
    [
      ['item', 'Rusty Dagger', 1, ['looted']],
      ['mob', 'a gorgon', 5, ['considered', 'killed']],
      ['spell', 'Minor Shielding', 1, ['cast']]
    ],
    'the domains in the fold’s order'
  )
  assert.deepEqual(m.totals, { item: 1, mob: 1, spell: 1 })
  assert.deepEqual(m.seen, { item: 0, mob: 5, spell: 7 }, 'the larger side’s; the union of two counts is unknowable')
})

test('gaps: rows re-sort by count then name and re-cap at 500 a domain; totals keep a side’s own larger count', () => {
  const many = (from: number, n: number): Row[] => Array.from({ length: n }, (_, i) => row('item', `Item ${String(from + i).padStart(4, '0')}`, 1))
  const older = { ...snap(many(0, 500)), totals: { item: 650, mob: 0, spell: 0 } }
  const newer = snap([row('item', 'Item 0001', 5), row('item', 'Item 0000', 5), row('item', 'Item 9999', 1)])
  const m = mergeGaps(older, newer) as Snap
  assert.equal(m.rows.length, 500)
  assert.deepEqual(m.rows.slice(0, 2).map((r) => [r.name, r.count]), [['Item 0000', 6], ['Item 0001', 6]])
  assert.ok(!m.rows.some((r) => r.name === 'Item 9999'), 'the rows past the cap are counted, not served')
  assert.equal(m.totals.item, 650, '501 names joined, but the older side already said 650')
})

test('gaps: a state that is not a gaps snapshot yields null, and the lookup folds an archive under the live state', () => {
  const live = snap([row('item', 'Copper Ring', 2)], { item: 300 })
  assert.equal(mergeGaps({ rows: 'x', totals: {}, seen: {} }, live), null)
  assert.equal(mergeGaps({ rows: [] }, live), null)
  assert.equal(mergeGaps(live, []), null)
  const archived = snap([row('item', 'Copper Ring', 12)], { item: 250 })
  const merged = mergeModule('gaps', [archived], live)
  assert.equal(merged.used, 1)
  assert.deepEqual((merged.state as Snap).rows.map((r) => [r.name, r.count]), [['Copper Ring', 14]])
  assert.equal((merged.state as Snap).seen.item, 300)
})

test('gaps: the zones list keeps every name across both sides, for the "this zone" filter', () => {
  const older = snap([row('item', 'Bone Chips', 1, { details: { zones: { ...tally(['Befallen', 3]), all: ['Befallen'] }, samples: [] } })])
  const newer = snap([row('item', 'Bone Chips', 1, { details: { zones: tally(['Befallen 4 (Refined)', 2]), samples: [] } })])
  const zones = (mergeGaps(older, newer) as Snap).rows[0].details.zones as Tally
  assert.deepEqual(zones.all, ['Befallen', 'Befallen 4 (Refined)'], 'a side without `all` gives its served names')
  const bare = (mergeGaps(newer, newer) as Snap).rows[0].details.zones as Tally
  assert.equal(bare.all, undefined, 'neither side had one, so none is made up')
})

test("gaps: a mob's con readings keep every name across both sides, so a level only the archive saw stays in the page's range", () => {
  const eight: [string, number][] = [29, 30, 31, 32].flatMap((l): [string, number][] => [[`L${String(l)} apprehensive`, 4], [`L${String(l)} indifferent`, 4]])
  const older = snap([row('mob', 'a gorgon', 1, { details: { cons: { ...tally(['L28 apprehensive', 1]), all: ['L28 apprehensive'] }, samples: [] } })])
  const newer = snap([row('mob', 'a gorgon', 9, { details: { cons: { ...tally(...eight), all: eight.map(([name]) => name) }, samples: [] } })])
  const cons = (mergeGaps(older, newer) as Snap).rows[0].details.cons as Tally
  assert.equal(cons.entries.some((e) => e.name === 'L28 apprehensive'), false, 'the served entries are capped as before')
  assert.ok(cons.all?.includes('L28 apprehensive'))
  assert.equal(cons.distinct, 9)
})

test('mob points from both sides join per mob, each point once', () => {
  const older = { ...snap([]), mobLocs: [{ mob: 'a scout', zone: 'The Feerrott', points: [[-791, 173, -12]] }] }
  const newer = { ...snap([]), mobLocs: [{ mob: 'A scout', zone: 'The Feerrott', points: [[-791, 173, -12], [10, -21, 1]] }] }
  const m = mergeGaps(older, newer) as Snap & { mobLocs: { mob: string; points: number[][] }[] }
  assert.deepEqual(m.mobLocs, [{ mob: 'a scout', zone: 'The Feerrott', points: [[-791, 173, -12], [10, -21, 1]] }])
})

test('kill-faction pairs from both sides join case-folded, counts added, the newer zone kept', () => {
  const older = { ...snap([]), killFactions: [{ mob: 'a gnoll', faction: 'Sabertooths of Blackburrow', n: 3, zone: 'Blackburrow' }] }
  const newer = {
    ...snap([]),
    killFactions: [
      { mob: 'A gnoll', faction: 'sabertooths of blackburrow', n: 2, zone: 'Qeynos Hills' },
      { mob: 'a rat', faction: 'Pests', n: 1, zone: '' }
    ]
  }
  const m = mergeGaps(older, newer) as Snap & { killFactions: { mob: string; n: number; zone: string }[] }
  assert.deepEqual(
    m.killFactions.map((p) => [p.mob, p.n, p.zone]),
    [
      ['a gnoll', 5, 'Qeynos Hills'],
      ['a rat', 1, '']
    ]
  )
})

test('the proof lines of a kill-faction pair join across the archive and the live log, newer last, the last three kills kept (owner, 2026-10-20)', () => {
  const kill = (stamp: string, by: number): string[] => [
    `[${stamp}] Your faction standing with Grobb Merchants has been adjusted by ${String(by)}.`,
    `[${stamp}] You have slain a troll slayer!`
  ]
  const pair = { mob: 'a troll slayer', faction: 'Grobb Merchants', zone: 'Grobb' }
  const older = { ...snap([]), killFactions: [{ ...pair, n: 2, samples: [...kill('Sat Oct 17 20:00:00 2026', 1), ...kill('Sat Oct 17 21:00:00 2026', 2)] }] }
  const newer = { ...snap([]), killFactions: [{ ...pair, n: 2, samples: [...kill('Mon Oct 19 23:56:00 2026', 3), ...kill('Mon Oct 19 23:56:47 2026', 4)] }] }
  const m = mergeGaps(older, newer) as Snap & { killFactions: { n: number; samples?: string[] }[] }
  assert.equal(m.killFactions[0].n, 4)
  assert.deepEqual(m.killFactions[0].samples, [...kill('Sat Oct 17 21:00:00 2026', 2), ...kill('Mon Oct 19 23:56:00 2026', 3), ...kill('Mon Oct 19 23:56:47 2026', 4)])
  const bare = mergeGaps({ ...snap([]), killFactions: [{ ...pair, n: 1 }] }, { ...snap([]), killFactions: [{ ...pair, n: 1 }] }) as Snap & {
    killFactions: { samples?: string[] }[]
  }
  assert.equal(bare.killFactions[0].samples, undefined, 'an older engine serves none, and none is made up')
})

test('mob specials join per mob across the archive and the live log, each once (2026-10-19)', () => {
  const older = { ...snap([]), mobSpecials: [{ mob: 'Lord of Ire', specials: ['Flurries'] }] }
  const newer = { ...snap([]), mobSpecials: [{ mob: 'lord of ire', specials: ['Flurries', 'Rampages'] }] }
  const m = mergeGaps(older, newer) as Snap & { mobSpecials: { mob: string; specials: string[] }[] }
  assert.deepEqual(m.mobSpecials, [{ mob: 'Lord of Ire', specials: ['Flurries', 'Rampages'] }])
})

test('gaps: corpse coin joins per mob, the paying kills added and each coin widened', () => {
  const older = { ...snap([]), mobCoin: [{ mob: 'a hill giant', n: 3, min: [5, 0, 0, 0], max: [40, 9, 9, 9] }] }
  const newer = { ...snap([]), mobCoin: [{ mob: 'A hill giant', n: 2, min: [2, 1, 0, 0], max: [51, 8, 9, 9] }, { mob: 'a bat', n: 1, min: [0, 0, 1, 2], max: [0, 0, 1, 2] }] }
  const m = mergeGaps(older, newer) as Snap & { mobCoin: { mob: string; n: number; min: number[]; max: number[] }[] }
  assert.deepEqual(m.mobCoin, [
    { mob: 'a hill giant', n: 5, min: [2, 0, 0, 0], max: [51, 9, 9, 9] },
    { mob: 'a bat', n: 1, min: [0, 0, 1, 2], max: [0, 0, 1, 2] }
  ])
})

test('gaps: a kill-faction pair with no amount stated takes the newer side of its direction', () => {
  const older = { ...snap([]), killFactions: [{ mob: 'a troll slayer', faction: 'Grobb Merchants', n: 1, zone: 'Innothule Swamp', raised: false }] }
  const newer = { ...snap([]), killFactions: [{ mob: 'a troll slayer', faction: 'Grobb Merchants', n: 1, zone: 'Innothule Swamp', raised: true }] }
  const m = mergeGaps(older, newer) as Snap & { killFactions: { n: number; raised?: boolean }[] }
  assert.equal(m.killFactions[0]?.n, 2)
  assert.equal(m.killFactions[0]?.raised, true)
})

interface Pair {
  mob: string
  faction: string
  n: number
  zone: string
  adjust?: number
  raised?: boolean
  adjusts?: [number, number][]
}
const choppers = (n: number, extra: Partial<Pair> = {}): Pair => ({ mob: 'a guard', faction: 'Gem Choppers', n, zone: 'Ak\'Anon', ...extra })
const joinedPair = (...sides: Pair[]): Pair => {
  const m = sides.map((p) => ({ ...snap([]), killFactions: [p] })).reduce((a, b) => mergeGaps(a, b) as typeof a)
  return (m as unknown as { killFactions: Pair[] }).killFactions[0]
}

test('gaps: a kill-faction pair keeps the amount most lines stated across the join, not a one-off clipped hit on the newer side', () => {
  // 369 archived kills said -5; the live log has one hit clipped at the floor (-4), then capped lines.
  const older = choppers(369, { adjust: -5, raised: false, adjusts: [[-5, 369]] })
  const newer = choppers(400, { adjust: -4, raised: false, adjusts: [[-4, 1]] })
  const p = joinedPair(older, newer)
  assert.equal(p.adjust, -5)
  assert.equal(p.raised, false)
  assert.equal(p.n, 769)
  assert.deepEqual(p.adjusts, [[-5, 369], [-4, 1]], 'the counts are added, so the next join still weighs every side')
  assert.equal(factionFix(['-5'], p), null, 'a page that says -5 is right: no Fix row')
  // Either order, and through a third side (several archive segments, the All characters chain).
  assert.equal(joinedPair(newer, older).adjust, -5)
  assert.equal(joinedPair(newer, older, choppers(2, { adjust: -4, raised: false, adjusts: [[-4, 2]] })).adjust, -5)
})

test('gaps: a kill-faction side saved before the counts were served weighs its amount by its kills', () => {
  const p = joinedPair(choppers(369, { adjust: -5, raised: false }), choppers(3, { adjust: -4, raised: false, adjusts: [[-4, 1]] }))
  assert.equal(p.adjust, -5)
  assert.deepEqual(p.adjusts, [[-5, 369], [-4, 1]])
  // Two such sides: the one with more kills.
  assert.equal(joinedPair(choppers(2, { adjust: -4, raised: false }), choppers(9, { adjust: -5, raised: false })).adjust, -5)
  assert.equal(joinedPair(choppers(9, { adjust: -5, raised: false }), choppers(2, { adjust: -4, raised: false })).adjust, -5)
})

test('gaps: kill-faction amounts stated equally often go to the larger hit, as in the fold; the direction follows the amount', () => {
  const tie = joinedPair(choppers(4, { adjust: -4, raised: false, adjusts: [[-4, 4]] }), choppers(4, { adjust: -5, raised: false, adjusts: [[-5, 4]] }))
  assert.equal(tie.adjust, -5)
  assert.equal(joinedPair(choppers(4, { adjust: -5, raised: false, adjusts: [[-5, 4]] }), choppers(4, { adjust: -4, raised: false, adjusts: [[-4, 4]] })).adjust, -5)
  // A raise stated more often than the newer side's capped "worse" line: the amount's sign is the direction.
  const up = joinedPair(choppers(6, { adjust: 10, raised: true, adjusts: [[10, 6]] }), choppers(1, { raised: false }))
  assert.equal(up.adjust, 10)
  assert.equal(up.raised, true)
  // No side stated an amount: none is made up.
  const capped = joinedPair(choppers(2, { raised: false }), choppers(1, { raised: false }))
  assert.equal(capped.adjust, undefined)
  assert.equal(capped.adjusts, undefined)
})

const raul = (kinds: string[], extra: Record<string, unknown> = {}): Row => ({ ...row('mob', 'Raul', 1, { kinds }), ...extra })
const mergedRow = (older: Row, newer: Row): Record<string, unknown> => (mergeGaps(snap([older]), snap([newer])) as Snap).rows[0] as unknown as Record<string, unknown>

test("gaps: 'may be a player' stands only while NEITHER side has shown the NPC: a side's row without the flag is its proof", () => {
  // Conned once in the archived log; the live log hailed him and he answered.
  assert.equal('maybePlayer' in mergedRow(raul(['considered'], { maybePlayer: true }), raul(['hailed'])), false)
  // The proof in the archive, one con in the live log.
  assert.equal('maybePlayer' in mergedRow(raul(['hailed']), raul(['considered'], { maybePlayer: true })), false)
  // Neither log has shown him to be an NPC.
  assert.equal(mergedRow(raul(['considered'], { maybePlayer: true }), raul(['hailed'], { maybePlayer: true })).maybePlayer, true)
  // A row only one side holds keeps what that side said.
  const lone = mergeGaps(snap([raul(['considered'], { maybePlayer: true })]), snap([])) as Snap
  assert.equal((lone.rows[0] as unknown as Record<string, unknown>).maybePlayer, true)
})

test("gaps: a row's wiki-data flags are the newer side's reading, also when the newer side no longer has one", () => {
  const item = (extra: Record<string, unknown> = {}): Row => ({ ...row('item', 'Bone Chaps', 1), ...extra })
  const suggest = { name: 'Bone Chips', page: 'Bone Chips', distance: 1 }
  assert.equal('suggest' in mergedRow(item({ suggest }), item()), false, 'a near miss the newer data no longer sees')
  assert.deepEqual(mergedRow(item(), item({ suggest })).suggest, suggest)
  assert.equal('zoneTitled' in mergedRow(raul(['killed'], { zoneTitled: true }), raul(['killed'])), false)
  assert.equal('viaRedirect' in mergedRow(raul(['killed'], { viaRedirect: 'The Ghoul Lord' }), raul(['killed'])), false)
  assert.equal(mergedRow(raul(['killed']), raul(['killed'], { viaRedirect: 'The Ghoul Lord' })).viaRedirect, 'The Ghoul Lord')
})

test('gaps: merchant offers survive the join, the same offer counted once (owner, 2026-10-20)', () => {
  const offer = (merchant: string, copper: number, n: number, last: string): Record<string, unknown> => ({ merchant, coin: `${String(copper)} copper`, copper, n, last })
  const older = snap([
    row('item', 'Fungus Spores', 1, {
      kinds: ['appraised'],
      details: { samples: [], offers: [{ ...offer('Klok Koglin', 1143, 2, '2026-10-19 20:00:00'), standing: 'ally', zone: 'Oggok' }] }
    })
  ])
  const newer = snap([
    row('item', 'Fungus Spores', 1, {
      kinds: ['appraised'],
      details: {
        samples: [],
        offers: [
          { ...offer('Klok Koglin', 1143, 1, '2026-10-20 22:27:39'), standing: 'ally', zone: 'Oggok' },
          { ...offer('Klok Nylsi', 1100, 1, '2026-10-20 21:00:00'), per: true }
        ]
      }
    })
  ])
  const merged = mergeGaps(older, newer)
  const offers = merged?.rows[0].details.offers as Record<string, unknown>[]
  assert.deepEqual(
    offers.map((o) => [o.merchant, o.n, o.last]),
    [
      ['Klok Nylsi', 1, '2026-10-20 21:00:00'],
      ['Klok Koglin', 3, '2026-10-20 22:27:39']
    ],
    'the same merchant, price, form and standing add up; newest last'
  )
  // A row only one side holds keeps its offers as they were.
  const one = mergeGaps(older, snap([]))
  assert.equal((one?.rows[0].details.offers as unknown[]).length, 1)
})

test('gaps: forage zones and tradeskills survive the join, every forage zone kept (owner, 2026-10-20)', () => {
  const older = snap([row('item', 'Gray Wolf Skull', 1, { details: { forageZones: { ...tally(['Qeynos Hills', 2]), all: ['Qeynos Hills'] }, tradeskills: tally(['Jewelry Making', 1]), samples: [] } })])
  const newer = snap([row('item', 'Gray Wolf Skull', 1, { details: { forageZones: { ...tally(['The Rathe Mountains', 1]), all: ['The Rathe Mountains'] }, samples: [] } })])
  const details = (mergeGaps(older, newer) as Snap).rows[0].details
  assert.deepEqual((details.forageZones as Tally).all, ['Qeynos Hills', 'The Rathe Mountains'])
  assert.deepEqual((details.tradeskills as Tally).entries, [{ name: 'Jewelry Making', n: 1 }])
})

test('gaps: a Reward Chest leaves an item row’s sources across the join, the mob beside it kept (owner, 2026-10-21)', () => {
  // An archive folded before the chest was told apart from a mob still names it as a source.
  const older = snap([row('item', 'Glowing Widget', 2, { details: { samples: [], sources: tally(['Reward Chest', 1], ['a skeleton', 1]) } })])
  const newer = snap([row('item', 'Fetid Skin', 1, { details: { samples: [], sources: tally(['Reward Chest', 1]), zones: { ...tally(['Befallen', 1]), all: ['Befallen'] } } })])
  const merged = mergeGaps(older, newer)
  const widget = merged?.rows.find((r) => r.name === 'Glowing Widget')
  const skin = merged?.rows.find((r) => r.name === 'Fetid Skin')
  assert.deepEqual(widget?.details.sources, tally(['a skeleton', 1]))
  assert.equal(skin?.details.sources, undefined, 'a chest-only item names no source')
  assert.deepEqual(skin?.details.zones?.all, ['Befallen'], 'its zone stands')
})

test('gaps: an archived row with no details passes the Reward Chest strip as it is', () => {
  const bare = { domain: 'item', name: 'Old Widget', kinds: ['looted'], count: 1, first: '', last: '' } as unknown as Row
  const merged = mergeGaps(snap([bare]), snap([row('item', 'Fetid Skin', 1)]))
  assert.deepEqual(merged?.rows.map((r) => r.name).sort(), ['Fetid Skin', 'Old Widget'])
})

test("THE PLAYER'S OWN PETS SURVIVE THE ARCHIVE MERGE, BOTH SIDES' (OWNER, 2026-10-22: GONEKN'S KILLS STILL ASKED FOR FACTIONS)", () => {
  const older = { ...snap([]), ownPets: ['Gonekn'] }
  const newer = { ...snap([]), ownPets: ['Zobektik', 'Gonekn'] }
  assert.deepEqual((mergeGaps(older, newer) as Snap & { ownPets?: string[] }).ownPets, ['Gonekn', 'Zobektik'])
  assert.deepEqual((mergeGaps(snap([]), snap([])) as Snap & { ownPets?: string[] }).ownPets, [])
})

test("A MOB'S FIGHT NUMBERS JOIN TIER BY TIER ACROSS CHARACTERS, NEVER MIXED ACROSS TIERS (OWNER, 2026-10-23: ALL CHARACTERS)", () => {
  const t0a = { tier: 0, kills: 12, fights: 8, hp: 2300, hits: 40, hitMin: 10, hitMax: 90, attacks: ['slash'], swings: 2 }
  const t0b = { tier: 0, kills: 5, fights: 4, hp: 2500, hits: 9, hitMin: 4, hitMax: 99, attacks: ['kick', 'slash'], swings: 3 }
  const t4 = { tier: 4, kills: 1, fights: 1, hp: 6146, attacks: ['cleave'] }
  const older = snap([row('mob', 'a hill giant', 12, { fight: [t0a] } as Partial<Row>)])
  const newer = snap([row('mob', 'a hill giant', 6, { fight: [t0b, t4] } as Partial<Row>)])
  const got = (mergeGaps(older, newer)?.rows[0] as unknown as { fight: unknown[] }).fight
  assert.deepEqual(got, [
    // HP from the side whose median rests on more whole fights, naming its 8 (a median does not
    // add; owner, 2026-11-29); the swings the larger side's (each is two fights or more); the rest joined.
    { tier: 0, kills: 17, fights: 12, hp: 2300, hpFights: 8, hits: 49, hitMin: 4, hitMax: 99, attacks: ['kick', 'slash'], swings: 3 },
    t4
  ])
})

test('A FIGHT TIER JOINED THREE TIMES (ARCHIVES, THEN LIVE) KEEPS THE MEDIAN OF THE LARGEST SAMPLE AND ITS COUNT, NOT THE SUM (OWNER, 2026-11-29)', () => {
  const t = (fights: number, hp: number) => ({ tier: 0, kills: fights, fights, hp, attacks: ['slash'] })
  const one = snap([row('mob', 'a hill giant', 1, { fight: [t(6, 2000)] } as Partial<Row>)])
  const two = snap([row('mob', 'a hill giant', 1, { fight: [t(20, 2300)] } as Partial<Row>)])
  const three = snap([row('mob', 'a hill giant', 1, { fight: [t(15, 2500)] } as Partial<Row>)])
  const fightOf = (s: unknown) => ((s as Snap).rows[0] as unknown as { fight: { fights: number; hp?: number; hpFights?: number }[] }).fight[0]
  const got = fightOf(mergeGaps(mergeGaps(one, two), three))
  assert.deepEqual([got.fights, got.hp, got.hpFights], [41, 2300, 20])
  // A side with more fights but no median does not take the median's place.
  const none = snap([row('mob', 'a hill giant', 1, { fight: [{ tier: 0, kills: 50, fights: 50, attacks: [] }] } as Partial<Row>)])
  const kept = fightOf(mergeGaps(two, none))
  assert.deepEqual([kept.fights, kept.hp, kept.hpFights], [70, 2300, 20])
})

test("A ROW'S SERVED FIELDS TAKE THE NEWER SIDE: A MERCHANT MET IN AN ARCHIVED LOG KEEPS THE LIVE ROW'S ITEMS SOLD, ROLE AND HAIL ANSWER (OWNER, 2026-11-05: KLOK SASZ COPIED WITH NO ITEMS)", () => {
  const archived = snap([row('merchant', 'Klok Sasz', 2, { kinds: ['spoke', 'hailed'], first: '2026-09-25 22:43:32', last: '2026-10-01 22:57:44', details: { samples: ['[1] a'] } })])
  const live = snap([
    {
      ...row('merchant', 'Klok Sasz', 20, { kinds: ['quoted', 'bought'], first: '2026-11-05 19:59:46', last: '2026-11-05 20:10:50', details: { samples: ['[2] b'] } }),
      role: 'Merchant',
      greeting: 'Welcome, friend.',
      itemsSold: [{ item: 'Ale' }, { item: 'Mead', copper: 52 }]
    } as Row
  ])
  const m = mergeGaps(archived, live) as Snap
  assert.equal(m.rows.length, 1)
  const r = m.rows[0] as Row & { role?: string; greeting?: string; itemsSold?: unknown }
  assert.deepEqual(r.itemsSold, [{ item: 'Ale' }, { item: 'Mead', copper: 52 }], 'the live quotes are on the joined row')
  assert.equal(r.role, 'Merchant')
  assert.equal(r.greeting, 'Welcome, friend.')
  assert.equal(r.count, 22)
  assert.deepEqual(r.kinds, ['spoke', 'hailed', 'quoted', 'bought'])
  assert.equal(r.first, '2026-09-25 22:43:32')
  assert.equal(r.last, '2026-11-05 20:10:50')
  // The other way round, an archived-only field is still kept: the newer side's absence is not a removal.
  const back = mergeGaps(live, archived) as Snap
  assert.deepEqual((back.rows[0] as Row & { itemsSold?: unknown }).itemsSold, [{ item: 'Ale' }, { item: 'Mead', copper: 52 }])
})

/** An item row's quest facts, as much of them as the turn-in test reads. */
interface Facts {
  turnedInTo?: { npc: string; n: number }[]
  quests?: string[]
  givenBy?: { npc: string }
}

test("ONE CHARACTER'S TURN-INS ADD UP ACROSS ITS ARCHIVE AND ITS LIVE LOG, EVERY LOADOUT TOGETHER (OWNER, 2026-11-23: \"CROSS LOAD-OUT ON THE SAME SERVER? YEAH IT ALL COUNTS\")", () => {
  const plea = (count: number, questFacts: Facts): Row => ({ ...row('item', 'Plea to Freeport', count), questFacts }) as Row
  const factsOf = (s: Snap): Facts | undefined => (s.rows[0] as Row & { questFacts?: Facts }).questFacts
  // The archive holds the turn-ins made before it was cut, the live log the ones since: both count.
  const archived = snap([plea(2, { turnedInTo: [{ npc: 'Sir Mollin', n: 2 }], quests: ['Old'], givenBy: { npc: 'Old Giver' } })])
  const live = snap([plea(1, { turnedInTo: [{ npc: 'Sir Mollin', n: 1 }, { npc: 'Guard Alayle', n: 1 }], quests: ['New'] })])
  assert.deepEqual(factsOf(mergeGaps(archived, live) as Snap), {
    turnedInTo: [{ npc: 'Guard Alayle', n: 1 }, { npc: 'Sir Mollin', n: 3 }],
    quests: ['New']
  })
  // A live row whose facts name no turn-in keeps the archive's: the newer side's silence is no undo.
  const quiet = snap([plea(1, { quests: ['New'] })])
  assert.deepEqual(factsOf(mergeGaps(archived, quiet) as Snap)?.turnedInTo, [{ npc: 'Sir Mollin', n: 2 }])
  // One side's facts alone stand as they are.
  assert.deepEqual(factsOf(mergeGaps(archived, snap([row('item', 'Plea to Freeport', 1)])) as Snap), factsOf(archived))
  // Through the archive lookup too, oldest first.
  const third = snap([plea(1, { turnedInTo: [{ npc: 'Sir Mollin', n: 4 }] })])
  const folded = mergeModule('gaps', [archived, third], live).state as Snap
  assert.deepEqual(factsOf(folded)?.turnedInTo, [{ npc: 'Guard Alayle', n: 1 }, { npc: 'Sir Mollin', n: 7 }])
})

// Owner, 2026-12-08: a Mobs row named `Froham the Forgotten sighs heavily and`, from his log's
// `Froham the Forgotten sighs heavily and says, 'Looks like it's not comin'...'`. A saved or archived
// state folded before the engine read emote heads still names those rows; they join the NPC's own.
test('gaps: a row named by an emote head joins its NPC, or goes', () => {
  const older = snap([
    row('mob', 'Froham the Forgotten sighs heavily and', 1, { kinds: ['spoke'] }),
    row('mob', 'Bondl Felligan burps loudly in your face and', 2, { kinds: ['spoke'] }),
    row('mob', 'smiles and', 1, { kinds: ['spoke'] }),
    row('item', 'Rusty Dagger and', 1)
  ])
  const newer = snap([row('mob', 'Froham the Forgotten', 3, { kinds: ['hailed'] })])
  const merged = mergeGaps(older, newer)
  assert.ok(merged)
  const mobs = merged.rows.filter((r) => r.domain === 'mob').map((r) => [r.name, r.count])
  assert.deepEqual(mobs, [
    ['Froham the Forgotten', 4],
    ['Bondl Felligan', 2]
  ])
  assert.ok(merged.rows.some((r) => r.domain === 'item' && r.name === 'Rusty Dagger and'), 'only Mobs rows are speakers')
})

test('gaps: emoteHeadSpeaker reads the owner emote heads and keeps names whole', () => {
  for (const [head, name] of [
    ['Froham the Forgotten sighs heavily and', 'Froham the Forgotten'],
    ['Srafen the Soaked looks around frantically a moment then laughs and', 'Srafen the Soaked'],
    ['Bondl Felligan suddenly becomes completely sober and', 'Bondl Felligan'],
    ['Kargek Redblade looks up from his forge and', 'Kargek Redblade'],
    ['Erudite traveler clears his throat and', 'Erudite traveler'],
    ['Froglok ilis knight growls and', 'Froglok ilis knight']
  ]) {
    assert.equal(emoteHeadSpeaker(head), name, head)
  }
  for (const name of ['Captain Vekeros', 'a lesser spirit', 'Abe the Abandoned', 'Dillon the Drowned']) assert.equal(emoteHeadSpeaker(name), undefined, name)
  assert.equal(emoteHeadSpeaker('smiles and'), null)
})
