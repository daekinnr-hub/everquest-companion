// The drop-database event builder (src/main/dropObs/events.ts): the player's own loot rows and kills as
// schema 1 `eozobservations` events (docs/community/requirements/drop-db-submit.md). Pure; nothing here
// reaches a network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  admittedBytes,
  batchIdFor,
  fitClientVersion,
  instanceOf,
  itemBaseName,
  itemTier,
  KILL_ID_PREFIX,
  killEvent,
  legacyIdsOf,
  nextBatch,
  obsEvent,
  obsEvents,
  type LootRowIn,
  type ObsEvent
} from '../src/main/dropObs/events'
import { isRaidZoneLine } from '../src/shared/lootPlace'
import { readyEvents } from '../src/main/dropObs/drain'
import type { ObsState } from '../src/main/dropObs/state'

const NOW = Date.parse('2026-11-23T12:00:00.000Z')
const TS = Date.parse('2026-11-20T03:04:05.000Z')
const ctx = { server: 'freeport', character: 'Primitive', players: new Set(['primitive', 'drywrought', 'bob']), now: NOW }
const row = (over: Partial<LootRowIn> = {}): LootRowIn => ({ ts: TS, item: 'Bone Chips', source: 'a rat', zone: 'Befallen', ...over })
const ID = /^[A-Za-z0-9_-]{8,120}$/

test('itemTier reads the +N suffix (0..10), with or without (Exaltation), and nothing else', () => {
  assert.equal(itemTier('Shin Greaves +2'), 2)
  assert.equal(itemTier('Shin Greaves +0'), 0)
  assert.equal(itemTier('Thick Banded Belt +10'), 10)
  assert.equal(itemTier('Thick Banded Belt +3 (Exaltation)'), 3)
  assert.equal(itemTier('Thick Banded Belt +11'), null)
  assert.equal(itemTier('Bone Chips'), null)
  assert.equal(itemTier('+2'), null)
})

test('A ROW BECOMES THIS EVENT: keys in order, ms-precision UTC, the item as the log spelled it, no tier when none', () => {
  const e = obsEvent(row(), ctx, 0)
  assert.ok(e !== null)
  assert.match(e.id, /^eqc-[0-9a-f]{40}$/)
  assert.deepEqual(Object.keys(e), ['id', 'kind', 'observedAt', 'server', 'zone', 'npc', 'item', 'quantity', 'instance', 'sourceKind'])
  assert.deepEqual({ ...e, id: 'x' }, {
    id: 'x',
    kind: 'loot',
    observedAt: '2026-11-20T03:04:05.000Z',
    server: 'freeport',
    zone: 'Befallen',
    npc: 'a rat',
    item: 'Bone Chips',
    quantity: 1,
    instance: 'normal',
    sourceKind: 'explicit-corpse'
  })
  assert.ok(!JSON.stringify(e).includes('Primitive'), 'no character name, ever')
})

test('itemBaseName drops the +N tail (with or without (Exaltation)), keeps the case, and leaves every other name alone', () => {
  assert.equal(itemBaseName('Fine Steel Rapier +2'), 'Fine Steel Rapier')
  assert.equal(itemBaseName('Thick Banded Belt +10'), 'Thick Banded Belt')
  assert.equal(itemBaseName('Thick Banded Belt +3 (Exaltation)'), 'Thick Banded Belt')
  assert.equal(itemBaseName('Thick Banded Belt +11'), 'Thick Banded Belt +11', 'not a tier: the name as it is')
  assert.equal(itemBaseName('Bone Chips'), 'Bone Chips')
  assert.equal(itemBaseName('+2'), '+2')
})

test('A TIERED ITEM GOES AS ITS BASE NAME, the tier beside it (2026-12-04): the wiki files an untitled report under the raw name', () => {
  const e = obsEvent(row({ item: 'Shin Greaves +2', count: 4, disposition: 'sold' }), ctx, 0)
  assert.equal(e?.item, 'Shin Greaves')
  assert.equal(e?.tier, 2)
  assert.equal(e?.quantity, 4)
  assert.deepEqual(Object.keys(e ?? {}).slice(7, 9), ['quantity', 'tier'])
  // Every tier of an item with no certain page is one entry on the wiki, as tier 0 already was.
  const tiers = ['Fine Steel Rapier', 'Fine Steel Rapier +1', 'Fine Steel Rapier +4'].map((item) => obsEvent(row({ item }), ctx, 0))
  assert.deepEqual(tiers.map((t) => t?.item), ['Fine Steel Rapier', 'Fine Steel Rapier', 'Fine Steel Rapier'])
  assert.deepEqual(tiers.map((t) => t?.tier), [undefined, 1, 4])
  assert.equal(new Set(tiers.map((t) => t?.id)).size, 3, 'still three reports: the ID hashes the row as the log spelled it')
})

test('INSTANCE (owner 2026-12-04; every zone since 2026-12-15): raid for any - Group / - Solo line, the loot chips\' rule; normal for everything else', () => {
  for (const zone of [
    'The Plane of Hate - Group 4 (Refined)',
    'The Plane of Hate - Group',
    'The Plane of Fear - Solo 4 (Refined)',
    'The Plane of Fear - Group 1 (Awakened)',
    "Nagafen's Lair - Group 3 (Fused)",
    'The Permafrost Caverns - Group 2 (Adaptive)',
    'The Ruins of Old Paineel - Group',
    'Kedge Keep - Group 1 (Awakened)',
    // Kunark, verbatim from the owner's log (Dec 9 to 15): sent as `normal` before 2026-12-15.
    "Karnor's Castle - Group 2 (Adaptive)",
    "Karnor's Castle - Group",
    "Veeshan's Peak - Group",
    'Chardok - Group 1 (Awakened)',
    'The Ruins of Sebilis - Group 3 (Fused)',
    'The Skyfire Mountains - Group 4 (Refined)',
    'Lake of Ill Omen - Solo 4 (Refined)'
  ]) {
    assert.equal(instanceOf(zone), 'raid', zone)
    assert.equal(isRaidZoneLine(zone), true, `one rule with the loot chips: ${zone}`)
  }
  for (const zone of [
    'The Plane of Hate 4 (Refined)',
    "Nagafen's Lair",
    'Permafrost Keep',
    'Kedge Keep 4 (Refined)',
    'The Ruins of Old Guk',
    'New Sebilis Expedition',
    'Neriak - Commons',
    'East Freeport',
    'Befallen'
  ]) assert.equal(instanceOf(zone), 'normal', zone)
  assert.equal(instanceOf(''), 'unknown', 'no zone line: no claim (such a row is never sent)')
  assert.equal(obsEvent(row({ zone: 'The Plane of Hate - Group 4 (Refined)' }), ctx, 0)?.instance, 'raid')
  assert.equal(obsEvent(row({ zone: 'The Plane of Hate 4 (Refined)' }), ctx, 0)?.instance, 'normal')
  assert.equal(killEvent({ ts: TS, npc: 'Innoruuk', zone: 'The Plane of Hate - Group 4 (Refined)' }, ctx, 0)?.instance, 'raid')
  assert.equal(killEvent({ ts: TS, npc: 'a forsaken revenant', zone: 'The Plane of Hate 4 (Refined)' }, ctx, 0)?.instance, 'normal')
})

test('INSTANCE, Kunark (2026-12-15): the raid tier goes as raid; a crawl from a created instance keeps the plain zone line and goes as normal', () => {
  // `You have entered Karnor's Castle - Group 2 (Adaptive).` (owner's log, Dec 9 20:12:38), after a creating-instance line.
  const raid = "Karnor's Castle - Group 2 (Adaptive)"
  assert.equal(obsEvent(row({ zone: raid, source: 'caller of Sathir', item: 'Cobalt Boots' }), ctx, 0)?.instance, 'raid')
  assert.equal(obsEvent(row({ zone: raid, source: 'caller of Sathir', item: 'Cobalt Boots' }), ctx, 0)?.zone, "Karnor's Castle")
  assert.equal(killEvent({ ts: TS, npc: 'caller of Sathir', zone: raid }, ctx, 0)?.instance, 'raid')
  // Dec 13: `Player Drywrought creating instance Karnor's Castle 2062.`, `You have entered Karnor's Castle.`, then
  // `You have completed the Dungeon Crawl and earned reward loot!` 20 minutes later: the plain line is the crawl's.
  const crawl = "Karnor's Castle"
  assert.equal(obsEvent(row({ zone: crawl, source: 'a drolvarg warrior', item: 'Drolvarg Hide' }), ctx, 0)?.instance, 'normal')
  assert.equal(killEvent({ ts: TS, npc: 'a drolvarg warrior', zone: crawl }, ctx, 0)?.instance, 'normal')
})

test('A CITY QUARTER STAYS ITSELF (owner Q3, 2026-12-04): the zone is East Freeport, as the database rows and Eye of Zomm name it', () => {
  const e = obsEvent(row({ zone: 'East Freeport', source: 'a Deathfist pawn', item: 'Deathfist Pawn Scalp' }), ctx, 0)
  assert.equal(e?.zone, 'East Freeport')
  assert.equal(e?.instance, 'normal')
})

test('NOT SENT: destroyed, Reward Chest, no source, a player corpse, no zone, a count out of range, a future stamp', () => {
  const none = (over: Partial<LootRowIn>): void => assert.equal(obsEvent(row(over), ctx, 0), null, JSON.stringify(over))
  none({ disposition: 'destroyed' })
  none({ source: 'Reward Chest' })
  none({ source: undefined, item: 'Ivory from Reward Chest' })
  none({ source: undefined })
  none({ source: '' })
  none({ source: 'Primitive' })
  none({ source: 'BOB' })
  none({ zone: undefined })
  none({ count: 0 })
  none({ count: 1001 })
  none({ ts: NOW + 10 * 60_000 })
  none({ item: 'x'.repeat(231) })
  assert.equal(obsEvent(row(), { ...ctx, server: '' }, 0), null, 'no server, no event')
  assert.notEqual(obsEvent(row({ disposition: 'currency' }), ctx, 0), null, 'other dispositions are still loot off a corpse')
})

test('IDS ARE DETERMINISTIC and two identical rows at one instant are two events', () => {
  const rows = [row(), row(), row({ item: 'Rat Whiskers' })]
  const a = obsEvents(rows, ctx)
  const b = obsEvents(rows, ctx)
  assert.equal(a.length, 3)
  assert.deepEqual(a, b, 'the same log gives the same IDs (a resend after a reinstall is a duplicate)')
  assert.equal(new Set(a.map((e) => e.id)).size, 3)
  for (const e of a) assert.match(e.id, ID)
  const other = obsEvents(rows, { ...ctx, character: 'Drywrought' })
  assert.equal(other[0].id, a[0].id, 'an alias (another name, same server) is the same report: no name in the ID')
  assert.notEqual(obsEvents(rows, { ...ctx, server: 'oggok' })[0].id, a[0].id, 'another server is another report')
})

test('ALIAS SWITCH RESENDS NOTHING: a report booked under any name\'s old ID is not ready again', () => {
  const rows = [row(), row({ item: 'Rat Whiskers' })]
  const names = ['Primitive', 'Drywrought']
  const asPrimitive = obsEvents(rows, { ...ctx, names })
  const asDrywrought = obsEvents(rows, { ...ctx, character: 'Drywrought', names })
  // The old IDs hashed the attached name: one row has one legacy ID per name.
  assert.equal(legacyIdsOf(asPrimitive[0]).length, 2)
  assert.deepEqual([...legacyIdsOf(asPrimitive[0])].sort(), [...legacyIdsOf(asDrywrought[0])].sort())
  const legacyOf = (name: string, e: ObsEvent): string => legacyIdsOf(obsEvents(rows, { ...ctx, character: name }).find((x) => x.item === e.item)!)[0]
  // Delivered before the fix while attached as the alias: booked under the alias's old ID.
  const state = { delivered: asPrimitive.map((e) => legacyOf('Drywrought', e)), kept: {}, inFlight: null } as unknown as ObsState
  assert.equal(readyEvents(state, asPrimitive).length, 0, 'nothing goes again')
  assert.equal(readyEvents({ delivered: [], kept: {}, inFlight: null } as unknown as ObsState, asPrimitive).length, 2)
  const kills = obsEvents([], { ...ctx, names }, [{ ts: TS, npc: 'a bandit', zone: 'The Eastern Plains of Karana' }])
  assert.equal(legacyIdsOf(kills[0]).length, 2)
  assert.ok(legacyIdsOf(kills[0]).every((id) => id.startsWith(KILL_ID_PREFIX)))
})

test('events come newest first', () => {
  const rows = [row({ ts: TS }), row({ ts: TS + 2000 }), row({ ts: TS + 1000 })]
  assert.deepEqual(
    obsEvents(rows, ctx).map((e) => e.observedAt),
    ['2026-11-20T03:04:07.000Z', '2026-11-20T03:04:06.000Z', '2026-11-20T03:04:05.000Z']
  )
})

const LIM = { events: 100, bytes: 262_144, eventBytes: 4096 }

test('a batch holds at most 100 events and fits the byte limit; its ID is a hash of its content', () => {
  const rows = Array.from({ length: 250 }, (_, i) => row({ ts: TS + i * 1000 }))
  const events = obsEvents(rows, ctx)
  const b = nextBatch(events, 'everquest-companion/0.1.0', LIM)
  assert.ok(b !== null)
  assert.equal(b.events.length, 100)
  assert.equal(b.schemaVersion, 1)
  assert.match(b.batchId, ID)
  assert.deepEqual(b.events, events.slice(0, 100), 'newest first, in order')
  assert.equal(nextBatch(events, 'everquest-companion/0.1.0', LIM)?.batchId, b.batchId, 'the same content, the same ID')
  assert.notEqual(nextBatch(events, 'everquest-companion/0.2.0', LIM)?.batchId, b.batchId, 'another client version is another batch')
  assert.equal(b.batchId, batchIdFor(b.clientVersion, b.events))
  const small = nextBatch(events, 'v', { ...LIM, bytes: 2000 })
  assert.ok(small !== null && small.events.length > 0 && small.events.length < 100)
  assert.ok(Buffer.byteLength(JSON.stringify(small)) <= 2000)
  assert.equal(nextBatch(events, 'v', { ...LIM, events: 7 })?.events.length, 7, 'the status limit is honoured')
  assert.equal(nextBatch([], 'v', LIM), null)
})

test('the zone is the place, never the instance tier: every tier reports under the wiki zone', () => {
  for (const zone of ['Befallen 4 (Refined)', 'Befallen (Awakened)', 'Befallen']) assert.equal(obsEvent(row({ zone }), ctx, 0)?.zone, 'Befallen', zone)
  assert.equal(obsEvent(row({ zone: 'The Plane of Hate - Group 4 (Refined)' }), ctx, 0)?.zone, 'The Plane of Hate')
  assert.equal(obsEvent(row({ zone: 'The Plane of Hate - Group 4 (Refined)' }), ctx, 0)?.instance, 'raid', 'the raid instance is said in instance')
})

// ---- 2026-11-29: kill events, wiki titles, the catalog version (requirements row of that date) ----

test('A LOOT ID IS THE ONE IT ALWAYS WAS: titles and the catalog version never enter it (pinned from the trunk before kills)', () => {
  const titled = { ...ctx, titles: { zone: () => 'Befallen', npc: () => 'A Rat', item: () => 'Bone Chips' }, catalogVersion: 'everquest-companion-wiki/2026-11-30T00:30:07.147Z' }
  for (const c of [ctx, titled]) {
    // The IDs sent before 2026-12-10 are the legacy IDs now: what was booked under them stays booked.
    assert.deepEqual(legacyIdsOf(obsEvent(row(), c, 0)!), ['eqc-bedfcf84067a4d6839eafdfd2f30278bfef248b2'])
    assert.deepEqual(legacyIdsOf(obsEvent(row({ item: 'Shin Greaves +2', zone: 'Befallen 4 (Refined)', count: 4 }), c, 1)!), ['eqc-27770d8e287d5a4f07bdd25d44471c89e1f83c33'])
    assert.equal(obsEvent(row(), c, 0)?.id, 'eqc-a62d9762d954eb8bc24338c1cdc9b7ed73ee8633')
  }
})

const KILL = { ts: TS, npc: 'a bandit', zone: 'The Eastern Plains of Karana' }

test('A KILL BECOMES THIS EVENT: kind kill, the npc, no item, quantity 1, kill-line, an eqck- ID', () => {
  const e = killEvent(KILL, ctx, 0)
  assert.ok(e !== null)
  assert.match(e.id, /^eqck-[0-9a-f]{40}$/)
  assert.match(e.id, ID)
  assert.deepEqual(Object.keys(e), ['id', 'kind', 'observedAt', 'server', 'zone', 'npc', 'quantity', 'instance', 'sourceKind'])
  assert.deepEqual({ ...e, id: 'x' }, {
    id: 'x',
    kind: 'kill',
    observedAt: '2026-11-20T03:04:05.000Z',
    server: 'freeport',
    zone: 'The Eastern Plains of Karana',
    npc: 'a bandit',
    quantity: 1,
    instance: 'normal',
    sourceKind: 'kill-line'
  })
  assert.ok(!('item' in e), 'a kill has no item')
  assert.ok(!JSON.stringify(e).includes('Primitive'), 'no character name, ever')
})

test('A KILL ID NEVER MEETS A LOOT ID: another prefix and another key, whatever the names', () => {
  const kill = killEvent({ ts: TS, npc: 'a rat', zone: 'Befallen' }, ctx, 0)
  const loot = obsEvent(row(), ctx, 0)
  assert.ok(kill !== null && loot !== null)
  assert.notEqual(kill.id.slice(5), loot.id.slice(4))
  assert.ok(kill.id.startsWith(KILL_ID_PREFIX) && !loot.id.startsWith(KILL_ID_PREFIX))
})

test('KILLS NOT SENT: a player slain (own characters, the group), no zone, no name, a future stamp, a name too long', () => {
  const none = (over: Partial<typeof KILL>): void => assert.equal(killEvent({ ...KILL, ...over }, ctx, 0), null, JSON.stringify(over))
  none({ npc: 'Primitive' })
  none({ npc: 'BOB' })
  none({ zone: '' })
  none({ npc: '' })
  none({ ts: NOW + 10 * 60_000 })
  none({ ts: 0 })
  none({ npc: 'x'.repeat(231) })
  assert.equal(killEvent(KILL, { ...ctx, server: '' }, 0), null)
})

test('kills follow the zone rule (the place, not the tier), are deterministic, and two of one name at one second are two', () => {
  assert.equal(killEvent({ ...KILL, zone: 'Befallen 4 (Refined)' }, ctx, 0)?.zone, 'Befallen')
  const a = obsEvents([], ctx, [KILL, KILL, { ...KILL, npc: 'a gnoll' }])
  assert.equal(a.length, 3)
  assert.equal(new Set(a.map((e) => e.id)).size, 3)
  assert.deepEqual(a, obsEvents([], ctx, [KILL, KILL, { ...KILL, npc: 'a gnoll' }]))
  assert.equal(obsEvents([], { ...ctx, character: 'Drywrought' }, [KILL])[0].id, a.find((e) => e.npc === 'a bandit')?.id, 'an alias is the same kill')
})

test('loot and kills come back together, newest first', () => {
  const out = obsEvents([row({ ts: TS + 1000 })], ctx, [{ ...KILL, ts: TS + 2000 }, { ...KILL, ts: TS }])
  assert.deepEqual(out.map((e) => [e.kind, e.observedAt]), [
    ['kill', '2026-11-20T03:04:07.000Z'],
    ['loot', '2026-11-20T03:04:06.000Z'],
    ['kill', '2026-11-20T03:04:05.000Z']
  ])
})

test('TITLES AND THE CATALOG VERSION ride in their schema places when known, and are omitted (never null) when not', () => {
  const titles = {
    zone: (z: string) => (z === 'Befallen' ? 'Befallen' : undefined),
    npc: (n: string, z: string) => (n === 'a rat' && z === 'Befallen' ? 'A Rat' : undefined),
    item: (i: string) => (i === 'Shin Greaves +2' ? 'Shin Greaves' : undefined)
  }
  const c = { ...ctx, titles, catalogVersion: 'everquest-companion-wiki/2026-11-30T00:30:07.147Z' }
  const loot = obsEvent(row({ item: 'Shin Greaves +2' }), c, 0)
  assert.deepEqual(Object.keys(loot ?? {}), ['id', 'kind', 'observedAt', 'server', 'zone', 'zoneTitle', 'npc', 'npcTitle', 'item', 'itemTitle', 'quantity', 'tier', 'instance', 'sourceKind', 'catalogVersion'])
  assert.equal(loot?.zoneTitle, 'Befallen')
  assert.equal(loot?.npcTitle, 'A Rat')
  assert.equal(loot?.itemTitle, 'Shin Greaves')
  assert.equal(loot?.catalogVersion, 'everquest-companion-wiki/2026-11-30T00:30:07.147Z')
  const kill = killEvent({ ts: TS, npc: 'a rat', zone: 'Befallen' }, c, 0)
  assert.deepEqual(Object.keys(kill ?? {}), ['id', 'kind', 'observedAt', 'server', 'zone', 'zoneTitle', 'npc', 'npcTitle', 'quantity', 'instance', 'sourceKind', 'catalogVersion'])
  const bare = obsEvent(row({ item: 'Rat Whiskers', zone: 'Blackburrow' }), c, 0)
  assert.ok(bare !== null)
  for (const k of ['zoneTitle', 'npcTitle', 'itemTitle']) assert.ok(!(k in bare), `${k} omitted`)
  assert.ok(!JSON.stringify(bare).includes('null'))
  assert.ok(!('catalogVersion' in (obsEvent(row(), { ...c, catalogVersion: 'v'.repeat(121) }, 0) ?? {})), 'a version over 120 characters is left off')
  assert.ok(!('catalogVersion' in (obsEvent(row(), { ...c, catalogVersion: '' }, 0) ?? {})))
})

// ---- 2026-12-05: the contract check's missing cases (requirements/drop-db-submit.md, that date) ----

test('CLIENT VERSION: at most 40 characters (the wiki refuses the whole batch past that), so a long version is cut, never sent', () => {
  const events = obsEvents([row()], ctx)
  const ours = 'everquest-companion/0.1.64'
  assert.equal(fitClientVersion(ours), ours, "today's version is untouched")
  assert.equal(nextBatch(events, ours, LIM)?.batchId, batchIdFor(ours, events), 'so every batch ID is the one it was')
  const long = `everquest-companion/0.1.64-community.20261205+${'a'.repeat(40)}`
  const b = nextBatch(events, long, LIM)
  assert.ok(b !== null)
  assert.equal(b.clientVersion, long.slice(0, 40))
  assert.ok([...b.clientVersion].length <= 40)
  assert.equal(b.batchId, batchIdFor(b.clientVersion, b.events), 'the ID hashes what is sent')
  assert.equal(nextBatch(events, long, LIM)?.batchId, b.batchId, 'deterministic: a resend is the same batch')
  assert.equal(fitClientVersion(`${'v'.repeat(39)} tail`), 'v'.repeat(39), 'no trailing space left by the cut')
  assert.equal([...fitClientVersion('€'.repeat(50))].length, 40, 'counted in characters, as the wiki counts')
})

test('AN EVENT OVER 4,096 BYTES (as the wiki measures it: its normalized copy) is skipped, never built, and the batch still fills', () => {
  const bare = obsEvent(row(), ctx, 0)
  assert.ok(bare !== null)
  // The wiki's copy holds every optional field, null or '': it is larger than what we send.
  const gaps = Buffer.byteLength(JSON.stringify({ zoneTitle: null, npcTitle: null, itemTitle: null, tier: null, sourceToken: null, sessionToken: null, sequence: null, catalogVersion: '' })) - 2 + 1
  assert.equal(admittedBytes(bare), Buffer.byteLength(JSON.stringify(bare)) + gaps)
  // Six 230-character names of a 3-byte character: within every length limit, over 4,096 bytes.
  const wide = '€'.repeat(230)
  const titles = { zone: () => wide, npc: () => wide, item: () => wide }
  assert.ok(obsEvent(row({ item: wide, source: wide, zone: wide }), ctx, 0) !== null, 'the same row without titles fits: the size is what refuses it')
  assert.equal(obsEvent(row({ item: wide, source: wide, zone: wide }), { ...ctx, titles }, 0), null, 'never built, so never counted as waiting')
  assert.equal(killEvent({ ts: TS, npc: wide, zone: wide }, { ...ctx, titles: { ...titles, item: () => undefined } }, 0) !== null, true, 'a kill of the same names fits (no item)')
  const big = { ...bare, id: 'eqc-big', npc: wide, npcTitle: wide, item: wide, itemTitle: wide, zone: wide, zoneTitle: wide } as ObsEvent
  assert.ok(admittedBytes(big) > 4096)
  const others = obsEvents(Array.from({ length: 120 }, (_, i) => row({ ts: TS + i * 1000 })), ctx)
  const b = nextBatch([others[0], big, ...others.slice(1)], 'v', LIM)
  assert.equal(b?.events.length, 100, 'skipped, and the batch still holds 100')
  assert.ok(!b?.events.some((e) => e.id === 'eqc-big'))
  assert.equal(nextBatch([big], 'v', LIM), null, 'nothing else: no batch')
})

test('A SERVER NAME OVER 80 CHARACTERS sends no loot (the wiki refuses it), 80 still goes', () => {
  assert.equal(obsEvent(row(), { ...ctx, server: 's'.repeat(81) }, 0), null)
  assert.equal(obsEvent(row(), { ...ctx, server: 's'.repeat(80) }, 0)?.server, 's'.repeat(80))
  assert.equal(killEvent(KILL, { ...ctx, server: 's'.repeat(81) }, 0), null, 'nor a kill')
})

test('A COMBINED LOOT (folded into a +N on pickup) is still a drop off the corpse, and is sent', () => {
  const e = obsEvent(row({ item: 'Fine Steel Rapier', disposition: 'combined' }), ctx, 0)
  assert.ok(e !== null)
  assert.equal(e.item, 'Fine Steel Rapier')
  assert.equal(e.sourceKind, 'explicit-corpse')
  assert.equal(obsEvent(row({ item: 'Fine Steel Rapier', disposition: 'destroyed' }), ctx, 0), null, 'only a destroyed item is left out')
})

// ---- 2026-12-05 trickle row: no duplicates (owner: "batching is fine as long as it doesn't overload
// and also produce potential duplicates"; the drain's side is in tests/dropObsDrain.test.mts) ----

test('IDS STAY DETERMINISTIC: loot, kill and batch IDs pinned to their values, so a resend after a restart or a reinstall is the same report in the same batch', () => {
  const build = (): ObsEvent[] => obsEvents([row(), row({ item: 'Rat Whiskers' })], ctx, [KILL])
  const ev = build()
  // Before 2026-12-10 these were the IDs; they are the legacy IDs now (what was sent stays booked).
  assert.deepEqual(
    ev.map((e) => [e.id, ...legacyIdsOf(e)]),
    [
      ['eqc-a62d9762d954eb8bc24338c1cdc9b7ed73ee8633', 'eqc-bedfcf84067a4d6839eafdfd2f30278bfef248b2'],
      ['eqc-dbd40de0e2ccb0a5b19040e9fb8f0c24e07ee6c4', 'eqc-0ba57e97ea02499749472f9ea651400cd37b96fb'],
      ['eqck-7283c581bea6101ac09e114c6cc91d7a8c901f94', 'eqck-75499bec9c544c36508f113859a8c2e580537118']
    ]
  )
  const b = nextBatch(ev, 'everquest-companion/0.1.64', LIM)
  assert.equal(b?.batchId, 'eqcb-b8432edd9bef0995c89808521db1f47d659be8f5')
  assert.equal(nextBatch(build(), 'everquest-companion/0.1.64', LIM)?.batchId, b?.batchId, 'rebuilt from the same log: the same batch')
})
