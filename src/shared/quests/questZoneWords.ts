// shared/quests/questZoneWords.ts — a step that can be done in several zones, in words (owner, 2026-12-16: the overlay's
// This zone switch hid Monk Headband Quests' "Loot Gnoll Pup Scalp" in Blackburrow, the wiki's zone being "Various").
// Pure and free of the zone tables, so the overlay window reads it too. Which zones: questZone.ts.

/** Where a step happens: its zone, or every zone it can be done in. */
export interface QuestZoneNames {
  /** the one zone, or the first named of several; absent when no one zone is the step's own */
  zone?: string
  /** every zone, when there are several (or one known of more) */
  zones?: string[]
  /** the data names more places than it lists */
  zonesMore?: true
}

/** Every zone, the first named first. */
export const questZoneList = (z: QuestZoneNames): string[] => z.zones ?? (z.zone === undefined || z.zone === '' ? [] : [z.zone])

/** Only the zone fields of a node, a row or a source. */
export const questZonesOf = (z: QuestZoneNames): QuestZoneNames => ({
  ...(z.zone === undefined ? {} : { zone: z.zone }),
  ...(z.zones === undefined ? {} : { zones: z.zones }),
  ...(z.zonesMore === true ? { zonesMore: true as const } : {})
})

/** The longest short form that still names two zones. */
export const QUEST_ZONES_SHORT_MAX = 40

/** " and 3 more", " and more" when the rest is not known, or ''. */
function tail(left: number, more: boolean): string {
  if (more) return ' and more'
  return left > 0 ? ` and ${String(left)} more` : ''
}

/** "Blackburrow", "Blackburrow, Qeynos Hills and 2 more", "Eastern Plains of Karana and 4 more"; '' with no zone. At
 *  most `names` are named (two, where they fit a row). Never "+2": the owner read "+123" as 123 looted (2026-12-06). */
export function questZonesShort(z: QuestZoneNames, names = 2): string {
  const list = questZoneList(z)
  const words = (n: number): string => list.slice(0, n).join(', ') + tail(list.length - n, z.zonesMore === true)
  if (list.length === 0) return ''
  const wide = words(Math.min(names, list.length))
  return wide.length <= QUEST_ZONES_SHORT_MAX ? wide : words(1)
}

/** Every zone in words, for a hover. */
export function questZonesFull(z: QuestZoneNames): string {
  const list = questZoneList(z)
  return list.length === 0 ? '' : list.join(', ') + tail(0, z.zonesMore === true)
}
