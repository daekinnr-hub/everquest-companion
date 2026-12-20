// METER RANK — the one order every damage meter's rows take: highest DPS first, the bigger total
// breaking a tie (owner, 2026-12-08: "it should not be total damage, it should be by DPS";
// requirements combat-meters row). A row's `dps` is over its own attacking time, so a source that
// joined late or a pair whose pet fought longer ranks on how hard it hit, not on how long.
//
// Bar widths follow the same measure: a row's rate against the top row's, so the longest bar is
// the first row. The total stays printed beside the rate; only the order and the widths moved.
//
// IN SHARED, NOT THE RENDERER, because ranking is list derivation over domain rows, which the
// renderer may not do (config/eslint/eslint.domainMunging.mjs).

/** A row that can be ranked: its rate and the total behind it. */
export interface Rated {
  dps: number
  total: number
}

/** Sort comparator: higher rate first, then the higher total. */
export function byRate(a: Rated, b: Rated): number {
  return b.dps - a.dps || b.total - a.total
}

/** A rate as a bar width (0..100) against the top rate; nothing to draw when nobody hit. */
export function rateWidth(dps: number, top: number): number {
  return top > 0 ? (dps / top) * 100 : 0
}

/** The highest rate in a list, 0 when it is empty. */
export function topRate(rows: readonly Rated[]): number {
  return rows.reduce((m, r) => Math.max(m, r.dps), 0)
}

/**
 * The rows ranked by rate with `pct` re-based on the top row's rate. Rows already in that order
 * with those widths come back BY REFERENCE, so a list that needs nothing churns no memo downstream.
 */
export function rankByRate<T extends Rated & { pct: number }>(rows: T[]): T[] {
  const sorted = [...rows].sort(byRate)
  const top = topRate(sorted)
  const same = sorted.every((r, i) => r === rows[i] && Math.abs(r.pct - rateWidth(r.dps, top)) < 1e-9)
  return same ? rows : sorted.map((r) => ({ ...r, pct: rateWidth(r.dps, top) }))
}
