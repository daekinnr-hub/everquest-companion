// THE METER'S DPS MODE, Fight | Active | Both (owner, 2026-12-13; requirements/meter-dps-clock.md;
// shared/meterDpsMode.ts).
//
// What is worth pinning:
//   * FIGHT: every row over the fight's length (one shared divisor). A pet that died keeps its total
//     and its rate falls while the fight stays open; at the fight's end it is total / fight span.
//     Rows (and "You + pet") add up to the fight's own headline rate.
//   * ACTIVE: today's meter, untouched: the same panel, by value and (level 1) by reference.
//   * BOTH: rows rank on the fight rate and carry the own-clock rate beside it, summed in a combined bar.
//     A skill lane (a source drill's or a mob drill's) prints the fight figure only: no clock of its own.
//   * BOTH ON SCREEN: two aligned columns under one FIGHT ACTIVE TOTAL header, no words on the rows;
//     an active figure that rounds to the fight figure is dimmed and kept in place (`bothRates`).
//     The Overview card prints the Fight figure alone.
//   * THE MOB DRILL follows the mode through the same lane rule as the source drill (`modeLanes`).
//   * THE CAPTION names the rows, never the headline (`DPS_ROWS_TAG`).
//   * REAL ENGINE OUTPUT: the fight divisor read off recorded `parity --snapshots` headlines grows
//     while the fight is open, and the last open snapshot is the closed fight.
//   * THE SETTING: absent or unreadable is Fight; every mode round-trips through its stored word.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_DPS_MODE,
  DPS_MODES,
  DPS_MODE_TAG,
  DPS_ROWS_TAG,
  activeSum,
  dpsClock,
  dpsColumns,
  fightClockSec,
  withDpsMode,
  type DpsClock
} from '../src/shared/meterDpsMode'
import { DPS_MODE_KEY, readDpsMode, writeDpsMode } from '../src/renderer/src/features/combat/combatPrefs'
import { groupedPanel, laneDps, meterPanel, modeLanes, nestedRows, panelRate } from '../src/renderer/src/features/combat/petRows'
import { flattenSkills } from '../src/renderer/src/features/combat/dashboardData'
import { scopeModeRate, scopeRate } from '../src/renderer/src/features/combat/meterScope'
import { formatSegmentText } from '../src/renderer/src/features/combat/copyText'
import { BOTH_HEADS, bothCells, bothRates, formatMeterRate, rowBothCells } from '../src/renderer/src/lib/formatRate'
import { dpsValue } from '../src/renderer/src/overlay/statLineCells'
import { EMPTY_ROSTER } from '../src/shared/roster'
import { cat, skill, source } from './combatMeterFixture.mts'
import type { SegmentView, SourceView } from '../src/shared/combat'

/** A row as the engine sends it: `dps` over its OWN clock of `ownSec` seconds. */
function row(id: string, kind: SourceView['kind'], total: number, ownSec: number): SourceView {
  const name = id === 'you' ? 'You' : id
  const s = source(id, name, kind, [cat('melee', [skill('Melee', { total, hits: 10, max: total })])])
  return { ...s, dps: total / ownSec, ownSec }
}

/** The headline fields `fightClockSec` reads, for a fight of `sec` seconds holding `rows`. */
function fight(sec: number, rows: SourceView[]): Pick<SegmentView, 'outTotal' | 'outDps' | 'durationSec' | 'selfSec'> {
  const outTotal = rows.reduce((n, r) => n + r.total, 0)
  return { outTotal, outDps: outTotal / sec, durationSec: sec, selfSec: 0 }
}

function clock(mode: DpsClock['mode'], sec: number, rows: SourceView[]): DpsClock {
  return dpsClock(mode, fight(sec, rows), 'out')
}

function level1(rows: SourceView[], combine: boolean, c: DpsClock | null): SourceView[] {
  const p = meterPanel(rows, combine, null, { activeSec: 0, clock: c })
  assert.equal(p.level, 1)
  return p.level === 1 ? p.sources : []
}

function close(a: number, b: number, what = ''): void {
  assert.ok(Math.abs(a - b) < 1e-9, `${what} ${String(a)} vs ${String(b)}`)
}

function byId(rows: SourceView[], id: string): SourceView {
  const r = rows.find((x) => x.id === id)
  assert.ok(r, id)
  return r
}

// The tester's case: a mage's pet dealt 2,580 over its 10 s of life, then died. The mage keeps
// nuking; the engine's rows do not change for the pet (its own clock stopped), only the fight grows.
const PET_DEAD = row('pet:1', 'pet', 2580, 10)

test('Fight: a dead pet keeps its damage and its DPS falls while the fight stays open', () => {
  const seen: number[] = []
  for (const sec of [10, 20, 30, 45]) {
    const you = row('you', 'you', 100 * sec, sec)
    const rows = [you, PET_DEAD]
    const pet = byId(level1(rows, false, clock('fight', sec, rows)), 'pet:1')
    assert.equal(pet.total, 2580, 'the damage stays')
    seen.push(pet.dps)
    // Active, the pet's own clock: frozen at 258 the whole time (the report).
    assert.equal(byId(level1(rows, false, clock('active', sec, rows)), 'pet:1').dps, 258)
  }
  ;[258, 129, 86, 2580 / 45].forEach((want, i) => close(seen[i], want, `step ${String(i)}`))
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] < seen[i - 1], `falls at step ${String(i)}`)
})

test('Fight: at the fight end every row is its total over the fight span, one shared divisor', () => {
  const you = row('you', 'you', 9000, 40)
  const late = row('member:bob', 'member', 3000, 5)
  const rows = [you, PET_DEAD, late]
  const span = 45
  const shown = level1(rows, false, clock('fight', span, rows))
  for (const r of shown) assert.ok(Math.abs(r.dps - r.total / span) < 1e-9, r.id)
  // One divisor: the rows add up to the fight's own headline rate.
  const sum = shown.reduce((n, r) => n + r.dps, 0)
  assert.ok(Math.abs(sum - fight(span, rows).outDps) < 1e-9)
  // …and rank by total, which under one divisor is rate order: the late joiner's big own-clock rate no
  // longer puts them first.
  assert.deepEqual(shown.map((r) => r.id), ['you', 'member:bob', 'pet:1'])
})

test('Fight: "You + pet" inside your bar is a true sum over one span', () => {
  const you = row('you', 'you', 9000, 40)
  const rows = [you, PET_DEAD]
  const mine = byId(level1(rows, true, clock('fight', 45, rows)), 'you')
  assert.equal(mine.total, 11580)
  assert.ok(Math.abs(mine.dps - 11580 / 45) < 1e-9)
  // The drill's headline is the same figure.
  const drilled = meterPanel(rows, true, { entityId: 'you' }, { clock: clock('fight', 45, rows) })
  assert.ok(Math.abs(panelRate(drilled, 0) - 11580 / 45) < 1e-9)
})

test('Fight: the With its owner pair box and the packs sum the fight rates', () => {
  const you = row('you', 'you', 9000, 40)
  const pet2 = row('pet:2', 'pet', 1000, 20)
  const rows = [you, PET_DEAD, pet2]
  const c = clock('fight', 50, rows)
  const grouped = groupedPanel(meterPanel(rows, false, null, { clock: c }), true)
  assert.equal(grouped.level, 1)
  const pair = grouped.level === 1 ? grouped.groups?.[0] : undefined
  assert.ok(pair)
  assert.ok(Math.abs(pair.dps - 12580 / 50) < 1e-9)
  const withPack = meterPanel(rows, false, null, { clock: c, pack: { selfName: 'Malkil' } })
  const pack = withPack.level === 1 ? withPack.sources.find((s) => s.id === 'pets:you') : undefined
  assert.ok(pack)
  assert.ok(Math.abs(pack.dps - 3580 / 50) < 1e-9)
})

test('Fight: a drill’s lanes are over the fight span and carry the rate their bar prints', () => {
  const you = source('you', 'You', 'you', [
    cat('melee', [skill('Slash', { total: 600, hits: 6, max: 150 })]),
    cat('spell', [skill('Lightning', { total: 400, hits: 2, max: 200 })])
  ])
  const lanes = nestedRows(you, [], 20, { mode: 'fight', fightSec: 50 })
  assert.deepEqual(lanes.map((r) => r.dps), [12, 8])
  assert.deepEqual(lanes.map((r) => (r.kind === 'skill' ? r.skill.dps : undefined)), [12, 8])
  // Both: the same fight figure and nothing beside it. A lane has no clock of its own; its second
  // figure would be the BUSY-time `laneDps`, not the own-clock rate "active" means on the rows.
  const both = nestedRows(you, [], 20, { mode: 'both', fightSec: 50 })
  assert.deepEqual(both.map((r) => r.dps), [12, 8])
  for (const r of both) {
    assert.equal('activeDps' in r, false)
    assert.equal(r.kind === 'skill' && 'activeDps' in r.skill, false)
  }
  // Active (or no clock): the lanes are over the segment's active seconds, as before, untouched.
  const before = nestedRows(you, [], 20)
  assert.deepEqual(nestedRows(you, [], 20, { mode: 'active', fightSec: 50 }), before)
  assert.deepEqual(before.map((r) => r.dps), [30, 20])
  assert.equal(before[0].kind === 'skill' ? before[0].skill.dps : 'x', undefined)
})

test('the mob drill’s lanes follow the mode through the same lane rule as the source drill', () => {
  // A mob drill's rows are `skillsForTarget`'s SkillRows: the same shape `flattenSkills` makes.
  const you = source('you', 'You', 'you', [
    cat('melee', [skill('Slash', { total: 600, hits: 6, max: 150 })]),
    cat('spell', [skill('Lightning', { total: 400, hits: 2, max: 200 })])
  ])
  const onMob = flattenSkills(you)
  const fightLanes = modeLanes(onMob, 20, { mode: 'fight', fightSec: 50 })
  assert.deepEqual(fightLanes.map((s) => s.dps), [12, 8], 'Fight: total over the fight span')
  // …the very figures the source drill's lanes print for the same skills in the same fight.
  const viaDrill = nestedRows(you, [], 20, { mode: 'fight', fightSec: 50 })
  assert.deepEqual(fightLanes.map((s) => s.dps), viaDrill.map((r) => r.dps))
  assert.deepEqual(fightLanes.map((s) => s.name), ['Slash', 'Lightning'], 'order stands')
  const bothLanes = modeLanes(onMob, 20, { mode: 'both', fightSec: 50 })
  assert.deepEqual(bothLanes.map((s) => s.dps), [12, 8], 'Both: the fight figure')
  for (const s of bothLanes) assert.equal('activeDps' in s, false, 'and nothing beside it')
  // Active (and no clock): the same array back; the bar prints laneDps over the busy seconds.
  assert.equal(modeLanes(onMob, 20, { mode: 'active', fightSec: 50 }), onMob)
  assert.equal(modeLanes(onMob, 20, null), onMob)
  assert.deepEqual(onMob.map((s) => s.dps ?? laneDps(s.total, 20)), [30, 20])
})

test('the caption names the rows, never the headline', () => {
  assert.deepEqual(DPS_ROWS_TAG, { fight: 'Rows: Fight DPS', active: 'Rows: Active DPS', both: 'Rows: Fight · Active DPS' })
  // Every surface that captions the mode says Rows: (the Combat header, the overlay crumb, the card).
  const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8')
  for (const rel of [
    '../src/renderer/src/features/combat/SegmentPanel.tsx',
    '../src/renderer/src/overlay/meterBars.tsx',
    '../src/renderer/src/features/overview/DpsCard.tsx'
  ]) {
    const src = read(rel)
    assert.match(src, /DPS_ROWS_TAG\[dpsMode\]/, rel)
    assert.doesNotMatch(src, /DPS_MODE_TAG/, rel)
  }
})

test('Active: the panel is exactly the one built before the setting existed', () => {
  const you = row('you', 'you', 9000, 40)
  const bob = row('member:bob', 'member', 3000, 5)
  const rows = [you, PET_DEAD, bob]
  const c = clock('active', 45, rows)
  for (const combine of [true, false]) {
    assert.deepEqual(meterPanel(rows, combine, null, { clock: c }), meterPanel(rows, combine, null), String(combine))
    for (const id of ['you', 'pet:1', 'member:bob']) {
      assert.deepEqual(
        meterPanel(rows, combine, { entityId: id }, { activeSec: 30, clock: c }),
        meterPanel(rows, combine, { entityId: id }, { activeSec: 30 }),
        `${id} ${String(combine)}`
      )
    }
  }
  // The engine's own-clock rates stand: Bob's 600 over his own 5 s, the pet's frozen 258.
  const shown = level1(rows, false, c)
  assert.deepEqual(shown.map((r) => [r.id, r.dps]), [['member:bob', 600], ['pet:1', 258], ['you', 225]])
  assert.equal(withDpsMode(rows, c), rows, 'by reference')
  assert.equal(withDpsMode(rows, null), rows, 'no clock is Active')
})

test('Both: rows rank on the fight rate and carry the own-clock rate beside it', () => {
  const you = row('you', 'you', 9000, 40)
  const bob = row('member:bob', 'member', 3000, 5)
  const rows = [you, PET_DEAD, bob]
  const shown = level1(rows, false, clock('both', 45, rows))
  assert.deepEqual(shown.map((r) => r.id), ['you', 'member:bob', 'pet:1'])
  assert.deepEqual(shown.map((r) => r.activeDps), [225, 600, 258])
  for (const r of shown) assert.ok(Math.abs(r.dps - r.total / 45) < 1e-9)
  // Your bar with the pet inside: fight rates summed, active rates summed (as Active adds them).
  const mine = byId(level1(rows, true, clock('both', 45, rows)), 'you')
  assert.ok(Math.abs(mine.dps - 11580 / 45) < 1e-9)
  assert.equal(mine.activeDps, 225 + 258)
  assert.equal(formatMeterRate(mine), '257 dps · 483 active')
  assert.equal(formatMeterRate({ dps: 258 }), '258 dps')
})

test('Both on screen: the active figure is dimmed when it rounds to the fight figure, and keeps its column', () => {
  // The common case: a row that fought the whole fight has the same two figures (the owner's "same
  // info twice"). Equal TEXT is the rule, so 1240 and 1210 (both 1.2k) dim too.
  assert.deepEqual(bothRates(747, 747), { fight: '747', active: '747', same: true })
  assert.deepEqual(bothRates(747.2, 746.9), { fight: '747', active: '747', same: true })
  assert.deepEqual(bothRates(1240, 1210), { fight: '1.2k', active: '1.2k', same: true })
  assert.deepEqual(bothRates(121, 202), { fight: '121', active: '202', same: false })
  // A row: FIGHT · ACTIVE · TOTAL, numbers only, the active one dimmed when it says the same.
  const cells = (c: ReturnType<typeof bothCells> | null): unknown => c?.map((x) => [x.text, x.dim])
  assert.deepEqual(cells(rowBothCells({ dps: 747, activeDps: 747, total: 7500 })), [['747', false], ['747', true], ['7.5k', false]])
  assert.deepEqual(cells(rowBothCells({ dps: 121, activeDps: 202, total: 1210 })), [['121', false], ['202', false], ['1.2k', false]])
  // Fight and Active rows carry no own-clock rate: no columns, the one figure with its word.
  assert.equal(rowBothCells({ dps: 258, total: 2580 }), null)
  // A lane keeps the ACTIVE column blank (no clock of its own); a pair box prints its two rates over
  // its total; every blank cell still holds its column's width, which is the header's.
  assert.deepEqual(cells(bothCells(300, null, 3000, '~')), [['~300', false], [null, false], ['~3.0k', false]])
  assert.deepEqual(cells(bothCells(909, 909, null)), [['909', false], ['909', true], [null, false]])
  assert.deepEqual(cells(bothCells(null, null, 9100)), [[null, false], [null, false], ['9.1k', false]])
  assert.deepEqual(bothCells(null, null, null).map((c) => c.ch), BOTH_HEADS.map((h) => h.ch))
  assert.deepEqual(BOTH_HEADS.map((h) => h.label), ['Fight', 'Active', 'Total'])
})

test('Both on screen: the row renderers print columns, never the words; the Overview card prints Fight', () => {
  const read = (rel: string): string => readFileSync(new URL(`../src/renderer/src/${rel}`, import.meta.url), 'utf8')
  for (const rel of [
    'overlay/meterBars.tsx',
    'overlay/petGroupBars.tsx',
    'features/combat/EntityRow.tsx',
    'features/combat/PetBar.tsx',
    'features/combat/PetGroupRows.tsx'
  ]) {
    assert.doesNotMatch(read(rel), /formatMeterRate\(/, `${rel} prints Both as words`)
  }
  assert.match(read('features/overview/DpsCard.tsx'), /return mode === 'both' \? 'fight' : mode/)
})

test('the fight divisor: the headline’s own time, the stay’s for a zone, the length for incoming', () => {
  assert.equal(fightClockSec({ outTotal: 9000, outDps: 200, durationSec: 45 }, 'out'), 45)
  // A zone stay's headline divides by its fights plus loose time, not its `durationSec`.
  assert.equal(fightClockSec({ outTotal: 12000, outDps: 100, durationSec: 90 }, 'out'), 120)
  assert.equal(fightClockSec({ outTotal: 12000, outDps: 100, durationSec: 90 }, 'in'), 90)
  // Nothing landed yet, and the one-second floor every DPS in the app keeps.
  assert.equal(fightClockSec({ outTotal: 0, outDps: 0, durationSec: 7 }, 'out'), 7)
  assert.equal(fightClockSec({ outTotal: 50, outDps: 50, durationSec: 0 }, 'out'), 1)
  assert.equal(fightClockSec({ outTotal: 0, outDps: 0, durationSec: 0 }, 'in'), 1)
})

test('the You headline and the stat line follow the mode', () => {
  const seg = { ...fight(45, [row('you', 'you', 9000, 40)]), selfSec: 40 }
  const share = { total: 9000, dps: 200 }
  const who = { scope: 'you' as const, roster: EMPTY_ROSTER }
  assert.equal(scopeModeRate('active', seg, who, share), scopeRate(seg, 'you', EMPTY_ROSTER, share))
  assert.equal(scopeModeRate('active', seg, who, share), 225)
  assert.equal(scopeModeRate('fight', seg, who, share), 200)
  assert.equal(scopeModeRate('both', seg, who, share), 200)
  const full = { ...seg, entities: [row('you', 'you', 9000, 40)] } as unknown as SegmentView
  assert.equal(dpsValue(full, EMPTY_ROSTER, 'fight').value, '200')
  assert.equal(dpsValue(full, EMPTY_ROSTER, 'active').value, '225')
  assert.equal(dpsValue(full, EMPTY_ROSTER).value, '225', 'no mode is today’s')
})

test('the paste names the mode in its rate column; Both adds Active DPS', () => {
  const you = row('you', 'you', 9000, 40)
  const seg = { name: 'a gnoll', durationSec: 45, activeSec: 45, outTotal: 9000, outDps: 200, activeDps: 200, entities: [you], enemyHealTotal: 0 } as unknown as SegmentView
  const shown = (mode: DpsClock['mode'] | undefined): string => {
    const rows = level1([you], false, mode ? clock(mode, 45, [you]) : null)
    return formatSegmentText(seg, 'out', null, { rows, total: 9000, dps: 200, activeDps: 200, ...(mode ? { dpsMode: mode } : {}) })
  }
  assert.match(shown(undefined), /Source\s+Total\s+DPS\s*\n.*9\.0k\s+225 dps/)
  assert.match(shown('fight'), /Source\s+Total\s+Fight DPS\s*\n.*9\.0k\s+200 dps/)
  assert.match(shown('active'), /Source\s+Total\s+Active DPS\s*\n.*9\.0k\s+225 dps/)
  assert.match(shown('both'), /Source\s+Total\s+Fight DPS\s+Active DPS\s*\n.*9\.0k\s+200 dps\s+225 dps/)
  assert.deepEqual(dpsColumns('both'), ['Fight DPS', 'Active DPS'])
  assert.equal(DPS_MODE_TAG.fight, 'Fight DPS')
})

test('activeSum adds only rows that carry an own-clock rate', () => {
  assert.deepEqual(activeSum([{ total: 1, dps: 1 }]), {})
  assert.deepEqual(activeSum([{ total: 1, dps: 1, activeDps: 3 }, { total: 1, dps: 1, activeDps: 4 }]), { activeDps: 7 })
})

test('the setting: Fight by default, every mode round-trips through its stored word', () => {
  assert.equal(DPS_MODE_KEY, 'eq.combat.dpsMode')
  assert.equal(DEFAULT_DPS_MODE, 'fight')
  for (const raw of [null, '', 'Fight', 'eqlogparser', '1', 'undefined']) assert.equal(readDpsMode(raw), 'fight', String(raw))
  assert.deepEqual(DPS_MODES, ['fight', 'active', 'both'])
  for (const m of DPS_MODES) assert.equal(readDpsMode(writeDpsMode(m)), m)
})

// REAL ENGINE OUTPUT, recorded 2026-12-13 and re-recorded the same day when the Fight clock moved to
// the attacks aimed AT the mob (only cut 418's outDps moved: 9806 / 51 before, 9806 / 52 now).
// `tests/fixtures/e2e-combat.log`'s first fight (a fire giant warrior, slain on line 425, its fight
// closed by line 440) was cut after each `lines` count into
// `eqlog_Primitive_freeport.c<lines>.txt` and folded with this tree's
// `engine/target/release/parity.exe <file> --snapshots --tz UTC`; each entry keeps the combat module's
// `selected` segment fields the meter reads. Kept inline, not under tests/fixtures/, so the cargo gate
// does not treat it as an engine input. To re-record after a fold change: the same cuts, the same
// command, the same fields.
const RECORDED = [
  { lines: 100, active: true, outTotal: 1944, outDps: 149.53846153846155, durationSec: 13, entities: [{ id: 'you', total: 1944, dps: 149.53846153846155, ownSec: 13 }] },
  { lines: 200, active: true, outTotal: 4119, outDps: 158.42307692307693, durationSec: 26, entities: [{ id: 'you', total: 4119, dps: 158.42307692307693, ownSec: 26 }] },
  { lines: 300, active: true, outTotal: 5581, outDps: 150.83783783783784, durationSec: 37, entities: [{ id: 'you', total: 5581, dps: 150.83783783783784, ownSec: 37 }] },
  { lines: 418, active: true, outTotal: 9806, outDps: 188.57692307692307, durationSec: 51, entities: [{ id: 'you', total: 9806, dps: 188.57692307692307, ownSec: 52 }] },
  { lines: 425, active: true, outTotal: 9879, outDps: 189.98076923076923, durationSec: 52, entities: [{ id: 'you', total: 9879, dps: 189.98076923076923, ownSec: 52 }] },
  { lines: 440, active: false, outTotal: 9879, outDps: 189.98076923076923, durationSec: 52, entities: [{ id: 'you', total: 9879, dps: 189.98076923076923, ownSec: 52 }] }
]

test('engine output: the fight divisor grows while the fight is open, and the last open snapshot is the closed fight', () => {
  const open = RECORDED.filter((s) => s.active)
  const closed = RECORDED.find((s) => !s.active)
  assert.ok(closed && open.length >= 3)
  const secs = open.map((s) => fightClockSec(s, 'out'))
  // The divisor is the fight's Fight clock (the last attack aimed at the mob minus the first, a miss
  // included), read back off the headline. It is the fight's length (first to last damage line of
  // anyone) at every cut but 418: there the last line is your miss at 20:42:02, an attack on the mob
  // but no damage line, so the length is 51 s and the clock 52 s (owner, 2026-12-13: the clock is
  // the attacks AT the mob, as EQLogParser's raid time counts hits and misses).
  const wantSec: Record<number, number> = { 418: 52 }
  open.forEach((s, i) => close(secs[i], wantSec[s.lines] ?? s.durationSec, `cut ${String(s.lines)}`))
  // It never shrinks; from 418 to 425 it holds at 52 s (the miss at :02 already reached it).
  for (let i = 1; i < secs.length; i++) assert.ok(secs[i] >= secs[i - 1], `never shrinks by cut ${String(open[i].lines)}`)
  assert.ok(secs[secs.length - 1] > secs[0], 'grows over the fight')
  // Fight rows over that divisor add up to the engine's own headline at every cut.
  for (const s of RECORDED) {
    const rows = s.entities.map((e) => row(e.id, 'you', e.total, e.ownSec))
    const shown = level1(rows, false, dpsClock('fight', s, 'out'))
    close(shown.reduce((n, r) => n + r.dps, 0), s.outDps, `sum at ${String(s.lines)}`)
  }
  // At line 418 your last swing was a miss: your own clock (52 s) runs past the fight's last damage
  // line (51 s), and the Fight clock covers it, so Fight and Active agree for the only row.
  const cut418 = RECORDED.find((s) => s.lines === 418)
  assert.ok(cut418)
  const yours = cut418.entities[0]
  const rows418 = [row('you', 'you', yours.total, yours.ownSec)]
  close(byId(level1(rows418, false, dpsClock('fight', cut418, 'out')), 'you').dps, 9806 / 52)
  close(byId(level1(rows418, false, dpsClock('active', cut418, 'out')), 'you').dps, yours.dps)
  // The last open snapshot and the closed fight: one divisor, one rate.
  const last = open[open.length - 1]
  close(fightClockSec(last, 'out'), fightClockSec(closed, 'out'))
  close(last.outDps, closed.outDps)
})
