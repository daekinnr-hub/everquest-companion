// MINI BOSSES ON THE RAID TARGETS BOARD (owner, 2026-12-15, on the Kunark panel's 28 tiles: "uh, why are we seeing ALL
// Mini bosses here? should be a toggle or something"; "mini's should be off and toggle should be "show mini bosses"").
// Which targets are minis (bosses.json `mini`, written by scrape-bosses.ts), and every count with the switch off and on:
// the era panel, the zone header, the toolbar tally, the summary panel (D? row included) and This Week. The search that
// names a hidden mini still finds it, and says so.

process.env.TZ = 'America/Los_Angeles'

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { BossData, KillMap } from '../src/shared/types.ts'
import { allStatuses } from '../src/renderer/src/features/bosses/bossStatus.ts'
import { byEra, targetEra } from '../src/renderer/src/features/bosses/raidEras.ts'
import { BOSS_MINIS_KEY, SHOW_MINIS_LABEL, isMini, minisSearchNote, parseShowMinis, rosterOfMinis, zoneCount, zoneSections } from '../src/renderer/src/features/bosses/raidBoard.ts'
import { everDefeated, filterRoster } from '../src/renderer/src/features/bosses/rosterFilter.ts'
import { summaryRows } from '../src/renderer/src/features/bosses/bossCard.ts'
import { lockoutWindow, tierLocks } from '../src/renderer/src/features/bosses/lockout.ts'
import { TIER_UNKNOWN } from '../src/shared/kills.ts'
import { parseAchievementsDump } from '../src/shared/outputs/achievements.ts'
import { achievementBook, componentText } from '../src/shared/outputs/achievementBook.ts'
import { RAID_LIST_GROUP, listKey } from '../src/renderer/src/features/bosses/raidListKills.ts'

const data = JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as BossData
const minis = (era: 'classic' | 'kunark'): string[] => data.targets.filter((t) => targetEra(t) === era && isMini(t)).map((t) => t.name)

test('the switch: "Show mini bosses", one stored word, off unless it reads 1', () => {
  assert.equal(SHOW_MINIS_LABEL, 'Show mini bosses')
  assert.equal(BOSS_MINIS_KEY, 'eq.bosses.minis')
  assert.equal(parseShowMinis(null), false, 'a fresh install: minis hidden')
  assert.equal(parseShowMinis('0'), false)
  assert.equal(parseShowMinis('true'), false)
  assert.equal(parseShowMinis('1'), true)
})

test("which targets are minis: the source's word, per zone; every other target is a raid boss", () => {
  assert.deepEqual(minis('kunark'), [
    // Karnor's Castle, Sebilis, Chardok: the owner's word (2026-12-14), the nameds his log slays in the raid instance
    'Watch Captain Troveg', 'Enraged Pawbuster', 'Plague Caller of Sathir', 'Atrox Protector', 'Praesidium Protector', 'Mortiferous Protector', 'Knight of Sathir',
    'Tolapumj', 'Sebilite protector',
    'Loremaster Piza`tak', 'Grand Lorekeeper Kino Shai`din', 'Grand Advisor Zum`uul'
  ])
  assert.deepEqual(minis('classic'), [
    // Nagafen's Lair: its zone page's "Mini Boss Drops"; Plane of Hate: its "Mini Boss NPCs"
    'King Tranix', 'Warlord Skarlon', 'Magus Rokyl',
    'Lord of Loathing', 'Lord of Ire', 'Master of Spite', 'Mistress of Scorn', 'High Priest M`kari', 'Magi P`tasa', 'Coercer T`vala', 'Grandmaster R`Tal', 'Ashenbone Broodmaster', 'Avatar of Abhorrence'
  ])
  // the mark is `true` or absent, never `false` (the scraper writes it only on a mini)
  assert.ok(data.targets.every((t) => t.mini === undefined || t.mini === true))
})

test("no name the game's own raid list counts is a mini (the classic list of the committed export)", () => {
  const book = achievementBook(parseAchievementsDump(readFileSync(new URL('./fixtures/Primitive_freeport-Achievements.txt', import.meta.url), 'utf8')))
  // every boss line, done or not (`I` here: the list as the game states it, not who killed what)
  const listed = new Set(book.groups.filter((g) => g.name === RAID_LIST_GROUP).flatMap((g) => g.achievements.flatMap((a) => a.components.map((c) => listKey(componentText(c))))))
  assert.ok(listed.has(listKey('Dread')) && listed.has(listKey('Maestro of Rancor')), 'the list read')
  for (const t of data.targets.filter(isMini)) assert.ok(![t.name, ...t.match].some((n) => listed.has(listKey(n))), `${t.name} is on the game's raid list`)
  // Plane of Fear: all five are on the list, so all five are bosses (the wiki's zone page calls four of them minis)
  assert.deepEqual(data.targets.filter((t) => t.category === 'Plane of Fear' && isMini(t)), [])
})

// A week with kills of a boss and two minis (D3), a mini at an unknown difficulty, and a boss killed in the open world.
const AT = Date.UTC(2026, 11, 10, 5, 0, 0)
const run = { count: 1, firstTs: AT, lastTs: AT, credited: 1, lastCreditedTs: AT }
const rec = (tier: number) => ({ count: 1, bestTier: tier, firstTs: AT, lastTs: AT, credited: 1, display: 'x', tiers: { [tier]: run } })
const KILLS = { 'drusella sathir': rec(3), 'atrox protector': rec(3), 'enraged pawbuster': rec(3), tolapumj: rec(TIER_UNKNOWN), faydedar: rec(-1) } as unknown as KillMap
const statuses = allStatuses(data.targets, KILLS)

test('every count follows the switch: era panel, zone header, tally, summary (D? row) and This Week', () => {
  const on = rosterOfMinis(statuses, true)
  const off = rosterOfMinis(statuses, false)
  assert.equal(on, statuses, 'on: the roster itself, untouched')
  // the era panels' x/n: Kunark 28 with its twelve minis, 16 without (the game's own raid list); Classic 35 and 22
  const count = (list: typeof statuses, era: 'classic' | 'kunark'): string => {
    const e = byEra(list)[era]
    return `${String(e.filter(everDefeated).length)}/${String(e.length)}`
  }
  assert.deepEqual([count(on, 'kunark'), count(off, 'kunark'), count(on, 'classic'), count(off, 'classic')], ['5/28', '2/16', '0/35', '0/22'])
  // the zone header: Karnor's Castle (3/8) with its minis, (1/1) without
  const karnor = (list: typeof statuses): string => zoneCount(zoneSections('kunark', byEra(list).kunark).find((z) => z.category === "Karnor's Castle")!.rows)
  assert.deepEqual([karnor(on), karnor(off)], ['3/8', '1/1'])
  // the summary panel (Overall) adds up to the tally either way; Tolapumj's D? leaves with the minis
  const n = (list: typeof statuses, label: string): number | undefined => summaryRows(list).find((r) => r.style.label === label)?.n
  assert.deepEqual([n(on, 'D3'), n(on, 'D?'), n(on, 'OW')], [3, 1, 1])
  assert.deepEqual([n(off, 'D3'), n(off, 'D?'), n(off, 'OW')], [1, 0, 1])
  for (const list of [on, off]) assert.equal(summaryRows(list).reduce((s, r) => s + r.n, 0), list.filter(everDefeated).length)
  // This Week: the D3 rung counts the minis' clears only with the switch on
  const week = lockoutWindow(AT + 60_000)
  const d3 = (list: typeof statuses): number => summaryRows(list, (s) => tierLocks(s.tiers, week)).find((r) => r.style.label === 'D3')!.n
  assert.deepEqual([d3(on), d3(off)], [3, 1])
})

test('the drawn roster: minis off leaves them out, a search that names one finds it and says so', () => {
  const base = { query: '', defeatedOnly: false, defeated: everDefeated }
  assert.equal(filterRoster(statuses, base), statuses, 'no switch given: every target (the older call shapes)')
  assert.equal(filterRoster(statuses, { ...base, showMinis: true }), statuses)
  const off = filterRoster(statuses, { ...base, showMinis: false })
  assert.equal(off.length, 38)
  assert.ok(!off.some((s) => isMini(s.target)))
  assert.equal(minisSearchNote(off, false), null, 'no mini shown, nothing to say')
  // a search names a hidden mini: it is drawn, with the note
  const found = filterRoster(statuses, { ...base, query: 'atrox', showMinis: false })
  assert.deepEqual(found.map((s) => s.target.name), ['Atrox Protector'])
  assert.equal(minisSearchNote(found, false), 'Mini bosses hidden: showing a match')
  const sathir = filterRoster(statuses, { ...base, query: 'sathir', showMinis: false })
  assert.deepEqual(sathir.map((s) => s.target.name), ['Drusella Sathir', 'Plague Caller of Sathir', 'Knight of Sathir', 'Venril Sathir'])
  assert.equal(minisSearchNote(sathir, false), 'Mini bosses hidden: showing 2 matches')
  assert.equal(minisSearchNote(sathir, true), null, 'the switch on: no note')
  // Defeated only still narrows the minis a search found
  const defeated = filterRoster(statuses, { ...base, query: 'protector', defeatedOnly: true, showMinis: false })
  assert.deepEqual(defeated.map((s) => s.target.name), ['Atrox Protector'])
})

test('a need is never hidden: the summary need lists name a mini with the switch off, marked "(mini boss)"', async () => {
  const { summaryPicks, MINI_PICK_MARK } = await import('../src/renderer/src/features/bosses/bossCard.ts')
  assert.equal(MINI_PICK_MARK, '(mini boss)')
  // a wished drop on a boss and on a mini; nothing on the rest
  const wished: Record<string, string[]> = { 'Drusella Sathir': ['Spirit Wracked Urn'], 'Plague Caller of Sathir': ['Cap of the Arcanist'] }
  const whyOf = (s: (typeof statuses)[number]): string[] => wished[s.target.name] ?? []
  const label = (showMinis: boolean): string[] => summaryPicks(statuses, whyOf, showMinis).map((p) => p.label)
  assert.deepEqual(label(false), ['Drusella Sathir', 'Plague Caller of Sathir (mini boss)'])
  assert.deepEqual(label(true), ['Drusella Sathir', 'Plague Caller of Sathir'], 'on: the mini is on the board, no mark')
  assert.deepEqual(summaryPicks(statuses, whyOf, false)[1].why, ['Cap of the Arcanist'])
  // the counts' roster leaves the mini out while the need list keeps it
  assert.ok(!rosterOfMinis(statuses, false).some((s) => s.target.name === 'Plague Caller of Sathir'))
})
