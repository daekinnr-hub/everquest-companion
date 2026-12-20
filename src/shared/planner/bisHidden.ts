// planner/bisHidden.ts — WHAT THE BEST IN SLOT SHEET'S SWITCHABLE RULE KEEPS OFF (owner, 2026-12-15: "we need to make
// sure nothing is ever hidden if we don't have a filter to bring it back"). The sheet's row gate (`bisSheet.bisAdmits`)
// drops items for other deities behind the Deity switch; this counts what that rule alone hides, for the "N hidden:
// <reason> · Show" line beside it (AGENTS.md "UI conventions"). Replaced items are not counted: they are removed data,
// never offered and never switched back (owner, 2026-12-15: "we don't need a filter and we never want to see replaced
// items").

import { deityFits } from './deity'
import type { GearRow } from './gear'
import { bisAdmits, type BisGate } from './bisSheet'

/** How many rows the switchable rule alone keeps off the sheet. */
export interface BisHidden {
  /** naming deities the character does not follow (the Deity switch); 0 while the deity is unknown or the switch is off */
  deity: number
}

/** Rows the rest of the gate would admit that the deity rule refuses. */
export function bisHidden(rows: readonly GearRow[], gate: BisGate): BisHidden {
  const deity = gate.deity ?? null
  if (deity === null) return { deity: 0 }
  const off = { ...gate, deity: null }
  let count = 0
  for (const row of rows) if (!deityFits(row.deities ?? [], deity) && !bisAdmits(row, gate) && bisAdmits(row, off)) count++
  return { deity: count }
}
