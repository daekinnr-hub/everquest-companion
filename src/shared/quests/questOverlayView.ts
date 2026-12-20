// shared/quests/questOverlayView.ts — the quest overlay's two switches over the rows the main window
// wrote (plan D30: "they can sort by what's next, or, what's closest zone, and have a ready (like if
// there is a gold or faction or item needed it won't show it if you don't have that thing)"). Pure;
// the overlay draws what this returns (eqc/no-domain-munging).
//
//   Next          one list in the plan's order (questOpenSteps: ready first, do-first columns first)
//   Closest zone  zone groups: the player's zone first, then by how many zones away where the map
//                 files connect them (`hops`), then the rest by zone name; a step with no zone last
//   Ready         on (the default since 2026-12-02), a step is hidden while it lacks something the app KNOWS is missing (an item not
//                 held at its count, a standing not reached, a sub-quest not done). Coin and a
//                 standing with no faction export cannot be judged: such a step stays, marked "?"
//                 (`questStepReady(lacks, false)`). A step ticked from the overlay stays too.
//   Focus         on, only the current step and the next two in the chosen sort, after Ready (owner,
//                 2026-12-02: "add a FOCUS chip/button that shows only the current step + next 2. Show
//                 all by default"; Malkil: "the current step (or concurrent steps) and the next 2 step
//                 (or concurrent steps), with a way to show which steps are concurrent with each
//                 other"). Steps that can be done at the same time (one `set`: the page's any-order
//                 number, or siblings under one hand-in) count as ONE step and are drawn bracketed
//                 together (`together`); "N more after these" says what Focus leaves out.

import { caredHurts, marksLoud, type QuestNodeMarks } from './questMarks'
import type { QuestOverlayRow } from './questOverlay'
import { questWarnShort } from './questPageWarns'
import { questZonesShort } from './questZoneWords'
import { questStepReady, type QuestLack } from './questReady'

export type QuestOverlaySort = 'next' | 'zone'

/** A row as drawn: Focus brackets the steps that go together. */
export interface QuestOverlayViewRow extends QuestOverlayRow {
  /** its place in a run of steps that can be done at the same time (Focus only; runs of 2 or more) */
  together?: 'first' | 'mid' | 'last'
  /** how many steps that run holds */
  togetherSize?: number
}

export interface QuestOverlayGroup {
  /** absent: the Next list (no header), or the steps with no zone */
  zone?: string
  /** the header: "West Freeport · here", "East Commonlands · 1 zone away", "No fixed zone"; '' for Next */
  label: string
  rows: QuestOverlayViewRow[]
}

export interface QuestOverlayView {
  groups: QuestOverlayGroup[]
  /** rows the Ready switch hid */
  hidden: number
  /** open rows Focus left out (after Ready) */
  later: number
  /** rows shown */
  shown: number
  /** with This zone on: open steps with no fixed zone, left out */
  noZone: number
  /** open steps in the plan, Ready aside (the header's count) */
  open: number
}

const fold = (z: string | undefined): string => (z ?? '').trim().toLowerCase()

/** A row in the player's zone: the publisher's hop count says 0 (the map tables' names through
 *  `zoneEntryFor`, so "Mistmoore" and "Castle Mistmoore" are one), else the zone names agree, any of
 *  them for a step of several zones. An item row's zones are where the item is got (its drops and
 *  vendors), so a source here counts as here. */
export function questRowHere(row: Pick<QuestOverlayRow, 'zone' | 'zones' | 'hops'>, here: string): boolean {
  return row.hops === 0 || [row.zone, ...(row.zones ?? [])].some((z) => z !== undefined && fold(z) === fold(here))
}

/** The row's place under its words: its zone, the nearest of several first ("Blackburrow, Qeynos Hills and 2 more"), with
 *  how the item is got there when the words name no source of it there ("Misty Thicket and 7 more · drops from A bat"). */
export function questOverlayPlaceLine(row: Pick<QuestOverlayRow, 'zone' | 'zones' | 'zonesMore' | 'at'>): string {
  return row.at === undefined ? questZonesShort(row) : `${questZonesShort(row, 1)} · ${row.at}`
}

/** Shown under Ready: nothing known to be missing (an unknown alone does not hide it). */
export function questOverlayRowReady(row: Pick<QuestOverlayRow, 'state' | 'lacks'>): boolean {
  return row.state === 'done' || questStepReady(row.lacks, false)
}

/** The row's own "?": something it needs cannot be judged (coin; a standing with no faction export)
 *  that no needs icon already shows as its "?" diamond. */
export const questOverlayRowUnknown = (row: Pick<QuestOverlayRow, 'lacks' | 'marks'>): boolean =>
  row.lacks.some((l) => l.unknown === true && (l.kind !== 'standing' || row.marks.needs.length === 0))

/** How many things the row is known to lack (unknowns are the "?"). */
export const questOverlayMissing = (row: Pick<QuestOverlayRow, 'lacks'>): number => row.lacks.filter((l) => l.unknown !== true).length

/** The row's own count is short: "1 / 4", or "x of N in hand" with x < N (drawn in the short colour). */
export function questOverlayShort(row: Partial<Pick<QuestOverlayRow, 'inHand' | 'short'>>): boolean {
  if (row.short === true) return true
  const m = row.inHand === undefined ? null : /^(\d+) of (\d+)/.exec(row.inHand)
  return m !== null && Number(m[1]) < Number(m[2])
}

/** "Bat Wing 0 / 2" -> "Bat Wing". */
const lackName = (label: string): string => label.replace(/\s+\d+\s*\/\s*\d+$/, '')

/** One lack in the row's few words: "first: Kill Lord Grimrot", "need: Bat Wing", "spawn first", "needs Heretics Warmly". */
function lackWords(l: QuestLack): string {
  if (l.first !== undefined) return `first: ${l.first}`
  if (l.kind === 'spawn') return 'spawn first'
  if (l.kind === 'standing') return `needs ${l.label.replace(/\s*\(.*$/, '')}`
  if (l.kind === 'step') return `first: ${l.label}`
  return `need: ${lackName(l.label)}`
}

/** The row's own "?" in a word: what it needs that the app cannot check ("coin?", "faction?"); '' when none. The
 *  card says which ("Cannot tell: 500 platinum") (owner, 2026-12-05: a bare "?" said nothing). */
export function questOverlayUnknownWord(row: Pick<QuestOverlayRow, 'lacks' | 'marks'>): string {
  if (!questOverlayRowUnknown(row)) return ''
  return row.lacks.some((l) => l.unknown === true && l.kind === 'coin') ? 'coin?' : 'faction?'
}

/**
 * What a waiting row lacks, said in place of "lacks 1" (owner, 2026-12-05): the first known lack in words, "+N"
 * for the rest. Nothing while the row's own count already says it is short ("0 of 2 in hand", "1 / 4"): the tag
 * speaks once the count is whole ("2 of 2 in hand" + "first: Right-click ...") or the row has none.
 */
export function questOverlayLackTag(row: Pick<QuestOverlayRow, 'lacks'> & Partial<Pick<QuestOverlayRow, 'inHand' | 'short'>>): string {
  if (questOverlayShort(row)) return ''
  const [first, ...rest] = row.lacks.filter((l) => l.unknown !== true)
  if (first === undefined) return ''
  return rest.length > 0 ? `${lackWords(first)} +${String(rest.length)}` : lackWords(first)
}

/**
 * The row's say lines as visible text under its words (owner, 2026-12-08, the Shaman Epic's lesser spirit: "why doesn't
 * our quest step say these?"; no tooltips on overlays, JOS-358): `say: "Hail, a lesser spirit" › "Yes" › "He
 * threatened my life"`, in the order the NPC wants them. '' when the row says nothing, or its words already show every
 * line (`Talk to Brother Balatin (say "I follow ...")`).
 */
export function questOverlaySayLine(row: Pick<QuestOverlayRow, 'verb'> & Partial<Pick<QuestOverlayRow, 'says'>>): string {
  const says = row.says ?? []
  const verb = row.verb.toLowerCase()
  if (says.length === 0 || says.every((s) => verb.includes(s.toLowerCase()))) return ''
  return `say: ${says.map((s) => `"${s}"`).join(' › ')}`
}

/**
 * A hand-in's follow-up talk's lead-in as visible text (owner, 2026-12-08, Bondl Felligan: "turn in, and then the
 * messages, or at least show me the messages"; no tooltips on overlays, JOS-358): `After the hand-in: Wait for him to
 * move and follow him out of the sewers. ...`. '' when the row has none.
 */
export function questOverlayAfterLine(row: Partial<Pick<QuestOverlayRow, 'after'>>): string {
  return row.after === undefined || row.after.trim() === '' ? '' : `${QUEST_AFTER_GIVE_TITLE}: ${row.after}`
}

/** The step's walkthrough warnings as one short visible line (owner 2026-12-08: he left Ooglyn's wait spot because no step
 *  said not to; no tooltips on overlays): `⚠ Don't move: NPCs will try to lure you away (+2 more)`. '' when none. */
export function questOverlayWarnLine(row: Partial<Pick<QuestOverlayRow, 'warns' | 'waitShort'>>): string {
  // a timed run's length first, inline (`⚠ ~1 hour · Stand completely still ...`, owner 2026-12-08)
  const short = [row.waitShort ?? '', questWarnShort(row.warns)].filter((x) => x !== '').join(' · ')
  return short === '' ? '' : `⚠ ${short}`
}

/** The heading of a hand-in's follow-up lead-in, on the step panel, the step list and the overlay. */
export const QUEST_AFTER_GIVE_TITLE = 'After the hand-in'

/** The loud stripe down a row's left: a danger (dashed) beats a faction lowered (solid); else none. */
export function questOverlayStripe(marks: QuestNodeMarks): 'danger' | 'hurts' | null {
  if (!marksLoud(marks)) return null
  if (marks.danger !== undefined) return 'danger'
  return caredHurts(marks).length > 0 ? 'hurts' : null
}

/** How far a zone is, for the sort: here 0, else its hops, else after every known distance. */
function distance(rows: readonly QuestOverlayRow[], zone: string | undefined, here: string | undefined): number {
  if (zone === undefined) return Number.POSITIVE_INFINITY
  if (here !== undefined && fold(zone) === fold(here)) return 0
  const hops = rows.find((r) => r.hops !== undefined)?.hops
  return hops ?? Number.MAX_SAFE_INTEGER
}

function groupLabel(zone: string | undefined, d: number): string {
  if (zone === undefined) return 'No fixed zone'
  if (d === 0) return `${zone} · here`
  if (d === Number.MAX_SAFE_INTEGER) return zone
  return `${zone} · ${String(d)} ${d === 1 ? 'zone' : 'zones'} away`
}

/** Done rows sink to the end of their list; the rest keep the order they came in. */
const doneLast = (rows: readonly QuestOverlayRow[]): QuestOverlayRow[] => [...rows.filter((r) => r.state !== 'done'), ...rows.filter((r) => r.state === 'done')]

function zoneGroups(rows: readonly QuestOverlayRow[], here: string | undefined): QuestOverlayGroup[] {
  const by = new Map<string, QuestOverlayRow[]>()
  for (const r of rows) {
    const k = fold(r.zone)
    const list = by.get(k)
    if (list) list.push(r)
    else by.set(k, [r])
  }
  return [...by.values()]
    .map((list) => {
      const zone = list[0]?.zone
      const d = distance(list, zone, here)
      return { zone, d, rows: doneLast(list) }
    })
    .sort((a, b) => a.d - b.d || (a.zone ?? '').localeCompare(b.zone ?? ''))
    .map(({ zone, d, rows: list }) => ({ ...(zone === undefined ? {} : { zone }), label: groupLabel(zone, d), rows: list }))
}

/** How many steps Focus shows: the current one and the next two (a set of concurrent steps is one). */
export const QUEST_FOCUS_STEPS = 3

/** The open rows in the order the sort draws them. */
function drawOrder(rows: readonly QuestOverlayRow[], sort: QuestOverlaySort, here: string | undefined): QuestOverlayRow[] {
  return sort === 'zone' ? zoneGroups(rows, here).flatMap((g) => g.rows) : doneLast(rows)
}

/** Focus: the first `n` steps in draw order, each step with every open row it can be done together
 *  with, those rows brought together at the first one's place; then the rows ticked from the overlay. */
export function questFocusRows(ordered: readonly QuestOverlayRow[], n = QUEST_FOCUS_STEPS): QuestOverlayRow[] {
  const open = ordered.filter((r) => r.state !== 'done')
  const units = new Map<string, QuestOverlayRow[]>()
  for (const r of open) {
    const k = r.set ?? `k:${r.key}`
    const unit = units.get(k)
    if (unit !== undefined) unit.push(r)
    else if (units.size < n) units.set(k, [r])
  }
  return [...[...units.values()].flat(), ...ordered.filter((r) => r.state === 'done')]
}

/** Mark each run of 2 or more neighbouring open rows sharing a `set`: first, mid, last. */
function bracketed(rows: readonly QuestOverlayRow[]): QuestOverlayViewRow[] {
  const out: QuestOverlayViewRow[] = rows.map((r) => ({ ...r }))
  let i = 0
  while (i < out.length) {
    const set = out[i].set
    let j = i + 1
    while (set !== undefined && out[i].state !== 'done' && j < out.length && out[j].set === set && out[j].state !== 'done') j++
    if (j - i >= 2) for (let x = i; x < j; x++) Object.assign(out[x], { together: x === i ? 'first' : x === j - 1 ? 'last' : 'mid', togetherSize: j - i })
    i = j
  }
  return out
}

/** The rows as the overlay draws them under its switches; `here` is the player's zone; `onlyHere` is
 *  This zone (applied first, then Ready, then Focus). */
export function questOverlayView(all: readonly QuestOverlayRow[], o: { sort: QuestOverlaySort; ready: boolean; focus?: boolean; here?: string; onlyHere?: boolean }): QuestOverlayView {
  const here = o.onlyHere === true ? o.here : undefined
  const rows = here === undefined ? all : all.filter((r) => questRowHere(r, here))
  const noZone = here === undefined ? 0 : all.filter((r) => r.state !== 'done' && r.zone === undefined).length
  const kept = o.ready ? rows.filter(questOverlayRowReady) : [...rows]
  const hidden = rows.length - kept.length
  const shownRows = o.focus === true ? questFocusRows(drawOrder(kept, o.sort, o.here)) : kept
  const later = kept.length - shownRows.length
  const groups: QuestOverlayGroup[] =
    o.sort === 'zone' ? zoneGroups(shownRows, o.here).map((g) => ({ ...g, rows: o.focus === true ? bracketed(g.rows) : g.rows })) : shownRows.length === 0 ? [] : [{ label: '', rows: o.focus === true ? bracketed(shownRows) : doneLast(shownRows) }]
  return { groups, hidden, later, shown: shownRows.length, open: all.filter((r) => r.state !== 'done').length, noZone }
}

/** The footer line under the list: "7 more not ready", "4 more after these", both, or ''. */
export function questOverlayHiddenText(hidden: number, later = 0): string {
  return [later > 0 ? `${String(later)} more after these` : '', hidden > 0 ? `${String(hidden)} more not ready` : ''].filter((s) => s !== '').join(' · ')
}

/** The title bar's count: "23 to do", or "11 of 23" while Ready hides some; absent with none open. */
export function questOverlayTail(v: Pick<QuestOverlayView, 'open' | 'shown' | 'hidden'>, ready: boolean): string | undefined {
  if (v.open === 0) return undefined
  return ready && v.hidden > 0 ? `${String(v.open - v.hidden)} of ${String(v.open)}` : `${String(v.open)} to do`
}

/** The stored sort, rebuilt rather than trusted (absent: Next). */
export function readQuestOverlaySort(v: unknown): QuestOverlaySort {
  return v === 'zone' ? 'zone' : 'next'
}

export interface QuestOverlayKnobs {
  sort: QuestOverlaySort
  /** hide steps that lack something known */
  ready: boolean
  /** the current step and the next two only */
  focus: boolean
  /** the Status section: the newest quest item events */
  status: boolean
  /** This zone: only the steps in the player's zone (owner, 2026-12-02) */
  here: boolean
  /** quest pages folded to their header in the tree */
  collapsed: string[]
  /** quest pages whose held-back steps the player opened from the header (Ready on) */
  revealed: string[]
}

/** The overlay's stored switches with their defaults: Next; Ready ON (owner, 2026-12-02, "as in
 *  available to get, sure"); Focus off ("Show all by default"); Status on (the section "which the
 *  player can enable/disable"; it is silent and small). A stored pick stands. */
const pageList = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).filter((p): p is string => typeof p === 'string') : [])

export function readQuestOverlayKnobs(raw: { sort?: unknown; ready?: unknown; focus?: unknown; status?: unknown; here?: unknown; collapsed?: unknown; revealed?: unknown } | undefined): QuestOverlayKnobs {
  return { sort: readQuestOverlaySort(raw?.sort), ready: raw?.ready !== false, focus: raw?.focus === true, status: raw?.status !== false, here: raw?.here === true, collapsed: pageList(raw?.collapsed), revealed: pageList(raw?.revealed) }
}

/** A remembered page list less the pages that left the plan (`plan`: the tree's quest pages); the same
 *  list when nothing left, so the caller can skip the write. */
export function prunedPages(list: readonly string[], plan: ReadonlySet<string>): readonly string[] {
  const kept = list.filter((p) => plan.has(p))
  return kept.length === list.length ? list : kept
}

/** The collapsed list with one quest folded or opened. */
export function toggledCollapsed(collapsed: readonly string[], page: string): string[] {
  return collapsed.includes(page) ? collapsed.filter((p) => p !== page) : [...collapsed, page]
}

/** The line the body shows when it has no row to draw; '' when it has rows. */
export function questOverlayEmptyText(p: { loaded: boolean; noCharacter?: boolean; plan: number; rows: number; shown: number }): string {
  if (p.noCharacter === true) return 'No character yet. Play with logging on and this fills in.'
  if (!p.loaded) return 'Loading your quests…'
  if (p.plan === 0) return 'Add quests to your plan in the Quests tab.'
  if (p.rows === 0) return 'Everything in your plan is done.'
  return p.shown === 0 ? 'Nothing ready right now.' : ''
}
