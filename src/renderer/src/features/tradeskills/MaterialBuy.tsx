// tradeskills/MaterialBuy.tsx — a material's Buy at cell, beside its Where cell on the picked recipe
// and in the plan's tree (owner, 2026-12-07, of the Where cell after the wiki's merchants joined it:
// "can we split this out a bit, it's overwhelming", picking "Separate Buy column" of three options).
//
// The cell is ONE line: the best place to buy. The player's own last purchase when the log has one
// (it is proven), with what one cost; else the nearest in-era merchant the material's own wiki page
// lists (`|soldby`, nearest first by the World map route from where the character stands, walking or
// by port: shared/tradeskillSellers.ts, the route inputs from a `SellerTravelProvider` above); else
// the recipe guide's merchant. "Merchant (Zone) · 2 zones · 7.35 pp", merchant and zone the section's
// links. Empty when no one sells it; "N out of era, hidden" when only out-of-era merchants do.
//
// Its hover is the whole list, as a card the pointer can enter (MUI tooltips are interactive unless
// told otherwise), so its links, locs and "Show on map" can be clicked: the log's line, every in-era
// wiki merchant nearest first with zone, loc (a click copies the /waypoint), how far and "Show on
// map", the guide's merchant line, and the out-of-era count last. The lines are the ones the Where
// cell drew before (`PaidLine`, `GuideSourceLine` from MaterialWhere.tsx, `WikiSellerLine` here).

import { useMemo, type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { BookIngredient } from '@shared/tradeskillBook'
import type { GuideMaterialLine, GuideSource } from '@shared/tradeskillGuide'
import { lastPaid, ppText, type LastPaid } from '@shared/tradeskillMoney'
import { inEraSellers, nearestSellers, sellerLoc, tripDetail, tripText, type PlacedSeller, type SellerTrip } from '@shared/tradeskillSellers'
import { CopyLoc } from '../../components/CopyLoc'
import { CARD_TIP_SX, Tooltip } from '../../lib/Tooltip'
import { useMetVersion } from '../../lib/useMetInLog'
import { useFacts } from './benchFacts'
import { GuideSourceLine, PaidLine, SourceChip, guideSells, useGuideSource } from './MaterialWhere'
import { useSellerTravel, type SellerTravelState } from './sellerTravel'
import { MerchantLink, MerchantMapLink, ZoneLink, catalogMerchant } from './tradeskillLinks'

const LINE_SX = { color: 'text.secondary', display: 'block' } as const

/** The hover's card: the page's surface, wide enough for a merchant's line with its loc and way there. */
const BUY_TIP_SLOT = { tooltip: { sx: { ...CARD_TIP_SX, maxWidth: 520, p: 1 } } } as const

const BUY_HEAD_TIP = "Where to buy it: your log's last purchase, else the nearest merchant the item's wiki page lists, else the recipe guide's. Hover a cell for every merchant."

/** How far a seller is from where the character stands ("2 zones", "port to X + 1 zone"), the way spelled out on hover. */
function TripWords({ seller, travel }: { seller: PlacedSeller; travel: SellerTravelState | null }): JSX.Element | null {
  const trip = seller.trip
  if (travel === null || trip === null) return null
  return (
    <>
      {' · '}
      <Tooltip title={tripDetail(trip, travel.zoneName)}>
        <span data-testid="tradeskill-seller-trip">{tripText(trip, travel.zoneName)}</span>
      </Tooltip>
    </>
  )
}

/** One merchant the item's wiki page lists: the merchant, its zone, its loc (a click copies the /waypoint), how far, and "Show on map". */
function WikiSellerLine({ seller, travel }: { seller: PlacedSeller; travel: SellerTravelState | null }): JSX.Element {
  const { row } = seller
  const loc = sellerLoc(row)
  return (
    <Typography variant="caption" sx={LINE_SX} data-testid="tradeskill-material-wiki-seller">
      <SourceChip kind="wiki" />
      Sold by <MerchantLink name={row.vendor} zone={row.zone} />
      {row.zone !== undefined && (
        <>
          {' in '}
          <ZoneLink zone={row.zone} />
        </>
      )}
      {row.area !== undefined && `, ${row.area}`}
      {loc !== null && (
        <>
          {', loc '}
          <CopyLoc loc={loc} mob={row.vendor} zone={row.zone} />
        </>
      )}
      <TripWords seller={seller} travel={travel} />
      <MerchantMapLink name={row.vendor} zone={row.zone} />
    </Typography>
  )
}

/** "3 out of era, hidden": the merchants the era setting leaves out, counted as a material's drops are. */
function HiddenLine({ count }: { count: number }): JSX.Element | null {
  if (count === 0) return null
  return (
    <Typography variant="caption" sx={LINE_SX} data-testid="tradeskill-material-sellers-hidden">
      {`${String(count)} out of era, hidden`}
    </Typography>
  )
}

/**
 * The merchants the material's own wiki page lists, in era and nearest first (null when the page
 * lists none), and how many the era setting left out.
 */
function useWikiSellers(ingredient: BookIngredient, travel: SellerTravelState | null): { placed: PlacedSeller[]; outOfEra: number } | null {
  const { index, eraOnly } = useFacts()
  // An out-of-era merchant the player's log has met is shown again (lib/useMetInLog).
  const met = useMetVersion()
  const rows = index.materials.get(ingredient.key)?.soldBy
  return useMemo(() => {
    void met
    if (rows === undefined) return null
    const { kept, outOfEra } = inEraSellers(rows, eraOnly, (row) => catalogMerchant(row.vendor, row.zone))
    return { placed: nearestSellers(kept, travel?.travel ?? null), outOfEra }
  }, [rows, eraOnly, travel, met])
}

/** The cell's one line: a merchant, its zone, how far, and what one cost when the log says. */
interface BestBuy {
  merchant: string
  zone?: string
  trip: SellerTrip | null
  /** copper for one, from the log's purchase */
  unit?: number
}

/** A merchant and its zone, the zone left out when the line names none. */
function at(merchant: string, zone: string | undefined, trip: SellerTrip | null): BestBuy {
  return { merchant, ...(zone === undefined ? {} : { zone }), trip }
}

/** The log's last purchase (proven, with its price), else the nearest wiki merchant, else the guide's; null when none names one. */
function bestBuy(paid: (LastPaid & { trip: SellerTrip | null }) | null, nearest: PlacedSeller | undefined, guide: GuideSource | null): BestBuy | null {
  if (paid !== null) return { ...at(paid.merchant, paid.zone, paid.trip), unit: paid.unit }
  if (nearest !== undefined) return at(nearest.row.vendor, nearest.row.zone, nearest.trip)
  if (guide?.merchant !== undefined) return at(guide.merchant, guide.zone, null)
  return null
}

/** The best place to buy, as one line; "+N more" names the other places the hover lists. */
function BestLine({ best, travel, more }: { best: BestBuy; travel: SellerTravelState | null; more: number }): JSX.Element {
  const far = travel === null ? '' : tripText(best.trip, travel.zoneName)
  return (
    <Typography variant="body2">
      <MerchantLink name={best.merchant} zone={best.zone} />
      {best.zone !== undefined && (
        <>
          {' ('}
          <ZoneLink zone={best.zone} />
          {')'}
        </>
      )}
      {far !== '' && ` · ${far}`}
      {best.unit !== undefined && ` · ${ppText(best.unit)}`}
      {more > 0 && (
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {` · +${String(more)} more`}
        </Box>
      )}
    </Typography>
  )
}

/**
 * A material's Buy at cell: the best place to buy on one line, every place on hover. `own` is the
 * guide's line for this very recipe, when the materials themselves are the guide's (`WhereCell`'s
 * rule); its merchant, or else the guide's merchant for the item, joins the list.
 */
export function BuyAtCell({ ingredient, own }: { ingredient: BookIngredient; own?: GuideMaterialLine }): JSX.Element | null {
  const { craft } = useFacts()
  const travel = useSellerTravel()
  const sellers = useWikiSellers(ingredient, travel)
  const guide = useGuideSource(ingredient.key, own)
  const sells = guideSells(guide) ? guide : null
  const paid = lastPaid(craft, ingredient.key)
  const [paidMerchant, paidZone] = [paid?.merchant, paid?.zone]
  // The log's merchant is routed like a wiki one, so its line says how far too.
  const paidTrip = useMemo(
    () => (paidMerchant === undefined || paidZone === undefined ? null : (nearestSellers([{ vendor: paidMerchant, zone: paidZone }], travel?.travel ?? null)[0]?.trip ?? null)),
    [paidMerchant, paidZone, travel]
  )
  const placed = sellers?.placed ?? []
  const outOfEra = sellers?.outOfEra ?? 0
  const best = bestBuy(paid === null ? null : { ...paid, trip: paidTrip }, placed[0], sells)
  if (best === null) return <HiddenLine count={outOfEra} />
  const places = Number(paid !== null) + placed.length + Number(sells !== null)
  return (
    <Tooltip
      placement="bottom-start"
      enterDelay={250}
      enterNextDelay={100}
      leaveDelay={100}
      slotProps={BUY_TIP_SLOT}
      title={
        <Box data-testid="tradeskill-material-buy-list">
          <PaidLine ingredient={ingredient} />
          {placed.map((seller) => (
            <WikiSellerLine key={`${seller.row.vendor}\n${seller.row.zone ?? ''}`} seller={seller} travel={travel} />
          ))}
          {sells !== null && <GuideSourceLine source={sells} />}
          <HiddenLine count={outOfEra} />
        </Box>
      }
    >
      <Box sx={{ minWidth: 0 }} data-testid="tradeskill-material-buy">
        <BestLine best={best} travel={travel} more={places - 1} />
      </Box>
    </Tooltip>
  )
}

/** The Buy at column's head, with what the cell picks and that its hover lists every merchant. */
export function BuyAtHead(): JSX.Element {
  return (
    <Tooltip title={BUY_HEAD_TIP}>
      <Typography variant="caption">Buy at</Typography>
    </Tooltip>
  )
}
