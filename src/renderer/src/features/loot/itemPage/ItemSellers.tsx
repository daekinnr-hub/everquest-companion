// loot/itemPage/ItemSellers.tsx — SOLD BY: every merchant the item's wiki page lists, one of each zone before a second in any
// and those of a later expansion last (shared/planner/sourceText.ts `rankedSellers`, the item card's own order). Said
// plainly when the wiki names none (owner, 2026-12-16). The name, zone and "Show on map" links are the Tradeskills
// section's, so a merchant opens the same way on both.

import { useMemo, type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import { rankedSellers, sellerName, type RankedSeller } from '@shared/planner/sourceText'
import { sellerLoc, sellerOutOfEra } from '@shared/tradeskillSellers'
import type { ItemKnowledge } from '@shared/types'
import { CopyLoc } from '../../../components/CopyLoc'
import { ShowAllButton } from '../../../components/ShowAllButton'
import { useMetVersion } from '../../../lib/useMetInLog'
import { catalogMerchant, DoorsProvider, MerchantLink, MerchantMapLink, ZoneLink, type TradeskillDoors } from '../../tradeskills/tradeskillLinks'
import { ROWS_SHOWN } from './ItemDroppers'
import type { ItemView, SetItemView } from './itemView'
import { ItemPanel, LaterChip, Nothing, ROW_SX, SUB_SX, type ItemPageDoors } from './parts'

const unused = (): void => undefined

/** The links' doors, null where the page has no router: they then draw plain text. Only the three below are asked here. */
function merchantDoors(doors: ItemPageDoors): TradeskillDoors | null {
  const { onOpenMob, onOpenMapZone, onOpenMapAt } = doors
  if (onOpenMob === undefined || onOpenMapZone === undefined || onOpenMapAt === undefined) return null
  return { onOpenMob, onOpenMapZone, onOpenMapAt, onOpenLoot: doors.onOpenItem ?? unused, onOpenGearSearch: unused, onPlanRecipe: unused, canPlan: () => false }
}

function SellerLine({ seller }: { seller: RankedSeller }): JSX.Element {
  const { row } = seller
  const loc = sellerLoc(row)
  return (
    <Box sx={ROW_SX} data-testid="item-seller">
      <Typography variant="body2" component="div">
        <MerchantLink name={row.vendor} zone={row.zone} label={sellerName(row)} />
        <LaterChip later={seller.later} />
      </Typography>
      <Typography variant="caption" component="div" sx={SUB_SX}>
        {row.zone !== undefined && <ZoneLink zone={row.zone} />}
        {row.area !== undefined && `, ${row.area}`}
        {loc !== null && (
          <>
            {' · loc '}
            <CopyLoc loc={loc} mob={row.vendor} zone={row.zone} />
          </>
        )}
        <MerchantMapLink name={row.vendor} zone={row.zone} />
      </Typography>
    </Box>
  )
}

export function ItemSellers({ data, view, setView, doors }: { data: ItemKnowledge; view: ItemView; setView: SetItemView; doors: ItemPageDoors }): JSX.Element {
  // A merchant the player's log has met is in the game, whatever the tables say (lib/useMetInLog).
  const met = useMetVersion()
  const sellers = useMemo(() => {
    void met
    return rankedSellers(data.soldBy, (row) => sellerOutOfEra(row, catalogMerchant(row.vendor, row.zone)))
  }, [data, met])
  const links = useMemo(() => merchantDoors(doors), [doors])
  return (
    <ItemPanel title="Sold by" testId="item-sellers">
      {sellers.length === 0 && <Nothing>No merchant the wiki knows of.</Nothing>}
      <DoorsProvider value={links}>
        {(view.sellers ? sellers : sellers.slice(0, ROWS_SHOWN)).map((seller) => (
          <SellerLine key={seller.text} seller={seller} />
        ))}
      </DoorsProvider>
      <ShowAllButton all={view.sellers} total={sellers.length} cap={ROWS_SHOWN} noun="merchants" less="Show fewer" testId="item-sellers-all" onToggle={() => { setView({ sellers: !view.sellers }) }} />
    </ItemPanel>
  )
}
