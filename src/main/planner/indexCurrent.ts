// planner/indexCurrent.ts — THE ONE WALK OF THE ITEM CORPUS, memoized, shared by every handler.
//
// EXTRACTED FROM `ipc/planner.ts` (2026-09-10), and that file's own comment is why. It said, of the
// gear index living beside the donor one:
//
//   > It lives in THIS file rather than a gear-only handler module because the memoization is per
//   > import of a committed corpus: two handler modules would each hold their own walk of the same
//   > 8.6 MB.
//
// Correct, and the spell page is the second handler that comment was waiting for. `knowledge.ts`
// needs the DONOR rows to answer "which items carry this spell", and importing `items.json` a
// second time would have been exactly the duplicate walk the note forbids. So the memo moves out to
// where both can reach it - the arrangement `wornFocusCurrent.ts` already made for the worn-focus
// answer, and for the same stated reason: *"the spell card's handler reads the same answer"*.
//
// NOTHING ELSE MOVED. `ipc/planner.ts` keeps every handler and its gear memo; this file holds the
// donor/item index and the spell inversion over it, both built on FIRST USE - so a launch where
// nobody opens the Exaltation board or a spell page pays for neither - and again after the era
// scope moves (below).

// The corpus is a file read on first use, not an inlined import (data/corpusFiles.ts).
import { readCorpus } from '../data/corpusFiles'
import type { ItemDbFile } from '../itemsDb'
import { buildPlannerIndex, type PlannerIndex } from './effectIndex'
import { buildSpellItemIndex, type SpellItemIndex } from './spellItemIndex'
import { buildEraDerivations, eraDerivationSteps } from './eraDerive'
import type { EraDerivation } from '../../shared/planner/era'
import type { Steps } from '../yieldingSteps'
import { eraVersion } from '../../shared/metInLog'
import { versionedMemo } from '../../shared/versionedMemo'

// KEYED ON `eraVersion()` (2026-11-29). Layer 3's `quest` edge reads `currentEra()` (`eraDerive.ts
// unopened`), so a box in Preferences > Expansions or the Dec 8 launch flip moves the answer. Main
// feeds no log evidence, so in main the version moves only with the era scope. Both indexes spread
// the derivations, so all three rebuild together; the renderer refetches on the same push
// (`IPC.onExpansions` moves its own era scope: `gearData.ts`, `plannerData.ts`).
const index = versionedMemo<PlannerIndex>(eraVersion)
const bySpell = versionedMemo<SpellItemIndex>(eraVersion)
const derivations = versionedMemo<ReadonlyMap<string, EraDerivation>>(eraVersion)

/**
 * LAYER 3 OF THE ERA JOIN FOR THE COMMITTED CORPUS, built once and handed to BOTH indexes.
 *
 * The donor index and the gear index each state an item's era evidence, through one builder
 * (`eraEvidence.ts`), and this is the one copy of the derivations that builder reads: a second
 * walk would be 50 to 80 ms of the main process for an answer already in hand, and two copies are
 * two things that can drift.
 */
export function eraDerivations(): ReadonlyMap<string, EraDerivation> {
  return derivations.get(() => buildEraDerivations(readCorpus('items') as ItemDbFile))
}

/**
 * The same map as STEPS, for the gear index's sliced build (`ipc/planner.ts`): the walk yields
 * between pages, and whichever of the two asks first fills the memo for the other.
 */
export function* eraDerivationsSteps(): Steps<ReadonlyMap<string, EraDerivation>> {
  const hit = derivations.peek()
  if (hit !== undefined) return hit
  const at = eraVersion()
  const built = yield* eraDerivationSteps(readCorpus('items') as ItemDbFile)
  // The scope moved during the walk: hand this build back without keeping it; the next ask rebuilds.
  return eraVersion() === at ? derivations.get(() => built) : built
}

/** The donor + item indices, built on first use. */
export function plannerIndex(): PlannerIndex {
  return index.get(() => buildPlannerIndex(readCorpus('items') as ItemDbFile, undefined, undefined, eraDerivations()))
}

/**
 * The same donor rows grouped by the SPELL each one names, built on first use over the index above.
 *
 * A second memo rather than a field on the first, because the two are wanted by different surfaces
 * at different times: the Board asks for donors and may never ask this, and a spell page asks this
 * and never walks the donor list itself. Deriving it eagerly would put a group-by on the critical
 * path of a board that does not want it.
 */
export function spellItemIndex(): SpellItemIndex {
  return bySpell.get(() => buildSpellItemIndex(plannerIndex().donors))
}
