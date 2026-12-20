// Where to level after Rulers of Kunark (2026-12-08, level cap 55): the Kunark zones the wiki's mobs
// level are suggested at 45 to 55, and a rebuilt zone's old name lends no band to the new zone.
//
// Chat of 2026-12-08: players said the game's own zone guide lists no Kunark zones; the owner answered
// "that's why you gotta use my fork" (requirements leveling-zones.md). Firiona Vie's mobs are out of
// hunting advice from launch (owner, 2026-12-08): the zone was rebuilt as Tomar's Terrorfields on the
// same stem; the wiki files its first mob under the new name from 2026-12-10.

import test from 'node:test'
import assert from 'node:assert/strict'
import { wishedByZone, zoneBands, zoneBandsOf } from '../src/renderer/src/features/maps/zoneBands'
import { setEraClock } from '../src/shared/eraScope'
import { KUNARK_LAUNCH } from '../src/shared/planner/statCaps'
import { worldWishes } from '../src/shared/worldMap/layers'
import { rankZones } from '../src/shared/zoneAdvice'
import { zoneOnlyByRetiredSpelling } from '../src/shared/zones'
import { MOB_CATALOG } from '../src/renderer/src/features/mobs/mobSearch'
import type { MobEntry } from '../src/shared/types'

const AFTER = new Date(KUNARK_LAUNCH.getTime() + 24 * 3600_000)
const BEFORE = new Date(KUNARK_LAUNCH.getTime() - 24 * 3600_000)
const TOMAR = "Tomar's Terrorfields"

function on<T>(day: Date, run: () => T): T {
  setEraClock(() => new Date(day.getTime()))
  try {
    return run()
  } finally {
    setEraClock(null)
  }
}

const mob = (name: string, level: string, zones: string[], drops: string[] = []): MobEntry => ({ name, level, zones, drops }) as MobEntry

test('a mob reaches a zone only by its retired old name from the day the old content went', () => {
  assert.equal(zoneOnlyByRetiredSpelling(['Firiona Vie'], 'firiona', AFTER), true)
  assert.equal(zoneOnlyByRetiredSpelling(['Firiona Vie'], 'firiona', BEFORE), false, 'before launch the old name is the zone')
  assert.equal(zoneOnlyByRetiredSpelling(['Firiona Vie', TOMAR], 'firiona', AFTER), false, 'the new name keeps it')
  assert.equal(zoneOnlyByRetiredSpelling(['Befallen'], 'firiona', AFTER), false, 'a mob of another zone is no claim')
})

test("Tomar's Terrorfields takes no band from Firiona Vie's mobs after launch, and keeps it before", () => {
  const catalog = [mob('a sarnak', '30', ['Firiona Vie']), mob('a drake', '40', ['Firiona Vie']), mob('a new mob', '45', [TOMAR])]
  const after = on(AFTER, () => zoneBandsOf(catalog, true).get(TOMAR))
  assert.deepEqual(after?.n, 1, 'only the mob filed under the new name')
  const before = on(BEFORE, () => zoneBandsOf(catalog, true).get(TOMAR))
  assert.equal(before?.n, 3)
})

// Since the 2026-12-10 delta the wiki files its first mob under the new name (Foloal Stormforest, 50), so the
// zone has a band of its own: only the mobs filed under Tomar's Terrorfields, never Firiona Vie's ~90.
test("the committed bestiary: Tomar's Terrorfields takes no band from Firiona Vie's mobs after launch", () => {
  on(AFTER, () => {
    // The band counts at most the mobs the wiki files under the new name, a count that grows with the wiki
    // (8 on 2026-12-17, 12 on 2026-12-18 with its drolvargs), and never reaches Firiona Vie's own.
    const own = zoneBands(true).get(TOMAR)?.n ?? 0
    const filedNew = MOB_CATALOG.filter((m) => (m.zones ?? []).includes(TOMAR)).length
    const oldOnly = MOB_CATALOG.filter((m) => (m.zones ?? []).includes('Firiona Vie') && !(m.zones ?? []).includes(TOMAR)).length
    assert.ok(own <= filedNew, `only the mobs filed under the new name (${String(own)} of ${String(filedNew)})`)
    assert.ok(oldOnly > 80 && own < oldOnly / 2, `none of Firiona Vie's ${String(oldOnly)} (${String(own)})`)
    assert.equal(zoneBands(false).get(TOMAR)?.n ?? 0, own, 'the era switch does not bring the old content back')
    // The advice is the advice of a bestiary with Firiona Vie's mobs taken out: since 2026-12-18 the wiki's own
    // Tomar's drolvargs (26-36) may advise the zone at 26, but the old zone's mobs never do.
    const withoutOld = zoneBandsOf(MOB_CATALOG.filter((m) => !(m.zones ?? []).includes('Firiona Vie') || (m.zones ?? []).includes(TOMAR)), true)
    assert.deepEqual(zoneBands(true).get(TOMAR), withoutOld.get(TOMAR), "the band is the new name's mobs alone")
    for (const level of [26, 35]) {
      const advised = (bands: ReturnType<typeof zoneBands>): boolean => rankZones(bands, level, { min: 8 }).some((r) => r.zone === TOMAR)
      assert.equal(advised(zoneBands(true)), advised(withoutOld), `at ${String(level)} the old zone's mobs change no advice`)
    }
  })
  on(BEFORE, () => {
    // About 90 since 2026-12-09: its 31 merchants, 7 guildmasters and 2 bankers no longer count toward a band.
    assert.ok((zoneBands(false).get(TOMAR)?.n ?? 0) > 80, 'before launch the Firiona Vie mobs are the zone')
  })
})

test('a drop from a mob filed only under the old name is no reason to go, on the list or the World map', () => {
  const catalog = [mob('a sarnak', '30', ['Firiona Vie'], ['Sarnak Sword']), mob('a crusader', '50', ['Field of Bone'], ['Sarnak Sword'])]
  on(AFTER, () => {
    const counts = wishedByZone(new Set(['sarnak sword']), true, catalog)
    assert.equal(counts.get(TOMAR), undefined)
    assert.equal(counts.get('The Field of Bone'), 1)
    const world = worldWishes(new Map([['sarnak sword', 'Sarnak Sword']]), catalog, true)
    assert.equal(world.has('firiona'), false)
    assert.equal(world.get('fieldofbone')?.length, 1)
  })
})

test('after launch the Kunark dungeons the wiki levels are suggested at 45 to 55; before launch none are', () => {
  const kunark: Readonly<Record<number, readonly string[]>> = {
    // Skyfire Mountains is 40-48 since 2026-12-09 (owner: outliers out): its hunting mobs are 39-52 and
    // its four 60-61s (a guardian wurm, an ancient wyvern, Talendor, Jennus Lyklobar) left the band, so
    // it is on level at 45 and no longer at 50 to 55, where only those four had put it.
    45: ['Old Sebilis', 'Chardok', 'Howling Stones', 'Skyfire Mountains', "Karnor's Castle", 'The Burning Wood', "Trakanon's Teeth", 'City of Mist'],
    50: ['Old Sebilis', 'Chardok', 'Howling Stones', "Karnor's Castle", 'The Burning Wood', "Trakanon's Teeth"],
    52: ['Old Sebilis', 'Chardok', 'Howling Stones', "Karnor's Castle", 'City of Mist'],
    55: ['Old Sebilis', 'Chardok']
  }
  for (const [lvl, zones] of Object.entries(kunark)) {
    const level = Number(lvl)
    const after = on(AFTER, () => rankZones(zoneBands(true), level, { goal: 'exp', min: 8 }).filter((r) => r.fit === 'even').map((r) => r.zone))
    for (const z of zones) assert.ok(after.includes(z), `${z} is on level for ${lvl} after launch`)
    const before = on(BEFORE, () => rankZones(zoneBands(true), level, { goal: 'exp', min: 8 }).map((r) => r.zone))
    for (const z of zones) assert.ok(!before.includes(z), `${z} is not advised at ${lvl} before launch`)
  }
})
