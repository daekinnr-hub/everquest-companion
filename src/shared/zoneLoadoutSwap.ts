// zoneLoadoutSwap.ts — CAN YOU SWAP CLASS LOADOUTS IN THIS ZONE? (owner, 2026-12-12: "look into if we
// store and give a helpful chip or comment ... on map/zone for loadout swapping"). The game says it
// nowhere: no client file and no log line names the zones, so this is hand-kept, each with its witness.
//
//   THE RULE, for cities: eqlwiki's User Interface Guide, "can only be changed or added in city zones
//   or designated safe zones". A city is `zones.ts ZoneEntry.city`.
//   THE OTHER ZONES, one by one: a player's list in the Legends Discord, 2026-12-11, used on the owner's
//   word ("use the discord list"), and two players' own logs, where a `/who` row shows another class trio
//   with no zone line since the row before (New Sebilis Expedition 9 times, East Freeport once).
//   STEAMFONT MOUNTAINS on the owner's own word, 2026-12-14: "apparently in steamfont you can change loadout".
//
// A zone neither speaks for is UNKNOWN and draws nothing: most are surely "no", but nobody has tried.

import { ZONES } from './zones'

const SAFE: readonly string[] = ['newsebexp', 'fieldofbone', 'lakeofillomen', 'steamfont']
const REFUSED: readonly string[] = ['overthere', 'timorous', 'charasis', 'emeraldjungle', 'citymist', 'karnor', 'droga', 'skyfire', 'trakanon']

const BY_STEM: ReadonlyMap<string, boolean> = new Map([
  ...ZONES.filter((z) => z.city === true).map((z) => [z.short, true] as const),
  ...SAFE.map((s) => [s, true] as const),
  ...REFUSED.map((s) => [s, false] as const)
])

/** True where the game lets you swap loadouts, false where it refuses, null where nobody has said. By map stem. */
export function loadoutSwapAt(stem: string | null | undefined): boolean | null {
  return stem == null ? null : (BY_STEM.get(stem) ?? null)
}
