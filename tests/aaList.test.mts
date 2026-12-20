// What `/alt list` and `You activate X.` say of the AAs held (src/shared/aaList.ts), and the order of
// proof they take in the ranks (src/shared/aaRanks.ts; owner, 2026-11-25): list, activation, pick,
// then purchase lines and grants; a purchase logged after the list raises it. The fixtures are the
// owner's own lines (docs/community/plans/2026-11-25-aa-window/): a maxed WAR/SHM/MNK, and a fresh
// level-1 ENC/WAR owning nothing.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AA_SPELL_NAMES, aaBlockRank, aaListRead, aaRowListRank, aaUseCounts, type AaActivation, type AaListBlock, type AaListRun } from '../src/shared/aaList'
import { aaKey, aaPickHeard, rankAasFrom, type AaLogInput, type AaPicks, type AaRanked } from '../src/shared/aaRanks'
import { aaRequirements, withGranted } from '../src/shared/aaGranted'
import { aaBoard, aaCantTell, aaLeft } from '../src/shared/aaBoard'
import { aaRecommend } from '../src/shared/aaRecommend'
import { AA_CORRECTIONS, AA_ROWS, applyAaCorrections } from '../src/shared/aaOfficial'
import { AA_TABLE } from '../src/shared/aaTable.generated'
import { mergeLeveling } from '../src/shared/logArchive/mergeLeveling'
import { aaFold } from '../src/shared/aaLogMatch'
import { CLASS_ABBRS, type ClassAbbr } from '../src/shared/classCombo'
import { aaActivation } from '../src/shared/aaLinks'
import { AA_SPELL_CAST_TOPS, aaMayHaveCast } from '../src/shared/aaSpellNames'
import type { AASpendEvent, LevelingSnap } from '../src/shared/types'

const T = Date.parse('2026-11-25T16:02:11')

/** The blocks of a list as the engine's fold joins them (one run: the fixtures hold one each). */
function runOf(file: string, ts = T): AaListRun {
  const blocks: AaListBlock[] = []
  for (const raw of readFileSync(new URL(`./fixtures/aaList/${file}`, import.meta.url), 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/^\[[^\]]+\] /, '')
    const head = /^Ability #(\d+): (.+)$/.exec(line)
    const last = blocks.at(-1)
    if (head !== null) blocks.push({ id: Number(head[1]), name: head[2].trim(), description: '', cost: null })
    else if (line.startsWith('Description: ') && last !== undefined) last.description = line.slice('Description: '.length).trim()
    else if (line.startsWith('Cost per Level: ') && last !== undefined) last.cost = Number(line.slice('Cost per Level: '.length))
  }
  return { ts, blocks }
}

const OWNER = runOf('owner-maxed-war-shm-mnk.txt')
const FRESH = runOf('fresh-enc-war.txt')
const WSM: ClassAbbr[] = ['WAR', 'SHM', 'MNK']

const ranks = (input: Partial<AaLogInput>, picks: AaPicks = {}, classes: ClassAbbr[] = WSM): AaRanked[] =>
  withGranted(rankAasFrom({ spends: [], ...input }, picks), { level: 50, classes })
const row = (ranked: readonly AaRanked[], key: string): AaRanked => {
  const r = ranked.find((x) => x.key === key)
  assert.ok(r !== undefined, key)
  return r
}
const act = (name: string, ts = T + 1): AaActivation => ({ name, first: ts })
const spend = (ability: string, rank: number, ts: number, cost = 1): AASpendEvent => ({ ts, ability: `${ability} ${String(rank)}`, cost, rank })

test('the fixtures are the real runs: 118 blocks maxed, Combat Fury in both', () => {
  assert.equal(OWNER.blocks.length, 118)
  assert.ok(FRESH.blocks.some((b) => b.name === 'Combat Fury'))
})

test('a block reads its rank off the text, and off the cost when the text cannot', () => {
  const fury = AA_ROWS.find((r) => r.name === 'Combat Fury')
  assert.ok(fury !== undefined)
  assert.equal(aaBlockRank(fury, { id: 40, name: 'Combat Fury', description: 'with all skills by 5%.', cost: 4 }), 4)
  assert.equal(aaBlockRank(fury, { id: 40, name: 'Combat Fury', description: 'with all skills by 1%.', cost: 1 }), 1)
  assert.equal(aaBlockRank(fury, { id: 40, name: 'Combat Fury', description: 'no number', cost: 3 }), 3)
  // One block of rank 1 is unowned; a current-and-next pair is the current rank.
  const bane = AA_ROWS.find((r) => r.name === 'Banestrike')
  assert.ok(bane !== undefined)
  const b = (pct: number): AaListBlock => ({ id: 15073, name: 'Banestrike', description: `abilities by ${String(pct)}%.`, cost: 0 })
  assert.equal(aaRowListRank(bane, [b(2)]), 0)
  assert.equal(aaRowListRank(bane, [b(2), b(4)]), 1)
  assert.equal(aaRowListRank(bane, [b(10)]), 4)
})

test('KUNARK NEW RANKS: a maxed row printing its top rank and a rank the table lacks keeps its top rank (owner, 2026-12-08 10:05)', () => {
  const blk = (name: string, id: number, description: string, cost: number): AaListBlock => ({ id, name, description, cost })
  const nd = AA_ROWS.find((r) => r.name === 'Natural Durability')
  const dr = AA_ROWS.find((r) => r.name === 'Double Riposte')
  const bp = AA_ROWS.find((r) => r.name === 'Burst of Power')
  assert.ok(nd !== undefined && dr !== undefined && bp !== undefined)
  // The game's own lines; the new rank's cost fits a low rank of the table (2, 1), its text none.
  const ndNew = blk('Natural Durability', 315, 'This passive ability increases your maximum base health (derived from your stamina) by 13.25%.', 4)
  const ndTop = blk('Natural Durability', 315, 'This passive ability increases your maximum base health (derived from your stamina) by 12%.', 2)
  // Since the window's top ranks (aaOfficial.ts KUNARK_RAISES) its cost 4 fits ranks 2 and 5: no rank alone.
  assert.equal(aaBlockRank(nd, ndNew), null, 'read alone, the cost fits two ranks')
  assert.equal(aaRowListRank(nd, [ndNew, ndTop]), 4)
  const drTop = blk('Double Riposte', 104, 'This passive ability grants you a 15% chance to perform a double riposte.', 9)
  const drNew = blk('Double Riposte', 104, 'This passive ability grants you a 20% chance to perform a double riposte.', 3)
  assert.equal(aaRowListRank(dr, [drTop, drNew]), 3)
  // Both read as one rank (the new rank still states 15%): that rank, as before.
  const bpTop = blk('Burst of Power', 189, 'This passive ability increases your flurry chance (up to two extra attacks after a primary slot triple attack) by 15%.', 9)
  const bpNew = blk('Burst of Power', 189, 'This passive ability increases your double attack chance by 3% and your flurry chance (up to two extra attacks after a primary slot triple attack) by 15%.', 11)
  assert.equal(aaRowListRank(bp, [bpTop, bpNew]), 3)
})

test("KUNARK LIST (the owner's 10:05:24 run, 2026-12-08): every rank the AA window shows, and no top short of its Max", () => {
  const run = runOf('owner-kunark-war-shm-mnk-2026-12-08.txt', Date.parse('2026-12-08T10:05:24'))
  assert.equal(run.blocks.length, 150)
  // Rampage's two blocks print the same text and cost: its rank comes from the cast (`Rampage II`).
  const board = aaBoard(ranks({ list: run, activations: [{ ...act('Rampage'), rank: 2 }] }, {}, WSM), { classes: WSM, own: true })
  const at = (key: string): string => {
    const b = board.find((x) => x.r.key === key)
    assert.ok(b !== undefined, key)
    return `${String(b.r.rank)}/${String(b.max)}${b.buyable ? ` next ${String(b.cost?.next ?? '?')}` : ''}`
  }
  // The window's Cur/Max and Cost (General, Archetype, Class tabs; screenshots, owner, 2026-12-08). The Unbound rows'
  // rank 4 is next 0, not the window's 5: the game granted it at the level-55 ding for 0 (the owner's log,
  // 2026-12-09 00:52:45), as the page states since rev 207093.
  // prettier-ignore
  const window: [string, string][] = [
    ['First Aid', '6/8 next 12'], ['Combat Agility', '3/8 next 8'], ['Combat Stability', '3/8 next 8'], ['Combat Fury', '4/6 next 6'],
    ['Circular Breathing', '4/8 next 6'], ['Energetic Attunement', '0/10 next 5'], ['Natural Durability', '4/7 next 4'],
    ['Innate Eminence', '5/15 next 3'], ['Innate Spell Resistance', '5/15 next 2'], ['Planar Power', '0/5 next 2'],
    ['Innate Metabolism', '3/3'], ['Fear Resistance', '4/4'],
    ['Ambidexterity', '1/2 next 12'], ['Healing Boon', '3/6 next 12'], ['Quick Damage', '3/4 next 12'], ['Burst of Power', '3/12 next 11'],
    ['Finishing Blow', '3/6 next 8'], ['Healing Adept', '3/6 next 8'], ['Healing Gift', '3/6 next 8'], ['Mastery of the Past', '3/6 next 8'],
    ['Fury of Magic', '4/6 next 6'], ['Mental Clarity', '4/8 next 6'], ['Innate Enlightenment', '0/5 next 5'], ['Rampage', '2/4 next 5'],
    ['Double Riposte', '3/6 next 3'], ['Radiant Cure', '0/3 next 2'], ['Strikethrough', '0/3 next 2'], ['Acrobatics', '3/3'],
    ['Improved Mend', '3/6 next 9'], ['Rabid Bear', '0/4 next 5'], ['Unbound Cascade', '3/4 next 0'], ['Unbound Wrath', '3/4 next 0'],
    ['Unbound Alacrity', '3/4 next 0'], ['Virulent Paralysis', '0/3 next 3'], ['Living Shield', '0/2 next 2'], ['Technique of Master Wu', '0/5 next 2']
  ]
  for (const [key, shown] of window) assert.equal(at(key), shown, key)
  // A one-block row or a pair of like blocks the list cannot read stays can't-tell, never maxed.
  for (const key of ['Purify Body', 'Area Taunt', 'Distant Strike']) {
    const b = board.find((x) => x.r.key === key)
    assert.deepEqual([b?.r.unknown, b?.max], [true, key === 'Distant Strike' ? 1 : 4], key)
  }
})

test("OWNER'S MAXED LIST: Combat Fury 4/4 from the list; Quick Buff and Improved Bash can't be told", () => {
  const ranked = ranks({ list: OWNER })
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [4, 'list'])
  for (const one of ['Quick Buff', 'Improved Bash']) {
    assert.equal(row(ranked, one).unknown, true, one)
    assert.equal(row(ranked, one).rank, 0, one)
  }
  assert.equal(row(ranked, 'Banestrike').rank, 1)
})

test("A SPECIAL ROW the list printed but cannot read is not sold for points: rank 0, never can't-tell", () => {
  const run: AaListRun = { ts: T, blocks: [{ id: 26124, name: 'Race Reincarnation: Troll', description: 'This passive ability increases your hitpoint regeneration by 3.', cost: 0 }] }
  const troll = ranks({ list: run }).find((r) => r.row.section === 'special' && /Troll/.test(r.key))
  assert.ok(troll !== undefined)
  assert.deepEqual([troll.rank, troll.unknown], [0, undefined])
})

test("A STALE LIST says nothing of the row it printed three times: the purchase line settles it", () => {
  // The owner's list was taken two minutes after buying Pottery Mastery 3 (15:42), before any zone or
  // swap: Pottery printed rank 2, rank 3 and an unsold "rank 4".
  const alone = ranks({ list: OWNER })
  assert.equal(row(alone, 'Pottery Mastery').unknown, true)
  const bought = [1, 2, 3].map((k) => spend('Pottery Mastery', k, T - 120_000 + k))
  const ranked = ranks({ list: OWNER, spends: bought })
  assert.deepEqual([row(ranked, 'Pottery Mastery').rank, row(ranked, 'Pottery Mastery').source], [3, 'log'])
})

test("OWNER'S MAXED LIST (2026-11-25): only the Kunark patch's new ranks and rows are left to buy", () => {
  const board = aaBoard(ranks({ list: OWNER }), { classes: WSM, own: true })
  const recs = aaRecommend(board, 50)
  // The patch's rows and ranks: a 2026-12-08 correction, a rank the page leaves unvalued (`?`), a rank past the old cap
  // of 50 (the page states Unbound Cascade's rank 4 at 55 since rev 215559, so no correction or `?` names it), or a top
  // the page raised in its prices only (Critical Affliction, rev 215559: 6 prices, its effect list still 3/6/9).
  const lists = (t: string): number => Math.max(1, ...[...t.replace(/Requirements:.*$/, '').matchAll(/\d+(?:\/[\d?]+)+/g)].map((m) => m[0].split('/').length))
  const pricedPast = (r: (typeof AA_ROWS)[number]): boolean => lists(r.text) > 1 && r.cost.split('/').length > lists(r.text)
  const kunark = new Set(AA_ROWS.filter((r) => (r.marks ?? []).some((m) => m.date === '2026-12-08') || /\?/.test(`${r.cost} ${r.text}`) || (aaRequirements(r)?.levels ?? []).some((l) => l > 50) || pricedPast(r)).map((r) => r.name))
  assert.ok(recs.items.length > 0)
  for (const i of recs.items) assert.ok(kunark.has(i.b.r.row.name), i.b.r.key)
  assert.ok(aaLeft(board).count > 0)
  const unsure = aaCantTell(board).map((b) => b.r.key)
  assert.ok(unsure.includes('Quick Buff') && unsure.includes('Improved Bash'), unsure.join(', '))
})

test('FRESH CHARACTER: the list says Combat Fury 0, and it is for sale', () => {
  const ranked = ranks({ list: FRESH }, {}, ['ENC', 'WAR'])
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [0, 'list'])
  const board = aaBoard(ranked, { classes: ['ENC', 'WAR'], own: true })
  assert.ok(aaRecommend(board, 20).items.some((i) => i.b.r.key === 'Combat Fury'))
})

test('ACTIVATION: "You activate Quick Buff." holds it; "You activate Skull Bash." changes nothing', () => {
  const ranked = ranks({ list: OWNER, activations: [act('Quick Buff'), act('Skull Bash')] })
  const qb = row(ranked, 'Quick Buff')
  assert.deepEqual([qb.rank, qb.source, qb.unknown], [1, 'activated', undefined])
  assert.equal(row(ranked, 'Improved Bash').unknown, true)
  const without = ranks({ list: OWNER, activations: [act('Skull Bash')] })
  assert.deepEqual(
    without.map((r) => [r.key, r.rank, r.source]),
    ranks({ list: OWNER }).map((r) => [r.key, r.rank, r.source])
  )
})

test('RUNG 1, the list, beats a pick and every purchase logged before the zone-in before it', () => {
  const before = [1, 2, 3, 4].map((k) => spend('Combat Fury', k, T - 1000 + k))
  // A zone (or a respec since, as in tests/fixtures/aa-mnemonic-respec.log) between them: the list is current.
  const list = { ...FRESH, zoneBefore: T - 500 }
  const ranked = ranks({ list, spends: before }, { 'Combat Fury': 3 }, ['ENC', 'WAR'])
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [0, 'list'])
})

test('THE POTTERY CASE: a purchase with no zone-in before the list beats it (purchase 15:42, list 15:44)', () => {
  const at = (hm: string): number => Date.parse(`2026-11-25T${hm}`)
  const list: AaListRun = { ...OWNER, ts: at('15:44:21'), zoneBefore: at('15:30:00') }
  const bought = [1, 2, 3].map((k) => spend('Pottery Mastery', k, at('15:42:00') + k))
  const ranked = ranks({ list, spends: bought })
  assert.deepEqual([row(ranked, 'Pottery Mastery').rank, row(ranked, 'Pottery Mastery').source], [3, 'log'])
  // The same shape where the list reads the row (current and next block): the purchase still wins.
  const fury = (pct: number, cost: number): AaListBlock => ({ id: 40, name: 'Combat Fury', description: `with all skills by ${String(pct)}%.`, cost })
  const stale: AaListRun = { ts: at('15:44:21'), zoneBefore: at('15:30:00'), blocks: [fury(2, 2), fury(3, 3)] }
  const furyBought = [1, 2, 3].map((k) => spend('Combat Fury', k, at('15:42:00') + k))
  const read = ranks({ list: stale, spends: furyBought })
  assert.deepEqual([row(read, 'Combat Fury').rank, row(read, 'Combat Fury').source], [3, 'log'])
  // A zone-in between the purchase and the list: the list is current and wins.
  const zoned = ranks({ list: { ...stale, zoneBefore: at('15:43:00') }, spends: furyBought })
  assert.deepEqual([row(zoned, 'Combat Fury').rank, row(zoned, 'Combat Fury').source], [2, 'list'])
})

test('RUNG 2: a ranked cast holds the AA at its numeral; a spell no AA row names changes nothing', () => {
  const ranked = ranks({ activations: [{ ...act('Rampage'), rank: 2 }, { ...act('Scorching Arrow'), rank: 4 }] })
  assert.deepEqual([row(ranked, 'Rampage').rank, row(ranked, 'Rampage').source], [2, 'activated'])
  assert.ok(row(ranked, 'Rampage').max >= 2)
  assert.deepEqual(
    ranks({ activations: [{ ...act('Scorching Arrow'), rank: 4 }] }).map((r) => [r.key, r.rank, r.source]),
    ranks({}).map((r) => [r.key, r.rank, r.source])
  )
  // The reuse timer, a toggle off, an interrupt and (Finishing Blow) reach here as a name alone.
  const named = ranks({ activations: [act('Heroic Leap'), act('Point Blank Fire'), act('Finishing Blow')] })
  for (const k of ['Heroic Leap', 'Point Blank Fire', 'Finishing Blow']) assert.ok(row(named, k).rank >= 1, k)
})

test('THE STALE-LIST EXCEPTION: a purchase logged after the list raises the rank above it', () => {
  const after = [spend('Combat Fury', 1, T + 60_000), spend('Combat Fury', 2, T + 61_000)]
  const ranked = ranks({ list: FRESH, spends: after }, {}, ['ENC', 'WAR'])
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [2, 'log'])
})

test('RUNG 2, an activation, beats a pick of 0 (a pick above it still counts on a multi-rank row)', () => {
  const zero = ranks({ activations: [act('Quick Buff')] }, { 'Quick Buff': 0 })
  assert.deepEqual([row(zero, 'Quick Buff').rank, row(zero, 'Quick Buff').source], [1, 'activated'])
})

test('RUNG 3, the pick, beats purchase lines when neither list nor activation says anything', () => {
  const spends = [1, 2].map((k) => spend('Combat Fury', k, T + k))
  const ranked = ranks({ spends }, { 'Combat Fury': 4 })
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [4, 'pick'])
  // "I have it" on a row the list cannot read is a pick, and it settles the row.
  const had = ranks({ list: OWNER }, { 'Improved Bash': 1 })
  assert.deepEqual([row(had, 'Improved Bash').rank, row(had, 'Improved Bash').source, row(had, 'Improved Bash').unknown], [1, 'pick', undefined])
})

test('RUNG 4, purchase lines, with no list read at all: today behaviour, nothing marked unknown', () => {
  const spends = [1, 2].map((k) => spend('Combat Fury', k, T + k))
  const ranked = ranks({ spends })
  assert.deepEqual([row(ranked, 'Combat Fury').rank, row(ranked, 'Combat Fury').source], [2, 'log'])
  assert.equal(row(ranked, 'Quick Buff').unknown, undefined)
  const board = aaBoard(ranked, { classes: WSM, own: true })
  assert.ok(aaRecommend(board, 20).items.some((i) => i.b.r.key === 'Quick Buff'))
})

test('the list maps its names onto the rows: apostrophes and race rows', () => {
  const read = aaListRead(OWNER, AA_ROWS, aaKey)
  // The game writes `Warriors Endurance` (the wiki too since rev 207093, `Warrior's Endurance` before); the race lines `Race Reincarnation: Iksar`.
  assert.ok(read.printed.has('warriors endurance'))
  assert.ok([...read.printed].some((f) => f.endsWith('reincarnation: iksar')))
  assert.equal(read.ts, T)
})

test('mergeLeveling: the newer list run wins, activations join by name', () => {
  const base: LevelingSnap = { levels: [], aaGains: [], aaSpends: [], aaPotions: [] }
  const older: LevelingSnap = { ...base, aaList: { ts: 5, blocks: [] }, aaActivations: [{ name: 'Quick Buff', first: 1 }] }
  const newer: LevelingSnap = { ...base, aaList: null, aaActivations: [{ name: 'Quick Buff', first: 8 }, { ...act('Rampage', 7), rank: 2 }] }
  const m = mergeLeveling(older, newer)
  assert.ok(m !== null)
  assert.equal(m.aaList?.ts, 5)
  assert.deepEqual(m.aaActivations, [{ name: 'Quick Buff', first: 1 }, { name: 'Rampage', first: 7, rank: 2 }])
  const lower = mergeLeveling(newer, { ...base, aaActivations: [{ ...act('Rampage', 9), rank: 1 }] })
  assert.deepEqual(lower?.aaActivations?.find((a) => a.name === 'Rampage'), { name: 'Rampage', first: 7, rank: 2 })
  // A segment written before 2026-11-27 carries a `last` stamp; the merge drops it.
  const stamped = { ...base, aaActivations: [{ name: 'Quick Buff', first: 3, last: 4 }] }
  assert.deepEqual(mergeLeveling(stamped, stamped)?.aaActivations, [{ name: 'Quick Buff', first: 3 }])
  const later = mergeLeveling(older, { ...base, aaList: { ts: 9, blocks: [] } })
  assert.equal(later?.aaList?.ts, 9)
  // A segment written before the fields reads as one without them.
  assert.equal(mergeLeveling(base, base)?.aaActivations, undefined)
  assert.equal(mergeLeveling(base, older)?.aaList?.ts, 5)
})

test('AA_SPELL_NAMES is every AA table name that is also a spell name (spells.json)', () => {
  const spells = (JSON.parse(readFileSync(new URL('../src/main/data/spells.json', import.meta.url), 'utf8')) as { spells: { name: string }[] }).spells
  const names = new Set(spells.map((s) => aaFold(s.name)))
  const both = AA_ROWS.filter((r) => names.has(aaFold(r.name))).map((r) => aaFold(r.name))
  assert.deepEqual([...new Set(both)].sort(), [...AA_SPELL_NAMES].sort())
  assert.deepEqual([...AA_SPELL_NAMES].sort(), ['divine aura', 'rampage', 'stoicism'])
})

test('A SPELL CAST with no numeral does not prove the AA of the same name; an activation, reuse line or ranked cast still does', () => {
  // The engine marks a name seen only in `You begin casting X.` with no numeral (castOnly).
  const cast = (name: string): AaActivation => ({ ...act(name), castOnly: true })
  const casts = ranks({ activations: [cast('Divine Aura'), cast('Stoicism'), cast('Rampage')] }, {}, ['CLR', 'SHM', 'ENC'])
  for (const key of ['Divine Aura', 'Stoicism', 'Rampage']) assert.deepEqual([key, row(casts, key).source], [key, 'none'])
  // `You activate Divine Aura.` (no castOnly) and `You begin casting Rampage II.` keep counting.
  const used = ranks({ activations: [act('Divine Aura'), { ...act('Rampage'), rank: 2 }] }, {}, ['CLR', 'ENC'])
  assert.deepEqual([row(used, 'Divine Aura').rank, row(used, 'Divine Aura').source], [1, 'activated'])
  assert.deepEqual([row(used, 'Rampage').rank, row(used, 'Rampage').source], [2, 'activated'])
  // A numeral-less cast of an AA no spell shares a name with keeps counting (the engine keeps `Origin`).
  assert.equal(row(ranks({ activations: [cast('Quick Buff')] }), 'Quick Buff').source, 'activated')
})

/** Every three-class loadout of the sixteen classes (560). */
const COMBOS: ClassAbbr[][] = CLASS_ABBRS.flatMap((a, i) => CLASS_ABBRS.slice(i + 1).flatMap((b, j) => CLASS_ABBRS.slice(i + j + 2).map((c): ClassAbbr[] => [a, b, c])))
const tier = (name: string, n: number): AaActivation => ({ ...act(name), rank: n })

test("A SPELL TIER IS NO AA RANK: a Shaman's `Stoicism VI` makes no sixth Stoicism to buy, on any class or loadout (2026-12-05)", () => {
  // The owner's log: `You begin casting Stoicism IV.` (his Shaman's spell at tier 4); another
  // Shaman's `Stoicism VIII`. Spell tiers run II to X; the AA is passive and has 5 ranks.
  assert.equal(COMBOS.length, 560)
  for (const n of [2, 4, 5, 6, 8, 10]) {
    // The maxed list prints Stoicism's rank 5 once (`... backward by 50%.`): 5 of 5 on every loadout.
    const listed = rankAasFrom({ spends: [], list: OWNER, activations: [tier('Stoicism', n)] }, {})
    const loadouts = n === 6 ? [...CLASS_ABBRS.map((c): ClassAbbr[] => [c]), ...COMBOS] : CLASS_ABBRS.map((c): ClassAbbr[] => [c])
    for (const classes of loadouts) {
      const board = aaBoard(withGranted(listed, { level: 50, classes }), { classes, own: true })
      const b = board.find((x) => x.r.key === 'Stoicism')
      assert.ok(b !== undefined)
      assert.deepEqual([b.r.rank, b.max, b.buyable, b.r.source], [5, 5, false, 'list'], `${classes.join('/')}: Stoicism ${String(n)}`)
      assert.ok(!aaRecommend(board, 50).items.some((i) => i.b.r.key === 'Stoicism'), classes.join('/'))
    }
    // With no list, purchase or pick, the cast holds nothing: the spell is not the AA.
    const bare = row(ranks({ activations: [tier('Stoicism', n)] }, {}, ['SHM', 'WAR', 'MNK']), 'Stoicism')
    assert.deepEqual([bare.rank, bare.max, bare.source], [0, 5, 'none'], `Stoicism ${String(n)} alone`)
    // A purchase line still holds what was bought, and the spell's tier does not raise it.
    const bought = row(ranks({ spends: [spend('Stoicism', 3, T - 5)], activations: [tier('Stoicism', n)] }), 'Stoicism')
    assert.deepEqual([bought.rank, bought.max, bought.source], [3, 5, 'log'], `Stoicism ${String(n)} after rank 3`)
  }
})

test('A SPELL TIER past the AA rank count is the spell (Divine Aura V, Rampage V); the AA casts Divine Aura I and Rampage II still count', () => {
  const rampage = AA_ROWS.find((r) => r.name === 'Rampage')?.ranks
  assert.equal(rampage, 4, "four ranks since the Kunark patch (the owner's window)")
  // The Cleric AA's count is the page's (4 since rev 205653); the tier one past it is the spell.
  const aura = AA_ROWS.find((r) => r.name === 'Divine Aura')?.ranks ?? 0
  const spells = ranks({ activations: [tier('Divine Aura', aura + 1), tier('Rampage', 5)] }, {}, ['CLR', 'ENC', 'WAR'])
  assert.deepEqual([row(spells, 'Divine Aura').source, row(spells, 'Divine Aura').max], ['none', aura])
  assert.deepEqual([row(spells, 'Rampage').source, row(spells, 'Rampage').max], ['none', 4])
  const own = ranks({ activations: [tier('Divine Aura', 1), tier('Rampage', 2)] }, {}, ['CLR', 'WAR'])
  assert.deepEqual([row(own, 'Divine Aura').rank, row(own, 'Divine Aura').source], [1, 'activated'])
  assert.deepEqual([row(own, 'Rampage').rank, row(own, 'Rampage').source], [2, 'activated'])
  // A name no spell shares keeps THE LOG WINS: a numeral past the wiki's count raises the top.
  const fury = row(ranks({ activations: [tier('Combat Fury', 7)] }), 'Combat Fury')
  assert.deepEqual([fury.rank, fury.max, fury.source], [7, 7, 'activated'])
})

test("AA_SPELL_CAST_TOPS: each shared name's top is its row's (rank count, 0 passive), and the engine's copy is the same", () => {
  for (const [name, top] of Object.entries(AA_SPELL_CAST_TOPS)) {
    const r = AA_ROWS.find((x) => aaFold(x.name) === name)
    assert.ok(r !== undefined, name)
    assert.equal(top, aaActivation(r.text) === null ? 0 : r.ranks, name)
  }
  // engine/crates/fold/src/modules/combo/evidence.rs keeps a copy for the class evidence.
  const rust = readFileSync(new URL('../engine/crates/fold/src/modules/combo/evidence.rs', import.meta.url), 'utf8')
  const body = /const AA_SPELL_CAST_TOPS: \[\(&str, i64\); \d+\] = \[([^\]]*)\];/.exec(rust)?.[1] ?? ''
  const copy = Object.fromEntries([...body.matchAll(/\("([^"]+)",\s*(\d+)\)/g)].map((m) => [m[1], Number(m[2])]))
  assert.deepEqual(copy, AA_SPELL_CAST_TOPS)
  assert.deepEqual([aaMayHaveCast('rampage', 0), aaMayHaveCast('rampage', 2), aaMayHaveCast('rampage', 5), aaMayHaveCast('stoicism', 1), aaMayHaveCast('combat fury', 1)], [false, true, false, false, false])
})

test('A STORED PICK from before the fix (Stoicism 6, picked while the top read 6) reads as 5 of 5', () => {
  const r = row(ranks({}, { Stoicism: 6 }), 'Stoicism')
  assert.deepEqual([r.rank, r.max, r.source], [5, 5, 'pick'])
  // Under a list the pick is not read at all.
  assert.deepEqual([row(ranks({ list: OWNER }, { Stoicism: 6 }), 'Stoicism').rank, row(ranks({ list: OWNER }, { Stoicism: 6 }), 'Stoicism').source], [5, 'list'])
})

test('aaUseCounts: a passive AA a spell shares the name with takes no use line; an activated one only up to its rank count', () => {
  const at = (name: string): (typeof AA_ROWS)[number] => {
    const r = AA_ROWS.find((x) => x.name === name)
    assert.ok(r !== undefined, name)
    return r
  }
  assert.deepEqual([1, 5].map((n) => aaUseCounts(at('Stoicism'), n)), [false, false])
  const aura = at('Divine Aura').ranks
  assert.deepEqual([1, aura, aura + 1].map((n) => aaUseCounts(at('Divine Aura'), n)), [true, true, false])
  assert.deepEqual([4, 5].map((n) => aaUseCounts(at('Rampage'), n)), [true, false])
  assert.deepEqual([1, 9].map((n) => aaUseCounts(at('Combat Fury'), n)), [true, true])
})

test('mergeLeveling: a name stays castOnly only when every segment saw it only as a bare cast', () => {
  const base: LevelingSnap = { levels: [], aaGains: [], aaSpends: [], aaPotions: [] }
  const bare: LevelingSnap = { ...base, aaActivations: [{ name: 'Divine Aura', first: 1, castOnly: true }] }
  const proved: LevelingSnap = { ...base, aaActivations: [{ name: 'Divine Aura', first: 5 }] }
  assert.deepEqual(mergeLeveling(bare, bare)?.aaActivations, [{ name: 'Divine Aura', first: 1, castOnly: true }])
  assert.deepEqual(mergeLeveling(bare, proved)?.aaActivations, [{ name: 'Divine Aura', first: 1 }])
  assert.deepEqual(mergeLeveling(proved, bare)?.aaActivations, [{ name: 'Divine Aura', first: 1 }])
})

test('THE RANK PICKER offers only the picks the order of proof reads: none under a list a purchase beat, none below a use line', () => {
  const at = (hm: string): number => Date.parse(`2026-11-25T${hm}`)
  const fury = (pct: number, cost: number): AaListBlock => ({ id: 40, name: 'Combat Fury', description: `with all skills by ${String(pct)}%.`, cost })
  const stale: AaListRun = { ts: at('15:44:21'), zoneBefore: at('15:30:00'), blocks: [fury(2, 2), fury(3, 3)] }
  const bought = [1, 2, 3].map((k) => spend('Combat Fury', k, at('15:42:00') + k))
  const cases: [string, Partial<AaLogInput>, AaPicks][] = [
    ['list 2/4 beaten by a later purchase of rank 3', { list: stale, spends: bought }, {}],
    ['the list alone', { list: FRESH }, {}],
    ['seen used at rank 2 of 4', { activations: [{ ...act('Combat Fury'), rank: 2 }] }, {}],
    ['a pick of 3 above a use at rank 2', { activations: [{ ...act('Combat Fury'), rank: 2 }] }, { 'Combat Fury': 3 }],
    ['purchase lines only', { spends: bought }, {}]
  ]
  for (const [name, input, picks] of cases) {
    const shown = row(ranks(input, picks, ['ENC', 'WAR']), 'Combat Fury')
    for (let n = 0; n <= shown.max; n++) {
      const after = row(ranks(input, { ...picks, 'Combat Fury': n }, ['ENC', 'WAR']), 'Combat Fury')
      assert.equal(aaPickHeard(shown, n), after.source === 'pick' && after.rank === n, `${name}: pick ${String(n)}`)
    }
  }
  assert.equal(row(ranks({ list: stale, spends: bought }), 'Combat Fury').source, 'log')
})

// Malkil (2026-12-01): "Turn Summoned is not autodetecting from the log when it has 1 rank in it". A
// Magician's every log source, one at a time: the block is the game's own (MAG run, 2026-11-25 16:06:20).
const TURN: AaListBlock = {
  id: 559,
  name: 'Turn Summoned',
  description: 'Turn Summoned I, when activated, deals 400 damage to your elemental target and has a 5% chance to trigger Infusion of Elemental Light I which critically deals 32000 damage.',
  cost: 3
}
const MAG_LIST: AaListRun = { ts: T, zoneBefore: T - 500, blocks: [TURN] }
const MAG: ClassAbbr[] = ['MAG', 'ENC']
/** `You have gained the ability "Turn Summoned" at a cost of 3 ability points.`, long before the list. */
const BOUGHT: AASpendEvent = { ts: T - 86_400_000, ability: 'Turn Summoned', cost: 3 }
const turn = (input: Partial<AaLogInput>): AaRanked => row(ranks(input, {}, MAG), 'Turn Summoned')

test('TURN SUMMONED, one rank: the purchase line holds it at 1 of 1, with or without a later list', () => {
  const alone = turn({ spends: [BOUGHT] })
  assert.deepEqual([alone.rank, alone.max, alone.source], [1, 1, 'log'])
  const listed = turn({ spends: [BOUGHT], list: MAG_LIST })
  assert.deepEqual([listed.rank, listed.max, listed.source, listed.unknown], [1, 1, 'log', undefined])
})

test("TURN SUMMONED: the list alone prints the same block owned or not, so it can't tell and never sells it", () => {
  const ranked = ranks({ list: MAG_LIST }, {}, MAG)
  const r = row(ranked, 'Turn Summoned')
  assert.deepEqual([r.rank, r.unknown, r.listed], [0, true, undefined])
  const board = aaBoard(ranked, { classes: MAG, own: true })
  assert.ok(aaCantTell(board).some((b) => b.r.key === 'Turn Summoned'))
  assert.ok(!aaRecommend(board, 20).items.some((i) => i.b.r.key === 'Turn Summoned'))
  // "I have it" settles it.
  assert.equal(row(ranks({ list: MAG_LIST }, { 'Turn Summoned': 1 }, MAG), 'Turn Summoned').rank, 1)
})

test('TURN SUMMONED: its cast (`Turn Summoned I`, rank 1) or its reuse timer holds it under the list', () => {
  const cast = turn({ list: MAG_LIST, activations: [{ ...act('Turn Summoned'), rank: 1 }] })
  assert.deepEqual([cast.rank, cast.max, cast.source, cast.unknown], [1, 1, 'activated', undefined])
  const reuse = turn({ list: MAG_LIST, activations: [act('Turn Summoned')] })
  assert.deepEqual([reuse.rank, reuse.source], [1, 'activated'])
})

test("THE BUG (before 2026-12-01): on the wiki's three ranks the lone block read as unowned and beat the purchase and the cast", () => {
  const wiki = applyAaCorrections(AA_TABLE, AA_CORRECTIONS.filter((c) => c.name !== 'Turn Summoned'))
  const input: AaLogInput = { spends: [BOUGHT], list: MAG_LIST, activations: [{ ...act('Turn Summoned'), rank: 1 }] }
  const old = rankAasFrom(input, {}, wiki).find((r) => r.key === 'Turn Summoned')
  // The maxed rank-1 block is also what an unowned three-rank AA prints: "rank 1 is next", so 0, locked.
  assert.deepEqual([old?.rank, old?.source, old?.listed, old?.max], [0, 'list', true, 3])
  assert.deepEqual([turn(input).rank, turn(input).max], [1, 1], 'one rank: held, maxed')
})
