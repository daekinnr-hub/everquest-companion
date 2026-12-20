// shared/wikiPageEra.ts — THE ERA BANNER A PAGE THE GAPS TAB WRITES, and what it stands on (owner,
// 2026-12-10, War-Hardened Legplates: "this is kunark era why did you give me classic"). The page's own
// era, never the player's and never today's date; and no silent Classic when nothing proves it. In order:
//
//   1. ZONE: a zone the row was seen in (planner/era.ts `zonePageEra`): Kunark when one is a Kunark zone,
//      Classic when one is a classic zone. Proof.
//   2. DATE, when no zone states an era: the row's first sighting against the Kunark launch
//      (`statCaps.KUNARK_LAUNCH`). A row's First is the earliest the app holds: the live log and its
//      archives (logArchive/mergeGaps.ts keeps the earlier first), and for a held item the first
//      inventory export that listed it (gapHeldSeen.ts). Seen BEFORE the launch, it was in the game
//      before Kunark: Classic. First seen AFTER it and never before: Kunark, and a GUESS, since a classic
//      thing met for the first time after the launch reads the same.
//   3. NOTHING (no zone, no readable date): Classic, marked so the Gaps details ask for a pick.
//
// The player's pick (gapEdits.ts `era`) beats all three: Copy and Publish write it (`withEraBanner`).

import { stampMs } from './chatArchive'
import { logStamp } from './gapExtraItems'
import { ERA_LABEL, zonePageEra } from './planner/era'
import { KUNARK_LAUNCH } from './planner/statCaps'
import type { GapRow } from './gaps'
import type { ItemFacts, MobFacts } from './wikiPage'

/** The two eras a page the app writes can carry. */
export type PageEra = 'classic' | 'kunark'

/** What a page's era stands on: a zone, a first sighting before or after the launch, or nothing. */
export type PageEraBasis = 'zone' | 'before' | 'after' | 'none'

export interface PageEraPick {
  era: PageEra
  basis: PageEraBasis
  /** `zone`: the zone that proves it. */
  zone?: string
  /** `before` / `after`: the first sighting, the log's stamp shape (`2026-12-09 20:15:02`). */
  seen?: string
}

/** The era a page carries: its zones first, else when it was first seen, else nothing (Classic). */
export function pickPageEra(zones: readonly string[], firstSeen?: string): PageEraPick {
  const proven = zonePageEra(zones)
  if (proven !== undefined) return { era: proven.era, basis: 'zone', zone: proven.zone }
  const ms = stampMs(firstSeen)
  if (ms === null || firstSeen === undefined) return { era: 'classic', basis: 'none' }
  return ms < KUNARK_LAUNCH.getTime() ? { era: 'classic', basis: 'before', seen: firstSeen } : { era: 'kunark', basis: 'after', seen: firstSeen }
}

/**
 * The row's First, the era's evidence when no zone states one; none for a page the wiki already has
 * (a captured window's update, itemWindowDiff.ts): when it was captured says nothing of when it came.
 */
export function firstSeenOf(row: GapRow): { firstSeen?: string } {
  return row.windowUpdate !== undefined || row.first === '' ? {} : { firstSeen: row.first }
}

/**
 * An item page's era: the zones it dropped, was foraged, sold or handed over in (a giver's zone dates the
 * page but adds no zone category: the wiki's Sealed Sack page has none), else when it was first seen.
 */
export function itemPageEra(f: Pick<ItemFacts, 'drops' | 'foragedIn' | 'soldBy' | 'gifts' | 'firstSeen'>): PageEraPick {
  const zones = [...f.drops.map((d) => d.zone), ...(f.foragedIn ?? []), ...f.soldBy.map((v) => v.zone), ...(f.gifts ?? []).map((g) => g.zone)]
  return pickPageEra(zones, f.firstSeen)
}

/** An NPC or merchant page's era: the zones it was seen in, else when it was first seen. */
export const npcPageEra = (f: Pick<MobFacts, 'zones' | 'firstSeen'>): PageEraPick => pickPageEra(f.zones, f.firstSeen)

/** A guess or nothing at all: the details mark it and ask for a pick. */
export const eraGuessed = (pick: PageEraPick): boolean => pick.basis === 'after' || pick.basis === 'none'

/** `{{Kunark Era}}`: the banner line. */
export const eraBanner = (era: PageEra): string => `{{${ERA_LABEL[era]} Era}}`

/** The banner for a page about these zones: `{{Kunark Era}}` when one is a Kunark zone, `{{Classic Era}}`
 *  when one is a classic zone (owner, 2026-12-08); no zone that states an era, by when it was first seen
 *  (owner, 2026-12-10). */
export function eraBannerFor(zones: readonly string[], firstSeen?: string): string {
  return eraBanner(pickPageEra(zones, firstSeen).era)
}

/** A page's own banner, its first line, as the app writes it. */
const BANNER = /^\{\{(Classic|Kunark) Era\}\}(?=\n|$)/

/** The era of a page's first-line banner; undefined for text that opens with none (lines to add, a redirect). */
export function bannerEraOf(text: string): PageEra | undefined {
  const m = BANNER.exec(text)
  return m === null ? undefined : m[1] === 'Kunark' ? 'kunark' : 'classic'
}

/** The page with its first-line banner set to `era`; text with no banner is returned as it is. */
export function withEraBanner(text: string, era: PageEra): string {
  return bannerEraOf(text) === undefined ? text : text.replace(BANNER, eraBanner(era))
}

/** `2026-12-09 20:15`: a stamp to the minute. */
const minute = (stamp: string): string => stamp.slice(0, 16)

/** The launch's day on this PC's clock. */
const launchDay = (): string => logStamp(KUNARK_LAUNCH.toISOString()).slice(0, 10)

/** The banner and why the app picked it, in the player's words: `{{Kunark Era}}, a guess: ...`. */
const writes = (pick: PageEraPick): string => `${eraBanner(pick.era)}${pick.basis === 'after' ? ', a guess' : ''}: ${basisWhy(pick)}`

/** Why the app picked this era, in the player's words. */
function basisWhy(pick: PageEraPick): string {
  const label = ERA_LABEL[pick.era]
  if (pick.basis === 'zone') return `it was seen in ${pick.zone ?? ''}, a ${label} zone`
  if (pick.basis === 'before') return `first seen ${minute(pick.seen ?? '')}, before the Kunark launch (${launchDay()}), so it was in the game before Kunark`
  if (pick.basis === 'after') {
    return `no zone it was seen in states an era, and it was first seen ${minute(pick.seen ?? '')}, after the Kunark launch (${launchDay()}), never before it in the logs and inventory exports the app has read (a classic thing met for the first time after the launch looks the same)`
  }
  return 'no zone or date says which era, so nothing to go on'
}

/** The caption beside the Classic / Kunark choice, its tooltip, and whether it is a warning. */
export function eraPickWords(pick: PageEraPick, chosen?: PageEra): { caption: string; tip: string; warn: boolean } {
  if (chosen !== undefined) {
    return {
      caption: 'your pick',
      tip: `Your pick: Copy and Publish write ${eraBanner(chosen)}. Without it the app writes ${writes(pick)}. Click ${ERA_LABEL[chosen]} again to drop your pick.`,
      warn: false
    }
  }
  const caption = pick.basis === 'zone' ? `seen in ${pick.zone ?? ''}` : pick.basis === 'before' ? `seen ${(pick.seen ?? '').slice(0, 10)}, before Kunark` : pick.basis === 'after' ? `a guess: first seen ${(pick.seen ?? '').slice(0, 10)}` : 'no zone or date: pick one'
  const keep = eraGuessed(pick) ? ` Click ${ERA_LABEL[pick.era]} to keep it, or the other era to change it.` : ' Click the other era to change it.'
  return { caption, tip: `Copy and Publish write ${writes(pick)}.${keep}`, warn: eraGuessed(pick) }
}
