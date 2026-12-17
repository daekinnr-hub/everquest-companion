import type { PlayerProcLane, ProcsView } from './combat'
import type { RosterSnap } from './roster'
import { spellCanonKey } from './spellKey'

export type ProcScope = 'you' | 'group' | 'pets'

/** One active-melee clock for the player's proc list; the Spell Blade estimate uses its own exposure. */
type ProcData = Pick<ProcsView, 'ownMeleeSec' | 'spellBladeMeleeSec'> & {
  lanes?: readonly PlayerProcLane[]
  personalLanes?: readonly PlayerProcLane[]
}

function ppm(count: number | undefined, seconds: number | undefined): number | null {
  return count !== undefined && seconds !== undefined && seconds > 0 ? count * 60 / seconds : null
}

export function spellBladeRate(procs: ProcData | undefined, spell: string) {
  const selected = spellCanonKey(spell)
  if (!selected) return { bladeCount: undefined, bladePpm: null }
  const bladeLane = (procs?.personalLanes ?? procs?.lanes)?.find((lane) =>
    lane.origin === 'spell' && spellCanonKey(lane.name) === selected)
  // A new engine with exposure and no matching spell observed a real zero. An old engine
  // didn't measure the split, so its segment-wide count cannot stand in for Spell Blade.
  const bladeCount = bladeLane ? bladeLane.spellBladeCount : (procs?.spellBladeMeleeSec !== undefined ? 0 : undefined)
  return { bladeCount, bladePpm: ppm(bladeCount, procs?.spellBladeMeleeSec) }
}

function rateRows(lanes: readonly PlayerProcLane[], seconds?: number) {
  // On older snapshots the "poison" rows are shared target emotes without a named caster.
  return lanes.filter((lane) => lane.origin !== 'click' && lane.origin !== 'poison' && lane.count > 0)
    .map((lane) => ({ name: lane.name, origin: lane.origin, count: lane.count, ppm: ppm(lane.count, seconds) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function currentMembers(roster?: RosterSnap) {
  return new Map(roster?.members.filter((m) => !m.stale).map((m) => [m.key, m.name]))
}

/** A missing roster must never expand Group to nearby players. Recheck live membership even
 *  for a completed fight, since the roster can change while the same fight stays selected. */
export function groupProcRates(procs?: Pick<ProcsView, 'groupProcs'>, roster?: RosterSnap) {
  if (!roster || !procs?.groupProcs?.length) return []
  const members = currentMembers(roster)
  return procs.groupProcs.flatMap(({ key, meleeSec, lanes }) => {
    const name = members.get(key)
    if (!name) return []
    const rows = rateRows(lanes, meleeSec)
    return rows.length ? [{ key, name, meleeSec, rows }] : []
  }).sort((a, b) => a.name.localeCompare(b.name))
}

/** Ownership is recorded by the engine. Keep your own pets even when the roster is unknown. */
export function petProcRates(procs?: Pick<ProcsView, 'petProcs'>, roster?: RosterSnap) {
  if (!procs?.petProcs?.length) return []
  const members = currentMembers(roster)
  return procs.petProcs.flatMap(({ key, name, ownerKey, meleeSec, lanes }) => {
    const mine = ownerKey === 'you'
    const owner = mine ? 'You' : members.get(ownerKey)
    if (!owner) return []
    return [{ key, name, owner, mine, meleeSec, rows: rateRows(lanes, meleeSec) }]
  }).sort((a, b) => Number(b.mine) - Number(a.mine) || a.owner.localeCompare(b.owner) || a.name.localeCompare(b.name))
}

export function meleeProcRates(procs: ProcData | undefined, spell: string) {
  const rows = rateRows(procs?.personalLanes ?? procs?.lanes ?? [], procs?.ownMeleeSec)
  const spellChoices = [...new Set(rows.filter((row) => row.origin === 'spell').map((row) => row.name))]
  return { ...spellBladeRate(procs, spell), rows, spellChoices }
}
