// THE CLOSEST PORT ROW AS A ROUTE (owner, 2026-12-08, of `[WIZ 19 28 37] [DRU 17 25 32] lands in Toxxulia
// Forest, then on foot and by translocator via Erudin to Erud's Crossing`: "can we make this better").
// The chips' numbers are the port spells' caster levels; the row now names the class, marks them as
// levels, and reads the walk one seam at a time. Ranking puts what the character takes alone first.

import test from 'node:test'
import assert from 'node:assert/strict'
import { blockedWhy, canTakeNow, casterText, classCodes, foldRoutes, itemPortReasons, needLabel, rankLandings, routeLine, tripText, tripWhy, walkChain } from '../src/shared/travelRoute'
import { ritualHas } from '../src/shared/worldMap/routePorts'
import type { Landing, ZonePort } from '../src/shared/zoneTravel'

const port = (where: [string, string], via: ZonePort['via'], spell: string, extra: { level?: number; item?: string } = {}): ZonePort => ({
  zone: where[0],
  zoneName: where[1],
  via,
  spell,
  group: false,
  ...extra
})

const TOX: [string, string] = ['tox', 'Toxxulia Forest']
const BB: [string, string] = ['butcher', 'Butcherblock Mountains']

const tox: Landing = {
  zone: 'tox',
  zoneName: 'Toxxulia Forest',
  path: [
    { zone: 'erudnext', name: 'Erudin', kind: 'walk' },
    { zone: 'erudsxing', name: "Erud's Crossing", kind: 'translocator' }
  ],
  wizard: [19, 28, 37].map((l) => port(TOX, 'wizard', `Tox ${String(l)}`, { level: l })),
  druid: [17, 25, 32].map((l) => port(TOX, 'druid', `Tox ring ${String(l)}`, { level: l })),
  items: []
}

const bb: Landing = {
  zone: 'butcher',
  zoneName: 'Butcherblock Mountains',
  path: [
    { zone: 'timorous', name: 'Timorous Deep', kind: 'translocator' },
    { zone: 'erudnext', name: 'Erudin', kind: 'translocator' },
    { zone: 'erudsxing', name: "Erud's Crossing", kind: 'translocator' }
  ],
  wizard: [],
  druid: [16, 25].map((l) => port(BB, 'druid', `BB ${String(l)}`, { level: l })),
  items: []
}

const fob: Landing = {
  zone: 'fieldofbone',
  zoneName: 'The Field of Bone',
  path: [{ zone: 'erudsxing', name: "Erud's Crossing", kind: 'translocator' }],
  wizard: [],
  druid: [],
  items: [port(['fieldofbone', 'The Field of Bone'], 'item', 'Field of Bone Port', { item: '10 Dose Potion of the Bone Field' })]
}

test('the row reads as the trip: port with class levels, then one arrow per seam', () => {
  assert.equal(casterText('Wizard', tox.wizard), 'Wizard L19/28/37')
  assert.equal(casterText('Druid', []), null)
  assert.equal(walkChain(tox.path), "walk to Erudin → translocator to Erud's Crossing")
  assert.equal(
    routeLine(tox),
    "Port to Toxxulia Forest (Wizard L19/28/37, Druid L17/25/32) → walk to Erudin → translocator to Erud's Crossing"
  )
  assert.equal(
    routeLine(fob),
    "Port to The Field of Bone (item: 10 Dose Potion of the Bone Field) → translocator to Erud's Crossing"
  )
  assert.equal(routeLine({ ...bb, path: [] }), 'Port to Butcherblock Mountains (Druid L16/25)')
})

test('nothing known of the character: the search order stands, no marks', () => {
  const ranked = rankLandings([tox, bb, fob], { classes: [] })
  assert.deepEqual(ranked.map((r) => r.landing.zone), ['tox', 'butcher', 'fieldofbone'])
  assert.equal(needLabel(ranked[0]), null)
})

test('a WAR/MNK/SHM with no ports: an item he holds first, then the casts marked as needing a caster', () => {
  const owned = (item: string): boolean => item === '10 Dose Potion of the Bone Field'
  const ranked = rankLandings([tox, bb, fob], { classes: ['WAR', 'MNK', 'SHM'], owned })
  assert.deepEqual(ranked.map((r) => r.landing.zone), ['fieldofbone', 'tox', 'butcher'])
  assert.equal(needLabel(ranked[0]), 'you hold it')
  assert.equal(needLabel(ranked[1]), 'needs a Wizard or Druid')
  assert.equal(needLabel(ranked[2]), 'needs a Druid')
})

test('an item he does not hold goes after the casts; his own class casts first', () => {
  const ranked = rankLandings([fob, tox, bb], { classes: ['WAR', 'MNK', 'SHM'], owned: () => false })
  assert.deepEqual(ranked.map((r) => r.landing.zone), ['tox', 'butcher', 'fieldofbone'])
  assert.equal(needLabel(ranked[2]), 'needs the item')
  const druid = rankLandings([tox, bb], { classes: ['DRU', 'WAR', 'CLR'] })
  assert.deepEqual(druid.map((r) => [r.landing.zone, needLabel(r)]), [
    ['tox', 'you cast it'],
    ['butcher', 'you cast it']
  ])
})

// HOLDING AN ITEM IS NOT USING IT (owner, 2026-12-14, Steamfont's row "you hold it" on Tolan's Darkwood Breastplate
// for his WAR/MNK/SHM at 55: "so this needs to indicate that you have to be ranger, cant use this chest clicky
// unless you are a ranger"; the game's window: "Click Effect: Ring of Faydark (Must Equip)", Class: RNG,
// Required Level: 45). The item's own class list and Req Level, through the app's one usability rule, for every
// click, worn or from the bags (owner, 2026-12-15: "no you have to be that class to use it, they 'could' change
// loadout and then click it I suppose"), worded in the item's codes ("just say requires WIZ or requires RNG").

const lfay: Landing = {
  zone: 'lfaydark',
  zoneName: 'The Lesser Faydark',
  path: [{ zone: 'steamfont', name: 'Steamfont Mountains', kind: 'walk' }],
  wizard: [],
  druid: [],
  items: [{ ...port(['lfaydark', 'The Lesser Faydark'], 'item', 'Ring of Faydark', { item: "Tolan's Darkwood Breastplate" }), classes: ['RNG'], reqLevel: 45 }]
}
const steamfont: Landing = {
  zone: 'steamfont',
  zoneName: 'Steamfont Mountains',
  path: [],
  wizard: [],
  druid: [21, 31, 39].map((l) => port(['steamfont', 'Steamfont Mountains'], 'druid', `Steamfont ${String(l)}`, { level: l })),
  items: []
}
const tolan = (item: string): boolean => item === "Tolan's Darkwood Breastplate"

test('a held RNG-only clicky on a WAR/MNK/SHM: "requires RNG", ranked with the routes that need a caster', () => {
  const ranked = rankLandings([lfay, steamfont], { classes: ['WAR', 'MNK', 'SHM'], owned: tolan, level: 55 })
  assert.deepEqual(ranked.map((r) => [r.landing.zone, r.need, needLabel(r)]), [
    ['lfaydark', 'blocked', 'requires RNG'],
    ['steamfont', 'caster', 'needs a Druid']
  ])
  assert.deepEqual(ranked[0].heldItems, [], 'not marked as held-and-usable: the item chip stays plain')
  assert.equal(blockedWhy(ranked[0].blocked[0]), "Tolan's Darkwood Breastplate: Only RNG can use it - you are WAR, MNK, SHM. A loadout with RNG would let you click it.")
  // a route he can take alone still comes first
  const own = rankLandings([lfay, fob], { classes: ['WAR', 'MNK', 'SHM'], owned: (i) => tolan(i) || i === '10 Dose Potion of the Bone Field', level: 55 })
  assert.deepEqual(own.map((r) => r.need), ['held', 'blocked'])
})

test('with RNG among the classes and the level reached: "you hold it"', () => {
  const ranked = rankLandings([steamfont, lfay], { classes: ['RNG', 'WAR', 'SHM'], owned: tolan, level: 45 })
  assert.deepEqual(ranked.map((r) => [r.landing.zone, needLabel(r)]), [
    ['lfaydark', 'you hold it'],
    ['steamfont', 'needs a Druid']
  ])
  assert.equal(ranked[0].heldItems.length, 1)
})

test('below the click`s Req Level: "requires level 45"; wrong class and too low: both', () => {
  const low = rankLandings([lfay], { classes: ['RNG'], owned: tolan, level: 44 })[0]
  assert.equal(needLabel(low), 'requires level 45')
  assert.equal(blockedWhy(low.blocked[0]), "Tolan's Darkwood Breastplate: Its effect needs level 45 - you are level 44.", 'no loadout advice when the class fits')
  assert.equal(needLabel(rankLandings([lfay], { classes: ['WAR'], owned: tolan, level: 30 })[0]), 'requires RNG, level 45')
  // nothing known of the level or the classes checks nothing (unknown is never "can't")
  assert.equal(needLabel(rankLandings([lfay], { classes: ['RNG'], owned: tolan })[0]), 'you hold it')
  assert.equal(needLabel(rankLandings([lfay], { classes: [], owned: tolan, level: 55 })[0]), 'you hold it')
})

test('an Any Slot click from the bags is class-limited too (owner 2026-12-15): Thulian Wand is WIZ only', () => {
  const wand: ZonePort = { ...port(['cazicthule', 'Cazic-Thule'], 'item', 'Cazic Portal', { item: 'Thulian Wand' }), classes: ['WIZ'], reqLevel: 45 }
  assert.deepEqual(itemPortReasons(wand, { classes: ['WAR'], level: 55 }).map((r) => r.kind), ['class'])
  assert.deepEqual(itemPortReasons(wand, { classes: ['WIZ', 'WAR'], level: 55 }), [])
  assert.deepEqual(itemPortReasons(wand, { classes: ['WIZ'], level: 40 }).map((r) => r.kind), ['level'])
  assert.equal(needLabel(rankLandings([{ ...fob, items: [wand] }], { classes: ['WAR', 'MNK', 'SHM'], owned: () => true, level: 55 })[0]), 'requires WIZ')
})

test('the class words are the item`s codes, a long list cut after three', () => {
  assert.equal(classCodes(['RNG']), 'RNG')
  assert.equal(classCodes(['RNG', 'DRU']), 'RNG/DRU')
  assert.equal(classCodes(['WAR', 'CLR', 'PAL', 'RNG']), 'WAR/CLR/PAL/RNG')
  assert.equal(classCodes(['WAR', 'CLR', 'PAL', 'RNG', 'DRU', 'ROG']), 'WAR/CLR/PAL +3')
})

// THE RITUALS TAB (owner, 2026-12-16: "remember that I can cast a spell from Rituals, so just because I'm WAR/MNK/SHM
// doesn't mean I can't use DRU or WIZ ports"). His WAR-loadout spellbook dump holds Circle of Skyfire Mountains and
// Skyfire Mountains Portal, yet Chardok's rows said "needs a Wizard or Druid": the row judged the loadout on now.

const skyfire: Landing = {
  zone: 'skyfire',
  zoneName: 'Skyfire Mountains',
  path: [{ zone: 'burningwood', name: 'The Burning Wood', kind: 'walk' }, { zone: 'chardok', name: 'Chardok', kind: 'walk' }],
  wizard: [port(['skyfire', 'Skyfire Mountains'], 'wizard', "Tishan's Relocation", { level: 39 })],
  druid: [port(['skyfire', 'Skyfire Mountains'], 'druid', 'Wind of the North', { level: 39 })],
  items: []
}

test('a WAR/MNK/SHM whose book holds the port casts it from Rituals, under its new name too', () => {
  const book = { names: ['Circle of Skyfire Mountains', 'Gate'], at: '2026-12-15T20:11:00Z' }
  const casts = ritualHas({ book, classes: ['WAR', 'MNK', 'SHM', 'SHD'], level: 55 }).has
  const ranked = rankLandings([tox, skyfire], { classes: ['WAR', 'MNK', 'SHM'], casts })
  assert.deepEqual(ranked.map((r) => [r.landing.zone, needLabel(r)]), [
    ['skyfire', 'you cast it'],
    ['tox', 'needs a Wizard or Druid']
  ])
  // no book: the classes the log has seen him play, at his level, not the loadout on now
  const played = ritualHas({ book: null, classes: ['WAR', 'DRU'], level: 20 }).has
  assert.equal(needLabel(rankLandings([tox], { classes: ['WAR', 'MNK', 'SHM'], casts: played })[0]), 'you cast it', 'Tox ring 17 at 20')
  assert.equal(needLabel(rankLandings([skyfire], { classes: ['WAR', 'MNK', 'SHM'], casts: played })[0]), 'needs a Wizard or Druid', 'level 39 at 20')
})

test('"Can use": a route needing a Wizard is hidden for a WAR/MNK/SHM, a held item route stays, the hide is counted', () => {
  const owned = (item: string): boolean => item === '10 Dose Potion of the Bone Field'
  const ranked = rankLandings([tox, bb, fob], { classes: ['WAR', 'MNK', 'SHM'], owned, casts: () => false })
  assert.deepEqual(ranked.filter(canTakeNow).map((r) => r.landing.zone), ['fieldofbone'])
  const on = foldRoutes(ranked, { canUse: true, room: 3, open: false })
  assert.deepEqual([on.routes.map((r) => r.landing.zone), on.hidden, on.more], [['fieldofbone'], 2, 0])
  // the folded head names only what the body would list (review 2026-12-16: it named routes "Can use" hid)
  assert.deepEqual(on.listed.map((r) => r.landing.zone), ['fieldofbone'])
  const off = foldRoutes(ranked, { canUse: false, room: 3, open: false })
  assert.deepEqual([off.routes.length, off.hidden, off.more], [3, 0, 0])
  // nothing known of him judges nothing
  assert.equal(foldRoutes(rankLandings([tox, bb], { classes: [] }), { canUse: true, room: 3, open: false }).hidden, 0)
})

test('the folded row holds whole lines: 3 routes and "+N more", every route open; a hide count takes a line', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map((z): Landing => ({ ...tox, zone: z, zoneName: z, path: [] }))
  const ranked = rankLandings(five, { classes: [] })
  const folded = foldRoutes(ranked, { canUse: false, room: 3, open: false })
  assert.deepEqual([folded.routes.length, folded.more], [3, 2])
  const opened = foldRoutes(ranked, { canUse: false, room: 3, open: true })
  assert.deepEqual([opened.routes.length, opened.more], [5, 2], 'still counted open, for "show fewer"')
  assert.equal(folded.listed.length, 5, 'the folded head counts every route, not the lines')
  // a portal from here on the first line leaves two
  assert.deepEqual(foldRoutes(ranked, { canUse: false, room: 2, open: false }).routes.length, 2)
  const mixed = rankLandings([...five, fob], { classes: ['WAR'], owned: () => true, casts: () => false })
  const on = foldRoutes(mixed, { canUse: true, room: 3, open: false })
  assert.deepEqual([on.routes.map((r) => r.landing.zone), on.hidden, on.more], [['fieldofbone'], 5, 0])
})

test('a port straight into the zone shows no run time: "lands here", its hover says so (review 2026-12-16: "~0:00 run")', () => {
  const speed = { ups: 39, measured: false }
  const here: Landing = { ...tox, path: [], estimate: { units: 0, legs: [], landingGuessed: false } }
  assert.equal(tripText(here, speed), 'lands here')
  assert.equal(tripWhy(here, speed), 'The port lands in this zone: no walk.')
  const walk: Landing = { ...tox, estimate: { units: 3900, legs: [{ zone: 'tox', units: 3900 }], landingGuessed: false } }
  assert.equal(tripText(walk, speed), '~1:40 run')
})
