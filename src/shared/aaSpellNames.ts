// aaSpellNames.ts — the AA names a class spell also has, and what a cast of one can prove (2026-12-05,
// a player's "missing 6th Stoicism"). Data only, no AA table, so the spell side can read it too.
//
// A spell is cast with its tier's numeral, II to X (`You begin casting Stoicism IV.`), and an activated
// AA with its own rank's (`You begin casting Rampage II.`, the Warrior and Berserker AA). Under one name
// the two cannot be told apart up to the AA's rank count: `Rampage II` is the AA at rank 2 as often as
// the Enchanter spell at tier 2. So such a cast proves neither the AA's rank (aaList.ts `aaUseCounts`),
// the spell's tier (spellRanks.ts `normalizeObservedRanks`), nor the spell's class (the engine's
// `combo/evidence.rs`, which keeps a copy of this table). A bare cast (a spell's tier 1) or a numeral
// past the AA's count is the spell. Stoicism's AA is passive, never cast: every Stoicism cast is the
// Shaman spell.
//
// tests/aaList.test.mts pins the names to every AA row a spells.json spell shares, each top to its row
// (the rank count of an activated AA, 0 for a passive one), and the engine's copy to this one.

/** By folded name (lowercase, no apostrophes): the highest numeral the AA's own cast prints. */
export const AA_SPELL_CAST_TOPS: Readonly<Record<string, number>> = { 'divine aura': 4, rampage: 4, stoicism: 0 }

/** Folded AA names that are also spell names. */
export const AA_SPELL_NAMES: ReadonlySet<string> = new Set(Object.keys(AA_SPELL_CAST_TOPS))

/** Whether a cast of folded `name` with numeral `rank` (0: none) may be the AA's own cast, so it proves nothing about the spell. */
export function aaMayHaveCast(name: string, rank: number): boolean {
  const top = AA_SPELL_CAST_TOPS[name]
  return top !== undefined && rank >= 1 && rank <= top
}
