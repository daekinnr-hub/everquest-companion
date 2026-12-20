// COMBAT SKILL MODS (owner, 2026-12-09, his screenshot of Pawbusting Gloves: `Skill Mod: Offense 5 %`;
// "make sure our app can display, search, recommend, and also update wiki gaps section code").
//
// WHAT IS PINNED HERE:
//
//   1. THE PARSER reads a combat skill and the window's spaced percent (`Offense 5 %`).
//   2. THE SCREENSHOT READER (the Gaps tab's item page) writes `Skill Mod: Offense +5%` under the slot,
//      where it once wrote `Skill: Mod: Offense 5` (the weapon's Skill label swallowed it and the junk rule
//      dropped the lone `%`), and a skill that is also a label (`Backstab`) stays the mod's skill.
//   3. THE ITEM WINDOW's split: a readable skill mod comes off the flag line; `Skill Mod: ?` stays a flag.
//   4. THE SCORE prices a skill mod per focus as an ESTIMATE (issue #27, owner 2026-12-11: "do what we can
//      with assumptions on the stats"; `skillModWorth.ts`): a melee focus counts Offense, a focus that
//      weighs ATK at 0 does not, Channeling counts for the casting focuses only, and no estimated mod ever outbids
//      the same number of points of the real stat it stands in for.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSkillMods, splitSkillModFlags } from '../src/shared/planner/skillMod'
import { readItemWindow } from '../src/shared/itemWindow'
import { parseStatsBlock } from '../src/shared/itemStats'
import { itemPage } from '../src/shared/wikiPage'
import { roleValue, skillModEstimate, type GearRole } from '../src/shared/planner/roleWeights'
import { SKILL_MOD_TYPICAL_SKILL, skillModPoints } from '../src/shared/planner/skillModWorth'
import type { SkillMod } from '../src/shared/planner/skillMod'

/** The owner's Pawbusting Gloves window (2026-12-09), line by line as OCR would hand it over. */
const PAWBUSTING = [
  'Pawbusting Gloves',
  'Altunable',
  'Class: WAR CLR PAL RNG SHD BRD ROG SHM BER',
  'Race: ALL',
  'Hands',
  'Size: SMALL AC: 11',
  'Weight: 4.0',
  'Strength: 10 SV. Disease: 7',
  'Dexterity: 10 SV. Poison: 7',
  'Unmodified Pawbusting Gloves',
  'Ornamentation: empty',
  'Skill Mod: Offense 5 %',
  'Value: 11 platinum 8 gold 1 silver'
]

test('the parser reads combat skills and the window spaced percent', () => {
  assert.deepEqual(parseSkillMods(['Skill Mod: Offense 5 %']), [{ skill: 'Offense', percent: 5 }])
  assert.deepEqual(parseSkillMods(['Skill Mod: 1H Blunt +3%']), [{ skill: '1H Blunt', percent: 3 }])
  assert.deepEqual(parseSkillMods(['Skill Mod: Defense 2% (10 Max)']), [{ skill: 'Defense', percent: 2, cap: 10 }])
})

test('the screenshot reader writes the skill mod as the pages do, under the slot', () => {
  const read = readItemWindow(PAWBUSTING)
  assert.equal(read.name, 'Pawbusting Gloves')
  assert.match(read.statsblock, /\nSlot: HANDS<br>\nSkill Mod: Offense \+5%<br>\nAC: 11<br>/)
  assert.doesNotMatch(read.statsblock, /Skill: Mod/)
  assert.deepEqual(read.unread, [])
  assert.equal(read.valueCopper, 11810)
  const page = itemPage({ name: 'Pawbusting Gloves', drops: [], soldBy: [], crafted: false }, { statsblock: read.statsblock, valueCopper: read.valueCopper })
  assert.match(page, /\|merchant_value = 11p 8g 1s/)
  assert.match(page, /Skill Mod: Offense \+5%<br>/)
})

test('a skill mod whose skill is also a label stays the mod (no BACKSTAB number)', () => {
  const read = readItemWindow(['Some Dagger', 'Magic', 'Class: ROG', 'Race: ALL', 'Primary', 'Skill: 1H Piercing Delay: 20', 'Base Dmg: 8', 'Skill Mod: Backstab 5 %', 'Weight: 1.0'])
  assert.match(read.statsblock, /Skill Mod: Backstab \+5%/)
  assert.doesNotMatch(read.statsblock, /BACKSTAB:/)
  assert.match(read.statsblock, /Skill: 1H Piercing {2}Atk Delay: 20/)
})

test('the item window draws a readable skill mod off the flag line; a bare one stays a flag', () => {
  const block = parseStatsBlock('Attunable<br>\nSlot: HANDS<br>\nSkill Mod: Offense +5%<br>\nAC: 11<br>')
  assert.deepEqual(block.flags, ['Attunable', 'Skill Mod: Offense +5%'])
  assert.deepEqual(splitSkillModFlags(block.flags), { flags: ['Attunable'], mods: [{ skill: 'Offense', percent: 5 }] })
  assert.deepEqual(splitSkillModFlags(['Skill Mod: ?']), { flags: ['Skill Mod: ?'], mods: [] })
})

const ROLES: readonly GearRole[] = ['balanced', 'tank', 'healer', 'dps', 'dps1h', 'dps2h', 'dualwield', 'range', 'dd', 'dot']
const PAWBUSTING_STATS = { AC: 11, STR: 10, DEX: 10 }
const OFFENSE: SkillMod[] = [{ skill: 'Offense', percent: 5 }]
const CHANNELING: SkillMod[] = [{ skill: 'Channeling', percent: 3 }]

/** What the mods alone add to a row's score under a focus. */
function credit(mods: SkillMod[], role: GearRole, ctx: { classes?: ('WAR' | 'WIZ' | 'ROG')[]; survivability?: number } = {}): number {
  return roleValue(PAWBUSTING_STATS, role, { ...ctx, skillMods: mods }) - roleValue(PAWBUSTING_STATS, role, ctx)
}

test('Offense 5% (Pawbusting Gloves) scores above nothing for every melee focus, and 0 for Ranged', () => {
  for (const role of ['dps', 'dps1h', 'dps2h', 'dualwield', 'tank', 'balanced'] as const) assert.ok(credit(OFFENSE, role) > 0, role)
  // Measured (2026-12-12): 5% is worth 11 ATK, times the dps focuses' ATTACK weight of 2.
  assert.equal(Math.round(credit(OFFENSE, 'dps') * 1000) / 1000, 22)
  // Ranged weighs ATK at 0 (players report it moves no bow), so Offense is worth nothing there.
  assert.equal(credit(OFFENSE, 'range'), 0)
})

test('Channeling counts for the casting focuses only, and only with a mana bar', () => {
  for (const role of ['dd', 'dot', 'healer'] as const) assert.ok(credit(CHANNELING, role) > 0, role)
  for (const role of ['balanced', 'tank', 'dps', 'dps1h', 'dps2h', 'dualwield', 'range'] as const) assert.equal(credit(CHANNELING, role), 0, role)
  assert.equal(credit(CHANNELING, 'dd', { classes: ['WAR'] }), 0)
  assert.ok(credit(CHANNELING, 'dd', { classes: ['WIZ'] }) > 0)
})

test('a skill no focus uses scores 0, and the cap holds the points', () => {
  for (const role of ROLES) assert.equal(credit([{ skill: 'Fishing', percent: 5, cap: 10 }], role), 0, role)
  assert.equal(skillModPoints({ skill: 'Fishing', percent: 5, cap: 10 }), 10)
  assert.equal(skillModPoints({ skill: 'Offense', percent: 5 }), (5 / 100) * SKILL_MOD_TYPICAL_SKILL)
  // Backstab rides the BACKSTAB stat's class gate: a rogue counts it, a warrior does not.
  assert.ok(credit([{ skill: 'Backstab', percent: 5 }], 'dps', { classes: ['ROG'] }) > 0)
  assert.equal(credit([{ skill: 'Backstab', percent: 5 }], 'dps', { classes: ['WAR'] }), 0)
})

test('no ESTIMATED skill mod outbids the same number of points of the real stat it stands in for', () => {
  const standIns: [string, Record<string, number>][] = [
    ['1H Slashing', { ATTACK: 5 }],
    ['Defense', { AC: 5 }],
    ['Dodge', { AC: 5 }],
    ['Parry', { AC: 5 }],
    ['Block', { AC: 5 }],
    ['Riposte', { AC: 5 }],
    ['Archery', { DEX: 5 }],
    ['Backstab', { BACKSTAB: 5 }],
    ['Channeling', { INT: 5 }]
  ]
  const cases = ROLES.flatMap((role) => [0, 0.3, 1].flatMap((survivability) => standIns.map(([skill, real]) => ({ role, survivability, skill, real }))))
  for (const { role, survivability, skill, real } of cases) {
    const mod = roleValue({}, role, { survivability, skillMods: [{ skill, percent: 5 }] })
    const stat = roleValue(real, role, { survivability })
    assert.ok(mod <= stat, `${role} ${String(survivability)} ${skill}: ${String(mod)} > ${String(stat)}`)
    if (mod > 0) assert.ok(mod < stat, `${role} ${skill}`)
  }
})

test('the hover note says which skill-mod credit is tested and which an estimate, and is absent when it adds nothing', () => {
  assert.equal(
    skillModEstimate(OFFENSE, 'dps'),
    'score includes Offense +5% as about 5% more melee damage (tested in game)'
  )
  assert.equal(skillModEstimate([{ skill: 'Dodge', percent: 5 }, ...OFFENSE], 'dps'), 'score includes Offense +5% as about 5% more melee damage (tested in game); score includes Dodge +5% as an estimate (assumed until tested in game)')
  assert.equal(skillModEstimate(OFFENSE, 'range'), undefined)
  assert.equal(skillModEstimate([{ skill: 'Fishing', percent: 5 }], 'dps'), undefined)
  assert.equal(skillModEstimate(undefined, 'dps'), undefined)
})
