// shared/junkItem.ts — JUNK: the generic merchant-quality weapons and armor a mob card can hide (owner, 2026-12-15, on
// judicator of Di`zok's card in Chardok, "Fine Steel Rapier · seen 3×": "we also need a filter for junk like fine
// steel"; requirements/loot-place.md). The app had no item junk rule before (the Zone & loot overlay's "trash" is a mob
// section, not an item one), so this one is CONSERVATIVE: all of these, or it is kept.
//
//   1. the name is one of the generic families: Fine Steel, Rusty, Bronze, Cracked, Tattered, Patchwork, Rawhide,
//      Cloth, Leather, Banded, with or without Small / Large in front (`JUNK_FAMILY`);
//   2. it is worn gear (a slot) with nothing beyond damage, delay and AC: no stat, no save, no effect, no augment slot;
//   3. its flags are only Attunable, Placeable or the game's bare Quest tag (a Fine Steel or Rusty weapon carries it);
//      Magic, Lore, Quest Item, No Drop, No Trade, Temporary or any other flag keeps it;
//   4. not Lore on its record, and used in no tradeskill recipe (so the Rusty weapons a recipe takes are kept).
// The caller keeps anything the player marks (wish list, quest plan, an upgrade) whatever this says. Spells, motes and
// fragments, tradeskill goods and quest items fail rule 1 or 2.
//
// Measured over items.json (2026-12-15): 192 items match, e.g. Fine Steel Rapier, Bronze Long Sword, Banded Leggings,
// Small Cloth Cape, Patchwork Pants; kept are e.g. Fine Steel Dagger (Quest Item), Rusty Dagger (a recipe takes it),
// Cloth Cap (Quest Item), Cracked Darkwood Shield (Lore, stats), Banded Orc Vest (Magic Item).
//
// Pure, no imports beyond types; tests/zonePlace.test.mts.

import type { ItemStatBlock } from './itemStats'

/** The generic families of merchant-quality gear (rule 1). */
const JUNK_FAMILY = /^(?:(?:Small|Large) )?(?:Fine Steel|Rusty|Bronze|Cracked|Tattered|Patchwork|Rawhide|Cloth|Leather|Banded)\b/i

/** The only flags junk may carry (rule 3). */
const PLAIN_FLAGS = new Set(['attunable', 'placeable', 'quest'])

export interface JunkFacts {
  stats?: ItemStatBlock
  recipes?: boolean
  lore?: boolean
}

/** Is this item junk (file header)? Unknown data is never junk. */
export function isJunkItem(name: string, facts: JunkFacts | null | undefined): boolean {
  const s = facts?.stats
  if (s === undefined || !JUNK_FAMILY.test(name.trim())) return false
  if (facts?.lore === true || facts?.recipes === true) return false
  return isPlainGear(s)
}

/** Rules 2 and 3: worn, nothing beyond damage, delay and AC, and only the plain flags. */
function isPlainGear(s: ItemStatBlock): boolean {
  if (s.slot === undefined || s.slot.trim() === '') return false
  if (s.stats.some((x) => x.key !== 'CHARGES') || s.saves.length > 0 || s.effects.length > 0 || s.exaltationSlots.length > 0) return false
  return s.flags.every((f) => PLAIN_FLAGS.has(f.trim().toLowerCase()))
}

/** The hover of the "Hide junk" switch and its count. */
export const JUNK_TITLE =
  'Junk: plain merchant-quality weapons and armor (Fine Steel, Rusty, Bronze, Cracked, Tattered, Patchwork, Rawhide, Cloth, Leather, Banded) with no stats, effect, Lore or Magic flag, and used in no recipe. Never hidden: anything on your wish list, quest plan or an upgrade.'
