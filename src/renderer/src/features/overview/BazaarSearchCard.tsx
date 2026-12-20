// BazaarSearchCard — an Overview widget holding one saved Auction House tab search (plan Phase 2; owner ask
// 2026-11-27: "like bazaar they could put a specific item or search with specific settings").
// Each copy the player adds keeps its own search; the items and prices come from the tab's own
// pipeline (useBazaarSavedSearch), so they match the tab with the same filters.

import type { JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { ownPriceText } from '@shared/auctionItems'
import type { BazaarItem, OwnTrade } from '@shared/bazaar'
import { bazaarSearchLabel, type BazaarSavedSearch } from '@shared/bazaarSavedSearch'
import { useBazaarSavedSearch } from '../bazaar/useBazaarSavedSearch'
import { ItemName, priceOf } from '../bazaar/BazaarItemCells'
import { Move } from '../bazaar/BazaarMove'
import { DashCard, QuietNote } from '../combat/combatShared'
import { OpenTabButton } from './OpenTabButton'
import { WidgetSettingsButton } from './WidgetSettingsButton'

/** The player's own last price, sold before bought, or null. */
function ownPrice(item: BazaarItem): { word: string; trade: OwnTrade } | null {
  const sold = item.own?.sold[0]
  const paid = item.own?.paid[0]
  if (sold !== undefined) return { word: 'you sold', trade: sold }
  return paid === undefined ? null : { word: 'you paid', trade: paid }
}

/** The player's own price, then asking when anyone is selling, else what buyers offer, marked as such. */
function PriceCell({ item }: { item: BazaarItem }): JSX.Element {
  const own = ownPrice(item)
  return (
    <Stack direction="row" spacing={1} sx={{ flexShrink: 0, alignItems: 'baseline' }}>
      {own !== null && (
        <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
            {own.word}
          </Typography>{' '}
          {ownPriceText(own.trade)}
        </Typography>
      )}
      {(item.asking !== null || item.offered !== null || own === null) && <ChatPrice item={item} />}
    </Stack>
  )
}

function ChatPrice({ item }: { item: BazaarItem }): JSX.Element {
  const asking = item.asking !== null
  return (
    <Stack direction="row" spacing={0.75} sx={{ flexShrink: 0, alignItems: 'baseline' }}>
      {asking && <Move f={item.askingMove} />}
      <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
        {asking ? priceOf(item, item.asking) : priceOf(item, item.offered)}
      </Typography>
      {!asking && item.offered !== null && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          WTB
        </Typography>
      )}
    </Stack>
  )
}

function Row({ item, onOpenLoot }: { item: BazaarItem; onOpenLoot: (item: string) => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} data-testid="overview-bazaar-row" sx={{ alignItems: 'baseline', minWidth: 0, py: 0.3 }}>
      <Box sx={{ minWidth: 0, display: 'flex', overflow: 'hidden' }}>
        <ItemName item={item} onOpenLoot={onOpenLoot} />
      </Box>
      <Box sx={{ flexGrow: 1 }} />
      <PriceCell item={item} />
    </Stack>
  )
}

export interface BazaarSearchCardProps {
  id: string
  settings: BazaarSavedSearch
  onOpenBazaar: (s: BazaarSavedSearch) => void
  onOpenLoot: (item: string) => void
  onEditSettings: () => void
}

export function BazaarSearchCard({ id, settings, onOpenBazaar, onOpenLoot, onEditSettings }: BazaarSearchCardProps): JSX.Element {
  const view = useBazaarSavedSearch(settings)
  const more = view.total - view.items.length
  return (
    <DashCard
      title={bazaarSearchLabel(settings)}
      testId={`overview-widget-${id}`}
      right={
        <Stack direction="row" sx={{ alignItems: 'center', flexShrink: 0 }}>
          <WidgetSettingsButton testId={`overview-settings-${id}`} onOpen={onEditSettings} />
          <OpenTabButton label="Open Auction House" testId={`overview-open-bazaar-${id}`} onOpen={() => onOpenBazaar(settings)} />
        </Stack>
      }
    >
      {!view.ready ? (
        <QuietNote>Reading your log...</QuietNote>
      ) : view.items.length === 0 ? (
        <QuietNote>{view.anyOffers ? 'Nothing matches this search yet.' : 'No trades or trade offers in your log yet.'}</QuietNote>
      ) : (
        <>
          {view.items.map((item) => (
            <Row key={item.key} item={item} onOpenLoot={onOpenLoot} />
          ))}
          {more > 0 && (
            <Typography variant="caption" sx={{ color: 'text.secondary', mt: 0.25 }}>
              {`and ${more.toLocaleString()} more on the Auction House tab`}
            </Typography>
          )}
        </>
      )}
    </DashCard>
  )
}
