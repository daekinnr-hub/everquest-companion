// inventory/useCurrencyItems.ts — THE INVENTORY TAB'S CURRENCIES PLACE, live (owner, 2026-12-17: "maybe loot currencies
// should move to inventory and incorporated into that ?"). Out of the Loot tab's Currencies section (loot/CurrenciesView,
// removed): the same inputs gathered for shared/currencyWindow.ts `currencyRows` (the currency window's screen reads, the
// currency ledger, the inventory export's tokens and void motes, the log's given and arrival lines, the raid week), then
// each row as an Inventory row (shared/currencyPlace.ts) judged like the others, so the Used for column, the use buttons
// and the search work on it.
//
// A MOTE OR FRAGMENT IS NEVER COUNTED FROM THE LOG: spell and gear upgrades spend them without a line (0.1.65 said
// 1,057 Mote of Major Potential, the window said 0). Until a screen read of the currency window has seen a row, it is
// unknown; until any read has been stored, it says how to make one (currencyPlace.ts `NEVER_READ_PROMPT`).

import { useMemo } from 'react'
import type { ProgressionSnap } from '@shared/types'
import { arrivalMoves, currencyRows, currencyUse, type CurrencyRow } from '@shared/currencyWindow'
import { currencyHeld, currencySearchText, neverRead } from '@shared/currencyPlace'
import { withTokenNotes } from '@shared/reincarnationTokens'
import type { ItemRowFacts } from '@shared/itemUse'
import { weeklyRaidsDone } from '@shared/weeklyRaids'
import { itemCountKey } from '../../lib/itemName'
import { useModule } from '../../lib/useModule'
import { useLockoutWeek } from '../bosses/useLockoutWeek'
import { useCurrencyReads } from '../loot/useCurrencyReads'
import { exportInstant, useTokenStatus } from '../loot/useTokenStatus'
import { useCurrencyInputs } from '../posky/useProgress'
import { useEpicOwners } from '../quests/questEpicKeepData'
import { judge, type JudgedItem } from './heldItems'
import { useFacts } from './useHeldItems'
import type { HeldMark } from './keepMarks'

/** An Inventory row that is a currency: the table's row and the currency's own. */
export interface CurrencyItem extends JudgedItem {
  currency: CurrencyRow
}

export const isCurrency = (it: JudgedItem): it is CurrencyItem => (it as Partial<CurrencyItem>).currency !== undefined

/** The rows: 45 of them over the held counts' own currency ledger (progressFolds.heldItemsOf), never a second fold of
 *  the loot ledger, so a progress write costs only these. */
function useCurrencyRows(): { rows: CurrencyRow[]; never: boolean } {
  const { currency: runes, progress } = useCurrencyInputs()
  const reads = useCurrencyReads()
  const prog = useModule<ProgressionSnap>('progression')
  const voidGiven = prog?.voidTs
  const raidsDone = useMemo(() => weeklyRaidsDone(prog), [prog])
  // every arrival line (given, placed in your inventory, a parcel, bought with a currency) and every currency a buy
  // spent, per item key (a few hundred rows over months)
  const arrivals = useMemo(() => arrivalMoves(prog, itemCountKey), [prog])
  // the week ticks (once a minute), so a tab left open over the Tuesday reset rolls to the new week
  const weekStart = useLockoutWeek(true).week.start
  // the token rows' notes: "Held, so none given this week", "Held: 8 crawls this week wasted" (layout C, 2026-12-06)
  const tokens = useTokenStatus()
  const rows = useMemo(() => {
    const src = progress?.inventorySource
    const exportAt = exportInstant(src)
    return currencyRows(
      {
        screen: reads,
        runes,
        exported: src ? (progress?.inventory ?? {}) : null,
        ...(exportAt === undefined ? {} : { exportAt }),
        voidGiven: voidGiven ?? [],
        raidsDone,
        weekStart,
        arrivals
      },
      itemCountKey
    )
  }, [runes, progress, reads, voidGiven, raidsDone, weekStart, arrivals])
  const noted = useMemo(() => withTokenNotes(rows, tokens), [rows, tokens])
  return { rows: noted, never: neverRead(reads) }
}

const NO_MARKS: ReadonlyMap<string, HeldMark> = new Map<string, HeldMark>()

/** A judged currency row. A currency is never "No known use" nor "Not on the wiki" (the game's own currency window lists
 *  it; "No known use" is what an item is destroyed on): where its page gives it no other use, its own few words say what
 *  it is for (Spell and gear upgrades, Reincarnation, Unlocks a class), else the page's, else "Currency". */
function asItem(r: CurrencyRow, facts: ItemRowFacts | undefined, epics: ReturnType<typeof useEpicOwners>): CurrencyItem {
  const it = judge(currencyHeld(r), facts, epics, NO_MARKS)
  const uses = it.uses.filter((u) => u !== 'none' && u !== 'nopage')
  const plain = facts !== undefined && uses.length === 0
  return {
    ...it,
    uses,
    ...(plain ? { facts: { ...facts, other: [currencyUse(r), facts.other ?? '', 'Currency'].find((w) => w !== '') } } : {}),
    searchKey: `${it.searchKey}\n${currencySearchText(r)}`,
    currency: r
  }
}

export interface CurrencyItems {
  items: readonly CurrencyItem[]
  /** no read of the currency window has ever been stored for the character */
  never: boolean
}

export function useCurrencyItems(): CurrencyItems {
  const { rows, never } = useCurrencyRows()
  const held = useMemo(() => rows.map(currencyHeld), [rows])
  const facts = useFacts(held)
  const epics = useEpicOwners()
  const items = useMemo(() => rows.map((r) => asItem(r, facts?.get(r.item), epics)), [rows, facts, epics])
  return { items, never }
}
