// shared/succorSpells.ts — THE SPELLS THAT PUT YOU AT THE ZONE'S SUCCOR POINT (fork #42 round 2, owner 2026-12-18:
// "when you succor, you end up at a specific X/Y/Z. When you change diffiuclty, you end up at the succor point";
// "sure we can include the 'hack' of doing a change difficulty to fake succur (or the user can cast lesser succur
// ritgh?) maybe add options they can include like 'include succur tricks'").
//
// The table is the spell corpus's own rows (src/main/data/spells.json) whose effect sends you to a safe spot in the
// zone you stand in: "Teleports your group to a safe location in the current zone" (Lesser Succor, Lesser Evacuate),
// "Evacuate to -1,-1,-1 in same zone" (Egress, Abscond), "Evacuate to -150,-1,-1 in same zone" (Succor, Evacuate).
// Pinned against the corpus by tests/succorSpells.test.mts, so a delta that changes a class, level or cast time turns it
// red. LEFT OUT: Levant (Necromancer 55), whose effect is "Evacuate to specific location (See the travel guide) in same
// zone": not the succor point the wiki states. The named-zone succors and evacuates (`Succor: East Karana`,
// `Evacuate: Fay`) are ports and live in main/zonePorts.ts.
//
// WHO CAN CAST ONE: ONLY A LOADOUT ON NOW WITH THE CLASS. These are NOT rituals (round 3, 2026-12-18): the wiki's
// Rituals page (cache page 57440, "As of 2026 June 20") lists every ritual, and its succors and evacuates are only the
// named-zone ones (Succor: Butcherblock, Evacuate: Greater Faydark ...); Lesser Succor, Lesser Evacuate, Egress, Abscond,
// Succor and Evacuate are not on it, and the Travel Guide's "Ritual Casting" (page 97) names the ports, Gate, Bind
// Affinity and Shrink. The owner's log agrees as far as it goes: his own succor casts are the named-zone rituals only
// (Succor: East Karana, Succor: Butcherblock; MEASURED.md "Rituals"). So a spell is offered when a class of the loadout on
// now (useCurrentClasses) casts it, and the spellbook export has it (any loadout's book) or, with no export, the stated
// level reaches it. An unknown loadout offers none. Pure.

import { spellCanonKey } from './spellKey'
import type { RitualSource } from './worldMap/routePorts'
import type { SpellbookSnapshot } from './outputs/spellbook'

/** One spell that lands you at the succor point of the zone you stand in. */
export interface SuccorSpell {
  name: string
  cls: 'DRU' | 'WIZ'
  level: number
  /** cast time, ms, as the corpus states it (Quick Evacuation AA shortens it; not counted) */
  castMs: number
  /** recast, ms */
  recastMs: number
  /** the whole group goes, or only the caster */
  group: boolean
}

/** The corpus rows, quickest cast first within a class (spells.json, 2026-12-18). */
export const SUCCOR_SPELLS: readonly SuccorSpell[] = [
  { name: 'Lesser Succor', cls: 'DRU', level: 18, castMs: 10500, recastMs: 1500, group: true },
  { name: 'Egress', cls: 'DRU', level: 52, castMs: 5000, recastMs: 10000, group: false },
  { name: 'Succor', cls: 'DRU', level: 57, castMs: 9000, recastMs: 2250, group: true },
  { name: 'Lesser Evacuate', cls: 'WIZ', level: 18, castMs: 10500, recastMs: 1500, group: true },
  { name: 'Abscond', cls: 'WIZ', level: 52, castMs: 5000, recastMs: 10000, group: false },
  { name: 'Evacuate', cls: 'WIZ', level: 57, castMs: 9000, recastMs: 2250, group: true }
]

/** The corpus effect text that marks a spell as one of these (the test's way of finding them all). */
export const SAME_ZONE_EVAC = /safe location in the current zone|Evacuate to -?\d+,-?\d+,-?\d+ in same\b/i

export interface SuccorSpellInput {
  book: SpellbookSnapshot | null
  /** the classes of the loadout on now (three-letter codes); [] when unknown */
  current: readonly string[]
  level: number | null
}

/** The succor spells the loadout on now can cast, quickest cast first, and what that rests on. */
export function succorSpellsFor(inp: SuccorSpellInput): { spells: SuccorSpell[]; source: RitualSource } {
  const byCast = (a: SuccorSpell, b: SuccorSpell): number => a.castMs - b.castMs || Number(b.group) - Number(a.group)
  const classes = [...new Set(inp.current)].filter((c) => c === 'DRU' || c === 'WIZ').sort()
  if (classes.length === 0) return { spells: [], source: { kind: 'none' } }
  const mine = SUCCOR_SPELLS.filter((s) => classes.includes(s.cls))
  if (inp.book !== null) {
    const book = new Set(inp.book.names.map(spellCanonKey))
    return { spells: mine.filter((s) => book.has(spellCanonKey(s.name))).sort(byCast), source: { kind: 'book', at: inp.book.at } }
  }
  if (inp.level === null) return { spells: [], source: { kind: 'none' } }
  const level = inp.level
  return { spells: mine.filter((s) => s.level <= level).sort(byCast), source: { kind: 'classes', classes, level } }
}
