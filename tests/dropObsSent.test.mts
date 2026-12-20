// The "What can be sent" list on the drop database card (shared/dropObs.ts DROP_OBS_SENT, drawn by
// features/preferences/DropObsSentList.tsx) against what main really sends (main/dropObs/events.ts,
// client.ts). Owner, 2026-12-05: "indicate what we send to the wiki when they turn it on in the
// preferences so they know all the data that CAN get sent". A field added to an event, the batch or
// the sign-in fails here until the card's list names it. Pure; nothing here reaches a network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DROP_OBS_NEVER_SENT, DROP_OBS_SENT } from '../src/shared/dropObs'
import { nextBatch, obsEvents, type LootRowIn } from '../src/main/dropObs/events'

const source = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/** The keys an `interface Name { ... }` declares in a source file, in order. */
function interfaceKeys(text: string, name: string): string[] {
  const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1]
  assert.ok(body !== undefined, `events.ts declares ${name}`)
  return [...body.matchAll(/^\s*([A-Za-z_]\w*)\??:/gm)].map((m) => m[1])
}

const EVENTS_TS = source('src/main/dropObs/events.ts')
const CLIENT_TS = source('src/main/dropObs/client.ts')
/** `events` holds the reports themselves: their keys are the event interfaces'. */
const CONTAINER = new Set(['events'])

const listed = DROP_OBS_SENT.flatMap((l) => [...l.fields])

/** The sign-in's own keys: what client.ts posts with `action: 'login'`. */
function loginKeys(): string[] {
  const call = /send\('POST', \{ action: 'login', ([^}]*)\}/.exec(CLIENT_TS)?.[1]
  assert.ok(call !== undefined, "client.ts posts action: 'login'")
  return call.split(',').map((s) => s.trim().split(':')[0].trim()).filter((k) => k !== '' && k !== 'lgtoken')
}

const sentKeys = (): Set<string> =>
  new Set(
    [...interfaceKeys(EVENTS_TS, 'LootObsEvent'), ...interfaceKeys(EVENTS_TS, 'KillObsEvent'), ...interfaceKeys(EVENTS_TS, 'ObservationBatch'), ...loginKeys()].filter(
      (k) => !CONTAINER.has(k)
    )
  )

test('EVERY FIELD AN EVENT, THE BATCH OR THE SIGN-IN CAN CARRY IS ON THE CARD, ON ONE LINE', () => {
  for (const key of sentKeys()) {
    const lines = DROP_OBS_SENT.filter((l) => l.fields.includes(key))
    assert.equal(lines.length, 1, `"${key}" (events.ts / client.ts) must be named by exactly one line of DROP_OBS_SENT; it is on ${String(lines.length)}`)
  }
})

test('the card names no field main does not send (a stale line is caught too)', () => {
  const sent = sentKeys()
  for (const field of listed) assert.ok(sent.has(field), `DROP_OBS_SENT names "${field}", which events.ts and client.ts do not send`)
  assert.equal(new Set(listed).size, listed.length, 'no field on two lines')
})

test('the events main really builds, every optional field present, carry no key the card does not name', () => {
  const now = Date.parse('2026-12-05T12:00:00.000Z')
  const ts = Date.parse('2026-12-04T03:04:05.000Z')
  const ctx = {
    server: 'freeport',
    character: 'Primitive',
    players: new Set(['primitive']),
    now,
    titles: { zone: () => 'The Plane of Hate', npc: () => 'Innoruuk', item: () => 'Fine Steel Rapier' },
    catalogVersion: 'everquest-companion-wiki/2026-12-05T00:00:00.000Z'
  }
  const rows: LootRowIn[] = [{ ts, item: 'Fine Steel Rapier +2', source: 'Innoruuk', zone: 'The Plane of Hate - Group 4', count: 2 }]
  const events = obsEvents(rows, ctx, [{ ts, npc: 'Innoruuk', zone: 'The Plane of Hate - Group 4' }])
  assert.deepEqual(events.map((e) => e.kind).sort(), ['kill', 'loot'])
  const batch = nextBatch(events, '0.1.64', { events: 100, bytes: 262_144, eventBytes: 4096 })
  assert.ok(batch !== null)
  const keys = new Set([...Object.keys(batch), ...batch.events.flatMap((e) => Object.keys(e))].filter((k) => !CONTAINER.has(k)))
  for (const key of keys) assert.ok(listed.includes(key), `an event or batch carries "${key}", which the card's list does not name`)
  assert.ok(!keys.has('characterName') && !JSON.stringify(batch).includes('Primitive'), 'no character name unless the switch hands one in')
  // The credit switch on (2026-12-17): the name rides as `characterName`, which the card names.
  const named = nextBatch(events, '0.1.64', { events: 100, bytes: 262_144, eventBytes: 4096 }, 'Primitive')
  assert.ok(named !== null)
  for (const key of new Set(named.events.flatMap((e) => Object.keys(e)))) assert.ok(listed.includes(key), `a named event carries "${key}", which the card's list does not name`)
})

test('the character name is on the list only as the switch\'s (2026-12-17)', () => {
  const line = DROP_OBS_SENT.find((l) => l.fields.includes('characterName'))
  assert.equal(line?.words, 'Your character name, if you turn this on')
})

test('the card says what is never sent', () => {
  for (const words of ['chat', 'log lines', 'file paths', 'coordinates']) assert.ok(DROP_OBS_NEVER_SENT.includes(words), words)
  assert.ok(!DROP_OBS_NEVER_SENT.includes('character name'), 'the name can be sent now, with the switch on')
})
