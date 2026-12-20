// spellEra.ts — IS THIS SPELL ROW CONTENT THE SERVER RUNS TODAY: the runtime half of the spell era
// join (2026-11-29, Kunark readiness plan item 7). Pure, relative imports: the renderer and the node
// test runner load it.
//
// TWO HALVES, the `mobOutOfEra` pattern (`shared/mobEra.ts`). Main marks the catalog ONCE at load
// (`main/data/spellEra.ts applySpellEra`): the wiki sidecar's verdict, or the row's own banner read at
// the fixed `DATA_BUILD_ERA` (classic). That mark is the build-era mark and never moves while the app
// runs. This file lifts it at use time: a marked row whose banner overruled at the build era and no
// longer overrules at `currentEra()` (Kunark from 2026-12-08 unless unticked) is in era, whichever
// witness marked it. So a Preferences > Expansions tick or the launch flip reaches every spell
// surface with no reload of the catalog and no restart.
//
// ONE DIRECTION ONLY: the lift never marks a row the build left unmarked. A row with no banner, or a
// banner that never overruled (`Classic` beside a sidecar `true`), keeps its mark: the sidecar's wiki
// verdict cannot be lifted without the banner. The engine embeds `spells.json` itself and never read
// these marks.

import { DATA_BUILD_ERA, currentEra, eraBadgeOverrides, type Era } from './planner/era'
import { scopeGeneration } from './eraScope'
import type { LevelUnlockData, UnlockSpell } from './levelUnlocks'

/** The two fields the verdict reads: the build-era mark and the page's banner token. */
export interface SpellEraFields {
  readonly outOfEra?: boolean
  readonly eraTag?: string
}

/** True exactly when the build marked this row and its banner (if it named the expansion) has not
 *  opened at `era`. */
export function spellOutOfEra(s: SpellEraFields, era: Era = currentEra()): boolean {
  if (s.outOfEra !== true) return false
  return !(eraBadgeOverrides(s.eraTag, DATA_BUILD_ERA) && !eraBadgeOverrides(s.eraTag, era))
}

/** The unlock dataset with every row's mark read at `era`. The same object when nothing lifts, and
 *  an unlifted row is the same object, so memos over the rows keep their keys. */
export function liftUnlockEra(data: LevelUnlockData, era: Era = currentEra()): LevelUnlockData {
  let lifted = false
  const spells = data.spells.map((s): UnlockSpell => {
    if (s.outOfEra !== true || spellOutOfEra(s, era)) return s
    lifted = true
    const copy = { ...s }
    delete copy.outOfEra
    return copy
  })
  return lifted ? { ...data, spells } : data
}

let memo: { raw: LevelUnlockData; at: number; data: LevelUnlockData } | null = null

/** `liftUnlockEra` at today's scope, kept until the dataset or the era scope moves (a prefs change,
 *  a release date passing: `scopeGeneration`), so a re-render hands back the same object. */
export function liftedUnlocks(raw: LevelUnlockData): LevelUnlockData {
  const at = scopeGeneration()
  if (memo?.raw !== raw || memo.at !== at) memo = { raw, at, data: liftUnlockEra(raw) }
  return memo.data
}
