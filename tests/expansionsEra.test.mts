// EXPANSIONS AND THE CURRENT ERA (2026-11-28): the era follows the release dates, and the player
// can untick a release in Preferences > Expansions. Owner: "Lets flip it automatically on Dec 8,
// but put a section somewhere in prefernces where they can have checkbox to include expansions
// like base, nektroplos castle, kunark, etc with the dates they were released."
//
// Every test stands on an injected day (`setEraClock`) and puts the clock, the prefs and the log
// evidence back before it ends, so nothing leaks to the next test in a pooled process.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EXPANSIONS,
  EQL_LAUNCH,
  currentEraAt,
  expansionInPlayAt,
  listedExpansions,
  normalizeExpansionPrefs,
  toggleExpansion,
  unannouncedExpansions,
  autoTickReleased,
  currentEraLabelAt,
  expansionTicked,
  nextReleaseAfter,
  type ExpansionId
} from '../src/shared/expansions'
import { eraDisagreements } from '../src/shared/eraWarnings'
import { inEraQuests, questOutOfEra as sharedQuestOutOfEra } from '../src/shared/questEra'
import type { QuestEntry } from '../src/shared/types'
import { currentEra, currentEraLabel, setEraClock, setExpansionPrefs, TEST_DAY } from '../src/shared/eraScope'
import { KUNARK_LAUNCH } from '../src/shared/planner/statCaps'
import { eraVerdict, layeredVerdict, pageEra, questOutOfEra, zoneLeftOut } from '../src/shared/planner/era'
import { mobOutOfEra } from '../src/shared/mobEra'
import { metVersion, setMet } from '../src/shared/metInLog'
import { zoneInEra } from '../src/shared/zoneTravel'
import { zoneDisplayName, zoneEntryFor, zoneRetiredSpelling } from '../src/shared/zones'
import { rankZones } from '../src/shared/zoneAdvice'
import { zoneLevelBand } from '../src/shared/zoneLevels'
import { eraBannerFor } from '../src/shared/wikiPage'

/** The last second before Rulers of Kunark, and its launch instant (2026-12-08 14:00 UTC, 06:00 PST:
 *  the launch downtime's start, owner 2026-12-07). The same instant in every zone the tests run in. */
const DEC_7_LATE = new Date(Date.UTC(2026, 11, 8, 13, 59, 59))
const DEC_8 = new Date(Date.UTC(2026, 11, 8, 14, 0, 0))
const DEC_9 = new Date(2026, 11, 9, 12, 0, 0)

/** Run `fn` on `day` with these unticked releases, then put everything back. */
function on(day: Date, excluded: ExpansionId[], fn: () => void): void {
  setEraClock(() => new Date(day.getTime()))
  setExpansionPrefs({ excluded })
  try {
    fn()
  } finally {
    setMet('zones', [])
    setExpansionPrefs({ excluded: [] })
    setEraClock(null)
  }
}

test('one registry: Kunark reuses KUNARK_LAUNCH, the base game is EQL launch, Velious is undated', () => {
  const kunark = EXPANSIONS.find((x) => x.id === 'kunark')
  assert.equal(kunark?.released?.getTime(), KUNARK_LAUNCH.getTime(), 'one date, not two')
  assert.equal(EXPANSIONS.find((x) => x.id === 'classic')?.released?.getTime(), EQL_LAUNCH.getTime())
  assert.deepEqual(
    listedExpansions().map((x) => x.id),
    ['classic', 'nektropos', 'kunark'],
    'Preferences lists every dated release; Velious has no date'
  )
})

test('the flip is at the launch instant: classic up to 13:59:59 UTC Dec 8, Kunark from 14:00 UTC', () => {
  const none = { ticked: [], decided: [] }
  assert.equal(currentEraAt(DEC_7_LATE, none), 'classic')
  assert.equal(currentEraAt(new Date(2026, 11, 8, 0, 0, 0), none), 'classic', 'local midnight is no longer the switch')
  assert.equal(currentEraAt(DEC_8, none), 'kunark')
  assert.equal(currentEraAt(DEC_9, none), 'kunark')
  assert.equal(currentEraAt(new Date(2030, 0, 1), none), 'kunark', 'Velious never comes in without a date')
})

test("the auto-tick timer's next release is the launch instant, not a midnight", () => {
  // main/ipc/expansions.ts wakes at `nextReleaseAfter` (or within the hour) to record Kunark's one tick.
  assert.equal(nextReleaseAfter(DEC_7_LATE), Date.UTC(2026, 11, 8, 14, 0, 0))
  assert.equal(nextReleaseAfter(DEC_8), Infinity, 'nothing dated after Kunark')
})

test('an unticked Kunark stays out after its date; the base game cannot be unticked', () => {
  const off = { ticked: [], decided: ['kunark' as ExpansionId] }
  assert.equal(currentEraAt(DEC_9, off), 'classic')
  assert.deepEqual(normalizeExpansionPrefs({ ticked: ['classic', 'bogus'], decided: ['classic', 'kunark', 'kunark', 'velious'] }), {
    ticked: [],
    decided: ['kunark']
  })
  assert.deepEqual(normalizeExpansionPrefs(null), { ticked: [], decided: [] })
  assert.deepEqual(normalizeExpansionPrefs('junk'), { ticked: [], decided: [] })
  assert.equal(expansionInPlayAt('classic', DEC_9, { ticked: [], decided: ['classic' as ExpansionId] }), true)
})

test('the unit tests stand on 2026-12-09 by default: Kunark is in, ticked by default, and nothing dated is ahead', () => {
  assert.equal(TEST_DAY.getTime(), new Date(2026, 11, 9).getTime())
  assert.equal(currentEra(), 'kunark')
  assert.equal(nextReleaseAfter(TEST_DAY), Infinity)
})

test('after the flip, Kunark zones, banners, mobs and quests are in era; before it they are out', () => {
  const kunarkMob = { name: 'a test sarnak', eraTag: 'Kunark', outOfEra: true as const }
  on(DEC_7_LATE, [], () => {
    assert.equal(currentEra(), 'classic')
    assert.equal(eraVerdict(['Chardok']), 'out-of-era')
    assert.equal(layeredVerdict([], 'Kunark'), 'out-of-era')
    assert.equal(mobOutOfEra(kunarkMob), true)
    assert.equal(questOutOfEra({ eraTag: 'Kunark' }), true)
  })
  on(DEC_9, [], () => {
    assert.equal(currentEra(), 'kunark')
    assert.equal(eraVerdict(['Chardok']), 'in-era')
    assert.equal(eraVerdict(["Sleeper's Tomb"]), 'out-of-era', 'Velious stays out')
    assert.equal(layeredVerdict([], 'Kunark'), 'in-era')
    assert.equal(mobOutOfEra(kunarkMob), false, 'the banner is re-read at runtime, not the baked flag')
    assert.equal(mobOutOfEra({ name: 'a revamp mob', eraTag: 'FearHateRevamp', outOfEra: true }), true, 'a token naming no expansion stays out')
    assert.equal(mobOutOfEra({ name: 'an old row', outOfEra: true }), true, 'no eraTag: the baked flag stands')
    assert.equal(mobOutOfEra({ name: 'a cave bat', eraTag: 'Velious' }), false, 'the banner never flags a row the build left in')
    assert.equal(questOutOfEra({ eraTag: 'Kunark' }), false)
  })
})

test('an unticked Kunark drops out of every verdict after Dec 8', () => {
  on(DEC_9, ['kunark'], () => {
    assert.equal(currentEra(), 'classic')
    assert.equal(eraVerdict(['Chardok']), 'out-of-era')
    assert.equal(mobOutOfEra({ name: 'a test sarnak', eraTag: 'Kunark', outOfEra: true }), true)
    assert.equal(questOutOfEra({ eraTag: 'Kunark' }), true)
    const chardok = zoneEntryFor('Chardok')
    assert.ok(chardok)
    assert.equal(zoneInEra(chardok), false, 'routing stays out of Kunark')
  })
})

test('ticking or unticking moves metVersion, so every era memo recomputes', () => {
  on(DEC_9, [], () => {
    const before = metVersion()
    setExpansionPrefs({ excluded: ['kunark'] })
    assert.notEqual(metVersion(), before)
    assert.equal(currentEra(), 'classic')
  })
})

test('the clock crossing the launch instant moves metVersion too (a running app flips then)', () => {
  let now = DEC_7_LATE
  setEraClock(() => now)
  try {
    const before = metVersion()
    assert.equal(currentEra(), 'classic')
    now = DEC_8
    assert.notEqual(metVersion(), before)
    assert.equal(currentEra(), 'kunark')
  } finally {
    setEraClock(null)
  }
})

test('Nektropos Castle is side content: unticked, its zones are out; the log and other zones still win', () => {
  on(DEC_9, [], () => {
    assert.equal(eraVerdict(['Nektropos Castle']), 'unknown', 'no era claim while it is ticked (as before)')
    assert.equal(zoneLeftOut('Lake Nerius'), false)
  })
  on(DEC_9, ['nektropos'], () => {
    assert.equal(currentEra(), 'kunark', 'unticking side content does not move the ladder')
    assert.equal(eraVerdict(['Nektropos Castle']), 'out-of-era')
    assert.equal(eraVerdict(['Castle Nektropos']), 'out-of-era', 'aliases too')
    assert.equal(eraVerdict(['Nektropos Undercrofts', 'Lower Guk']), 'in-era', 'any reachable source keeps it')
    setMet('zones', ['Nektropos Castle'])
    assert.equal(zoneLeftOut('Nektropos Castle'), false, 'a zone the log entered stays in (owner ruling 2026-10-17)')
  })
  on(new Date(2026, 8, 1), [], () => {
    assert.equal(zoneLeftOut('Lake Nerius'), true, 'before its release date it was not in the game')
  })
})

test("Firiona Vie is Tomar's Terrorfields from Kunark launch: the zone is routed, the old name's mobs are no hunt (owner, 2026-12-08)", () => {
  // ZoneNames.txt id 84 is Tomar's Terrorfields; eqgame.exe registers id 84 as firiona.
  const tt = zoneEntryFor("Tomar's Terrorfields")
  assert.ok(tt)
  assert.equal(tt.short, 'firiona')
  assert.equal(zoneEntryFor('Firiona Vie'), tt, 'old logs and pages still find the map')
  assert.equal(zoneDisplayName(tt, 'Firiona Vie'), 'Firiona Vie', 'a Firiona Vie quest step keeps its name')
  assert.equal(zoneDisplayName(tt, "Tomar's Terrorfields"), "Tomar's Terrorfields")
  const levels: number[] = []
  for (let l = 20; l <= 35; l++) for (let i = 0; i < 10; i++) levels.push(l)
  const band = zoneLevelBand(levels)
  assert.ok(band)
  const bands = new Map([['Firiona Vie', band], ["Tomar's Terrorfields", band]])
  on(DEC_9, [], () => {
    assert.equal(zoneInEra(tt), true)
    assert.deepEqual(rankZones(bands, 30).map((r) => r.zone), ["Tomar's Terrorfields"])
  })
  on(new Date(KUNARK_LAUNCH.getTime() - 60_000), [], () => {
    assert.equal(zoneRetiredSpelling('Firiona Vie', new Date(KUNARK_LAUNCH.getTime() - 60_000)), false, 'before launch the old name is the zone')
  })
})

test('a page the app writes is bannered with its own era, not the player current era', () => {
  on(DEC_9, [], () => {
    assert.equal(pageEra(['Lower Guk']), 'classic')
    assert.equal(eraBannerFor(['Lower Guk']), '{{Classic Era}}', 'a classic page after the flip stays Classic')
    // Owner, 2026-12-08: "Kunark Era if it's in the new zones, Classic otherwise".
    assert.equal(eraBannerFor(['Chardok', 'Lower Guk']), '{{Kunark Era}}', 'any Kunark zone makes it Kunark')
    assert.equal(eraBannerFor(['Lower Guk', 'Old Sebilis']), '{{Kunark Era}}', 'a Kunark zone anywhere in the list')
    assert.equal(eraBannerFor(['Chardok']), '{{Kunark Era}}')
    assert.equal(eraBannerFor(['Lake Nerius']), '{{Classic Era}}', 'Nektropos content is bannered Classic')
    assert.equal(eraBannerFor([]), '{{Classic Era}}', 'no zone: Classic, never the current era')
    assert.equal(pageEra(['Nowhere Known']), 'classic', 'an unknown zone: Classic')
    assert.equal(eraBannerFor(['Kael Drakkel']), '{{Classic Era}}', 'not a Kunark zone: Classic, the editor corrects it')
    setMet('zones', ['Chardok'])
    assert.equal(eraBannerFor(['Chardok']), '{{Kunark Era}}', 'the log does not move a page era')
  })
})

// ---- Unannounced releases and the red "!" (owner, 2026-11-28, Q7) -------------------------------

test('an unannounced release can be ticked for research; the ladder rule still holds', () => {
  assert.deepEqual(
    unannouncedExpansions().map((x) => x.id),
    ['velious']
  )
  const none = { ticked: [], decided: [] }
  const on = toggleExpansion(none, 'velious', true)
  assert.deepEqual(on, { ticked: ['velious'], decided: [] }, 'an undated box never joins `decided`')
  assert.deepEqual(toggleExpansion(on, 'velious', false), none)
  assert.deepEqual(toggleExpansion(none, 'kunark', false), { ticked: [], decided: ['kunark'] })
  assert.deepEqual(toggleExpansion(none, 'classic', false), none, 'the base game does not move')
  assert.equal(currentEraAt(DEC_7_LATE, on), 'classic', 'Velious waits for Kunark')
  assert.equal(currentEraAt(DEC_9, on), 'velious')
  assert.equal(currentEraAt(DEC_9, { ticked: ['velious'], decided: ['kunark'] }), 'classic')
})

test('eraDisagreements: an unannounced release ticked says research only, and what it waits for', () => {
  on(DEC_7_LATE, [], () => {
    assert.deepEqual(eraDisagreements(), [], 'agrees: nothing to say')
    setExpansionPrefs({ excluded: [], included: ['velious'] })
    const [d] = eraDisagreements()
    assert.equal(d?.kind, 'unannounced')
    assert.match(d?.text ?? '', /Scars of Velious has no release date yet/)
    assert.match(d?.text ?? '', /does not count until Rulers of Kunark is in/)
  })
  on(DEC_9, [], () => {
    setExpansionPrefs({ excluded: [], included: ['velious'] })
    assert.doesNotMatch(eraDisagreements()[0]?.text ?? '', /does not count/)
  })
})

test('eraDisagreements: an unticked release the log has been in is flagged; one it has not is not', () => {
  on(DEC_9, ['kunark'], () => {
    assert.deepEqual(eraDisagreements(), [], 'unticked and never visited: agrees')
    setMet('zones', ['Chardok'])
    const list = eraDisagreements()
    assert.equal(list.length, 1)
    assert.equal(list[0]?.kind, 'log')
    assert.match(list[0]?.text ?? '', /Rulers of Kunark is unticked, but your log has been in Chardok/)
    assert.deepEqual(eraDisagreements(undefined, undefined, 'nektropos'), [], 'only one release asked')
  })
  on(DEC_9, ['nektropos'], () => {
    setMet('zones', ['Lake Nerius', 'Nektropos Castle'])
    assert.match(eraDisagreements()[0]?.text ?? '', /Nektropos Castle is unticked, but your log has been in Lake Nerius and 1 more/)
  })
  on(DEC_7_LATE, ['kunark'], () => {
    setMet('zones', ['Chardok'])
    assert.deepEqual(eraDisagreements(), [], 'not released yet: the untick agrees with the date')
  })
})

test('main rebuilds a zone loot pack when the eras in play move (the overlay asks again)', async () => {
  const { zoneLootPack } = await import('../src/main/zoneLootPack')
  on(DEC_9, [], () => {
    const open = zoneLootPack('Chardok')
    assert.equal(zoneLootPack('Chardok'), open, 'kept while nothing moved')
    setExpansionPrefs({ excluded: ['kunark'] })
    assert.notEqual(zoneLootPack('Chardok'), open, 'a box moved: built again')
  })
})

test('unticking Nektropos Castle hides the quests that start in its zones (they are bannered Classic)', () => {
  const betrayer = { eraTag: 'Classic', startZone: 'Nektropos Castle' }
  const fishy = { eraTag: 'Classic', startZone: 'Lake Nerius' }
  const guk = { eraTag: 'Classic', startZone: 'Lower Guk' }
  on(DEC_9, [], () => {
    assert.equal(questOutOfEra(betrayer), false)
    assert.equal(sharedQuestOutOfEra(betrayer), false)
  })
  on(DEC_9, ['nektropos'], () => {
    assert.equal(questOutOfEra(betrayer), true)
    assert.equal(sharedQuestOutOfEra(fishy), true, 'questEra.ts says the same')
    assert.equal(questOutOfEra(guk), false)
    assert.deepEqual(
      inEraQuests([betrayer, guk].map((q, i) => ({ name: `q${String(i)}`, ...q }) as QuestEntry)).map((q) => q.name),
      ['q1']
    )
    setMet('zones', ['Lake Nerius'])
    assert.equal(questOutOfEra(fishy), false, 'a start zone the log entered stays in')
  })
})

// ---- the one automatic tick (owner, 2026-11-28: "the kunark needs to be UNTICKED until the day, and
// then it will auto tick for them, they can then turn it off, and it will never auto tick again") ----

const kunarkX = EXPANSIONS.find((x) => x.id === 'kunark')
assert.ok(kunarkX)
const NONE = { ticked: [], decided: [] }

test('no touch: Kunark is unticked before its date, and ticked from the day (the one automatic tick)', () => {
  assert.equal(expansionTicked(kunarkX, DEC_7_LATE, NONE), false, 'a real unticked state before the date')
  assert.equal(autoTickReleased(NONE, DEC_7_LATE).decided.includes('kunark'), false, 'nothing to record yet')
  assert.equal(expansionTicked(kunarkX, DEC_8, NONE), true, 'it follows the date while undecided')
  const after = autoTickReleased(NONE, DEC_8)
  assert.deepEqual(after.ticked.includes('kunark'), true)
  assert.deepEqual(after.decided.includes('kunark'), true, 'main writes the tick down')
  assert.equal(autoTickReleased(after, DEC_9), after, 'nothing more to record: the same object')
})

test('untick after the automatic tick, then a later boot: it stays off', () => {
  const ticked = autoTickReleased(NONE, DEC_8)
  const off = toggleExpansion(ticked, 'kunark', false)
  const reboot = autoTickReleased(normalizeExpansionPrefs(JSON.parse(JSON.stringify(off))), new Date(2027, 0, 1))
  assert.equal(expansionTicked(kunarkX, new Date(2027, 0, 1), reboot), false)
  assert.equal(currentEraAt(new Date(2027, 0, 1), reboot), 'classic')
})

test('an early tick counts at once (research), warns, and survives the day', () => {
  const early = toggleExpansion(NONE, 'kunark', true)
  assert.equal(expansionTicked(kunarkX, DEC_7_LATE, early), true)
  assert.equal(currentEraAt(DEC_7_LATE, early), 'kunark', 'in play from the moment it is ticked')
  assert.match(eraDisagreements(DEC_7_LATE, early, 'kunark')[0]?.text ?? '', /Rulers of Kunark has not opened yet; ticked for research/)
  assert.deepEqual(eraDisagreements(DEC_9, early, 'kunark'), [], 'no warning once it has opened')
  assert.equal(expansionTicked(kunarkX, DEC_9, autoTickReleased(early, DEC_9)), true)
})

test('an early untick (or a tick then an untick) uses up the one-shot: no tick on the day', () => {
  const off = toggleExpansion(NONE, 'kunark', false)
  assert.equal(expansionTicked(kunarkX, DEC_9, autoTickReleased(off, DEC_9)), false)
  const tickThenUntick = toggleExpansion(toggleExpansion(NONE, 'kunark', true), 'kunark', false)
  assert.equal(expansionTicked(kunarkX, DEC_9, autoTickReleased(tickThenUntick, DEC_9)), false)
})

test('the first stored shape migrates without losing a choice', () => {
  assert.deepEqual(normalizeExpansionPrefs({ excluded: ['kunark'] }), { ticked: [], decided: ['kunark'] }, 'excluded = decided, unticked')
  assert.deepEqual(normalizeExpansionPrefs({ excluded: [], included: ['velious'] }), { ticked: ['velious'], decided: [] }, 'included = ticked')
  assert.deepEqual(normalizeExpansionPrefs({ excluded: ['classic', 'velious', 'bogus'], included: ['kunark'] }), {
    ticked: ['kunark'],
    decided: []
  })
  // Nektropos, released and left alone in the old shape: undecided, so it reads ticked and main writes
  // the tick down at the next boot.
  const old = normalizeExpansionPrefs({ excluded: [] })
  const nek = EXPANSIONS.find((x) => x.id === 'nektropos')
  assert.ok(nek)
  assert.equal(expansionTicked(nek, TEST_DAY, old), true)
  assert.deepEqual(autoTickReleased(old, TEST_DAY), { ticked: ['nektropos', 'kunark'], decided: ['nektropos', 'kunark'] }, 'Kunark is released too: ticked by default')
})

test('one current era label names the side content in play', () => {
  assert.equal(currentEraLabelAt(TEST_DAY, NONE), 'Classic, Nektropos Castle and Rulers of Kunark', 'every release that counts, oldest first')
  assert.equal(currentEraLabelAt(TEST_DAY, { ticked: [], decided: ['nektropos'] }), 'Classic and Rulers of Kunark')
  assert.equal(currentEraLabelAt(TEST_DAY, { ticked: ['velious', 'nektropos'], decided: ['kunark', 'nektropos'] }), 'Classic and Nektropos Castle', 'a later step does not count without the one before it')
  assert.equal(currentEraLabelAt(TEST_DAY, { ticked: [], decided: ['nektropos', 'kunark'] }), 'Classic')
  assert.equal(currentEraLabelAt(DEC_9, NONE), 'Classic, Nektropos Castle and Rulers of Kunark')
  assert.equal(currentEraLabelAt(new Date(2026, 9, 1), NONE), 'Classic', 'before Nektropos opened')
  on(DEC_9, [], () => {
    assert.equal(currentEraLabel(), 'Classic, Nektropos Castle and Rulers of Kunark', 'the window scope says the same')
  })
})
