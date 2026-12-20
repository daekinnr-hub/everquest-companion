// RULERS OF KUNARK RAID TARGETS (owner 2026-12-10): the era panel's roster and each target's voidling, proven
// from the owner's log (voidling con + /loc, then the raid task / instance and the kill). See scrape-bosses.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { BossData } from '../src/shared/types.ts'
import { bossIntel } from '../src/renderer/src/features/bosses/raidIntel.ts'
import {
  CATEGORY_ORDER,
  ERA_LABEL,
  ERA_PANEL_ORDER,
  byEra,
  categoryRank,
  eraOpenKey,
  parseEraOpen,
  targetEra,
  voidlingLine
} from '../src/renderer/src/features/bosses/raidEras.ts'

const data = JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as BossData
const kunark = data.targets.filter((t) => targetEra(t) === 'kunark')

// The game's own list, from the owner's achievements export of 2026-12-12 ("Rulers of Kunark: Raids"), names as it writes them.
const GAME_LIST = ['Overking Bathezid', 'Queen Velazu Di`Zok', 'Prince Selrach Di`Zok', 'Drusella Sathir', 'Trakanon', 'Gorenaire', 'Severilous', 'Talendor', 'Faydedar', 'Hoshkar', 'Nexona', 'Phara Dar', 'Commander Grimsnarl', "Venril's Left Hand", 'Venril Sathir', 'Drolvarg Looters']

// The raid minis (owner 2026-12-14: "basically any named could be the minis"): the named mobs his log slays inside
// each raid instance, spelled as the log prints them, after the zone's boss in the order the first run met them.
const MINIS: Record<string, string[]> = {
  // Knight of Sathir added after the first eleven (coordinator, 2026-12-14): slain in one Adaptive run, not every tier
  "Karnor's Castle": ['Watch Captain Troveg', 'Enraged Pawbuster', 'Plague Caller of Sathir', 'Atrox Protector', 'Praesidium Protector', 'Mortiferous Protector', 'Knight of Sathir'],
  Sebilis: ['Tolapumj', 'Sebilite protector'],
  Chardok: ['Loremaster Piza`tak', 'Grand Lorekeeper Kino Shai`din', 'Grand Advisor Zum`uul']
}
const MINI_NAMES = Object.values(MINIS).flat()

test("the Kunark roster is the game's own raid list, both ways (2026-12-12), plus the minis (2026-12-14)", () => {
  // the export drops an l from the queen and writes an apostrophe where the log has a backtick
  const fold = (n: string): string => n.toLowerCase().replaceAll("'", '`').replace('velazu ', 'velazul ')
  // the data's own mark (`mini`, scrape-bosses.ts) splits them: the minis are these, the bosses the game's list
  const bosses = kunark.filter((t) => t.mini !== true)
  assert.deepEqual(bosses.map((t) => fold(t.name)).sort(), GAME_LIST.map(fold).sort())
  assert.deepEqual(kunark.filter((t) => t.mini === true).map((t) => t.name).sort(), [...MINI_NAMES].sort())
  assert.equal(kunark.length, GAME_LIST.length + MINI_NAMES.length)
})

test("Kunark raid minis (2026-12-14): Karnor's Castle, Sebilis and Chardok, after their boss, the log's spellings, the boss's voidling", async () => {
  const { raidVoidlingFor } = await import('../src/renderer/src/features/bosses/raidEras.ts')
  const { voidlingSpots } = await import('../src/shared/voidlings.ts')
  const spots = voidlingSpots(null)
  const boss: Record<string, string> = { "Karnor's Castle": 'Drusella Sathir', Sebilis: 'Trakanon', Chardok: 'Prince Selrach Di`Zok' }
  for (const [category, names] of Object.entries(MINIS)) {
    const section = kunark.filter((t) => t.category === category)
    assert.deepEqual(section.slice(-names.length).map((t) => t.name), names, category)
    const b = section.find((t) => t.name === boss[category])!
    for (const t of section.filter((x) => names.includes(x.name))) {
      assert.deepEqual([t.match, t.zone, t.era, t.voidling, t.onlyInZone, t.mini], [[t.name], b.zone, 'kunark', undefined, undefined, true], t.name)
      assert.deepEqual(raidVoidlingFor(t, spots, data.targets), raidVoidlingFor(b, spots, data.targets), `${t.name} shares ${b.name}'s voidling`)
    }
  }
})

test("Veeshan's Peak: its own section, no voidling, Venril Sathir at the level the log cons him", () => {
  const vp = kunark.filter((t) => t.category === "Veeshan's Peak")
  assert.equal(vp.length, 7)
  assert.ok(vp.every((t) => t.zone === "Veeshan's Peak" && t.voidling === undefined))
  const vs = vp.find((t) => t.name === 'Venril Sathir')!
  const page = { page: 'Venril Sathir', name: 'Venril Sathir', level: '55', drops: ['Blood Ember Greaves'] }
  assert.deepEqual([bossIntel(vs, [page]).level, bossIntel(vs, [page]).drops], ['65', ['Blood Ember Greaves']])
  assert.equal(bossIntel({ name: vs.name, match: vs.match }, [page]).level, '55', 'no stated level: the page says')
})

test('the Kunark roster keeps the log-proven targets it had', () => {
  const had = ['Drusella Sathir', 'Faydedar', 'Gorenaire', 'Overking Bathezid', 'Queen Velazul Di`Zok', 'Severilous', 'Talendor', 'Trakanon']
  assert.ok(had.every((n) => kunark.some((t) => t.name === n)))
})

test('Classic keeps its 35 targets (32, plus Nagafen\'s three minis on 2026-12-12) and none of them gained an era', () => {
  const classic = data.targets.filter((t) => targetEra(t) === 'classic')
  assert.equal(classic.length, 35)
  assert.ok(classic.every((t) => t.era === undefined && t.voidling === undefined))
})

test("every Kunark target has a section in the era order and a voidling with its log source (Chardok and Veeshan's Peak have none; a mini shares its boss's)", () => {
  for (const t of kunark) {
    assert.ok(CATEGORY_ORDER.kunark.includes(t.category), t.category)
    if (t.category === 'Chardok' || t.category === "Veeshan's Peak" || MINI_NAMES.includes(t.name)) {
      assert.equal(t.voidling, undefined, t.name)
      continue
    }
    assert.ok(t.voidling !== undefined && t.voidling.loc?.length === 3, t.name)
    assert.match(t.voidling.source, /^owner log, voidling con \+ \/loc 2026-12-\d\d \d\d:\d\d:\d\d$/)
  }
})

test('voidling locs are /loc order (y, x, z), as the log printed them', () => {
  const by = new Map(kunark.map((t) => [t.name, t.voidling]))
  assert.deepEqual(by.get('Drusella Sathir'), { zone: 'The Dreadlands', loc: [483.52, -1854.5, 26.51], source: 'owner log, voidling con + /loc 2026-12-09 18:55:30' })
  assert.deepEqual(by.get('Trakanon')?.loc, [-1327, 93.08, -176.12])
  assert.deepEqual(by.get('Faydedar')?.loc, [-380.6, -327.86, 39.7])
  assert.deepEqual(by.get('Severilous'), by.get('Gorenaire'))
  assert.equal(voidlingLine(by.get('Drusella Sathir')!), 'Voidling: The Dreadlands /loc 484, -1854')
  assert.equal(voidlingLine({ zone: 'Chardok', source: 'x' }), 'Voidling: Chardok (no /loc yet)')
})

test('sections sort by the era order', () => {
  assert.ok(categoryRank('kunark', 'Lake of Ill Omen') < categoryRank('kunark', 'Sebilis'))
  assert.equal(categoryRank('classic', 'Nope'), 99)
})

test('era panels: newest first, named, each with its own fold key, open unless stored as 0 (owner 2026-12-11)', () => {
  assert.deepEqual(ERA_PANEL_ORDER, ['kunark', 'classic'])
  assert.equal(ERA_LABEL.kunark, 'Rulers of Kunark')
  assert.equal(ERA_LABEL.classic, 'Classic')
  assert.notEqual(eraOpenKey('kunark'), eraOpenKey('classic'))
  assert.notEqual(eraOpenKey('kunark'), 'eq.bosses.era', 'the retired tab key is not reused')
  assert.equal(parseEraOpen(null), true)
  assert.equal(parseEraOpen('1'), true)
  assert.equal(parseEraOpen('0'), false)
})

test('byEra splits the roster into each panel, keeping roster order; the tally denominators are 28 (16 + 12 minis) and 35', () => {
  const split = byEra(data.targets.map((target) => ({ target })))
  assert.equal(split.kunark.length, 28)
  assert.equal(split.classic.length, 35)
  assert.deepEqual(split.kunark.map((s) => s.target.name), kunark.map((t) => t.name))
  assert.deepEqual(byEra([]), { classic: [], kunark: [] })
})

test('Classic sections are zones (2026-12-12): no "Open World", each pre-plane raid under its own zone, Nagafen with his three minis', () => {
  const classic = data.targets.filter((t) => targetEra(t) === 'classic')
  for (const t of classic) assert.ok(CATEGORY_ORDER.classic.includes(t.category), `${t.name}: ${t.category}`)
  assert.ok(!CATEGORY_ORDER.classic.includes('Open World'))
  for (const name of ['Lord Nagafen', 'Lady Vox', 'Master Yael', 'Phinigel Autropos']) {
    const t = classic.find((x) => x.name === name)!
    assert.equal(t.category, t.zone, name)
  }
  // the zone page's raid section names the minis (eqlwiki "Nagafen's Lair", Raid Instance); the log's own spellings
  const lair = classic.filter((t) => t.category === "Nagafen's Lair")
  assert.deepEqual(lair.map((t) => [t.name, t.match, t.zone]), [
    ['Lord Nagafen', ['Lord Nagafen'], "Nagafen's Lair"],
    ['King Tranix', ['King Tranix'], "Nagafen's Lair"],
    ['Warlord Skarlon', ['Warlord Skarlon'], "Nagafen's Lair"],
    ['Magus Rokyl', ['Magus Rokyl'], "Nagafen's Lair"]
  ])
  assert.ok(categoryRank('classic', "Nagafen's Lair") < categoryRank('classic', 'Kedge Keep'))
  assert.ok(categoryRank('classic', 'Kedge Keep') < categoryRank('classic', 'Plane of Fear'))
})

test("Venril Sathir: only a kill in Veeshan's Peak defeats the raid target, not Karnor's Castle's epic mob of the same name", async () => {
  const { statusFor, lowerKillMap } = await import('../src/renderer/src/features/bosses/bossStatus.ts')
  const vs = kunark.find((t) => t.name === 'Venril Sathir')!
  assert.equal(vs.onlyInZone, true, 'the roster entry says another mob of its name lives elsewhere')
  const run = { count: 1, firstTs: 1, lastTs: 1, credited: 1, lastCreditedTs: 1 }
  const rec = (zones?: Record<string, number>, tier = -1) => ({ 'venril sathir': { count: 1, bestTier: tier, firstTs: 1, lastTs: 1, credited: 1, display: 'Venril Sathir', tiers: { [tier]: run }, ...(zones ? { zones } : {}) } })
  assert.equal(statusFor(vs, lowerKillMap(rec({ "Karnor's Castle": 1 }))).killed, false, "Karnor's Castle")
  assert.equal(statusFor(vs, lowerKillMap(rec(undefined))).killed, false, 'no zone: not proven to be the raid')
  assert.equal(statusFor(vs, lowerKillMap(rec({ "Veeshan's Peak": 1 }, 2))).killed, true, "Veeshan's Peak")
  // a target without the flag still counts a kill wherever it was
  const nexona = kunark.find((t) => t.name === 'Nexona')!
  assert.equal(nexona.onlyInZone, undefined)
  const nx = { nexona: { ...rec({ Elsewhere: 1 })['venril sathir'], display: 'Nexona' } }
  assert.equal(statusFor(nexona, lowerKillMap(nx)).killed, true)
})

test("Drolvarg Looters (owner 2026-12-13): the engine's one pack kill in Veeshan's Peak defeats it, locks this week's tier and makes the Peak 7/7", async () => {
  const { allStatuses } = await import('../src/renderer/src/features/bosses/bossStatus.ts')
  const { zoneCount } = await import('../src/renderer/src/features/bosses/raidBoard.ts')
  const { lockoutWindow, tierLocks } = await import('../src/renderer/src/features/bosses/lockout.ts')
  const peak = kunark.filter((t) => t.category === "Veeshan's Peak")
  const looters = peak.find((t) => t.name === 'Drolvarg Looters')!
  assert.deepEqual([looters.match, looters.onlyInZone], [['Drolvarg Looters'], true], 'the name kills_pack.rs files, in its zone only')
  // Sun 2026-12-13 00:53:33 PST, the pack's last member down, in the Group 2 (Adaptive) instance
  const at = Date.UTC(2026, 11, 13, 8, 53, 33)
  const run = { count: 1, firstTs: at, lastTs: at, credited: 1, lastCreditedTs: at }
  const rec = (display: string, zone: string) => ({ count: 1, bestTier: 2, firstTs: at, lastTs: at, credited: 1, display, tiers: { 2: run }, zones: { [zone]: 1 } })
  const inPeak = "Veeshan's Peak - Group 2 (Adaptive)"
  const kills = Object.fromEntries(peak.map((t) => [t.match[0].toLowerCase(), rec(t.name, inPeak)]))
  const statuses = allStatuses(peak, kills)
  const w = lockoutWindow(at + 60_000)
  assert.equal(zoneCount(statuses), '7/7')
  assert.equal(zoneCount(statuses, (s) => tierLocks(s.tiers, w)), '7/7', 'This Week')
  const mine = statuses.find((s) => s.target === looters)!
  assert.deepEqual([mine.killed, mine.count, tierLocks(mine.tiers, w)], [true, 1, [{ tier: 2, ts: at }]])
  // the same name filed anywhere else is not the raid target
  const away = allStatuses([looters], { 'drolvarg looters': rec('Drolvarg Looters', "Karnor's Castle - Group") })
  assert.equal(away[0].killed, false)
})
