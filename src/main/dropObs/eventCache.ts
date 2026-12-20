// dropObs/eventCache.ts — the drop upload's events, kept between reads and built only for the rows a
// read added (performance check 2026-12-05, docs/community/audits/2026-12-05-perf-check.md).
//
// WHY: every drain step (one every 30 s while reports wait) and the card's status read rebuilt every
// event from the whole loot ledger and every credited kill: a sha256, the wiki titles and the size
// check per row. On the owner's history (45,540 loot rows with archives, 37,078 kills) that held
// main 0.9 to 1.3 s per step, the "main event loop held" lines of slow-reads.log one per batch. The
// read itself (parse and history merge) is about 20 ms.
//
// THE LAW: `events(rows, ctx, kills)` answers exactly what `obsEvents(rows, ctx, kills)` answers,
// the same events in the same order. Both run the same per-row builders (events.ts
// `lootEventsInto`, `killEventsInto`) and the same sort (`newestFirst`); this only skips rows it
// built before. What it built is reused only when every input it read is the same:
//   - the loot rows and the kills it built from are the start of the new ones, every row equal by
//     value (shared/lootFrame.ts `isPrefix`, the loot frames' own check), so each new row's
//     occurrence count carries on from the rows before it;
//   - the server, the character, the catalog version, the same title resolver and the same set of
//     player names;
//   - and the clock decides nothing differently: a row stamped past `now` plus the slack is left out
//     (events.ts), so a held build that left one out, or a clock now set back below a stamp it
//     took, builds again from the first row. Every other row passed the clock when it was built
//     and still passes it.
// Anything else (a cleared or rebirthed ledger, an archive swap, a changed row, a new group member,
// a character switch) builds everything again.
//
// A BUILD IS SLICED: `ROWS_PER_SLICE` rows, then a pause (the next event-loop turn), so even a full
// build at launch never holds main for long. Calls run one after another, never interleaved, because
// a build extends what is held.

import { isPrefix } from '../../shared/lootFrame'
import {
  FUTURE_SLACK_MS,
  killEventsInto,
  lootEventsInto,
  newestFirst,
  type EventContext,
  type KillRowIn,
  type LootRowIn,
  type ObsEvent,
  type Occurrences
} from './events'

/** Rows built between two pauses: about 60 ms of main on the owner's machine. */
export const ROWS_PER_SLICE = 4000

interface Side<R> {
  rows: readonly R[]
  /** In row order, as the builder made them. */
  events: ObsEvent[]
  seen: Occurrences
}

interface Held {
  ctx: EventContext
  loot: Side<LootRowIn>
  kills: Side<KillRowIn>
  /** The newest finite stamp of every row built. */
  maxTs: number
  /** A row was left out by the clock (stamped past its build's `now` plus the slack). */
  cut: boolean
  /** The answer, newest first. */
  sorted: ObsEvent[]
}

export interface EventCache {
  /** Every sendable event, newest first: always equal to `obsEvents(rows, ctx, kills)`. */
  events: (rows: readonly LootRowIn[], ctx: EventContext, kills: readonly KillRowIn[]) => Promise<ObsEvent[]>
}

const nextTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

function samePlayers(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const name of a) if (!b.has(name)) return false
  return true
}

/** Everything an event reads of its context, besides the clock (checked through the stamps). */
function sameContext(a: EventContext, b: EventContext): boolean {
  return a.server === b.server && a.character === b.character && (a.names ?? []).join('\t') === (b.names ?? []).join('\t') && a.catalogVersion === b.catalogVersion && a.titles === b.titles && samePlayers(a.players, b.players)
}

/** The held build, when the new inputs only add rows to what it read (the header's list). */
function reusable(held: Held | null, rows: readonly LootRowIn[], ctx: EventContext, kills: readonly KillRowIn[]): Held | null {
  if (held === null || !sameContext(held.ctx, ctx)) return null
  if (held.cut || held.maxTs > ctx.now + FUTURE_SLACK_MS) return null
  return isPrefix(held.loot.rows, rows) && isPrefix(held.kills.rows, kills) ? held : null
}

const fresh = <R>(): Side<R> => ({ rows: [], events: [], seen: new Map() })

function newestStamp(rows: readonly { ts: number }[], from: number, max: number): number {
  let out = max
  for (let i = from; i < rows.length; i++) {
    const ts = rows[i].ts
    if (Number.isFinite(ts) && ts > out) out = ts
  }
  return out
}

const nothingAdded = (held: Held, rows: readonly LootRowIn[], kills: readonly KillRowIn[]): boolean => held.loot.rows.length === rows.length && held.kills.rows.length === kills.length

/** What is held after a build over `base` (null: built from the first row); `newest` is the newest
 *  stamp of the rows this build added. */
function heldAfter(base: Held | null, built: { ctx: EventContext; loot: Side<LootRowIn>; kills: Side<KillRowIn>; newest: number }): Held {
  return {
    ctx: built.ctx,
    loot: built.loot,
    kills: built.kills,
    maxTs: Math.max(base?.maxTs ?? -Infinity, built.newest),
    cut: (base?.cut ?? false) || built.newest > built.ctx.now + FUTURE_SLACK_MS,
    sorted: newestFirst(built.loot.events, built.kills.events)
  }
}

/** Builds and holds; see the header. `pause` runs between slices (a test hands in its own). */
export function createEventCache(pause: () => Promise<void> = nextTurn): EventCache {
  let held: Held | null = null
  let queue: Promise<unknown> = Promise.resolve()

  /** Rows `[from, to)` of one side, a slice at a time. */
  async function extend(build: (span: { from: number; to: number }) => void, from: number, to: number): Promise<void> {
    for (let at = from; at < to; at += ROWS_PER_SLICE) {
      if (at > from) await pause()
      build({ from: at, to: Math.min(to, at + ROWS_PER_SLICE) })
    }
  }

  async function build(rows: readonly LootRowIn[], ctx: EventContext, kills: readonly KillRowIn[]): Promise<ObsEvent[]> {
    const base = reusable(held, rows, ctx, kills)
    if (base !== null && nothingAdded(base, rows, kills)) return base.sorted
    // What is extended in place is not held while it is half built: a throw leaves nothing held.
    held = null
    const loot = base?.loot ?? fresh<LootRowIn>()
    const killed = base?.kills ?? fresh<KillRowIn>()
    const lootFrom = loot.rows.length
    const killFrom = killed.rows.length
    await extend((span) => lootEventsInto(loot.events, rows, span, { ctx, seen: loot.seen }), lootFrom, rows.length)
    if (rows.length > lootFrom && kills.length > killFrom) await pause()
    await extend((span) => killEventsInto(killed.events, kills, span, { ctx, seen: killed.seen }), killFrom, kills.length)
    held = heldAfter(base, {
      ctx,
      loot: { rows, events: loot.events, seen: loot.seen },
      kills: { rows: kills, events: killed.events, seen: killed.seen },
      newest: newestStamp(kills, killFrom, newestStamp(rows, lootFrom, -Infinity))
    })
    return held.sorted
  }

  return {
    events(rows, ctx, kills) {
      const run = queue.then(() => build(rows, ctx, kills))
      queue = run.catch(() => undefined)
      return run
    }
  }
}
