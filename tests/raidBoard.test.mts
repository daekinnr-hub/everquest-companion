// RAID TARGETS REDESIGN (owner approved the List / Tile mockup, 2026-12-11): the layout rules (the stored
// view and density, the zone sections, the zone count in the mode's reading), what one entry says in either
// view (bossCard.ts), and the detail panel's hover / pin rules (detailStore.ts; hover in both views and the
// panel's own pin since 2026-12-12).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { KillTierRun, RaidTarget } from '../src/shared/types.ts'
import type { TargetStatus } from '../src/renderer/src/features/bosses/bossStatus.ts'
import { BOSS_DENSITIES, BOSS_DENSITY_KEY, BOSS_LAYOUT_KEY, DEFAULT_BOSS_DENSITY, LIST_COLUMN, parseBossDensity, parseBossLayout, zoneCount, zoneSections } from '../src/renderer/src/features/bosses/raidBoard.ts'
import { CHIP_NAME_MAX, bossInitials, chipName, tierWord, chipFacts, entryLabel, killCountText, killDateTitle, mobTargetForStatus } from '../src/renderer/src/features/bosses/bossCard.ts'
import { raidVoidlingFor, voidlingLine, voidlingShort } from '../src/renderer/src/features/bosses/raidEras.ts'
import { LOCKOUT_RESET_HOUR, LOCKOUT_RESET_WEEKDAY, resetSentence } from '../src/renderer/src/features/bosses/lockout.ts'
import { TIER_STYLES, OPEN_WORLD_STYLE } from '../src/renderer/src/lib/tierChip.ts'
import { voidlingSpots } from '../src/shared/voidlings.ts'
import { readFileSync } from 'node:fs'
import type { BossData } from '../src/shared/types.ts'
import { HOVER_DWELL_MS, createDetailStore, shownBoss, type DetailTimers } from '../src/renderer/src/features/bosses/detailStore.ts'

const run = (count: number, ts: number): KillTierRun => ({ count, firstTs: ts, lastTs: ts, credited: count, lastCreditedTs: ts }) as KillTierRun

function status(name: string, category: string, tiers: Record<number, KillTierRun> = {}): TargetStatus {
  const runs = Object.entries(tiers)
  const killed = runs.length > 0
  const counts = runs.map(([, r]) => r.count)
  return {
    target: { name, category, match: [name] } as RaidTarget,
    killed,
    bestTier: killed ? Math.max(...runs.map(([t]) => Number(t))) : 0,
    count: counts.reduce((a, b) => a + b, 0),
    firstTs: killed ? Math.min(...runs.map(([, r]) => r.firstTs)) : 0,
    lastTs: killed ? Math.max(...runs.map(([, r]) => r.lastTs)) : 0,
    credited: counts.reduce((a, b) => a + b, 0),
    tiers
  }
}

test('the stored layout: only "list" is List; absent or anything else is Tile (the look the tab had)', () => {
  assert.equal(BOSS_LAYOUT_KEY, 'eq.bossView')
  assert.equal(parseBossLayout('list'), 'list')
  assert.equal(parseBossLayout('tile'), 'tile')
  assert.equal(parseBossLayout(null), 'tile')
  assert.equal(parseBossLayout('grid'), 'tile')
})

test('zone sections follow the era order, an unlisted zone last, rows in roster order', () => {
  const list = [status('Innoruuk', 'Plane of Hate'), status('Mystery', 'Elsewhere'), status('Lady Vox', 'Permafrost Keep'), status('Dread', 'Plane of Fear'), status('Lord Nagafen', "Nagafen's Lair"), status('King Tranix', "Nagafen's Lair")]
  const out = zoneSections('classic', list)
  assert.deepEqual(out.map((z) => z.category), ["Nagafen's Lair", 'Permafrost Keep', 'Plane of Fear', 'Plane of Hate', 'Elsewhere'])
  assert.deepEqual(out[0].rows.map((s) => s.target.name), ['Lord Nagafen', 'King Tranix'])
  assert.deepEqual(zoneSections('kunark', [status('Trakanon', 'Sebilis'), status('Faydedar', 'Lake of Ill Omen')]).map((z) => z.category), ['Lake of Ill Omen', 'Sebilis'])
})

test('a zone count follows the mode: defeated on Overall, locked this week on This Week', () => {
  const rows = [status('A', 'Z', { 2: run(1, 100) }), status('B', 'Z', { 4: run(3, 200) }), status('C', 'Z')]
  assert.equal(zoneCount(rows), '2/3')
  // This Week: only B is locked, whatever A's all-time kill says.
  assert.equal(zoneCount(rows, (s) => (s.target.name === 'B' ? [{ tier: 4, ts: 200 }] : [])), '1/3')
  assert.equal(zoneCount([], () => []), '0/0')
})

test('the stored density: four sizes smallest to biggest, every word an earlier build wrote keeps its meaning', () => {
  assert.equal(BOSS_DENSITY_KEY, 'eq.bossDensity')
  assert.deepEqual([...BOSS_DENSITIES], ['compact', 'medium', 'comfortable', 'large'])
  // back-compat: compact and comfortable (2026-12-11), the Tile's large (2026-12-12), the new medium
  for (const d of BOSS_DENSITIES) assert.equal(parseBossDensity(d), d)
  // absent, foreign, a different case or a stray space read as the tab's default: Comfortable (owner, 2026-12-15:
  // "default to tile with comfortable"); a saved Compact stays Compact (above)
  assert.equal(DEFAULT_BOSS_DENSITY, 'comfortable')
  for (const v of [null, '', 'huge', 'Large', ' compact', 'tile']) assert.equal(parseBossDensity(v), 'comfortable')
})

test('a List column widens with each size, so a bigger size never gets more columns', () => {
  const widths = BOSS_DENSITIES.map((d) => LIST_COLUMN[d])
  assert.deepEqual([...widths].sort((a, b) => a - b), widths)
  assert.equal(new Set(widths).size, widths.length)
})

test('the entry chip: Overall = highest tier ever, else "not defeated"; This Week = highest lock, else "open"', () => {
  const killed = status('A', 'Z', { 1: run(1, 100), 3: run(2, 200) })
  assert.deepEqual([chipFacts(killed).on, chipFacts(killed).label], [true, 'D3'])
  const never = status('B', 'Z')
  assert.deepEqual([chipFacts(never).on, chipFacts(never).label], [false, 'not defeated'])
  assert.deepEqual([chipFacts(killed, []).on, chipFacts(killed, []).label], [false, 'open'])
  const week = chipFacts(killed, [{ tier: 0, ts: 1 }, { tier: 1, ts: 2 }])
  assert.deepEqual([week.on, week.label], [true, 'D1'])
  // the off-ladder kills keep their chips (JOS-166)
  assert.equal(chipFacts(status('C', 'Z', { [-1]: run(1, 5) })).label, 'OW')
})

test('what an entry says: the date hover, the count, the title, the initials, the mob page it opens', () => {
  const one = status('A', 'Z', { 2: run(1, Date.UTC(2026, 11, 9, 20)) })
  assert.match(killDateTitle(one), /^Defeated /)
  const many = status('B', 'Z', { 1: run(1, Date.UTC(2026, 7, 1)), 4: run(5, Date.UTC(2026, 11, 9)) })
  assert.match(killDateTitle(many), /^First .+ · Last /)
  assert.equal(killCountText(1), '1 kill')
  assert.equal(killCountText(12), '12 kills')
  // the e2e reads the name from data-boss; no hover title (it popped over the detail panel)
  assert.deepEqual(entryLabel('Lord Nagafen'), { 'data-boss': 'Lord Nagafen' })
  assert.equal(bossInitials('Queen Velazul Di`Zok'), 'QV')
  assert.equal(bossInitials('Lord Nagafen'), 'LN')
  assert.deepEqual(mobTargetForStatus(many), { mob: 'B', kill: { count: 6, bestTier: 4, firstTs: many.firstTs, lastTs: many.lastTs } })
  assert.deepEqual(mobTargetForStatus(status('C', 'Z')), { mob: 'C', kill: undefined })
})

/** Timers the test fires by hand. */
function fakeTimers(): DetailTimers & { fire: () => void; pending: () => number } {
  const live = new Map<number, () => void>()
  let next = 1
  return {
    set: (fn, ms) => {
      assert.equal(ms, HOVER_DWELL_MS)
      live.set(next, fn)
      return next++
    },
    clear: (h) => {
      live.delete(h as number)
    },
    fire: () => {
      const fns = [...live.values()]
      live.clear()
      for (const fn of fns) fn()
    },
    pending: () => live.size
  }
}

test('a boss is shown once the pointer RESTS on it; passing over it on the way to the panel shows nothing', () => {
  const t = fakeTimers()
  const store = createDetailStore(t)
  let changes = 0
  store.subscribe(() => changes++)
  store.enter('Innoruuk')
  assert.equal(shownBoss(store.get()), null, 'not before the dwell')
  t.fire()
  assert.equal(shownBoss(store.get()), 'Innoruuk')
  // on the way to the panel the pointer crosses Dread's row and leaves it before the dwell
  store.enter('Dread')
  store.leave()
  assert.equal(t.pending(), 0)
  assert.equal(shownBoss(store.get()), 'Innoruuk', 'sticky: the panel keeps the last boss rested on')
  // moving on the same row restarts the wait; resting on an already-shown boss sets no timer
  store.enter('Terror')
  store.enter('Terror')
  assert.equal(t.pending(), 1)
  t.fire()
  assert.equal(shownBoss(store.get()), 'Terror')
  store.enter('Terror')
  assert.equal(t.pending(), 0)
  assert.equal(changes, 2)
})

test('focus shows at once; the close and Escape clear both and go back to the summary', () => {
  const t = fakeTimers()
  const store = createDetailStore(t)
  store.enter('Dread')
  store.show('Trakanon')
  assert.equal(t.pending(), 0, 'focus drops a pending hover')
  assert.equal(shownBoss(store.get()), 'Trakanon')
  store.togglePin('Trakanon')
  store.close()
  assert.deepEqual(store.get(), { hover: null, pinned: null })
  assert.equal(shownBoss(store.get()), null)
})

test('the panel pin keeps its boss while others are hovered; unpinning leaves it showing', () => {
  const t = fakeTimers()
  const store = createDetailStore(t)
  store.show('Trakanon')
  store.togglePin('Trakanon')
  assert.deepEqual(store.get(), { hover: 'Trakanon', pinned: 'Trakanon' })
  store.enter('Faydedar')
  t.fire()
  assert.equal(shownBoss(store.get()), 'Trakanon', 'the pin wins over the hover')
  store.togglePin('Trakanon')
  assert.deepEqual(store.get(), { hover: 'Trakanon', pinned: null }, 'unpinned, it stays until another boss is rested on')
  store.enter('Faydedar')
  t.fire()
  assert.equal(shownBoss(store.get()), 'Faydedar')
})

test('a dense row shortens the voidling line only when it stands in the boss zone itself', () => {
  const v = { zone: 'The Ruins of Sebilis', loc: [-1327, 93.08, -176.12] as [number, number, number], source: 'x' }
  assert.equal(voidlingShort(v, 'The Ruins of Sebilis'), 'Voidling /loc -1327, 93')
  assert.equal(voidlingShort({ ...v, zone: 'The Dreadlands' }, "Karnor's Castle"), voidlingLine({ ...v, zone: 'The Dreadlands' }))
  assert.equal(voidlingShort({ zone: 'Paineel', source: 'x' }, 'Paineel'), 'Voidling: Paineel (no /loc yet)')
})

test('pin pins whatever was pinned (the Tile notepad, a summary chip)', () => {
  const store = createDetailStore(fakeTimers())
  store.togglePin('Dread')
  store.pin('Terror')
  assert.deepEqual(store.get(), { hover: 'Terror', pinned: 'Terror' })
  store.pin('Terror')
  assert.equal(store.get().pinned, 'Terror')
})

test('the kill facts name the tier once: the chip says D1, the words say Awakened', () => {
  assert.equal(tierWord(TIER_STYLES[1]), 'Awakened')
  assert.equal(tierWord(TIER_STYLES[4]), 'Refined')
  assert.equal(tierWord(OPEN_WORLD_STYLE), 'Open world · no lockout')
})

test('the reset sentence is spelled from the lockout constants', () => {
  const s = resetSentence({ start: 0, now: 0, next: (3 * 1440 + 18 * 60) * 60_000 })
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][LOCKOUT_RESET_WEEKDAY]
  const hour = LOCKOUT_RESET_HOUR % 12 === 0 ? 12 : LOCKOUT_RESET_HOUR % 12
  assert.equal(s, `full loot once a week, back ${day} ${String(hour)} ${LOCKOUT_RESET_HOUR < 12 ? 'AM' : 'PM'} PT (in 3d 18h); a raid runs again once a day, for less loot until then`)
})

test('classic voidlings: a boss shares the voidling a roster target in the SAME ZONE names; a zone never takes a neighbour\'s', () => {
  const roster = (JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/bosses.json', import.meta.url), 'utf8')) as BossData).targets
  const spots = voidlingSpots(null)
  const by = (n: string): (typeof roster)[number] => roster.find((t) => t.name === n) as (typeof roster)[number]
  const cazic = raidVoidlingFor(by('Cazic Thule'), spots, roster)
  assert.ok(cazic !== undefined, 'the Fear raid has a voidling (seed)')
  assert.deepEqual(raidVoidlingFor(by('Dread'), spots, roster), cazic)
  assert.equal(raidVoidlingFor(by('Dread'), spots), undefined, 'without the roster, no fallback')
  // the four pre-plane raids (once one "Open World" section) are four zones: each its own voidling or none
  const ow = ['Lord Nagafen', 'Lady Vox', 'Master Yael', 'Phinigel Autropos'].map((n) => raidVoidlingFor(by(n), spots, roster)?.zone)
  assert.equal(new Set(ow.filter(Boolean)).size, ow.filter(Boolean).length)
  // Nagafen's minis share his voidling, as Dread shares Cazic's
  for (const mini of ['King Tranix', 'Warlord Skarlon', 'Magus Rokyl']) assert.deepEqual(raidVoidlingFor(by(mini), spots, roster), raidVoidlingFor(by('Lord Nagafen'), spots, roster), mini)
})

test('a Comfortable drop chip keeps the full name up to the cap, then ends in an ellipsis', () => {
  assert.equal(chipName('Red Dragon Scales'), 'Red Dragon Scales')
  const long = 'Shield of the Ancient Wyrm Lord'
  assert.equal(chipName(long).length <= CHIP_NAME_MAX, true)
  assert.ok(chipName(long).endsWith('…') && long.startsWith(chipName(long).slice(0, -1)))
})
