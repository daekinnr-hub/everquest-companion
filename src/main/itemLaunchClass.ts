// itemLaunchClass.ts — is this item NEW SINCE THE RULERS OF KUNARK LAUNCH, for the penalty rule (shared/itemUpgrade.ts
// PENALTIES)? Owner, 2026-12-10: "the old stuff did shrink to 0, the new kunark stuff appears to do the opposite, but
// there is no way from the item to tell this". The item window carries no flag and the era banner does not split
// them (the Fungus Covered Scale Tunic is Kunark-bannered, was in EQL long before, and shrinks), so the split is
// the committed data itself: the items.json of the last commit before the launch (522e695ed, 2026-12-07).
//
// THE BAKED FACT. `data/penalty-items-before-kunark.json` lists every name (as `itemKey` keys items) of a pre-launch
// item whose page stated a penalty, written by scripts/community/gen-penalty-items-before-kunark.mts. An item that
// states a penalty under none of those names is new since the launch. The baseline is pinned, so a delta needs no
// re-run: an item added after the launch, or met only by a live wiki lookup, is absent by construction. An item
// the app knows no page for is UNKNOWN and keeps the shrink rule, as every older item does.
//
// THE BASELINE IS A PROXY, AND A WINDOW BEATS IT. The wiki had Kunark item pages long before the launch (Rod of
// Annihilation is in the first committed items.json, 2026-08-04), so a pre-launch page does not make an item old.
// What the windows fit is the item ID (MEASURED.md "Penalties"): the growing Bracer of the Witless is 181451, the
// shrinking Fungus Covered Scale Tunic 2735, Hammered Golden Hoop 5716, Poison Wind Censer 6205 and Stonemelder's
// Band 14761. The app holds no ID for an item nobody owns, so `MEASURED_GROW` lists the items an owner's window
// showed growing though their page predates the launch, and `MEASURED_SHRINK` the mirror: items a window showed
// shrinking though their page is new since the launch (a classic Kunark item whose wiki page was first written after
// it). Add a name to either only from a game window.

import baseline from './data/penalty-items-before-kunark.json'
import { itemKey } from './itemsDb'
import { statesPenalty } from '../shared/itemUpgrade'
import type { ItemStatBlock } from '../shared/itemStats'

const BEFORE_LAUNCH: ReadonlySet<string> = new Set(baseline.keys)

/**
 * Pre-launch pages whose penalties a game window showed GROWING. Rod of Annihilation (owner, 2026-12-14): page Mana
 * -500, INT -200; +4 read Mana -700, INT -280, +10 Mana -1000, INT -400.
 */
const MEASURED_GROW: ReadonlySet<string> = new Set(['rod of annihilation'])

/**
 * Pages new since the launch whose penalties a game window showed SHRINKING: classic Kunark items the wiki wrote up
 * only after the launch, so the baseline calls them new. Tainted Shield of Blessed Faith (owner, 2026-12-17; page
 * 74217, AC 10, STR +5, CHA -5, HP -10, Mana -10, SV Disease +10): +4 read HP/Mana -6, CHA -1; +5 at 5/32 HP/Mana -5
 * and no Charisma line (growing would say -14 and -9, -15 and -10).
 */
const MEASURED_SHRINK: ReadonlySet<string> = new Set(['tainted shield of blessed faith'])

/**
 * Whether this item's penalties GROW with the tier: the app knows its page (`page`, undefined for an unknown item),
 * its block states a penalty, no window showed it shrinking (`MEASURED_SHRINK`), and either a window showed it growing
 * (`MEASURED_GROW`) or no pre-launch item stating a penalty went by its name or its page's title. `name` as written, ` +N` or not.
 */
export function penaltiesGrowFor(name: string, page: string | undefined, stats: ItemStatBlock | undefined): boolean {
  if (page === undefined || stats === undefined || !statesPenalty(stats)) return false
  const keys = [itemKey(name), itemKey(page)]
  if (keys.some((k) => MEASURED_SHRINK.has(k))) return false
  if (keys.some((k) => MEASURED_GROW.has(k))) return true
  return !keys.some((k) => BEFORE_LAUNCH.has(k))
}
