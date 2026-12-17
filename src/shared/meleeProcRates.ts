import type { ProcsView } from './combat'
import type { ProcLaneView } from './procAnalytics'
import { spellCanonKey } from './spellKey'

/** One active-melee clock for the player's proc list; the Spell Blade estimate uses its own exposure. */
type ProcData = Pick<ProcsView, 'ownMeleeSec' | 'spellBladeMeleeSec'> & {
  lanes?: readonly Pick<ProcLaneView, 'name' | 'origin' | 'count' | 'spellBladeCount'>[]
}

function ppm(count: number | undefined, seconds: number | undefined): number | null {
  return count !== undefined && seconds !== undefined && seconds > 0 ? count * 60 / seconds : null
}

export function spellBladeRate(procs: ProcData | undefined, spell: string) {
  const selected = spellCanonKey(spell)
  if (!selected) return { bladeCount: undefined, bladePpm: null }
  const bladeLane = procs?.lanes?.find((lane) => lane.origin === 'spell' && spellCanonKey(lane.name) === selected)
  // A new engine with exposure and no matching spell observed a real zero. An old engine
  // didn't measure the split, so its segment-wide count cannot stand in for Spell Blade.
  const bladeCount = bladeLane ? bladeLane.spellBladeCount : (procs?.spellBladeMeleeSec !== undefined ? 0 : undefined)
  return { bladeCount, bladePpm: ppm(bladeCount, procs?.spellBladeMeleeSec) }
}

export function meleeProcRates(procs: ProcData | undefined, spell: string) {
  const lanes = procs?.lanes ?? []
  const rows = lanes.filter((lane) => lane.origin !== 'click' && lane.count > 0)
    .map((lane) => ({ name: lane.name, origin: lane.origin, count: lane.count, ppm: ppm(lane.count, procs?.ownMeleeSec) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const spellChoices = [...new Set(rows.filter((row) => row.origin === 'spell').map((row) => row.name))]
  return { ...spellBladeRate(procs, spell), rows, spellChoices }
}
