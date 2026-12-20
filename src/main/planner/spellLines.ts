// planner/spellLines.ts — a spell's effect lines by name, for the gear index's worn-effect reading
// (`shared/planner/wornEffect.ts`; owner, 2026-12-14: worn-effect stats count).
//
// THE SAME ROW THE SPELL CARD READS: the effective spell list (`spells.json` with our corrections and
// removals, `loadSpellDb`) joined by `dbRowFor`, the join `spellDetail.ts` makes for `lookupSpell`,
// which is what the Pets tab's worn exaltations read. So a worn effect counts the same lines on the
// Pets tab, the Character tab and the gear sheets. The game's spells_us.txt is not a source: no effect
// column is mapped for it (gapSpellFacts.ts). A name the list lacks answers undefined, which the
// reading turns into "effect not known" and counts nothing.
//
// Electron-free (the gear index's tests run it over the committed bytes).

import { loadSpellDb } from '../data/spellDb'
import { dbRowFor } from '../data/spellLinePath'

/** A spell's effect lines by name; undefined when the spell list does not have the spell. */
export type SpellLinesOf = (name: string) => readonly string[] | undefined

/** The committed spell list's lines (the effective list, built once by `loadSpellDb`). */
export const committedSpellLines: SpellLinesOf = (name) => dbRowFor(loadSpellDb(), name)?.effects
