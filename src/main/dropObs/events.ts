// dropObs/events.ts — the player's own loot and kills as the wiki's drop-database events (schema 1
// of `action=eozobservations`; docs/community/requirements/drop-db-submit.md). Pure: no Electron, no
// network, no clock but the one handed in. `tests/dropObsEvents.test.mts` runs it.
//
// WHAT IS SENT (the requirements file's defaults): the player's own loot, only a row whose line named
// the corpse it came from (`explicit-corpse`); and since 2026-11-29 the player's own kills (`kill`,
// `kill-line`): the kills the log credits to the player, a killing blow of their own or their bound
// pet's (killRows.ts). Not sent: a destroyed item, Reward Chest loot, loot with no source, a player's
// corpse or a player slain (the player's own characters and the group's members), a row folded before
// the log reached a zone line. `characterName` only with the player's consent, put on when a batch
// is built (`nextBatch`, `creditName`), never on the event itself: off by default (2026-12-17).
//
// WHAT EACH FIELD SAYS (2026-12-04 audit and the owner's answers, requirements rows of that date):
// the zone as the log names it without its instance tail (a city's quarter stays itself, `East
// Freeport`, as the database's rows and Eye of Zomm's pack name it); `instance` is `raid` for a raid
// boss's instance and `normal` for everything else (`instanceOf`); a tiered item goes as its base
// name with the tier in `tier` (`itemBaseName`), because the wiki files a report with no `itemTitle`
// under the raw name and would give every tier its own entry.
//
// IDS ARE DETERMINISTIC, so a resend after a reinstall is the same report on the wiki's side, never a
// second one. Since 2026-12-10 the ID holds the server, never the character's name: aliases stitch one
// character's logs, and hashing the attached name made an alias switch re-send the whole history. The
// old name-based IDs ride beside each event (`legacyIdsOf`), never sent, so what was booked under one
// is not sent again. `eqc-` (loot) or `eqck-` (kill) + the first 40 hex of sha256 over the row's own facts
// and its place among identical rows at the same instant (EQ stamps to the second; three bone chips
// off one rat are three rows at one ts). A kill's key also starts with `kill`, so a kill ID can never
// be a loot ID. The ID hashes the row only: the wiki titles and the catalog version ride beside it
// (titles.ts), so a loot ID is the one it always was. The batch ID is a hash of the batch's own
// content, so an exact retry reuses it and a different payload can never share it.

import { createHash } from 'node:crypto'
import type { LootEvent } from '../../shared/types'
import { zoneBaseName } from '../../shared/gapWikiZone'
import { isRaidZoneLine } from '../../shared/lootPlace'
import { itemBaseName, itemTier } from '../../shared/itemTierName'
import type { TitleResolver } from './titles'

/** One `loot` module row as the engine serves it (engine/crates/fold/src/modules/loot.rs). */
export type LootRowIn = Pick<LootEvent, 'ts' | 'item' | 'source' | 'zone' | 'count'> & { disposition?: string }

/** One kill the log credits to the player (killRows.ts): when, the mob, the zone line's name. */
export interface KillRowIn {
  ts: number
  npc: string
  zone: string
}

/** Schema 1's instance: the wiki keeps each apart. The app sends `raid` or `normal` (instanceOf). */
export type ObsInstance = 'normal' | 'raid' | 'unknown'

/** A schema 1 loot event, keys in the order they are sent. The `*Title` fields and
 *  `catalogVersion` are omitted (never null) when there is none. */
export interface LootObsEvent {
  id: string
  kind: 'loot'
  observedAt: string
  server: string
  zone: string
  zoneTitle?: string
  npc: string
  npcTitle?: string
  item: string
  itemTitle?: string
  quantity: number
  tier?: number
  instance: ObsInstance
  sourceKind: 'explicit-corpse'
  catalogVersion?: string
  /** The player's character, only with their consent (the credit switch) and only when the wiki's
   *  status advertises it; put on at batch time (`nextBatch`), omitted (never null) otherwise. */
  characterName?: string
}

/** A schema 1 kill event: an NPC, no item, quantity 1, from the kill line. */
export interface KillObsEvent {
  id: string
  kind: 'kill'
  observedAt: string
  server: string
  zone: string
  zoneTitle?: string
  npc: string
  npcTitle?: string
  quantity: 1
  instance: ObsInstance
  sourceKind: 'kill-line'
  catalogVersion?: string
  /** As on a loot event. */
  characterName?: string
}

export type ObsEvent = LootObsEvent | KillObsEvent

export interface ObservationBatch {
  schemaVersion: 1
  batchId: string
  clientVersion: string
  events: ObsEvent[]
}

/** Who the rows belong to, and the names that are players rather than NPCs. */
export interface EventContext {
  server: string
  /** The name of the attached log. Not in a new ID (2026-12-10: since aliases stitch one
   *  character's logs, a name switch re-IDed the whole history and sent it all again); kept for the
   *  legacy IDs only (`legacyIdsOf`). */
  character: string
  /** Every name of the character (aliases, the primary included): the names a report may have been
   *  sent under before IDs dropped the name. Absent: `character` alone. */
  names?: readonly string[]
  /** Lower-cased: the player's own characters and anyone else the app knows is a player. */
  players: ReadonlySet<string>
  /** Epoch ms. A row stamped past this (plus a minute) is refused by the wiki; it is left out. */
  now: number
  /** The wiki pages our committed data names for certain (titles.ts); no titles when absent. */
  titles?: TitleResolver
  /** The version of the app's wiki data (at most 120 characters); omitted when absent. */
  catalogVersion?: string
}

/** The wiki's limits (schema 1): names 230, server 80, catalog version 120, client version 40
 *  (`ObservationPayload::batch`: a longer one refuses the whole batch), character name 1..120
 *  characters, quantity 1..1000, event 4096 bytes as the wiki normalizes it (`admittedBytes`). */
export const LIMITS = { name: 230, server: 80, catalogVersion: 120, clientVersion: 40, characterName: 120, maxQuantity: 1000, eventBytes: 4096, events: 100, bytes: 262_144 } as const

/** A kill ID's prefix (a loot ID's is `eqc-`): the status counts kills by it. */
export const KILL_ID_PREFIX = 'eqck-'

/** How far ahead of `now` a stamp may be (the wiki refuses more than five minutes ahead). */
export const FUTURE_SLACK_MS = 60_000

const REWARD_CHEST = 'reward chest'

// The tier rule is shared with the mob cards (shared/itemTierName.ts); re-exported for this module's readers.
export { itemTier, itemBaseName }

/**
 * The report's `instance` from the zone line it was made in: `raid` for a ` - Group` / ` - Solo`
 * zone line, the raid instance in any zone (`shared/lootPlace.ts isRaidZoneLine`, the loot chips'
 * rule too; measured in MEASURED.md "Places of a zone"), else `normal` (the open world, a tier, a
 * private instance, a Dungeon Crawl, which keeps the plain zone line). Owner, 2026-12-04: "raid is
 * only when we've created a raid instance to kill one of the raid bosses"; everything else is
 * normal. Until 2026-12-15 only the six classic raid zones counted, so Kunark raid reports went as
 * `normal` (BRANCH_NOTES "Loot place"). `unknown` only for no zone line at all (never sent).
 */
export function instanceOf(zoneLine: string): ObsInstance {
  if (zoneLine.trim() === '') return 'unknown'
  return isRaidZoneLine(zoneLine) ? 'raid' : 'normal'
}

const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

/** Control characters out, runs of space folded: what the wiki normalizes to anyway. */
function clean(text: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is removed here.
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** The corpse the row names, or null when the row is not one this feature sends. */
function corpseOf(row: LootRowIn, players: ReadonlySet<string>): string | null {
  if (row.disposition === 'destroyed') return null
  const source = clean(row.source ?? '')
  if (source === '' || source.toLowerCase() === REWARD_CHEST) return null
  if (/ from Reward Chest$/i.test(row.item)) return null
  if (players.has(source.toLowerCase())) return null
  return source
}

function quantityOf(row: LootRowIn): number | null {
  const n = row.count ?? 1
  return Number.isInteger(n) && n >= 1 && n <= LIMITS.maxQuantity ? n : null
}

/** The row's event, or null when it is not sent. `occurrence`: identical rows before it at its ts. */
export function obsEvent(row: LootRowIn, ctx: EventContext, occurrence: number): LootObsEvent | null {
  const npc = corpseOf(row, ctx.players)
  // The place, never the instance: the log's `Befallen 4 (Refined)` is the wiki's `Befallen`, so
  // every tier's reports land on the one zone the mob's page names (shared/gapWikiZone.ts). A raid
  // instance is said in `instance` instead.
  const zoneLine = clean(row.zone ?? '')
  const zone = zoneBaseName(zoneLine)
  const item = clean(row.item)
  const quantity = quantityOf(row)
  const server = clean(ctx.server)
  if (npc === null || zone === '' || item === '' || quantity === null || server === '') return null
  if (!Number.isFinite(row.ts) || row.ts <= 0 || row.ts > ctx.now + FUTURE_SLACK_MS) return null
  if ([npc, zone, item].some((s) => s.length > LIMITS.name) || server.length > LIMITS.server) return null
  // The ID's key is the server and the row's own facts, no name: EQL allows one character per
  // server, and an alias switch must never make the same row a new report (2026-12-10).
  const facts = [row.ts, item, npc, quantity, occurrence]
  const tier = itemTier(item)
  const t = titlesOf(ctx)
  return withLegacy(admitted({
    id: `eqc-${sha(JSON.stringify(['v2', server, ...facts])).slice(0, 40)}`,
    kind: 'loot',
    observedAt: new Date(row.ts).toISOString(),
    server,
    zone,
    ...optional('zoneTitle', t.zone(zone)),
    npc,
    ...optional('npcTitle', t.npc(npc, zone)),
    // The tier rides in `tier`; the ID above still hashes the row's own spelling.
    item: itemBaseName(item),
    ...optional('itemTitle', t.item(item)),
    quantity,
    // Omitted, never null, when the name carries no tier (the spec: a default null changes hashes).
    ...(tier !== null ? { tier } : {}),
    instance: instanceOf(zoneLine),
    sourceKind: 'explicit-corpse',
    ...optional('catalogVersion', catalogVersionOf(ctx))
  }), ctx, (name) => `eqc-${sha(JSON.stringify([server, name, ...facts])).slice(0, 40)}`)
}

/** No titles: every field left off. */
const NO_TITLES: TitleResolver = { zone: () => undefined, npc: () => undefined, item: () => undefined }
const titlesOf = (ctx: EventContext): TitleResolver => ctx.titles ?? NO_TITLES

/** `{ [key]: value }`, or nothing when there is no value: a field omitted, never null. */
function optional<K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> {
  return value === undefined || value === '' ? {} : ({ [key]: value } as Record<K, string>)
}

function catalogVersionOf(ctx: EventContext): string | undefined {
  const v = clean(ctx.catalogVersion ?? '')
  return v !== '' && v.length <= LIMITS.catalogVersion ? v : undefined
}

/** The kill's event, or null when it is not sent. `occurrence`: identical kills before it at its ts. */
export function killEvent(row: KillRowIn, ctx: EventContext, occurrence: number): KillObsEvent | null {
  const npc = clean(row.npc)
  const zoneLine = clean(row.zone)
  const zone = zoneBaseName(zoneLine)
  const server = clean(ctx.server)
  if (npc === '' || zone === '' || server === '') return null
  if (ctx.players.has(npc.toLowerCase())) return null
  if (!Number.isFinite(row.ts) || row.ts <= 0 || row.ts > ctx.now + FUTURE_SLACK_MS) return null
  if (npc.length > LIMITS.name || zone.length > LIMITS.name || server.length > LIMITS.server) return null
  // `kill` first: a kill's key can never be a loot row's. No name, as for loot.
  const t = titlesOf(ctx)
  return withLegacy(admitted({
    id: `${KILL_ID_PREFIX}${sha(JSON.stringify(['kill-v2', server, row.ts, npc, occurrence])).slice(0, 40)}`,
    kind: 'kill',
    observedAt: new Date(row.ts).toISOString(),
    server,
    zone,
    ...optional('zoneTitle', t.zone(zone)),
    npc,
    ...optional('npcTitle', t.npc(npc, zone)),
    quantity: 1,
    instance: instanceOf(zoneLine),
    sourceKind: 'kill-line',
    ...optional('catalogVersion', catalogVersionOf(ctx))
  }), ctx, (name) => `${KILL_ID_PREFIX}${sha(JSON.stringify(['kill', server, name, row.ts, npc, occurrence])).slice(0, 40)}`)
}

/** An event's IDs from before 2026-12-10, one per name of the character: the ID hashed the attached
 *  log's name then. Held on the event under a non-enumerable symbol, never sent; `readyEvents` skips an event any of them is
 *  booked under, so nothing delivered before the change goes again. */
const LEGACY_IDS = Symbol.for('everquest-companion.dropObs.legacyIds')

export function legacyIdsOf(event: ObsEvent): readonly string[] {
  return ((event as unknown as Record<symbol, unknown>)[LEGACY_IDS] as readonly string[] | undefined) ?? []
}

function withLegacy<E extends ObsEvent>(event: E | null, ctx: EventContext, idFor: (name: string) => string): E | null {
  if (event === null) return null
  const names = new Set([ctx.character, ...(ctx.names ?? [])].filter((n) => n !== ''))
  // A symbol, not enumerable: never in the JSON that is sent, never in a batch ID, never a key.
  Object.defineProperty(event, LEGACY_IDS, { value: [...names].map(idFor), enumerable: false })
  return event
}

/** Identical rows already seen, by their facts: a row's `occurrence` (its place among them). */
export type Occurrences = Map<string, number>

/** The events of loot `rows[from..to)` in row order, onto `out`; `seen` holds the rows before
 *  `from` and takes these. `obsEvents` and the drain's held build (eventCache.ts) both run this. */
export function lootEventsInto(out: ObsEvent[], rows: readonly LootRowIn[], span: { from: number; to: number }, on: { ctx: EventContext; seen: Occurrences }): void {
  for (let i = span.from; i < span.to; i++) {
    const row = rows[i]
    const same = JSON.stringify([row.ts, row.item, row.source ?? '', row.count ?? 1])
    const occurrence = on.seen.get(same) ?? 0
    on.seen.set(same, occurrence + 1)
    const event = obsEvent(row, on.ctx, occurrence)
    if (event !== null) out.push(event)
  }
}

/** `lootEventsInto` for kills. */
export function killEventsInto(out: ObsEvent[], kills: readonly KillRowIn[], span: { from: number; to: number }, on: { ctx: EventContext; seen: Occurrences }): void {
  for (let i = span.from; i < span.to; i++) {
    const row = kills[i]
    const same = JSON.stringify([row.ts, row.npc])
    const occurrence = on.seen.get(same) ?? 0
    on.seen.set(same, occurrence + 1)
    const event = killEvent(row, on.ctx, occurrence)
    if (event !== null) out.push(event)
  }
}

/** Newest first, ties by id: the loot events in row order, then the kills', sorted. */
export function newestFirst(loot: readonly ObsEvent[], kills: readonly ObsEvent[]): ObsEvent[] {
  return [...loot, ...kills].sort((a, b) => (a.observedAt === b.observedAt ? (a.id < b.id ? -1 : 1) : a.observedAt < b.observedAt ? 1 : -1))
}

/** Every sendable event in the loot rows and the kills, newest first (ties by id). */
export function obsEvents(rows: readonly LootRowIn[], ctx: EventContext, kills: readonly KillRowIn[] = []): ObsEvent[] {
  const loot: ObsEvent[] = []
  lootEventsInto(loot, rows, { from: 0, to: rows.length }, { ctx, seen: new Map() })
  const killed: ObsEvent[] = []
  killEventsInto(killed, kills, { from: 0, to: kills.length }, { ctx, seen: new Map() })
  return newestFirst(loot, killed)
}

const bytesOf = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), 'utf8')

/** The fields the wiki fills in when an event leaves them out, as its normalized copy holds them
 *  (`ObservationPayload::event`): its 4,096-byte limit is measured on that copy, not on what we send. */
const NORMALIZED_GAPS = { zoneTitle: null, npcTitle: null, item: '', itemTitle: null, tier: null, sourceToken: null, sessionToken: null, sequence: null, catalogVersion: '' }

/** The event's size as the wiki measures it: its normalized copy, every optional field present. */
export const admittedBytes = (event: ObsEvent): number => bytesOf({ ...NORMALIZED_GAPS, ...event })

/** The event, or null when the wiki would refuse it as too large (`event-too-large`): such an event
 *  is never sendable, so it is never counted as waiting either. */
function admitted<E extends ObsEvent>(event: E): E | null {
  return admittedBytes(event) > LIMITS.eventBytes ? null : event
}

/** The batch's client version within the wiki's 40 characters: a longer one refuses EVERY batch
 *  whole (`eoz-invalid-batch`), and a refused batch is never resent. Cut, never dropped. */
export function fitClientVersion(version: string): string {
  return Array.from(clean(version)).slice(0, LIMITS.clientVersion).join('').trim()
}

/**
 * The name the credit switch sends, as the schema takes it (API_Documentation, schema 1: 1 to 120
 * Unicode characters, without controls, paths or URLs), or undefined when there is none or it
 * does not qualify: then the field is left off, never null (a default null changes the wiki's hashes).
 */
export function creditName(name: string | null | undefined): string | undefined {
  const n = clean(name ?? '')
  const length = Array.from(n).length
  if (length < 1 || length > LIMITS.characterName) return undefined
  if (/[/\\]|:\/\/|^www\./i.test(n)) return undefined
  return n
}

/** The event with the name added last, or the event as it is when there is none. */
function named(event: ObsEvent, name: string | undefined): ObsEvent {
  return name === undefined ? event : { ...event, characterName: name }
}

/** The event without a name: the credit switch turned off after its batch was built. */
export function unnamed(event: ObsEvent): ObsEvent {
  if (!('characterName' in event)) return event
  const { characterName: _gone, ...rest } = event
  return rest
}

/** The batch ID: the hash of everything else in the batch. */
export function batchIdFor(clientVersion: string, events: readonly ObsEvent[]): string {
  return `eqcb-${sha(JSON.stringify([1, clientVersion, events])).slice(0, 40)}`
}

export interface BatchLimits {
  events: number
  bytes: number
  eventBytes: number
}

/** The next batch from `ready` (already newest first), within the limits; null when nothing fits.
 *  `characterName`: the credit switch's name (`creditName`), on every event of the batch; absent,
 *  none. Sized with the name on, so a named batch keeps within the limits too. */
export function nextBatch(ready: readonly ObsEvent[], appVersion: string, limits: BatchLimits, characterName?: string): ObservationBatch | null {
  const name = creditName(characterName)
  const clientVersion = fitClientVersion(appVersion)
  const maxEvents = Math.min(LIMITS.events, Math.max(1, limits.events))
  const maxBytes = Math.min(LIMITS.bytes, limits.bytes)
  const maxEventBytes = Math.min(LIMITS.eventBytes, limits.eventBytes)
  // The envelope with a placeholder ID of the real ID's length, so the byte count is exact.
  let bytes = bytesOf({ schemaVersion: 1, batchId: 'x'.repeat(45), clientVersion, events: [] })
  const events: ObsEvent[] = []
  for (const plain of ready) {
    if (events.length >= maxEvents) break
    const event = named(plain, name)
    if (admittedBytes(event) > maxEventBytes) continue
    const size = bytesOf(event)
    if (bytes + size + 1 > maxBytes) break
    events.push(event)
    bytes += size + 1
  }
  if (events.length === 0) return null
  return { schemaVersion: 1, batchId: batchIdFor(clientVersion, events), clientVersion, events }
}

/** A built batch with every name taken off, under the new content's ID; the batch as it is when it
 *  carries none. The drain's answer to the switch turned off while a named batch waits for its
 *  answer (drain.ts). */
export function unnamedBatch(batch: ObservationBatch): ObservationBatch {
  if (!batch.events.some((e) => 'characterName' in e)) return batch
  const events = batch.events.map(unnamed)
  return { ...batch, batchId: batchIdFor(batch.clientVersion, events), events }
}
