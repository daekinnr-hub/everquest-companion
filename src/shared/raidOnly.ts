// raidOnly.ts - does a mob spawn ONLY in the raid version of its zone? The wiki's Category:Raid Encounters
// mark (mobs.json `raidTarget`) is the rule; the owner's named exceptions (raidOnlyOverrides.json) take a
// mob back out of it (owner, 2026-12-09: "Hand of Maestro only spawns in DC or maybe even normal instance,
// but not raid"; Innoruuk stays raid-only). A raid-only mob never counts for a zone's levels, its hunt
// targets or its wish drops (Maps > Where to level). Pure.

import OVERRIDES from './raidOnlyOverrides.json'
import type { MobEntry } from './mobTypes'

const NOT_RAID_ONLY = new Set(OVERRIDES.notRaidOnly.map((o) => o.name.trim().toLowerCase()))

/** True when the wiki marks the mob a raid encounter and the owner has not named it as spawning outside the raid. */
export function mobIsRaidOnly(mob: Pick<MobEntry, 'raidTarget' | 'name'>): boolean {
  return mob.raidTarget === true && !NOT_RAID_ONLY.has(mob.name.trim().toLowerCase())
}
