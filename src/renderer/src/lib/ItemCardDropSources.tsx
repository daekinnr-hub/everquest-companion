// lib/ItemCardDropSources.tsx - WHO DROPS IT and WHO SELLS IT, on the shared item card (PR #36, alathon): the wiki's and the mob
// database's droppers, beside the player's own "You looted it" (lootedByYou.tsx) and whether or not the item has a use.
// The words are the Gear tab's (`shared/planner/sourceText.ts`) and so are the Open world / Raid chips. Mount only inside
// an open card: the lookup is one read of the window's source index.

import { useMemo, type JSX } from 'react'
import type { ItemKnowledge } from '@shared/types'
import { ITEM_SOURCE_TITLE } from '@shared/quests/questItemTags'
import { sellerOutOfEra } from '@shared/tradeskillSellers'
import { cardDrops, cardSellers } from '../../../shared/planner/sourceText'
import { CardSection, MoreLine, TEXT_STYLE } from './hoverCards'
import { catalogMob, sourceItemKey, sourcesFor } from './itemSources'
import { MobPlaceChips } from './mobPlaces'

/** The item card's own text size (KnownItemTooltip's uses and recipes). */
const LINE_STYLE: React.CSSProperties = { ...TEXT_STYLE, fontSize: 11 }

function ItemCardDropSources({ item, dropsFrom, maxListed }: {
  item: string
  dropsFrom?: ItemKnowledge['dropsFrom']
  maxListed: number
}): JSX.Element | null {
  const drops = useMemo(() => cardDrops(sourcesFor(sourceItemKey(item)), dropsFrom, maxListed), [item, dropsFrom, maxListed])
  if (drops.total === 0) return null
  return (
    <div data-testid="item-card-drop-sources">
      <CardSection label="Dropped by (wiki/database):">
        {drops.lines.map((line) => (
          <div key={line.text} style={LINE_STYLE}>
            {line.text}
            <MobPlaceChips mob={line.mob} />
          </div>
        ))}
        <MoreLine total={drops.total} shown={drops.lines.length} />
      </CardSection>
    </div>
  )
}

/** Merchants the card names (owner, 2026-12-16: "2-3 options"). */
const SELLERS_LISTED = 3

/** Who sells it, when the item's wiki page names a merchant; nothing otherwise. */
function ItemCardSellers({ soldBy }: { soldBy?: ItemKnowledge['soldBy'] }): JSX.Element | null {
  const sellers = useMemo(() => cardSellers(soldBy, (row) => sellerOutOfEra(row, catalogMob(row.vendor) ?? null), SELLERS_LISTED), [soldBy])
  if (sellers.total === 0) return null
  return (
    <div data-testid="item-card-sellers">
      <CardSection label={`${ITEM_SOURCE_TITLE.purchased}:`}>
        {sellers.lines.map((line) => (
          <div key={line} style={LINE_STYLE}>
            {line}
          </div>
        ))}
        <MoreLine total={sellers.total} shown={sellers.lines.length} />
      </CardSection>
    </div>
  )
}

/** The card's sources in order: who drops it (unless the caller's own block already says: `dropsStated`), then who sells it. */
export function ItemCardSources({ item, knowledge, dropsStated, maxListed }: {
  item: string
  knowledge: ItemKnowledge | null
  dropsStated: boolean
  maxListed: number
}): JSX.Element {
  return (
    <>
      {!dropsStated && <ItemCardDropSources item={item} dropsFrom={knowledge?.dropsFrom} maxListed={maxListed} />}
      <ItemCardSellers soldBy={knowledge?.soldBy} />
    </>
  )
}
