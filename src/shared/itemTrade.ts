// shared/itemTrade.ts: CAN ANOTHER PLAYER SELL YOU THIS? (owner, 2026-12-14, on the Best in slot cards: "can we add a
// dollar sign to indicate the item is purchaseable from bazaar or other players and dropable?")
//
// Two facts, both read off the item data, never guessed:
//   TRADE: no flag says the item stays with whoever holds it. No Drop and No Trade in every spelling the scrape
//     carries (measured 2026-12-14 over items.json: "No Drop" 2874, "No Trade" 962, "NODROP" 50, one "NODROP NORENT",
//     one "LNo Trade" typo), and Heirloom (moves only between one account's characters; all 5 Heirloom pages also say
//     No Trade, so it changes no answer today). ATTUNABLE COUNTS AS TRADEABLE: it trades until it is attuned, and
//     equipping it attunes it ("Attunable" 538, "Attuneable" 3, "ATTUNEABLE" 2, one "ATTUNABLEA"). A No Trade flag
//     beside Attunable wins (5 pages: a quest sword, four Petamorph Wands).
//   DROP: a mob drops it, so a copy can come up for sale. On a gear row that is `GearRow.dropMobs` (both witnesses
//     merged at build: the item page's `|dropsfrom` and the mob catalog's `|known_loot`); on an item record, its
//     `dropsFrom`. A quest reward, a recipe or a merchant alone reads no.
//
// Both, and the item carries the "$" (`playerMarket`). Readers: the Best in slot cards (gear/BisCells.tsx). Written to
// serve the Gear tab, the zone page's Loot here and the item hover as well; not wired there yet.
//
// The older private no-trade readers (`itemKnowledge.ts` NO_TRADE for the Bazaar's Hide No Drop, `quests/
// questItemTags.ts` and `posky/rewardInference.ts` for turn-in proof) are left as they are; they can fold into
// `isNoTradeFlag` on a later pass.

import type { GearRow } from './planner/gear'

/** No Drop / No Trade in any spelling the scrape carries, or Heirloom. Not anchored: one page writes "LNo Trade". */
const NO_TRADE_FLAG = /no[ -]?(?:drop|trade)|heirloom/i
/** Attunable, Attuneable, ATTUNABLEA. */
const ATTUNABLE_FLAG = /attune?able/i

/** Does this one flag keep the item from changing hands between players? */
export function isNoTradeFlag(flag: string): boolean {
  return NO_TRADE_FLAG.test(flag)
}

/** Does this one flag say the item trades until it is equipped? */
export function isAttunableFlag(flag: string): boolean {
  return ATTUNABLE_FLAG.test(flag)
}

/** Whether players can hand the item to each other: freely, until it is equipped, or never. */
export type Tradeability = 'tradeable' | 'attunable' | 'no-trade'

/** The stat block's flags read as one answer; a No Trade flag beats Attunable. */
export function tradeability(flags: readonly string[]): Tradeability {
  if (flags.some(isNoTradeFlag)) return 'no-trade'
  return flags.some(isAttunableFlag) ? 'attunable' : 'tradeable'
}

/** The "$": another player can have a copy to sell. `attunable`: it trades only until it is equipped. */
export interface PlayerMarket {
  attunable: boolean
}

/** THE "$" RULE: tradeable (Attunable counts) and at least one mob drops it. Null when either fails. */
export function playerMarket(flags: readonly string[], dropCount: number): PlayerMarket | null {
  if (dropCount <= 0) return null
  const t = tradeability(flags)
  return t === 'no-trade' ? null : { attunable: t === 'attunable' }
}

/** The rule over a gear row: its flags and its merged drop mobs. */
export function rowPlayerMarket(row: Pick<GearRow, 'flags' | 'dropMobs'>): PlayerMarket | null {
  return playerMarket(row.flags, row.dropMobs?.length ?? 0)
}

/** The mark itself, the same on every screen that shows it. */
export const PLAYER_MARKET_MARK = '$'

/** The mark's hover: what it means, and the attune catch when there is one. */
export function playerMarketTitle(m: PlayerMarket): string {
  const base = '$ Tradeable: drops from mobs and can be bought from other players or the Bazaar'
  return m.attunable ? `${base} (attunable: trades until you equip it)` : base
}
