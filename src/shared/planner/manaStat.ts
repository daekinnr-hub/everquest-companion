// planner/manaStat.ts: WHICH ATTRIBUTE GIVES THE MANA, for a class mix that casts from both INT and WIS.
//
// THE RULE (owner, 2026-12-16, his statement of the game, not measured: "NOTE the game supposedly uses your best highest
// state for mana, so if you have 300 int and 200 wis, it uses the int and the wis does nothing"; MEASURED.md "Class pools
// and AC soft caps" has what was looked for): only the attribute with the higher total on the WHOLE character gives mana,
// gear and everything beside it (race, classes, AAs, counted buffs). A point of the other gives none. Classes that cast
// from one attribute are not asked: theirs is the one, however high the other stands.
//
// So two mana numbers are never added. `Conversions` says what a point of each gives these classes; `oneMana` picks the
// side that counts and puts the other at 0, kept in `idle` for the words. Which side is the higher hangs on the loadout:
// Best in slot asks it of the loadout itself (`bisMana.ts`).
//
// PURE, relative imports (the shared/planner house rule).

import type { ClassAbbr } from '../classCombo'
import type { GearRow } from './gear'
import type { ManaStat } from './roleWeights'
import { countedAmount, type StatCaps } from './statCaps'
import { ownAttributes, type AttributeSum } from './statOutside'
import type { Conversions } from './tierWeights'
import { statsWithWorn, withoutWorn, wornRepeats, wornSource } from './wornEffect'

export const MANA_STATS: readonly ManaStat[] = ['INT', 'WIS']

export const otherMana = (stat: ManaStat): ManaStat => (stat === 'INT' ? 'WIS' : 'INT')

/** Do these classes cast from both attributes (or is no class picked)? Only then is there a side to pick. */
export const castsFromBoth = (conv: Conversions): boolean => conv.idle !== undefined || (conv.manaPerInt > 0 && conv.manaPerWis > 0)

/** The attribute that gives the mana: the picked side, else the one these classes cast from; undefined for none, and for both with no side picked. */
export function manaStatOf(conv: Conversions): ManaStat | undefined {
  const live = MANA_STATS.filter((s) => (s === 'INT' ? conv.manaPerInt : conv.manaPerWis) > 0)
  return live.length === 1 ? live[0] : undefined
}

/** The conversions with `stat` as the one attribute that gives mana; unchanged for classes that do not cast from both. */
export function oneMana(conv: Conversions, stat: ManaStat): Conversions {
  if (!castsFromBoth(conv)) return conv
  const { idle, ...rest } = conv
  const per = { INT: conv.manaPerInt, WIS: conv.manaPerWis, ...(idle === undefined ? {} : { [idle.stat]: idle.perPoint }) }
  const other = otherMana(stat)
  return { ...rest, manaPerInt: stat === 'INT' ? per.INT : 0, manaPerWis: stat === 'WIS' ? per.WIS : 0, idle: { stat: other, perPoint: per[other] } }
}

/** The whole character's INT and WIS. */
export type ManaTotals = Readonly<Record<ManaStat, number>>

/** What is worn, a worn effect two items give counted once (`wornEffect.ts` rule 3), on top of what stands beside it. Leave Ammo out: it gives no stats. */
export function manaTotals(worn: readonly (Pick<GearRow, 'stats' | 'worn'> | undefined)[], outside: AttributeSum = {}): ManaTotals {
  const repeats = wornRepeats(worn.map((r) => wornSource(r?.worn)))
  const out = { INT: outside.INT ?? 0, WIS: outside.WIS ?? 0 }
  worn.forEach((row, i) => {
    if (row === undefined) return
    const stats = statsWithWorn(repeats.has(i) ? withoutWorn(row) : row)
    for (const s of MANA_STATS) out[s] += stats[s] ?? 0
  })
  return out
}

/** Which of the two is the higher, each as its cap counts it; `tie` when they are level, where either gives the same. */
export function higherMana(totals: ManaTotals, caps: StatCaps, tie: ManaStat): ManaStat {
  const [int, wis] = MANA_STATS.map((s) => countedAmount(totals[s], caps[s]))
  if (Math.abs(int - wis) < 1e-9) return tie
  return int > wis ? 'INT' : 'WIS'
}

/** The side a class mix starts on before any loadout is known: its classes' own starting stats, the least any race has. */
export function startingMana(classes: readonly ClassAbbr[]): ManaStat {
  const own = ownAttributes(null, classes, 0)
  return higherMana({ INT: own.INT ?? 0, WIS: own.WIS ?? 0 }, {}, 'INT')
}
