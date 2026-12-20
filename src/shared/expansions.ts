// expansions.ts — THE ONE LIST OF EQ LEGENDS CONTENT RELEASES, each with its release date, and the
// player's choice of which to leave out of the current era (owner, 2026-11-28: "Lets flip it
// automatically on Dec 8, but put a section somewhere in prefernces where they can have checkbox to
// include expansions like base, nektroplos castle, kunark, etc with the dates they were released";
// docs/community/requirements/expansions-era.md).
//
// TWO KINDS OF RELEASE, and the difference is the whole design:
//   * A LADDER STEP (`era` set): classic -> Kunark -> Velious. The planner ranks these (an expansion
//     never retires the content before it), so the eras in play are the ladder up to the first step
//     that is unreleased or left out. Leaving Kunark out also leaves out every later step.
//   * SIDE CONTENT (`zones` set): Nektropos Castle. It is not a step on the ladder; it is three zones
//     EQ Legends added during classic. Leaving it out puts those zones out of era, nothing else.
//
// THE BASE GAME CANNOT BE LEFT OUT (`locked`): without it nothing is in era at all. Default taken
// 2026-11-28, written in the Kunark readiness plan for the owner.
//
// PURE: no Node, no Electron, no clock. Every function takes `now` and the prefs, so a test can stand
// on either side of 2026-12-08. The ambient state (today's clock, the stored prefs) is
// `shared/eraScope.ts`. The data build (scripts) never reads either: it bakes against
// `DATA_BUILD_ERA` in `planner/era.ts`.

import { andList } from './andList'
import { KUNARK_LAUNCH } from './planner/statCaps'
import type { Era } from './planner/era'

export type ExpansionId = 'classic' | 'nektropos' | 'kunark' | 'velious'

export interface Expansion {
  id: ExpansionId
  /** How Preferences names it. */
  label: string
  /** How the current era label names it, when shorter than `label` (the base game: "Classic"). */
  shortLabel?: string
  /** Its one-word name on a tab's Era chip (`components/EraFilterChip.tsx`). */
  chipLabel: string
  /** When it opened (local midnight of the day, or Kunark's instant, `KUNARK_LAUNCH`), or null when the game has not dated it. */
  released: Date | null
  /** The ladder step this release opens, when it is one (header). */
  era?: Era
  /** Side content: the zones it added, as `zones.ts` names them (header). */
  zones?: readonly string[]
  /** The wiki banner era of its pages, for side content (it has no ladder step of its own). */
  bannerEra?: Era
  /** Always in once released: the player cannot untick it. */
  locked?: true
}

/** EQ Legends' launch, 2026-07-28 (pre-order beta 07-01 to 07-21; massivelyop.com 2026-07-30 and
 *  eqlwiki Patch_Notes). Local midnight (Kunark alone is an instant, `KUNARK_LAUNCH`). */
export const EQL_LAUNCH = new Date(2026, 6, 28)

/** The 2026-10-21/22 patch: Lake Nerius, Nektropos Castle, Nektropos Undercrofts. */
export const NEKTROPOS_RELEASE = new Date(2026, 9, 22)

/** In release order. Velious is known to the code (zones, banners) but undated: UNANNOUNCED. It is out
 *  of play unless the player ticks it under Preferences > Expansions > Unannounced, for research
 *  (owner, 2026-11-28: "put it in a section (unannounced?) that they can still toggle/play with"). */
export const EXPANSIONS: readonly Expansion[] = [
  {
    id: 'classic',
    label: 'Base game (Classic)',
    shortLabel: 'Classic',
    chipLabel: 'Classic',
    released: EQL_LAUNCH,
    era: 'classic',
    locked: true
  },
  {
    id: 'nektropos',
    label: 'Nektropos Castle',
    chipLabel: 'Nektropos',
    released: NEKTROPOS_RELEASE,
    zones: ['Lake Nerius', 'Nektropos Castle', 'Nektropos Undercrofts'],
    bannerEra: 'classic'
  },
  {
    id: 'kunark',
    label: 'Rulers of Kunark',
    chipLabel: 'Kunark',
    released: KUNARK_LAUNCH,
    era: 'kunark'
  },
  { id: 'velious', label: 'Scars of Velious', chipLabel: 'Velious', released: null, era: 'velious' }
]

/**
 * What the player chose (owner, 2026-11-28, after testing: "No, the kunark needs to be UNTICKED until
 * the day, and then it will auto tick for them, they can then turn it off, and it will never auto
 * tick again").
 *
 * `ticked`: the boxes that are ticked, for every release that is DECIDED, and for the undated ones.
 * `decided`: the dated releases whose box no longer follows the date, because the app's one
 * automatic tick on release day has fired, or because the player moved the box. An UNDECIDED dated
 * release is unticked before its date and ticked from it; a decided one is whatever `ticked` says,
 * for good. Main records the automatic tick (`autoTickReleased`) at boot and when the clock crosses a
 * release date, so the settings file shows it happened.
 *
 * ANY manual change before the date (a tick or an untick) decides the release: the player made the
 * choice, so the app will not tick it on the day (default taken 2026-11-28, in the Kunark plan).
 * Undated (Unannounced) releases are never ticked by the app; locked ones are always ticked.
 */
export interface ExpansionPrefs {
  ticked: ExpansionId[]
  decided: ExpansionId[]
}

export const DEFAULT_EXPANSION_PREFS: ExpansionPrefs = { ticked: [], decided: [] }

const BY_ID = new Map<string, Expansion>(EXPANSIONS.map((x) => [x.id, x]))

/** The ids in `list` that pass `keep`, once each; anything that is not an array is none. */
function ids(list: unknown, keep: (x: Expansion) => boolean): ExpansionId[] {
  if (!Array.isArray(list)) return []
  const ok = list.filter((id): id is ExpansionId => {
    const x = typeof id === 'string' ? BY_ID.get(id) : undefined
    return x !== undefined && keep(x)
  })
  return [...new Set(ok)]
}

/** A release the player can move (not locked). */
const movable = (x: Expansion): boolean => x.locked !== true
/** A release the app may tick once by its date (dated and movable). */
const autoTickable = (x: Expansion): boolean => x.locked !== true && x.released !== null

/**
 * Read through on every load and every write: unknown ids dropped, locked releases never stored, no
 * repeats. Defensive, and it MIGRATES the first shape (`{ excluded, included }`, 2026-11-28) without
 * losing a choice: an id in `excluded` is decided and unticked, an id in `included` is ticked. A
 * released release the old shape left alone is undecided, so it follows its date (ticked) and main
 * records its automatic tick at the next boot.
 */
export function normalizeExpansionPrefs(raw: unknown): ExpansionPrefs {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as {
    ticked?: unknown
    decided?: unknown
    excluded?: unknown
    included?: unknown
  }
  const excluded = ids(r.excluded, autoTickable)
  const ticked = [...new Set([...ids(r.ticked, movable), ...ids(r.included, movable)])].filter((id) => !excluded.includes(id))
  const decided = [...new Set([...ids(r.decided, autoTickable), ...excluded])]
  return { ticked, decided }
}

/** Same choice? (Order does not matter.) */
export function sameExpansionPrefs(a: ExpansionPrefs, b: ExpansionPrefs): boolean {
  const same = (x: readonly string[], y: readonly string[]): boolean =>
    x.length === y.length && x.every((v) => y.includes(v))
  return same(a.ticked, b.ticked) && same(a.decided, b.decided)
}

export function expansionById(id: ExpansionId): Expansion | undefined {
  return BY_ID.get(id)
}

/** Has it opened by `now`? An undated release never has. */
export function expansionReleased(x: Expansion, now: Date): boolean {
  return x.released !== null && now.getTime() >= x.released.getTime()
}

/**
 * Is the box ticked at `now`? Locked: always. Undated: only when ticked. Dated and decided: what the
 * player (or the one automatic tick) left. Dated and undecided: its date (unticked before, ticked
 * from the day).
 */
export function expansionTicked(x: Expansion, now: Date, prefs: ExpansionPrefs): boolean {
  if (x.locked === true) return true
  if (x.released === null || prefs.decided.includes(x.id)) return prefs.ticked.includes(x.id)
  return expansionReleased(x, now)
}

/** Is this release in play, read on its own: its box is ticked (an early tick counts, for research).
 *  For a ladder step, `currentEraAt` also needs every earlier step. */
export function expansionInPlayAt(id: ExpansionId, now: Date, prefs: ExpansionPrefs): boolean {
  const x = BY_ID.get(id)
  return x !== undefined && expansionTicked(x, now, prefs)
}

/** The latest ladder era in play: the ladder walked in order, stopping at the first step that is not
 *  ticked. Classic at the least (the base game is locked). */
export function currentEraAt(now: Date, prefs: ExpansionPrefs): Era {
  let era: Era = 'classic'
  for (const x of EXPANSIONS) {
    if (x.era === undefined) continue
    if (!expansionInPlayAt(x.id, now, prefs)) break
    era = x.era
  }
  return era
}

/** The releases Preferences lists first: every dated one, released or still to come (Kunark before
 *  Dec 8). */
export function listedExpansions(): Expansion[] {
  return EXPANSIONS.filter((x) => x.released !== null)
}

/** The releases Preferences lists under Unannounced: the undated ones, off until ticked. */
export function unannouncedExpansions(): Expansion[] {
  return EXPANSIONS.filter((x) => x.released === null)
}

/** The choice after the player moves one box: ticked or not, and a dated release decided for good.
 *  A locked release does not move. Normalized. */
export function toggleExpansion(prefs: ExpansionPrefs, id: ExpansionId, on: boolean): ExpansionPrefs {
  const x = BY_ID.get(id)
  if (x === undefined || x.locked === true) return normalizeExpansionPrefs(prefs)
  const ticked = prefs.ticked.filter((e) => e !== id)
  return normalizeExpansionPrefs({
    ticked: on ? [...ticked, id] : ticked,
    decided: x.released === null ? prefs.decided : [...prefs.decided, id]
  })
}

/**
 * THE ONE AUTOMATIC TICK: every undecided dated release that has opened by `now` becomes decided and
 * ticked. Returns the same object when there is nothing to record, so a caller can tell. The
 * effective boxes do not change (an undecided released release already reads ticked); this only
 * writes down that the tick happened, so a later untick sticks.
 */
export function autoTickReleased(prefs: ExpansionPrefs, now: Date): ExpansionPrefs {
  const due = EXPANSIONS.filter((x) => autoTickable(x) && !prefs.decided.includes(x.id) && expansionReleased(x, now))
  if (due.length === 0) return prefs
  const add = due.map((x) => x.id)
  return normalizeExpansionPrefs({ ticked: [...prefs.ticked, ...add], decided: [...prefs.decided, ...add] })
}

/** The name a sentence or a menu uses: "Classic", "Nektropos Castle", "Rulers of Kunark". */
export const expansionName = (x: Expansion): string => x.shortLabel ?? x.label

/**
 * What the current era is called on screen: EVERY release that counts, oldest first ("Classic, Nektropos
 * Castle and Rulers of Kunark"), never only the newest step (owner, 2026-12-12, of "Rulers of Kunark +
 * Nektropos Castle": "and the current era before it right, classic? confusing me"). Display only.
 */
export function currentEraLabelAt(now: Date, prefs: ExpansionPrefs): string {
  const counts = (x: Expansion): boolean => [x, ...(x.era === undefined ? [] : earlierLadderSteps(x.id))].every((s) => expansionTicked(s, now, prefs))
  return andList(EXPANSIONS.filter(counts).map(expansionName))
}

/** The ladder steps before this one, in order (empty for side content and for classic). */
export function earlierLadderSteps(id: ExpansionId): Expansion[] {
  const out: Expansion[] = []
  for (const x of EXPANSIONS) {
    if (x.id === id) return out
    if (x.era !== undefined) out.push(x)
  }
  return out
}

/** The next release time after `now`, or Infinity: when the in-play answer can next change. */
export function nextReleaseAfter(now: Date): number {
  let next = Infinity
  for (const x of EXPANSIONS) {
    const t = x.released?.getTime()
    if (t !== undefined && t > now.getTime() && t < next) next = t
  }
  return next
}
