// inventory/loadoutWords.ts — every sentence the Inventory tab says about loadouts (fork #43), in one place so the
// warnings the owner asked for read the same on the card, in the list and on the hover (tests/loadoutGear.test.mts
// pins them). Pure: dates through lib/formatDate.

import { SHEET_SLOTS } from '../../../../shared/characterSheet'
import { classLabel, isSocketSlot, staleDaysOf, staleReason, unfiledLoadouts, type Loadout, type LoadoutGearState, type LoadoutTag, type PendingExport } from '../../../../shared/loadoutGear'
import type { LoadoutGuess } from '../../../../shared/loadoutGuess'
import { BETA_WORD } from '../../../../shared/navRail'
import { formatAge, formatDateTime } from '../../lib/formatDate'

/** On every pending card (owner, 2026-12-18: "make sure there are warnings"). */
export const PENDING_WARNING = "Check this is the loadout you're wearing. The app can't see loadout swaps."

/** Beside the tags: where they come from, and that the app touches nothing. */
export const TAGS_NOTE = 'Tags come from your last export of each loadout. Before destroying an item, check it in game. The app never deletes or moves anything.'

/** A loadout with no export filed under it yet. */
export const NO_SNAPSHOT = 'No export filed yet, so none of its gear is tagged.'

/** The feature's beta mark (owner, 2026-12-18: "make sure it's listed as in beta"), the app's quiet "(beta)". */
export const BETA_MARK = `(${BETA_WORD})`

/** How to give a loadout its gear. */
export const HOW_TO_FILE = 'To save a loadout\'s gear: switch to it in game, type /who, then /outputfile inventory, and file the export here.'

const SLOT_LABEL = new Map(SHEET_SLOTS.map((s) => [s.id, s.label]))
/** A slot as the player says it: `Head`, and a socket in it `Head socket`. */
export function slotLabel(id: string): string {
  if (!isSocketSlot(id)) return SLOT_LABEL.get(id) ?? id
  const cell = id.slice(0, id.indexOf('/'))
  return `${SLOT_LABEL.get(cell) ?? cell} socket`
}

/** "export of 12/18/2026, 12:40:00 AM (2d ago)": when the snapshot was taken, so a stale one reads stale. */
export const asOf = (at: number, now: number): string => `export of ${formatDateTime(at)} (${formatAge(at, now)})`

/** A loadout's name with its classes and race, as the `/who` behind its last export spelled them. */
export function loadoutTitle(l: Loadout): string {
  const who = [classLabel(l.classes), l.race ?? ''].filter((w) => w !== '').join(', ')
  return who === '' ? l.name : `${l.name} (${who})`
}

/** The stale warning for a loadout's snapshot, or null (older than an unfiled export of its classes, or the character's days). */
export function staleWords(state: LoadoutGearState, l: Loadout, now: number): string | null {
  const why = staleReason(state, l, now)
  if (why === null) return null
  if (why.kind === 'newer') return `Check: an unfiled export of ${classLabel(l.classes)} from ${formatDateTime(why.at)} is newer.`
  return `Check: ${String(why.days)} days old (stale after ${String(staleDaysOf(state))}).`
}

/** What a pending card says about the classes behind the export: its `/who`, the guessed classes, or neither. */
export function whoWords(p: PendingExport): string {
  if (p.who === undefined) return 'No /who of yours found before this export, and your log did not show its classes.'
  if (p.who.guessed === true) return `Classes guessed from your log, no /who found: ${classLabel(p.who.classes)}.`
  const race = p.who.race === undefined ? '' : `, ${p.who.race}`
  const gap = Math.max(0, p.at - p.who.at)
  const when = gap < 90_000 ? 'just before it' : `${formatAge(p.who.at, p.at).replace(' ago', '')} before it`
  return `/who ${when}: ${classLabel(p.who.classes)}${race}.`
}

/** "2 of 21 slots" (worn items and the exaltations and ornaments in them). */
const slotsOf = (n: number, of: number): string => `${String(n)} of ${String(of)} slot${of === 1 ? '' : 's'}`

/** Why the card pre-selected what it did, and how far the nearest loadout's gear is when that was too far to pick it. */
export function guessWords(g: LoadoutGuess, state: LoadoutGearState): string {
  const name = (id: string): string => state.loadouts.find((l) => l.id === id)?.name ?? 'that loadout'
  if (g.kind === 'gear') return g.differ === 0 ? `Picked because all ${String(g.of)} slots match ${name(g.id)}'s last export.` : `Picked because only ${slotsOf(g.differ, g.of)} differ from ${name(g.id)}'s last export.`
  const far = g.closest === undefined ? '' : ` ${slotsOf(g.closest.differ, g.closest.of)} differ from ${name(g.closest.id)}'s last export.`
  if (g.kind === 'who') return `Picked because the classes match ${name(g.id)}.${far}`
  return `No saved loadout matches, so a new one is suggested.${far}`
}

/** The class check's warning: a worn item none of the loadout's classes can wear (owner: "if the items don't match the classes"). */
export function unwearableWords(items: readonly string[], classes: readonly string[]): string | null {
  if (items.length === 0) return null
  const what = items.length === 1 ? items[0] : `${items[0]} and ${String(items.length - 1)} more`
  return `${what} can't be worn by ${classLabel(classes)}. Is this the right loadout?`
}

/**
 * The hover of an Equipped in cell: who wears it, how many they wear against how many the player holds, how old each
 * look is and any stale warning, who was not checked, and the note.
 */
export function loadoutsHover(it: { loadouts?: readonly LoadoutTag[]; heldTotal?: number }, state: LoadoutGearState, now: number): string | undefined {
  if (state.loadouts.length === 0) return undefined
  const byId = new Map(state.loadouts.map((l) => [l.id, l]))
  const tags = it.loadouts ?? []
  const worn = tags.map((t) => {
    const l = byId.get(t.id)
    const stale = l === undefined ? null : staleWords(state, l, now)
    const where = [...new Set(t.slots.map(slotLabel))].join(', ')
    const counts = `${t.label} wears ${String(t.slots.length)} · you hold ${String(it.heldTotal ?? t.slots.length)}`
    return `${t.classes === '' ? t.label : `${t.label} (${t.classes})`}: ${where}, ${asOf(t.at, now)}. ${counts}${stale === null ? '' : `. ${stale}`}`
  })
  const unchecked = unfiledLoadouts(state).map((l) => `${l.name}: not checked. ${NO_SNAPSHOT}`)
  const head = worn.length > 0 ? ['Equipped in these loadouts, as their last export showed:', ...worn] : ['No saved loadout had it equipped in its last export.']
  return [...head, ...unchecked, '', TAGS_NOTE].join('\n')
}
