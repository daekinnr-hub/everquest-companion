// THE SPELL LINE DATA ODDITIES (docs/community/plans/BASICALLY_DONE/2026-11-29-spell-sets.md, "Open questions",
// the bullet "Data oddities P1 found in spellLines.json"), each pinned where it was fixed:
//
//   1. Cannibalize in the damage tables  -> a Self spell's decrease is the caster's cost (spellMetrics)
//   2. Form of the Bear / Blessing of Temperance as heals -> a 1-a-tick regen is a rider when the
//      spell lasts a minute or more (a shorter one is a heal over time), and a max-HP buff's fill
//      is not a heal (spellMetrics, spellPoolLine, main's hpLines)
//   3. movement split -> right for SHM (Shrew carries Ultravision); BST's merged line split instead
//   5. Blast of Cold / Garrison's Mighty Mana Shock in no line -> added to their nuke lines
//      (McMerin's Feast renamed to the catalog's Cannibalize II beside them)
//   6. Banish Undead the #1 DD -> a row limited to one kind of creature ranks last (bestSpells)
//      and never takes a gem in a suggested set (spellSetSuggest)
//
// Items 4 (two classes' "Direct heal line") and the rest of 5 (Promised Renewal, Feedback,
// Elnerick's Entombment of Ice) are not defects: the plan bullet says why.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { build } from '../scripts/gen-spell-lines'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { loadSpellDb } from '../src/main/data/spellDb'
import { bestSpellsAt, defaultSorts, onlyHitsOf } from '../src/shared/bestSpells'
import { dropThousands } from '../src/shared/spellPoolLine'
import { maxHpFillLines, parseHpLine, spellMetricsAt, ticksOf } from '../src/shared/spellMetrics'
import { suggestSpellSet } from '../src/shared/spellSetSuggest'

const REAL = buildLevelUnlocks()
const DB = loadSpellDb().spells
const catalog = (name: string): (typeof DB)[number] => {
  const s = DB.find((x) => x.name === name)
  assert.ok(s !== undefined, `${name} is in spells.json`)
  return s
}

// ── 1. A SELF SPELL'S DECREASE IS ITS COST ──────────────────────────────────────────────────────

test('1: Cannibalize, Mana Conversion and Lich have no damage figure: the HP they take is the caster’s', () => {
  for (const name of ['Cannibalize', 'Cannibalize II', 'Cannibalize IV', 'Mana Conversion', 'Lich', 'Dark Pact']) {
    const s = catalog(name)
    assert.equal(s.targetType, 'Self')
    assert.equal(spellMetricsAt(s, 50), undefined, name)
  }
})

test('1: the client fallback does not count a Self spell’s negative slot back in', () => {
  const client = { hp: [{ base: -50, max: 0, calc: 0, perTick: false }] }
  assert.equal(spellMetricsAt({ targetType: 'Self', mana: 0 }, 30, client), undefined)
  // The same slot on a targeted spell is damage, as before.
  assert.equal(spellMetricsAt({ targetType: 'Single', mana: 10 }, 30, client)?.damage, 50)
})

test('1: a wiki-lined spell whose every line was ruled out is not handed to the client to re-count', () => {
  const client = { hp: [{ base: -50, max: 0, calc: 0, perTick: false }] }
  const s = { targetType: 'Self', mana: 0, effects: ['Decrease Hitpoints by 50'] }
  assert.equal(spellMetricsAt(s, 30, client), undefined)
})

// ── 2. RIDERS AND FILLS ARE NOT HEALS ───────────────────────────────────────────────────────────

test('2: a flat 1-a-tick regen is a rider; a real regen and a 1-a-tick DoT still count', () => {
  for (const name of ['Form of the Bear', 'Illusion: Troll', 'Phantom Leather']) {
    assert.equal(spellMetricsAt(catalog(name), 50), undefined, name)
  }
  assert.ok((spellMetricsAt(catalog('Regeneration'), 50)?.heal ?? 0) > 0)
  assert.ok((spellMetricsAt(catalog('Disease Cloud'), 1)?.damage ?? 0) > 0, 'a 1-a-tick DoT is damage')
})

// The rider needs a buff that lasts (owner, 2026-11-30: "Regens that last less than a minute by
// default feel more like temp heals than buffs"): a tiny regen whose base duration is under a
// minute (10 ticks) is a heal over time like any other.
const tinyRegen = (durationMs?: number): { effects: string[]; mana: number; targetType: string; durationMs?: number } => ({
  effects: ['Increase Hitpoints by 1 per tick'],
  mana: 10,
  targetType: 'Single',
  ...(durationMs === undefined ? {} : { durationMs })
})

test('2: a tiny regen under a minute is a heal over time; a minute or more, or no length, is a rider', () => {
  const short = spellMetricsAt(tinyRegen(54_000), 30)
  assert.equal(short?.heal, 9, '9 ticks of 1')
  assert.equal(short?.hot, true)
  assert.equal(spellMetricsAt(tinyRegen(6_000), 30)?.heal, 1, 'one tick')
  assert.equal(spellMetricsAt(tinyRegen(60_000), 30), undefined, 'exactly a minute is a rider')
  assert.equal(spellMetricsAt(tinyRegen(600_000), 30), undefined)
  assert.equal(spellMetricsAt(tinyRegen(), 30), undefined, 'no stated length (Phantom Leather) is a rider')
  // A bigger regen counts at any length, as before.
  const two = { ...tinyRegen(600_000), effects: ['Increase Hitpoints by 2 per tick'] }
  assert.equal(spellMetricsAt(two, 30)?.heal, 200)
})

test('2: the client fallback draws the same minute for a one-point regen slot', () => {
  const slot = (base: number, perTick: boolean): { base: number; max: number; calc: number; perTick: boolean } => ({ base, max: 0, calc: 0, perTick })
  const client = (base: number, perTick: boolean, value: number, formula = 15) => ({ hp: [slot(base, perTick)], hpDuration: { formula, value } })
  const input = { targetType: 'Single', mana: 10 }
  assert.equal(spellMetricsAt(input, 30, client(1, true, 9))?.heal, 9, 'under a minute: a heal')
  assert.equal(spellMetricsAt(input, 30, client(1, true, 10)), undefined, 'a minute: a rider')
  assert.equal(spellMetricsAt(input, 30, client(1, true, 0, 50)), undefined, 'permanent: a rider')
  // Unchanged: a one-point instant heal stays under the client's floor.
  assert.equal(spellMetricsAt(input, 30, client(1, false, 9)), undefined)
  // A one-point DAMAGE TICK counts, as the wiki path counts one (2026-11-30, since the client's
  // figures win: Disease Cloud's `0|-1` a tick would otherwise lose its DoT).
  assert.equal(spellMetricsAt(input, 30, client(-1, true, 9))?.damage, 9)
})

test('2: every tiny flat regen in the catalog lasts a minute or more, so the minute re-files none of them', () => {
  const tiny = DB.filter((s) =>
    (s.effects ?? []).some((e) => {
      const r = parseHpLine(e, 50)
      return r !== null && r.direction === 'up' && r.perTick && r.flat === true && r.amount < 2
    })
  )
  assert.deepEqual(tiny.map((s) => s.name).sort(), ['Form of the Bear', 'Illusion: Troll', 'Phantom Leather'])
  for (const s of tiny) {
    const ticks = ticksOf(s.durationMs)
    assert.ok(ticks === 0 || ticks >= 10, `${s.name}: ${String(ticks)} ticks`)
  }
})

test('2: a max-HP buff’s fill is not a heal (Temperance, Blessing of Temperance, Harnessing of Spirit, and since 2026-12-12 Blessed Armor of the Risen, Blessing of Aegolism and Marzin’s Mark: the only six)', () => {
  const fills = DB.filter((s) => maxHpFillLines(s.effects ?? []).size > 0).map((s) => s.name).sort()
  // The 2026-12-12 delta added the cleric's level 58 and 60 pages, each a max-HP line with its fill.
  assert.deepEqual(fills, ['Blessed Armor of the Risen', 'Blessing of Aegolism', 'Blessing of Temperance', 'Harnessing of Spirit', "Marzin's Mark", 'Temperance'])
  for (const name of fills) {
    assert.equal(spellMetricsAt(catalog(name), 50), undefined, name)
    const row = REAL.spells.find((s) => s.name === name)
    assert.equal(row?.hpLines, undefined, `${name}: the fill does not ride to the re-readers`)
  }
  // A different number beside a Max HP line is a real heal and stays one.
  assert.equal(maxHpFillLines(['Increase Max HP by 800', 'Increase Hitpoints by 300']).size, 0)
})

test('2 and 1: the suggested heal and damage sets for CLR / SHM at 50 hold none of them', () => {
  const heal = suggestSpellSet(REAL, ['CLR', 'SHM'], 50, { kind: 'heal', gems: 99 }).gems.map((g) => g.name)
  const dmg = suggestSpellSet(REAL, ['CLR', 'SHM'], 50, { kind: 'damage', gems: 99 }).gems.map((g) => g.name)
  for (const name of ['Form of the Bear', 'Blessing of Temperance']) assert.ok(!heal.includes(name), name)
  for (const name of ['Cannibalize', 'Cannibalize II', 'Banish Undead']) assert.ok(!dmg.includes(name), name)
  assert.ok(heal.length > 0 && dmg.length > 0)
})

// ── 6. A SPELL FOR ONE KIND OF CREATURE RANKS LAST ──────────────────────────────────────────────

test('6: the target types that name a kind of creature', () => {
  assert.equal(onlyHitsOf('Undead'), 'undead')
  assert.equal(onlyHitsOf('Summoned'), 'summoned')
  assert.equal(onlyHitsOf('Single'), undefined)
  assert.equal(onlyHitsOf(undefined), undefined)
})

test('6: Banish Undead is in the CLR / SHM DD table at 50, marked, after every spell that hits anything', () => {
  const combo = { resolved: ['CLR', 'SHM'] as never, candidates: [], ambiguous: false }
  for (const desc of [true, false]) {
    const sorts = { ...defaultSorts(), dd: { column: 'dps' as const, desc } }
    const dd = bestSpellsAt(REAL, combo, 50, { sorts }).tabs.dd.shown
    const at = dd.findIndex((r) => r.name === 'Banish Undead')
    assert.ok(at >= 0, 'still listed')
    assert.equal(dd[at].onlyHits, 'undead')
    const firstLimited = dd.findIndex((r) => r.onlyHits !== undefined)
    assert.ok(firstLimited > 0, 'a spell that hits anything is first')
    assert.ok(dd.slice(firstLimited).every((r) => r.onlyHits !== undefined), 'no general spell after a limited one')
  }
})

// ── 3 and 5. THE GENERATOR'S CORRECTIONS ────────────────────────────────────────────────────────

const LINES = build().file.classes as Record<string, { id: string; name: string; members: { name: string; level: number }[] }[]>
const membersOf = (cls: string, id: string): string[] =>
  (LINES[cls]?.find((l) => l.id === id)?.members ?? []).map((m) => `${m.name}@${String(m.level)}`)

test('the committed spellLines.json is exactly what the generator builds', () => {
  const committed = JSON.parse(readFileSync(new URL('../src/main/data/spellLines.json', import.meta.url), 'utf8')) as unknown
  assert.deepEqual(committed, build().file)
})

test('5: Blast of Cold and Garrison’s Mighty Mana Shock sit in their nuke lines, in level order', () => {
  assert.deepEqual(membersOf('WIZ', 'wiz-dd-cold').slice(0, 4), ['Frost Bolt@1', 'Shock of Frost@1', 'Blast of Cold@1', 'Shock of Ice@8'])
  assert.deepEqual(membersOf('WIZ', 'wiz-dd-magic').slice(1, 4), [
    'Lightning Bolt@16',
    "Garrison's Mighty Mana Shock@18",
    'Lightning Shock@37'
  ])
})

test('5: each added nuke out-damages the rung below it and is out-damaged by the rung above, at their gain levels', () => {
  const dmg = (name: string, level: number): number => spellMetricsAt(catalog(name), level)?.damage ?? 0
  assert.ok(dmg('Blast of Cold', 8) < dmg('Shock of Ice', 8))
  assert.ok(dmg('Lightning Bolt', 18) < dmg("Garrison's Mighty Mana Shock", 18))
  assert.ok(dmg("Garrison's Mighty Mana Shock", 37) < dmg('Lightning Shock', 37))
})

test('5: the shaman Cannibalize line names the catalog’s Cannibalize II, not the research’s McMerin’s Feast', () => {
  assert.deepEqual(membersOf('SHM', 'cannibalize'), ['Cannibalize@23', 'Cannibalize II@38', 'Cannibalize III@54', 'Cannibalize IV@58'])
  assert.equal(catalog('Cannibalize II').classes?.includes('Shaman - Level 38'), true)
})

test('3: Spirit of the Shrew is not a rung above Spirit of Wolf for any class (Shrew is 30% plus Ultravision)', () => {
  assert.deepEqual(membersOf('BST', 'bst-movement'), ['Spirit of Wolf@24'])
  assert.deepEqual(membersOf('BST', 'bst-shrew'), ['Spirit of the Shrew@39', 'Pack Shrew@44'])
  for (const [cls, lines] of Object.entries(LINES)) {
    for (const l of lines) {
      const names = l.members.map((m) => m.name)
      assert.ok(!(names.includes('Spirit of Wolf') && names.includes('Spirit of the Shrew')), `${cls} ${l.id}`)
    }
  }
})

test('a thousands comma is part of the number (the 2026-12-12 delta: Aid of Khurenz `by 1,044`)', () => {
  // Read as 1 before: Aid of Khurenz healed for one point and Moonfire hit for one.
  assert.equal(parseHpLine('Increase Hitpoints by 1,044', 50)?.amount, 1044)
  assert.equal(parseHpLine('Decrease Hitpoints by 1,796', 50)?.amount, 1796)
  assert.equal(parseHpLine('Increase Hitpoints by 1,000 (L50) to 2,000 (L60)', 55)?.amount, 1500)
  // Blessing of Aegolism states its pool and its fill both with the comma: the fill is found.
  const fill = maxHpFillLines(['Increase Max Hitpoints by 1,150', 'Increase Hitpoints by 1,150'])
  assert.deepEqual([...fill], ['Increase Hitpoints by 1,150'])
  // A coordinate list is not a grouped number, and a plain number keeps its value.
  assert.equal(dropThousands('Teleport group to 1384,539,-664 in Plane of Air'), 'Teleport group to 1384,539,-664 in Plane of Air')
  assert.equal(dropThousands('Teleport to 1,1841,-13 in commons'), 'Teleport to 1,1841,-13 in commons')
  assert.equal(parseHpLine('Increase Hitpoints by 250', 50)?.amount, 250)
})
