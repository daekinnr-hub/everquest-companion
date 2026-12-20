// eraView.ts - ONE TAB'S ERA CHOICE, and the two questions every era filter asks of a row: which releases
// does it belong to, and does this tab hide it (owner, 2026-12-12: "all tabs that show gear or mobs need
// an expandable chip for era, so i can limit it"; requirements/expansions-era.md). The control is
// `renderer/src/components/EraFilterChip.tsx`; the choice is read through `lib/useEraFilter.ts`.
//
// TWO FILTERS, AND THIS FILE OWNS THE SECOND ONLY.
//   * IS IT IN THE GAME TODAY: the existing verdicts (`donorEra`, `mobOutOfEra`, `zoneInEra`), over the
//     release dates, Preferences > Expansions and the player's own log. `later` lifts it: the tab's old
//     "Current era" switch, off.
//   * WHICH RELEASES THIS TAB LISTS (`off`): a release in play the player unticked on this tab. It asks
//     what the row belongs to, never whether it can be reached, so the log does not answer it: a Kunark
//     zone the player has been in is still a Kunark zone. What the player holds is the caller's exemption.
//
// UNKNOWN STAYS unless the player says otherwise: a row nothing places in a release is listed while the menu's
// "Unknown era" box is ticked, the default (owner, 2026-12-12: "can we add a checkmark for unknown era and default
// it to on?"). Unticked, it is one more word in `off`: `UNKNOWN_ERA`.
//
// Nothing is stored but the unticked ids (`parseEraOff`), so a release that opens later starts ticked.
// Pure, relative imports: the node test runner loads it.

import { expansionCounts, eraNow, expansionPrefs } from './eraScope'
import { andList } from './andList'
import { EXPANSIONS, expansionName, expansionReleased, expansionTicked, type Expansion, type ExpansionId } from './expansions'
import { eraFromTag, expansionOfEra, zoneExpansion } from './planner/era'
import { mobOutOfEra } from './mobEra'
import { perObject } from './gapMemo'
import type { MobEntry } from './mobTypes'

/** The "Unknown era" box's word in a tab's choice: rows no release is known for. */
export const UNKNOWN_ERA = 'unknown' as const

/** What a tab can leave out: a release, or the rows of no known release. */
export type EraOff = ExpansionId | typeof UNKNOWN_ERA

export interface EraView {
  /** Also list what is not out yet (the tab's "Current era" switch, off). */
  readonly later: boolean
  /** The releases in play this tab leaves out, and `UNKNOWN_ERA` when its rows of no known release go too. */
  readonly off: ReadonlySet<EraOff>
}

/** What a filter takes: a tab's view, or a bare "Current era" switch (`true` = only what is in the game). */
export type EraAsk = boolean | EraView

const VIEWS = new Map<string, EraView>()

/** The view for these choices: one object per answer, so a memo or a cache may key on it. */
export function eraView(later: boolean, off: Iterable<EraOff> = []): EraView {
  const ids = new Set(off)
  const counts = EXPANSIONS.filter((x) => expansionCounts(x.id))
  const unticked = counts.filter((x) => ids.has(x.id)).map((x) => x.id)
  // Nothing left to list is no choice: every box reads ticked (one was turned off in Preferences since).
  const kept: EraOff[] = [...(unticked.length === counts.length ? [] : unticked), ...(ids.has(UNKNOWN_ERA) ? [UNKNOWN_ERA] : [])]
  const key = `${String(later)}|${kept.join(',')}`
  let view = VIEWS.get(key)
  if (view === undefined) VIEWS.set(key, (view = { later, off: new Set(kept) }))
  return view
}

/** Does this choice narrow anything: the current era, or a release unticked (an empty list's wording). */
export function eraLimited(ask: EraAsk): boolean {
  const view = eraViewOf(ask)
  return !view.later || view.off.size > 0
}

/** A choice as text, for a key that must move when it does. */
export function eraKey(ask: EraAsk): string {
  const view = eraViewOf(ask)
  return `${String(view.later)}:${[...view.off].join(',')}`
}

/** Every release that has opened: what a tab without a choice of its own lists. */
export const EVERY_RELEASE: EraView = eraView(false)

/** A bare switch as a view. */
export function eraViewOf(ask: EraAsk): EraView {
  return typeof ask === 'boolean' ? eraView(!ask) : ask
}

// ---- the stored choice ------------------------------------------------------------------------

/**
 * The stored unticked ids (`kunark,nektropos`); an unknown word is dropped. The base game only with `base`.
 * Where to level stored `["classic"]` from its own chips until 2026-12-12; its side content went with it.
 */
export function parseEraOff(raw: string | null, base = false): EraOff[] {
  const words = (raw ?? '').split(/[^a-z]+/)
  if (raw?.startsWith('[') === true && words.includes('classic')) words.push('nektropos')
  const ids: EraOff[] = EXPANSIONS.filter((x) => words.includes(x.id) && (base || x.locked !== true)).map((x) => x.id)
  return words.includes(UNKNOWN_ERA) ? [...ids, UNKNOWN_ERA] : ids
}

/** The stored value after one box moves; null when nothing is unticked. */
export function toggleEraOff(off: readonly EraOff[], id: EraOff, on: boolean): string | null {
  const next = on ? off.filter((x) => x !== id) : [...off, id]
  const words: EraOff[] = [...EXPANSIONS.filter((x) => next.includes(x.id)).map((x) => x.id), ...(next.includes(UNKNOWN_ERA) ? [UNKNOWN_ERA] : [])]
  return words.length === 0 ? null : words.join(',')
}

/** One row of the chip's menu. */
export interface EraChoice {
  x: Expansion
  ticked: boolean
  /** why the box cannot move: the base game, or a release out of play everywhere */
  fixed?: 'always' | 'everywhere' | 'last'
}

/**
 * The menu's rows, release order: every release that has opened, and one ticked early for research. A
 * release Preferences leaves out is listed unticked and fixed. `base`: the base game may be unticked (the
 * lists that could show Kunark alone before this chip), and then the last ticked box stays on.
 */
export function eraChoices(view: EraView, base = false): EraChoice[] {
  const now = eraNow()
  const listed = EXPANSIONS.filter((x) => expansionReleased(x, now) || expansionTicked(x, now, expansionPrefs()))
  const on = listed.filter((x) => expansionCounts(x.id) && !view.off.has(x.id))
  return listed.map((x) => {
    const ticked = on.includes(x)
    if (!expansionCounts(x.id)) return { x, ticked, fixed: 'everywhere' }
    if (x.locked === true && !base) return { x, ticked, fixed: 'always' }
    return ticked && on.length === 1 ? { x, ticked, fixed: 'last' } : { x, ticked }
  })
}

/** The newest release the player could turn off everywhere: what the menu's foot names. */
export function newestMovable(choices: readonly EraChoice[]): EraChoice | undefined {
  return choices.filter((c) => c.x.locked !== true).at(-1)
}

/** The releases the tab lists, in one word each ("Classic, Nektropos"). */
export function eraNames(view: EraView): string {
  return eraChoices(view, true).filter((c) => c.ticked).map((c) => c.x.chipLabel).join(', ')
}

/** The same in full, as a sentence lists them: the chip's tooltip. */
export function eraSentence(view: EraView): string {
  return andList(eraChoices(view, true).filter((c) => c.ticked).map((c) => expansionName(c.x)))
}

/** Does the tab list less than every release that has opened? */
export function eraLimits(view: EraView): boolean {
  return view.off.has(UNKNOWN_ERA) || eraChoices(view, true).some((c) => !c.ticked)
}

// ---- which releases a row belongs to, and whether the tab hides it ------------------------------

/** Every release these zones came with, unknown ones left out. */
export function zoneExpansions(zones: readonly string[]): ExpansionId[] {
  return [...new Set(zones.map(zoneExpansion))].filter((id) => id !== null)
}

type MobRow = Pick<MobEntry, 'outOfEra' | 'name' | 'zones'> & { readonly page?: string; readonly eraTag?: string }

/** A mob's releases: its own banner where the data build flagged it (the revamps stand in classic zones), else its zones. */
export const mobExpansions: (mob: MobRow) => readonly ExpansionId[] = perObject((mob: MobRow) => {
  if (mob.outOfEra !== true || mob.eraTag === undefined) return zoneExpansions(mob.zones ?? [])
  const id = expansionOfEra(eraFromTag(mob.eraTag))
  return id === null ? [] : [id]
})

/** A quest's releases: the expansion its banner names when that is later than the base game, else its start zone's, else the banner's. */
export const questExpansions: (quest: { readonly eraTag?: string; readonly startZone?: string }) => readonly ExpansionId[] = perObject((quest: { readonly eraTag?: string; readonly startZone?: string }) => {
  const named = quest.eraTag === undefined ? null : expansionOfEra(eraFromTag(quest.eraTag))
  const base = EXPANSIONS[0].id
  if (named !== null && named !== base) return [named]
  const at = quest.startZone === undefined ? null : zoneExpansion(quest.startZone)
  return at !== null ? [at] : named === null ? [] : [named]
})

/**
 * DOES THIS TAB LEAVE THE ROW OUT: one of its releases is unticked here and none of the others is on
 * offer. An item a classic mob also drops stays with Kunark unticked; a row of no known release stays
 * unless "Unknown era" is unticked.
 */
export function hiddenHere(releases: readonly ExpansionId[], view: EraView): boolean {
  if (view.off.size === 0) return false
  if (releases.length === 0) return view.off.has(UNKNOWN_ERA)
  let out = false
  for (const id of releases) {
    if (view.off.has(id)) out = true
    else if (view.later || expansionCounts(id)) return false
  }
  return out
}

/** Does the tab leave this zone out of its lists? */
export function zoneHiddenHere(zone: string, view: EraView): boolean {
  if (view.off.size === 0) return false
  const id = zoneExpansion(zone)
  return view.off.has(id ?? UNKNOWN_ERA)
}

/** The rows whose zone the tab lists. */
export function listedHere<T extends { readonly zone: string }>(rows: readonly T[], view: EraView): readonly T[] {
  return view.off.size === 0 ? rows : rows.filter((r) => !zoneHiddenHere(r.zone, view))
}

/**
 * The view for a map already on screen: it lists its own mobs though the tab leaves its release out. The
 * lists a zone is picked from are limited; the map you opened, or stand in, still works.
 */
export function onScreenView(zone: string, ask: EraAsk): EraView {
  const view = eraViewOf(ask)
  return zoneHiddenHere(zone, view) ? eraView(view.later) : view
}

/** The same choice for a lookup, which lists what is not out yet (chipped) and leaves out only what is unticked. */
export const lookupView = (view: EraView): EraView => eraView(true, view.off)

/** Is this mob off the tab: not in the game today (unless `later`), or of a release unticked here? */
export function mobHidden(mob: MobRow, ask: EraAsk): boolean {
  const view = eraViewOf(ask)
  return (!view.later && mobOutOfEra(mob)) || hiddenHere(mobExpansions(mob), view)
}
