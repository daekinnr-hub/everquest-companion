// THE AC LINES: THE WIKI'S NUMBERS IN THE GAME WINDOW'S UNIT (2026-12-14).
//
// One family of the corrections overlay, in its own file like the resist and healing families. READ
// `spellCorrectionsList.ts`'s header first: this is the eighth drift class (one EFFECT LINE, `field: 'effects'`), and
// every entry is idempotent the same way (it applies while the wiki still states `from`, is `satisfied` once the wiki
// states `to`, and is `stale` on any third text).
//
// THE DEFECT. The owner's Guardian IV window reads "Increases Armor Class by 20 (22)" for his level-55 shaman; the
// app read 27 (the wiki's "23 (L44) to 24 (L45)" at 45+, then rank IV). The client file states Guardian's AC slot as
// 35 + level, capped at 80, and the window prints a spell's AC as that value / 4, floored: Guardian 80 -> 20 (22 at
// rank IV, `statAtRank`), Heart Flutter -30 -> 7 (8 at rank IV), Golem Plating's worn effect 48 -> 12 (MEASURED.md
// Spells). Most wiki pages write the value x 0.3 instead (Guardian 24), a few the value / 4 (Protect 11), some neither.
// So every buff's, debuff's and worn effect's AC read off the wiki was up to a fifth too high: the buff set, the spell
// cards, Best in slot's "My buffs" row, the Pets tab and the worn-effect stats all read these lines.
//
// THE ROWS ARE GENERATED, not hand-written: `scripts/community/gen-spell-ac-units.mts` reads each AC slot's formula in
// the owner's client file (shared/spellCalc.ts) and writes the wiki line's own levels with the game's numbers into
// `spellAcUnits.json`; it leaves a line alone where the client is unclear (it lists them). Re-run it when a delta or a
// patch moves an AC line; tests/spellAcUnits.test.mts fails on a stale row.
//
// Attribution `db`: the client's own spell table is the witness, as for Grim Aura and Shieldskin.

import table from './spellAcUnits.json'
import type { SpellCorrection } from './spellCorrections'

const RULE =
  "The game's spell window prints AC as the client value / 4, floored (owner's windows: Guardian 80 -> 20, Heart Flutter 30 -> 7, Golem Plating 48 -> 12)."

export const AC_UNIT_CORRECTIONS: readonly SpellCorrection[] = table.rows.map((r) => ({
  spells: [r.spell],
  field: 'effects' as const,
  from: r.from,
  to: r.to,
  attribution: 'db' as const,
  evidence: `${RULE} Client AC slot (base/formula/cap): ${r.client}.`
}))
