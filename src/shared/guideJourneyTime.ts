import { farmRange, type GroupBy, type GuideData, type GuidePick } from './levelingGuide'

export interface GuideJourneyTimeRow {
  zone: string
  hours: number
  soloHours: number
  groupHours: number
}

/** Actual active duration, including unfinished levels; rate minimums never discard time. */
export function guideJourneyTime(data: GuideData, col: string, by: GroupBy, pick: GuidePick): {
  hours: number
  rows: GuideJourneyTimeRow[]
} {
  const zones = new Map<string, GuideJourneyTimeRow>()
  for (const [zone, level, mode, hours] of data.gold) {
    if (farmRange(level, by) !== col) continue
    const row = zones.get(zone) ?? { zone, hours: 0, soloHours: 0, groupHours: 0 }
    if (mode === 'S') row.soloHours += hours
    else row.groupHours += hours
    zones.set(zone, row)
  }
  const rows = [...zones.values()]
  for (const row of rows) {
    row.hours = pick === 'S' ? row.soloHours : pick === 'G' ? row.groupHours : row.soloHours + row.groupHours
  }
  const selected = rows.filter((row) => row.hours > 0).sort((a, b) => a.zone.localeCompare(b.zone))
  return { hours: selected.reduce((sum, row) => sum + row.hours, 0), rows: selected }
}

/** A new run can have active time before its first completed level supplies a rate row. */
export function guideJourneyTimeColumn(data: GuideData, columns: readonly string[], by: GroupBy, stored: string | null): string | null {
  if (stored === '') return null
  if (stored !== null && columns.includes(stored)) return stored
  const active = new Set(data.gold.filter((row) => row[3] > 0).map((row) => farmRange(row[1], by)))
  return columns.find((column) => active.has(column)) ?? columns[0] ?? null
}

/** Per-zone, per-band active hours, independent of whether a rate can be ranked. */
export function guideJourneyHours(data: GuideData, by: GroupBy, pick: GuidePick): ReadonlyMap<string, ReadonlyMap<string, number>> {
  const zones = new Map<string, Map<string, number>>()
  for (const [zone, level, mode, hours] of data.gold) {
    if (hours <= 0 || (pick !== 'A' && mode !== pick)) continue
    const col = farmRange(level, by)
    const bands = zones.get(zone) ?? new Map<string, number>()
    bands.set(col, (bands.get(col) ?? 0) + hours)
    zones.set(zone, bands)
  }
  return zones
}

/** Sum the same mode-filtered zone hours shown in the grid, before duration formatting. */
export function guideJourneyTotals(zones: ReturnType<typeof guideJourneyHours>): ReadonlyMap<string, number> {
  const totals = new Map<string, number>()
  for (const bands of zones.values()) {
    for (const [col, hours] of bands) totals.set(col, (totals.get(col) ?? 0) + hours)
  }
  return totals
}

/** Empty string preserves an explicit deselection; null retains the automatic initial choice. */
export function toggleGuideColumn(current: string | null, clicked: string): string {
  return current === clicked ? '' : clicked
}
