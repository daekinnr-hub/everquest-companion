// shared/guideJourneyTime.ts — the run's time per zone and level band, for the Leveling guide's
// "Current trio & journey" (PR #25, alathon). ONE pass over the rows builds every zone's bands with
// solo and group apart (`journeyBands`); the grid's cell times, the band totals and the range's
// time table are all read from that one map. Time is never dropped by a rate minimum, so an
// unfinished level and a zone with no ranked rate still show their time. Pure.

import { farmRange, type GroupBy, type GuideData, type GuidePick } from './levelingGuide'

export interface SideHours {
  S: number
  G: number
}

/** zone -> band -> solo and group hours */
export type JourneyBands = ReadonlyMap<string, ReadonlyMap<string, SideHours>>

export interface GuideJourneyTimeRow {
  zone: string
  hours: number
  soloHours: number
  groupHours: number
}

const pickHours = (h: SideHours, pick: GuidePick): number => (pick === 'S' ? h.S : pick === 'G' ? h.G : h.S + h.G)

/** Every zone's bands, solo and group apart, in one walk of the rows' hours. */
export function journeyBands(data: GuideData, by: GroupBy): JourneyBands {
  const zones = new Map<string, Map<string, SideHours>>()
  for (const [zone, level, mode, hours] of data.gold) {
    if (!(hours > 0)) continue
    const col = farmRange(level, by)
    const bands = zones.get(zone) ?? new Map<string, SideHours>()
    const h = bands.get(col) ?? { S: 0, G: 0 }
    h[mode] += hours
    bands.set(col, h)
    zones.set(zone, bands)
  }
  return zones
}

/** Per zone, per band, the hours of the Solo / Group / Either pick: the grid's cell times. */
export function guideJourneyHours(bands: JourneyBands, pick: GuidePick): ReadonlyMap<string, ReadonlyMap<string, number>> {
  const out = new Map<string, Map<string, number>>()
  for (const [zone, cols] of bands) {
    const row = new Map<string, number>()
    for (const [col, h] of cols) {
      const hours = pickHours(h, pick)
      if (hours > 0) row.set(col, hours)
    }
    if (row.size > 0) out.set(zone, row)
  }
  return out
}

/** Each band's summed hours over the zones shown: the heads' totals. */
export function guideJourneyTotals(zones: ReturnType<typeof guideJourneyHours>): ReadonlyMap<string, number> {
  const totals = new Map<string, number>()
  for (const cols of zones.values()) {
    for (const [col, hours] of cols) totals.set(col, (totals.get(col) ?? 0) + hours)
  }
  return totals
}

/** One band's zones with their time, by name, and the band's total: the range's time table. */
export function guideJourneyTime(bands: JourneyBands, col: string, pick: GuidePick): { hours: number; rows: GuideJourneyTimeRow[] } {
  const rows: GuideJourneyTimeRow[] = []
  for (const [zone, cols] of bands) {
    const h = cols.get(col)
    if (h === undefined) continue
    const hours = pickHours(h, pick)
    if (hours > 0) rows.push({ zone, hours, soloHours: h.S, groupHours: h.G })
  }
  rows.sort((a, b) => a.zone.localeCompare(b.zone))
  return { hours: rows.reduce((sum, row) => sum + row.hours, 0), rows }
}

/** A new run can have time before its first finished level gives a rate row: the first band with time. */
export function guideJourneyTimeColumn(bands: JourneyBands, columns: readonly string[], stored: string | null): string | null {
  if (stored === '') return null
  if (stored !== null && columns.includes(stored)) return stored
  const active = new Set([...bands.values()].flatMap((cols) => [...cols.keys()]))
  return columns.find((column) => active.has(column)) ?? columns[0] ?? null
}

/** Empty string keeps an explicit deselection; null keeps the automatic first choice. */
export function toggleGuideColumn(current: string | null, clicked: string): string {
  return current === clicked ? '' : clicked
}

/**
 * The range a heatmap click leaves picked. A range head toggles (a second click closes the range's
 * details); a cell only ever picks its range, never closes it (owner, 2026-12-07: "fix it so the
 * CELL doesn't close the details on click").
 */
export function guideColumnAfterClick(current: string | null, clicked: string, from: 'head' | 'cell'): string {
  return from === 'head' ? toggleGuideColumn(current, clicked) : clicked
}
