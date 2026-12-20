// The World map route's ports (shared/worldMap/routePorts.ts; owner 2026-12-04, K1: "sure, and with EQL any
// port spell you can use on all your class combination loadouts from the Rituals tab"): which ports are the
// character's (the spellbook dump, else its classes at its level), owned clickables, Gate to the bind the log saw
// (M3), one hop per landing, and the words the panel and the stop list use.

import test from 'node:test'
import assert from 'node:assert/strict'
import type { ZonePort } from '../src/shared/zoneTravel'
import { PORT_COST, bindLine, classesPlayed, gateText, myPorts, portLegText, ritualSourceText, type MyPortsInput } from '../src/shared/worldMap/routePorts'

const cast = (zone: string, via: 'druid' | 'wizard', spell: string, level: number): ZonePort => ({ zone, zoneName: zone, via, spell, level, group: spell.startsWith('Circle') || spell.startsWith('Evacuate') })
const item = (zone: string, name: string, spell: string, consumable = false): ZonePort => ({ zone, zoneName: zone, via: 'item', spell, item: name, group: false, ...(consumable ? { consumable: true } : {}) })

const TABLE: ZonePort[] = [
  cast('lavastorm', 'druid', 'Ring of Lavastorm', 22),
  cast('lavastorm', 'druid', 'Circle of Lavastorm', 30),
  cast('misty', 'druid', 'Ring of Misty Thicket', 25),
  cast('nektulos', 'wizard', 'Nektulos Gate', 24),
  cast('northkarana', 'wizard', 'Evacuate: North Karana', 26),
  cast('dreadlands', 'druid', 'Ring of the Combines', 24),
  item('cazicthule', 'Thulian Wand', 'Cazic Portal'),
  item('innothule', 'Potion of the Swamp', 'Swamp Port', true),
  item('commons', 'Leatherfoot Raider Skullcap', 'Ring of Commons')
]

const base: MyPortsInput = { book: null, classes: [], level: null, owned: () => false, open: (z) => z !== 'dreadlands', bind: null }

test('the spellbook dump decides: its port spells, joined on the client`s spelling, one hop per landing', () => {
  const m = myPorts(TABLE, { ...base, book: { names: ['ring of lavastorm', "Circle of Lavastorm", 'Ring of Misty Thicket', 'Gate', 'Shrink', 'Ring of the Combines'], at: '2026-09-10T18:42:00.000Z' } })
  assert.deepEqual(m.source, { kind: 'book', at: '2026-09-10T18:42:00.000Z' })
  assert.deepEqual(m.rituals, ['Circle of Lavastorm', 'Ring of Lavastorm', 'Ring of Misty Thicket'], 'a landing the map does not draw is left out')
  assert.deepEqual(
    m.hops.map((h) => [h.to, h.port.spell, h.port.mark, h.cost]),
    [
      ['lavastorm', 'Ring of Lavastorm', 'D', PORT_COST],
      ['misty', 'Ring of Misty Thicket', 'D', PORT_COST]
    ],
    'the cheaper of two rituals to one landing'
  )
  assert.equal(m.hops[0].port.how, 'ritual')
})

test('no dump: the druid and wizard ports the classes the log has seen can cast at the level, said to be a guess', () => {
  const m = myPorts(TABLE, { ...base, classes: ['WAR', 'DRU', 'SHM', 'DRU'], level: 24 })
  assert.deepEqual(m.source, { kind: 'classes', classes: ['DRU'], level: 24 })
  assert.deepEqual(m.rituals, ['Ring of Lavastorm'], 'Ring of Misty Thicket is level 25; no wizard class')
  const both = myPorts(TABLE, { ...base, classes: ['DRU', 'WIZ'], level: 50 })
  assert.deepEqual(both.rituals, ['Circle of Lavastorm', 'Evacuate: North Karana', 'Nektulos Gate', 'Ring of Lavastorm', 'Ring of Misty Thicket'])
  assert.equal(both.hops.find((h) => h.to === 'northkarana')?.port.mark, 'W', 'an Evacuate lands in its named zone')
  assert.deepEqual(myPorts(TABLE, { ...base, classes: ['DRU'], level: null }).source, { kind: 'none' }, 'no level: no guess')
  assert.deepEqual(myPorts(TABLE, { ...base, classes: ['WAR'], level: 50 }).hops, [])
})

test('owned clickables join either way; potions and items not held do not', () => {
  const owned = (n: string): boolean => n === 'Thulian Wand' || n === 'Potion of the Swamp'
  const m = myPorts(TABLE, { ...base, owned })
  assert.deepEqual(m.items, ['Thulian Wand'])
  assert.deepEqual(
    m.hops.map((h) => [h.to, h.port.how, h.port.mark, h.port.item]),
    [['cazicthule', 'item', 'C', 'Thulian Wand']]
  )
  assert.deepEqual(m.source, { kind: 'none' })
})

test('a held clickable the loadout on now cannot click stays off the route (owner 2026-12-14, Tolan`s breastplate)', () => {
  const tolan: ZonePort = { ...item('lfaydark', "Tolan's Darkwood Breastplate", 'Ring of Faydark'), classes: ['RNG'], reqLevel: 45 }
  const owned = (n: string): boolean => n === "Tolan's Darkwood Breastplate"
  const hops = (inp: Partial<MyPortsInput>): string[] => myPorts([tolan], { ...base, owned, ...inp }).hops.map((h) => h.to)
  assert.deepEqual(hops({ wearing: ['WAR', 'MNK', 'SHM'], level: 55 }), [], 'Class: RNG: not a WAR/MNK/SHM port')
  assert.deepEqual(hops({ wearing: ['RNG', 'WAR', 'SHM'], level: 55 }), ['lfaydark'], 'a ranger in the loadout clicks it')
  assert.deepEqual(hops({ wearing: ['RNG'], level: 44 }), [], 'below its Req Level 45')
  assert.deepEqual(hops({ level: 55 }), ['lfaydark'], 'the loadout unknown checks nothing')
  // an Any Slot click from the bags is class-limited too (owner 2026-12-15: "no you have to be that class to use it")
  const wand: ZonePort = { ...item('cazicthule', 'Thulian Wand', 'Cazic Portal'), classes: ['WIZ'], reqLevel: 45 }
  assert.deepEqual(myPorts([wand], { ...base, owned: () => true, wearing: ['WAR'], level: 55 }).items, [])
  assert.deepEqual(myPorts([wand], { ...base, owned: () => true, wearing: ['WIZ', 'WAR'], level: 55 }).items, ['Thulian Wand'])
})

test('the words: a port leg in the stop list, and what the ports rest on', () => {
  const name = (z: string): string => (z === 'lavastorm' ? 'The Lavastorm Mountains' : z)
  const ring = myPorts(TABLE, { ...base, book: { names: ['Ring of Lavastorm'], at: 'x' } }).hops[0].port
  assert.equal(portLegText(ring, name), 'Port: Ring of Lavastorm (ritual) to The Lavastorm Mountains', 'the owner`s wording')
  const wand = myPorts(TABLE, { ...base, owned: (n) => n === 'Thulian Wand' }).hops[0].port
  assert.equal(portLegText(wand, (z) => z), 'Port: Cazic Portal (your Thulian Wand) to cazicthule')
  const when = (): string => '9/10/2026'
  assert.match(ritualSourceText(myPorts(TABLE, { ...base, book: { names: ['Ring of Lavastorm'], at: 'x' } }), when), /^Your ports: 1 ritual in your spellbook export of 9\/10\/2026\. Type \/outputfile spellbook/)
  assert.match(ritualSourceText(myPorts(TABLE, { ...base, classes: ['DRU'], level: 30 }), when), /a guess: the DRU ports a level 30 character can cast \(3\)/)
  assert.match(ritualSourceText(myPorts(TABLE, base), when), /^No ports known yet: type \/outputfile spellbook/)
})

test('the classes the log has seen: every slot resolved to one class, in any loadout', () => {
  const iv = (...slots: string[][]): { slots: { candidates: string[] }[] } => ({ slots: slots.map((candidates) => ({ candidates })) })
  assert.deepEqual(classesPlayed([iv(['WAR'], ['SHM'], ['MNK', 'BRD']), iv(['DRU'], ['WAR'])]), ['DRU', 'SHM', 'WAR'])
  assert.deepEqual(classesPlayed([]), [])
})

// The owner's book of 2026-12-04 lists `5 <TAB> Gate`; the log's last bind is Dagnor's Cauldron (Nov 28).
const BOOK = { names: ['Gate', 'Ring of Lavastorm', 'Ring of Misty Thicket'], at: '2026-12-05T07:46:00.000Z' }

test('Gate (M3): with Gate in the book and a bind the map has, a Gate leg lands at the bind', () => {
  const m = myPorts(TABLE, { ...base, book: BOOK, bind: { zone: 'cauldron' } })
  assert.deepEqual(m.gate, { kind: 'leg', to: 'cauldron' })
  const leg = m.hops.find((h) => h.to === 'cauldron')
  assert.deepEqual(leg, { to: 'cauldron', cost: PORT_COST, port: { spell: 'Gate', how: 'ritual', mark: 'G', to: 'cauldron', group: false, bind: true } })
  assert.deepEqual(m.rituals, ['Gate', 'Ring of Lavastorm', 'Ring of Misty Thicket'])
  assert.deepEqual(m.hops.map((h) => h.to), ['cauldron', 'lavastorm', 'misty'], 'one hop per landing, by zone')
  const there = myPorts(TABLE, { ...base, book: BOOK, bind: { zone: 'lavastorm' } })
  assert.deepEqual(there.hops.map((h) => [h.to, h.port.spell]), [['lavastorm', 'Gate'], ['misty', 'Ring of Misty Thicket']], 'Gate takes a landing a ring also reaches: the cheapest cast')
})

test('Gate (M3): no bind, a bind the route may not enter, no Gate in the book, or no book: no Gate leg', () => {
  const none = myPorts(TABLE, { ...base, book: BOOK })
  assert.deepEqual(none.gate, { kind: 'no-bind' })
  assert.equal(none.hops.some((h) => h.port.spell === 'Gate'), false)
  assert.deepEqual(none.rituals, ['Ring of Lavastorm', 'Ring of Misty Thicket'], 'Gate counts only with a leg')
  assert.deepEqual(myPorts(TABLE, { ...base, book: BOOK, bind: { zone: null } }).gate, { kind: 'off-map' }, 'bound before the log named a zone')
  assert.deepEqual(myPorts(TABLE, { ...base, book: BOOK, bind: { zone: 'dreadlands' } }).gate, { kind: 'off-map' })
  assert.equal(myPorts(TABLE, { ...base, book: { names: ['Ring of Lavastorm'], at: 'x' }, bind: { zone: 'cauldron' } }).gate, null)
  const guess = myPorts(TABLE, { ...base, classes: ['DRU', 'WIZ'], level: 50, bind: { zone: 'cauldron' } })
  assert.equal(guess.gate, null, 'the classes guess offers no Gate')
  assert.equal(guess.hops.some((h) => h.to === 'cauldron'), false)
})

test('Gate (M3): the words of the stop list, the route panel and the side panel', () => {
  const name = (z: string): string => (z === 'cauldron' ? "Dagnor's Cauldron" : z)
  const leg = myPorts(TABLE, { ...base, book: BOOK, bind: { zone: 'cauldron' } })
  const gate = leg.hops.find((h) => h.port.bind === true)?.port
  assert.ok(gate)
  assert.equal(portLegText(gate, name), "Port: Gate (ritual) to Dagnor's Cauldron (your bind)", 'the owner`s wording')
  assert.equal(gateText(leg.gate, name), "Gate takes you to your bind, Dagnor's Cauldron.")
  assert.equal(gateText(myPorts(TABLE, { ...base, book: BOOK }).gate, name), 'Gate is in your book, but the log has not seen you bind yet.')
  assert.equal(gateText(null, name), '')
  assert.equal(bindLine("Dagnor's Cauldron", 'Nov 28'), "Bind: Dagnor's Cauldron, set Nov 28", 'the owner`s wording')
  assert.equal(bindLine(null, 'Dec 4'), 'Bind: zone not in the log, set Dec 4')
})

test('a port the game renamed (2026-12-15) joins the book under its new name', () => {
  const table = [cast('skyfire', 'druid', 'Wind of the North', 39), cast('skyfire', 'wizard', "Tishan's Relocation", 36)]
  const m = myPorts(table, { ...base, book: { names: ['Circle of Skyfire Mountains'], at: 'x' } })
  assert.deepEqual(m.hops.map((h) => [h.to, h.port.spell]), [['skyfire', 'Wind of the North']])
})
