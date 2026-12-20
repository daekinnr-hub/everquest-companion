// EVERY WAY A PORT LANDS YOU IN A ZONE (owner ask, kaltinril 2026-09-11: "show the closest druid,
// wizard, boat, or item port ... so if i'm on say befallen map, it should show the druid port to
// west commons").
//
// This is the half derived from the two committed corpora. The map's own half - walks, boats and
// the seams the client labels - is `zoneTravel.test.mts`, and the surface joins them.

import test from 'node:test'
import assert from 'node:assert/strict'
import { clickSpellName, portsInClient, portsInEra, portsTo, zonePorts } from '../src/main/zonePorts'
import type { SpellResistTable } from '../src/shared/resistTypes'

test('the corpora state a usable port table', () => {
  const all = zonePorts()
  const via = new Map<string, number>()
  for (const p of all) via.set(p.via, (via.get(p.via) ?? 0) + 1)
  // Measured 2026-09-11: 24 wizard, 18 druid, 16 item, over 17 destinations. Asserted as floors
  // rather than equalities so a corpus that GAINS a port is not a red - what matters is that the
  // three witnesses all still speak.
  assert.ok((via.get('wizard') ?? 0) >= 20, `wizard ports: ${String(via.get('wizard'))}`)
  assert.ok((via.get('druid') ?? 0) >= 15, `druid ports: ${String(via.get('druid'))}`)
  assert.ok((via.get('item') ?? 0) >= 10, `item ports: ${String(via.get('item'))}`)
  assert.ok(new Set(all.map((p) => p.zone)).size >= 15)
})

test('the owner`s example resolves end to end', () => {
  // Befallen has no port of its own; its map states `to_West_Commonlands`, and West Commons does.
  const commons = portsTo('commons')
  assert.ok(commons.length > 0, 'West Commonlands is a port destination')
  const druid = commons.find((p) => p.via === 'druid')
  assert.ok(druid, 'a druid port lands there - the ask, verbatim')
  assert.match(druid.spell, /Commons/)
  assert.equal(typeof druid.level, 'number', 'and it states the level it opens at')
  // Cheapest first, so the row a low character can actually use leads.
  const levels = commons.map((p) => p.level ?? 99)
  assert.deepEqual([...levels].sort((a, b) => a - b), levels, 'sorted by caster level')
})

test('an item port names the item, and claims no caster level', () => {
  const items = zonePorts().filter((p) => p.via === 'item')
  for (const p of items) {
    assert.ok(p.item !== undefined && p.item !== '', `${p.spell} should name the item you click`)
    assert.equal(p.level, undefined, 'clicking needs no caster level - stating one would be a lie')
  }
})

test('nothing a player cannot cast is offered', () => {
  // `BurningTouch2` teleports to burningwood and its class line reads "cast by NPCs only" - a mob's
  // ability, not travel. And every castable row states which class and at what level.
  for (const p of zonePorts()) {
    assert.ok(!/^BurningTouch/.test(p.spell), 'an NPC ability is not travel')
    if (p.via === 'item') continue
    assert.equal(typeof p.level, 'number', `${p.spell} states a caster level`)
    assert.ok(p.level > 0 && p.level <= 60, `${p.spell} level ${String(p.level)} is a real level`)
  }
})

test('the druid rings land where they say: Ring of Feerrott is a port to The Feerrott (2026-09-12)', () => {
  // The owner's report: the game offers Ring of Feerrott and the tab offered a walk from Cazic-Thule.
  // Its effect reads `Teleport group to 367,-1885,16 in Feerrott`, and `group` was unread.
  const feerrott = portsTo('feerrott')
  const ring = feerrott.find((p) => p.spell === 'Ring of Feerrott')
  assert.ok(ring, `a druid port lands in The Feerrott: ${feerrott.map((p) => p.spell).join(', ')}`)
  assert.equal(ring.via, 'druid')
  assert.equal(ring.level, 22)
  // …and the other phrasings the census found are read too.
  const all = zonePorts()
  assert.ok(all.some((p) => p.spell.startsWith('Translocate:')), 'a translocate is a port someone gives you')
  assert.ok(all.some((p) => p.spell.startsWith('Evacuate:')), 'an evac is a port')
  assert.ok(!all.some((p) => /safe location/i.test(p.spell)), 'an in-zone succor names no zone')
})

test('with the client table loaded, only the spells it carries are offered (2026-09-12)', () => {
  // The wizard ladder to Cazic-Thule: the wiki keeps the classic page beside the renamed Legends
  // page, and the owner's client has only the Legends names. Keys are canon keys, as the table's are.
  const all = zonePorts()
  const cazic = all.filter((p) => p.via !== 'item' && /cazic/i.test(p.spell))
  assert.ok(cazic.some((p) => p.spell === 'Cazic Gate') && cazic.some((p) => p.spell === 'Cazic Temple Gate'), 'both pages in the corpus')
  const client: SpellResistTable = {
    'cazic temple gate': { axis: null, resistAdj: 0, castMs: 7000, targetType: 6 },
    'cazic temple portal': { axis: null, resistAdj: 0, castMs: 7000, targetType: 41 },
    'translocate: cazic temple': { axis: null, resistAdj: 0, castMs: 7000, targetType: 5 }
  }
  const kept = portsInClient(cazic, client).map((p) => p.spell).sort()
  assert.deepEqual(kept, ['Cazic Temple Gate', 'Cazic Temple Portal', 'Translocate: Cazic Temple'])
  // No table, no verdict: nothing is dropped on a machine with no install.
  assert.equal(portsInClient(cazic, null).length, cazic.length)
  // An item port passes on the item: Thulian Wand's click is the wiki's "Cazic Portal", a name
  // this client does not carry, and the wand is real.
  const wand = all.find((p) => p.via === 'item' && p.item === 'Thulian Wand')
  assert.ok(wand, 'the wand is in the corpus')
  assert.ok(portsInClient([wand], client).length === 1, 'and it survives a table without its spell name')
})

test('the wizard plane ports land in the planes: Alter Plane: Hate and Sky (2026-09-23)', () => {
  // The corpus states `in Plane of Hate.` (trailing period) and `in Plane of Air` (the spell's
  // name for Sky); both fell on the floor and the Plane of Hate card said no port lands within
  // four zones while a level-46 wizard has one that lands on the spot.
  const byName = new Map(zonePorts().map((p) => [p.spell, p]))
  const hate = byName.get('Alter Plane: Hate')
  const sky = byName.get('Alter Plane: Sky')
  assert.equal(hate?.zone, 'hateplane')
  assert.equal(sky?.zone, 'airplane')
  assert.equal(hate?.via, 'wizard')
  assert.equal(hate?.level, 46)
  assert.equal(hate?.group, true, 'Alter Plane takes the group')
})

test('the wizard`s own port to the Dreadlands is offered: Combine Gate at 24 (2026-11-19)', () => {
  // The corpus states its coordinates in parentheses, `Teleport to (3047,9658,1052) in Dreadlands`,
  // the one row that does. It was dropped, so the wizard chip began at Combine Portal, level 34.
  const gate = new Map(zonePorts().map((p) => [p.spell, p])).get('Combine Gate')
  assert.equal(gate?.zone, 'dreadlands')
  assert.equal(gate?.via, 'wizard')
  assert.equal(gate?.level, 24)
  assert.equal(gate?.group, false, 'a self port')
  assert.equal(portsTo('dreadlands').find((p) => p.via === 'wizard')?.level, 24, 'the cheapest wizard cast leads')
})

test('a druid port stated as `Teleport target: dreadlands` is offered: Zephyr: Combines at 40 (2026-12-16)', () => {
  // The one port row that names its landing by lower-case stem, no coordinates; it was dropped. The other two
  // `Teleport target:` rows say `same`, which names no zone, and stay out.
  const byName = new Map(zonePorts().map((p) => [p.spell, p]))
  const zephyr = byName.get('Zephyr: Combines')
  assert.equal(zephyr?.zone, 'dreadlands')
  assert.equal(zephyr?.zoneName, 'The Dreadlands')
  assert.equal(zephyr?.via, 'druid')
  assert.equal(zephyr?.level, 40)
  assert.equal(zephyr?.at, undefined, 'no coordinates stated')
  assert.ok(portsTo('dreadlands').some((p) => p.spell === 'Zephyr: Combines'), 'in the Dreadlands port list')
  assert.equal(byName.get('Decession'), undefined)
  assert.equal(byName.get('Egress I'), undefined)
})

test('Courier`s Potion lands in The Overthere: the wiki has no page for its spell, the client has (owner, 2026-12-17)', () => {
  const p = zonePorts().filter((x) => x.item === 'Courier`s Potion')
  assert.deepEqual(p.map((x) => [x.zone, x.via, x.at]), [['overthere', 'item', { x: -3394, y: -2675 }]])
})

test('the port potions are item ports, used up: their spells are NPC-only, the potions are real (2026-12-04)', () => {
  // `Field of Bone Port`, `Frost Port`, `Swamp Port` and `Thurgadin Gate` carry the class line "cast by NPCs
  // only", which once dropped every potion that clicks them (the owner named "the cazic thule potion port").
  const items = zonePorts().filter((p) => p.via === 'item')
  const bone = items.find((p) => p.item === '10 Dose Potion of the Bone Field')
  assert.equal(bone?.zone, 'fieldofbone')
  assert.equal(bone?.spell, 'Field of Bone Port')
  assert.equal(bone?.consumable, true, 'EXPENDABLE in the item window: used up')
  assert.equal(items.find((p) => p.item === 'Potion of the Swamp')?.zone, 'innothule')
  assert.ok(!zonePorts().some((p) => p.via !== 'item' && p.spell === 'Field of Bone Port'), 'never offered as a cast')
  // A charged item that is not expendable is a clickable: Crazy Cleric Greaves has 3 charges.
  assert.equal(items.find((p) => p.item === 'Crazy Cleric Greaves')?.consumable, undefined)
  assert.equal(items.find((p) => p.item === 'Thulian Wand')?.consumable, undefined)
})

test('a click cast at a fixed level joins on the spell name: Lizard Blood Potion clicks Cazic Gate (2026-12-04)', () => {
  // The wiki writes `Cazic Gate  as Level 35`; the suffix is not part of the spell's name.
  assert.equal(clickSpellName('Cazic Gate  as Level 35'), 'Cazic Gate')
  assert.equal(clickSpellName('Ring of Faydark at Level 45'), 'Ring of Faydark')
  assert.equal(clickSpellName('Ring of Misty'), 'Ring of Misty')
  const lizard = zonePorts().find((p) => p.item === 'Lizard Blood Potion')
  assert.equal(lizard?.zone, 'cazicthule')
  assert.equal(lizard?.consumable, true)
})

test('an item port carries who may click it: the class list and the Req Level (2026-12-14)', () => {
  const items = zonePorts().filter((p) => p.via === 'item')
  const tolan = items.find((p) => p.item === "Tolan's Darkwood Breastplate")
  // the game's window (owner, 2026-12-14): "Click Effect: Ring of Faydark (Must Equip)", Class: RNG, Required Level: 45
  assert.deepEqual([tolan?.classes, tolan?.reqLevel], [['RNG'], 45])
  const wand = items.find((p) => p.item === 'Thulian Wand')
  assert.deepEqual([wand?.classes, wand?.reqLevel], [['WIZ'], 45], 'an Any Slot/Can Equip click is class-limited too (owner 2026-12-15)')
  const potion = items.find((p) => p.item === 'Potion of the Swamp')
  assert.equal(potion?.classes, undefined, 'Class: ALL states no limit')
  const limited = items.filter((p) => p.classes !== undefined)
  assert.ok(limited.length >= 15 && limited.length < items.length, `class-limited item ports: ${String(limited.length)} of ${String(items.length)}`)
})

test('an item port waits for its item page`s expansion (owner 2026-10-17: out of era is never offered)', () => {
  const items = zonePorts().filter((p) => p.via === 'item')
  const tolan = items.find((p) => p.item === "Tolan's Darkwood Breastplate")
  assert.equal(tolan?.eraTag, 'Kunark')
  assert.equal(tolan?.zone, 'lfaydark', 'a classic landing: only the item waits')
  assert.ok(!portsInEra(items, 'classic').includes(tolan), 'not offered before Kunark')
  assert.ok(portsInEra(items, 'kunark').includes(tolan), 'offered once Kunark is in play')
  const skull = items.find((p) => p.item === 'Leatherfoot Raider Skullcap')
  assert.ok(skull !== undefined && portsInEra(items, 'classic').includes(skull), 'a Classic banner is in era')
  const noTag = items.find((p) => p.eraTag === undefined)
  assert.ok(noTag !== undefined && portsInEra([noTag], 'classic').length === 1, 'no banner: kept (law 1)')
  const casts = zonePorts().filter((p) => p.via !== 'item')
  assert.equal(portsInEra(casts, 'classic').length, casts.length, 'casts carry no item banner')
})
