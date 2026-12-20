// bosses/raidEras.ts — the Raid Targets tab's era panels (Rulers of Kunark, Classic): which era a target is in,
// the panels' order and names, each panel's stored fold, each era's section order, and the voidling line a
// card shows. Pure, so tests read it.

import type { RaidEra, RaidTarget, RaidVoidling } from '@shared/types'
import { VOIDLING_SOURCE_LABEL, raidVoidling, type VoidlingSpot } from '../../../../shared/voidlings'
import { eraFilterChoices } from '../../../../shared/itemEra'
import type { ExpansionId } from '../../../../shared/expansions'

export const RAID_ERAS: readonly RaidEra[] = ['classic', 'kunark']

/** A target's era: absent is Classic, the roster this tab had before Kunark. */
export const targetEra = (t: RaidTarget): RaidEra => t.era ?? 'classic'

/**
 * The panels top to bottom, newest era first (owner, 2026-12-11: the era tabs hid Kunark, "if i didn't see
 * it, others won't"; every era is one collapsible panel on the same page).
 */
export const ERA_PANEL_ORDER: readonly RaidEra[] = ['kunark', 'classic']

export const ERA_LABEL: Record<RaidEra, string> = { classic: 'Classic', kunark: 'Rulers of Kunark' }

/** The retired era-tab choice (`'classic' | 'kunark'`): read by nothing, removed once on the tab's mount. */
export const RETIRED_ERA_KEY = 'eq.bosses.era'

/** One key per era panel. Open is the default and is stored as no key; `'0'` is a folded panel. */
export const eraOpenKey = (era: RaidEra): string => `eq.bosses.eraOpen.${era}`

/** The stored fold: only `'0'` folds, so an absent or foreign value opens the panel. */
export const parseEraOpen = (v: string | null): boolean => v !== '0'

/** The roster split by era, each era's list in roster order; an era with no targets gets an empty list. */
export function byEra<T extends { target: RaidTarget }>(list: readonly T[]): Record<RaidEra, T[]> {
  const out: Record<RaidEra, T[]> = { classic: [], kunark: [] }
  for (const s of list) out[targetEra(s.target)].push(s)
  return out
}

/** Each era's sections in progression order; an unlisted section sorts last. */
export const CATEGORY_ORDER: Record<RaidEra, readonly string[]> = {
  // One section per zone (2026-12-12; until then the first four were one "Open World" section).
  classic: ["Nagafen's Lair", 'Permafrost Keep', 'The Hole', 'Kedge Keep', 'Plane of Fear', 'Plane of Hate', 'Plane of Sky'],
  kunark: ['Lake of Ill Omen', "Karnor's Castle", 'Guardians of the Peak', 'Sebilis', 'Chardok', "Veeshan's Peak"]
}

export function categoryRank(era: RaidEra, category: string): number {
  return CATEGORY_ORDER[era].indexOf(category) + 1 || 99
}

/** The first voidling another roster target in `t`'s zone names (its raid's task is that target's). */
function sameZoneVoidling(t: RaidTarget, spots: readonly VoidlingSpot[], roster: readonly RaidTarget[]): ReturnType<typeof raidVoidling> {
  if (t.zone === undefined) return undefined
  for (const r of roster) {
    if (r.zone !== t.zone || r.name === t.name) continue
    const v = raidVoidling(spots, r.name)
    if (v !== undefined) return v
  }
  return undefined
}

/**
 * The voidling a raid target's entry shows (`roster` = the whole roster, for the same-zone fallback below): the spots' `/loc` for its raid (your log, else a wiki coordinate, else the
 * seed: shared/voidlings.ts) with where it came from, else the target's own `bosses.json` entry (written from the same
 * maintainer log by scrape-bosses.ts; tests keep the two equal).
 */
export function raidVoidlingFor(t: RaidTarget, spots: readonly VoidlingSpot[], roster: readonly RaidTarget[] = []): RaidVoidling | undefined {
  // A boss that is not the raid's own name (Dread, Terror: the Fear raid's task names Cazic Thule) shares
  // the voidling of a roster target in the SAME ZONE that the voidling names (the target's `zone`, not its
  // section; until 2026-12-12 one "Open World" section held four zones). A rule over the roster and the spots, never a boss list.
  const v = raidVoidling(spots, t.name, t.category) ?? sameZoneVoidling(t, spots, roster)
  if (v === undefined) return t.voidling
  return { zone: v.zone, ...(v.loc === undefined ? {} : { loc: v.loc }), source: VOIDLING_SOURCE_LABEL[v.source] }
}

/** `Voidling: The Dreadlands /loc 484, -1854` — the loc in `/loc` order (y, x), rounded; no loc, the zone and "(no /loc yet)". */
export function voidlingLine(v: RaidVoidling): string {
  const at = v.loc === undefined ? ' (no /loc yet)' : ` /loc ${String(Math.round(v.loc[0]))}, ${String(Math.round(v.loc[1]))}`
  return `Voidling: ${v.zone}${at}`
}

/**
 * The short form a dense row has room for: `Voidling /loc -381, -328` when the voidling stands in the
 * target's own zone (Lake of Ill Omen, Sebilis), else the whole `voidlingLine`.
 */
export function voidlingShort(v: RaidVoidling, targetZone: string | undefined): string {
  const bare = (z: string): string => z.replace(/^The /, '').toLowerCase()
  if (targetZone === undefined || v.loc === undefined || bare(v.zone) !== bare(targetZone)) return voidlingLine(v)
  return `Voidling /loc ${String(Math.round(v.loc[0]))}, ${String(Math.round(v.loc[1]))}`
}

/** The panels in play, in panel order: an era whose ladder step the player left out of Preferences > Expansions drops
 *  out (`eraFilterChoices` is the one owner of "ladder eras in play"). */
export function erasInPlay(inPlay: (id: ExpansionId) => boolean): RaidEra[] {
  const choices: readonly string[] = eraFilterChoices(inPlay)
  return ERA_PANEL_ORDER.filter((e) => choices.includes(e))
}
