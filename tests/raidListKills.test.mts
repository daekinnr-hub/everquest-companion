// The game's own raid list (`/outputfile achievements`, `<Expansion>: Raids`) as a second witness of "raid targets
// ever killed", Overall only, at D? (owner, 2026-12-14). See src/renderer/src/features/bosses/raidListKills.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { BossData, RaidTarget } from '../src/shared/types.ts'
import { parseAchievementsDump } from '../src/shared/outputs/achievements.ts'
import { achievementBook } from '../src/shared/outputs/achievementBook.ts'
import { TIER_UNKNOWN } from '../src/shared/kills.ts'
import { allStatuses } from '../src/renderer/src/features/bosses/bossStatus.ts'
import { chipFacts, killDateTitle, LIST_KILL_NOTE, tierWord } from '../src/renderer/src/features/bosses/bossCard.ts'
import { everDefeated } from '../src/renderer/src/features/bosses/rosterFilter.ts'
import { listKey, onRaidList, raidListKilled, withListKills } from '../src/renderer/src/features/bosses/raidListKills.ts'

const roster = (JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as BossData).targets
const target = (name: string): RaidTarget => roster.find((t) => t.name === name)!
const bookOf = (text: string) => achievementBook(parseAchievementsDump(text))

// The owner's export of 2026-12-13, its "Rulers of Kunark: Raids" block word for word (tabs as the file has them),
// and a classic block cut to two achievements.
const KUNARK_LIST = [
  'Rulers of Kunark: Raids',
  'C\tConqueror of Chardok', 'C\t\tOverking Bathezid', 'C\t\tQueen Velazu Di`Zok', 'C\t\tPrince Selrach Di`Zok',
  "C\tConqueror of Karnor's Castle", 'C\t\tDrusella Sathir',
  'C\tConqueror of The Ruins of Sebilis', 'C\t\tTrakanon',
  'C\tConqueror of The Skyfire Mountains', 'C\t\tGorenaire', 'C\t\tSeverilous', 'C\t\tTalendor',
  'I\tConqueror of Timorous Deep', 'I\t\tFaydedar',
  "C\tConqueror of Veeshan's Peak", 'C\t\tHoshkar', 'C\t\tNexona', 'C\t\tPhara Dar', 'C\t\tCommander Grimsnarl',
  "C\t\tVenril's Left Hand", 'C\t\tVenril Sathir', 'C\t\tDrolvarg Looters'
].join('\r\n')
const CLASSIC_LIST = [
  'EverQuest: Raids',
  'I\tConqueror of Nagafen\'s Lair', 'I\t\tLord Nagafen',
  'C\tConqueror of The Plane of Sky', 'C\t\tEye of Veeshan', 'C\t\ta thunder spirit princess', 'C\t\tHand of Veeshan'
].join('\r\n')

test('the raid lists: only `C` requirement lines of a `<Family>: Raids` group, folded for the join', () => {
  const killed = raidListKilled(bookOf(`${CLASSIC_LIST}\r\n${KUNARK_LIST}\r\nEverQuest: Hunter\r\nC\tHunter of Kedge Keep\r\nC\t\tPhinigel Autropos\r\n`))
  assert.ok(killed.has('eye of veeshan') && killed.has('thunder spirit princess') && killed.has('hand of veeshan'))
  assert.ok(killed.has('venril`s left hand'), "the list's apostrophe folds to the log's backtick")
  assert.ok(!killed.has('lord nagafen'), '`I` is not a kill')
  assert.ok(!killed.has('faydedar'), '`I` is not a kill')
  assert.ok(!killed.has('phinigel autropos'), 'a Hunter requirement is not the raid list')
  assert.ok(!killed.has('conqueror of chardok'), 'the achievement row itself is not a boss')
  assert.equal(raidListKilled(null).size, 0)
})

test("every boss on the game's raid lists joins a roster target (the classic fixture of 2026-08-20, the Kunark list of 2026-12-13)", () => {
  const fixture = readFileSync(new URL('./fixtures/Primitive_freeport-Achievements.txt', import.meta.url), 'utf8')
  const all = (text: string): string[] =>
    achievementBook(parseAchievementsDump(text)).groups.filter((g) => g.name === 'Raids').flatMap((g) => g.achievements.flatMap((a) => a.components.map((c) => c.line)))
  const names = [...all(fixture), ...all(KUNARK_LIST)]
  assert.equal(names.length, 21 + 16, 'the fixture\'s classic list and the Kunark list')
  for (const n of names) {
    const hits = roster.filter((t) => onRaidList(t, new Set([listKey(n)])))
    assert.equal(hits.length, 1, `${n}: ${hits.map((t) => t.name).join(', ')}`)
  }
  // the queen's list spelling drops an l: the roster carries it
  assert.equal(target('Queen Velazul Di`Zok').listName, 'Queen Velazu Di`Zok')
})

test('Overall: a list-only kill is killed at D?, from the list; a log kill keeps its own tier, dates and count', () => {
  const at = Date.UTC(2026, 11, 10, 5, 0, 0)
  const run = { count: 2, firstTs: at, lastTs: at + 1, credited: 2, lastCreditedTs: at + 1 }
  const kills = { trakanon: { count: 2, bestTier: 3, firstTs: at, lastTs: at + 1, credited: 2, display: 'Trakanon', tiers: { 3: run } } }
  const targets = ['Trakanon', 'Gorenaire', 'Faydedar', 'Queen Velazul Di`Zok'].map(target)
  const log = allStatuses(targets, kills)
  const out = withListKills(log, raidListKilled(bookOf(KUNARK_LIST)))
  const by = (n: string) => out.find((s) => s.target.name === n)!

  assert.equal(by('Trakanon'), log[0], 'the log saw it: the same status, untouched')
  assert.deepEqual([chipFacts(by('Trakanon')).label, by('Trakanon').count], ['D3', 2])

  for (const n of ['Gorenaire', 'Queen Velazul Di`Zok']) {
    const s = by(n)
    assert.deepEqual([s.killed, s.fromList, s.count, s.bestTier, s.firstTs], [true, true, 0, TIER_UNKNOWN, 0], n)
    assert.deepEqual([chipFacts(s).on, chipFacts(s).label], [true, 'D?'], `${n}: D?, never D0`)
    assert.ok(everDefeated(s), 'the Defeated only switch and the tally count it')
  }
  assert.equal(tierWord(chipFacts(by('Gorenaire')).style), 'in your achievements export, difficulty not stated')
  assert.equal(killDateTitle(by('Gorenaire')), LIST_KILL_NOTE)
  assert.equal(by('Faydedar').killed, false, 'an `I` line adds nothing')
})

test('This Week never reads the list: a list-only status under a lock reads the week, and the hook passes the log through', () => {
  const s = withListKills(allStatuses([target('Gorenaire')], {}), raidListKilled(bookOf(KUNARK_LIST)))[0]
  assert.equal(s.fromList, true)
  assert.deepEqual([chipFacts(s, []).on, chipFacts(s, []).label], [false, 'open'], 'no dated kill, no lock')
})

test('nothing to add: the same array (memoized rows stand still)', () => {
  const log = allStatuses(['Trakanon', 'Faydedar'].map(target), {})
  assert.equal(withListKills(log, new Set()), log)
  assert.equal(withListKills(log, raidListKilled(bookOf(CLASSIC_LIST))), log)
})

test('joined by name, not by zone: Faydedar under Lake of Ill Omen (patch of 2026-12-14) or Timorous Deep alike', () => {
  for (const zone of ['Timorous Deep', 'Lake of Ill Omen']) {
    const book = bookOf(`Rulers of Kunark: Raids\r\nC\tConqueror of ${zone}\r\nC\t\tFaydedar\r\n`)
    const [s] = withListKills(allStatuses([target('Faydedar')], {}), raidListKilled(book))
    assert.equal(s.fromList, true, zone)
  }
})

test('the summary panel (no boss shown): Overall adds up to the tally, with a D? row; This Week keeps its five rungs', async () => {
  const { summaryRows } = await import('../src/renderer/src/features/bosses/bossCard.ts')
  const { tierLocks, lockoutWindow } = await import('../src/renderer/src/features/bosses/lockout.ts')
  const at = Date.UTC(2026, 11, 10, 5, 0, 0)
  const run = { count: 1, firstTs: at, lastTs: at, credited: 1, lastCreditedTs: at }
  const rec = (tier: number) => ({ count: 1, bestTier: tier, firstTs: at, lastTs: at, credited: 1, display: 'x', tiers: { [tier]: run } })
  // D3 in the log, open world only, no zone line, list only, never killed
  const kills = { trakanon: rec(3), gorenaire: rec(-1), severilous: rec(TIER_UNKNOWN) }
  const log = allStatuses(['Trakanon', 'Gorenaire', 'Severilous', 'Talendor', 'Faydedar'].map(target), kills)
  const overall = withListKills(log, raidListKilled(bookOf(KUNARK_LIST)))
  const rows = summaryRows(overall)
  const n = (label: string): number | undefined => rows.find((r) => r.style.label === label)?.n
  assert.deepEqual(rows.map((r) => r.style.label), ['D4', 'D3', 'D2', 'D1', 'D0', 'D?', 'OW'])
  assert.deepEqual([n('D3'), n('D?'), n('OW')], [1, 2, 1], "D?: Severilous's unknown zone and Talendor from the list")
  const tally = overall.filter(everDefeated).length
  assert.equal(rows.reduce((sum, r) => sum + r.n, 0), tally, 'the rows add up to the tally')
  assert.equal(tally, 4)
  // no open-world kill: no OW row; the D? row stays
  assert.deepEqual(summaryRows(allStatuses([target('Trakanon')], kills)).map((r) => r.style.label), ['D4', 'D3', 'D2', 'D1', 'D0', 'D?'])
  // This Week: the five rungs, the week's locks only
  const w = lockoutWindow(at + 60_000)
  const week = summaryRows(log, (s) => tierLocks(s.tiers, w))
  assert.deepEqual(week.map((r) => [r.style.label, r.n]), [['D4', 0], ['D3', 1], ['D2', 0], ['D1', 0], ['D0', 0]])
})
