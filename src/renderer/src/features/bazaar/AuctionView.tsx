// THE AUCTION HOUSE TAB (owner, 2026-12-16; it was the Bazaar tab, and everything that did is here) — the player's own
// Auction House trades and what trade chat asks and offers, in one place.
//
// One quiet row of controls (AuctionToolbar.tsx). Under it, what the filters add up to and the graphs, which fold away
// (owner, 2026-12-16: "move graphs to top"); then the ledger, every trade and offer as a line with money and a running
// total, or the same things By item. A name opens that item's prices, charts and watch over the list. Every number is worked out in shared/auctionLedger.ts and
// shared/auctionItems.ts, the chat's by the Bazaar's own rules (shared/bazaar.ts), from two engine modules:
// `auctionHouse` (his own lines) and `bazaar` (trade chat).
//
// The view id, the stored keys and the test ids keep the name `bazaar`, so nothing a player saved is lost.

import { type JSX, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Paper, Slider, Stack, Typography } from '@mui/material'
import { AUCTION_HOUSE_MODULE, type MerchantPrice } from '@shared/auctionHouse'
import { awaySales, itemLines, ledgerCsv, type Ledger, type LedgerLine } from '@shared/auctionLedger'
import { ledgerItem, pickedItem } from '@shared/auctionItems'
import { BAZAAR_MODULE_ID, type BazaarItem, type BazaarSort } from '@shared/bazaar'
import { asksWhatItIs, questNamesOf, type FactsFilter } from '@shared/bazaarFacts'
import { BAZAAR_MAX_PRICE_TIER, DEFAULT_BAZAAR_SORT, bazaarSavedSearchOf } from '@shared/bazaarSavedSearch'
import { FilterChip } from '../../components/FilterChip'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { LogReadInline } from '../../components/LogReadInline'
import { ViewToggle } from '../../components/ViewToggle'
import { ClearFilters } from '../../lib/ClearFilters'
import { localDayKey } from '../../lib/formatDate'
import { kept, type Kept } from '../../lib/kept'
import { useFilterState, useHistoryState } from '../../lib/useViewHistory'
import { useRawPref } from '../combat/useCombatPrefs'
import { useWishlist } from '../wishlist/useWishlist'
import { AuctionDetail } from './AuctionDetail'
import { AuctionGraphs } from './AuctionGraphs'
import AuctionItemList from './AuctionItemList'
import AuctionLedger from './AuctionLedger'
import { AuctionTiles } from './AuctionTiles'
import AuctionToolbar from './AuctionToolbar'
import { AUCTION_START, cleared, narrowed, type AuctionControlState } from './auctionFilters'
import { useDetailHidden } from './BazaarDetailToggle'
import { useHeardAlerts } from './BazaarWatcher'
import { keepOf, keeperOf, keptOwnItems, tradedNames } from './bazaarKeep'
import { clearBazaarSeed, peekBazaarSeed } from './bazaarSeed'
import { keptAuctionItems, useAuctionItems, useNoDropHidden, useTradeSnaps } from './useAuctionItems'
import { useBazaarWatch } from './useBazaarWatch'
import { useItemFacts } from './useItemFacts'
import { keptLedgerLines, useLedger } from './useLedger'

type Shown = 'ledger' | 'items'
const VIEW_KEY = 'eq.bazaar.view'
const NO_MERCHANTS: readonly MerchantPrice[] = []

/** Ledger or By item, remembered; an Overview search opens on the items it lists. */
function useShown(fromSearch: boolean): [Shown, (v: Shown) => void] {
  const [stored, setStored] = useRawPref(VIEW_KEY)
  const [opened, setOpened] = useState<Shown | null>(fromSearch ? 'items' : null)
  const set = useCallback(
    (v: Shown) => {
      setOpened(null)
      setStored(v)
    },
    [setStored]
  )
  return [opened ?? (stored === 'items' ? 'items' : 'ledger'), set]
}

/** The watch alerts raised this session, so one missed with the banner closed is still here. */
function HeardAlerts(): JSX.Element | null {
  const heard = useHeardAlerts()
  if (heard.length === 0) return null
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="bazaar-heard">
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Watch alerts this session
      </Typography>
      {heard.map((a) => (
        <Typography key={a.seq} variant="body2">
          <Box component="span" sx={{ color: 'text.secondary', mr: 1 }}>
            {a.at.slice(11)}
          </Box>
          {a.text}
        </Typography>
      ))}
    </Paper>
  )
}

interface ControlProps {
  ctl: AuctionControlState
  set: (patch: Partial<AuctionControlState>) => void
}

/** By item only: how the items are ranked and joined, not which ones there are. */
function ItemTools({ ctl, set }: ControlProps): JSX.Element {
  return (
    <>
      <FilterChip label="Popular" on={ctl.popular} onChange={(popular) => set({ popular })} title="Rank by platinum changing hands over the last 30 days: price times offers, and your own trades" testId="bazaar-popular" />
      <FilterChip label="All tiers as one" on={ctl.combineTiers} onChange={(combineTiers) => set({ combineTiers })} title="One row per item: every tier's price read at one tier, by how much a tier adds for that item" testId="bazaar-combine-tiers" />
      {ctl.combineTiers && (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }} data-testid="bazaar-price-tier">
          <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
            Price at +{ctl.priceTier}
          </Typography>
          <Slider size="small" min={0} max={BAZAAR_MAX_PRICE_TIER} step={1} marks value={ctl.priceTier} onChange={(_e, v) => set({ priceTier: v })} sx={{ width: 140 }} aria-label="Price at tier" />
        </Stack>
      )}
    </>
  )
}

/** The Quest box's choices, kept per (names, facts reader) so opening the box twice folds once. */
const questsSlot: Kept<string[]> = { last: null }

/** The picked item's lines out of the whole ledger's. */
function linesOf(lines: readonly LedgerLine[], x: BazaarItem | null, ctl: Pick<AuctionControlState, 'src' | 'sinceDays'>, today: string): LedgerLine[] {
  return x === null ? [] : itemLines(lines, x.item, x.combined === undefined ? x.tier : null, { src: ctl.src, days: ctl.sinceDays, today })
}

async function exportCsv(ledger: Ledger, today: string): Promise<void> {
  await window.eq.saveBazaarCsv(ledgerCsv([...ledger.rows].reverse()), `auction-house-${today}.csv`)
}

/** Everything the tab lists, under its filters. */
function useTrades(ctl: AuctionControlState, sort: BazaarSort, today: string) {
  const snaps = useTradeSnaps()
  const wishes = useWishlist()
  const { list: watch } = useBazaarWatch()
  const wished = useMemo(() => new Set(wishes.ready ? wishes.list.entries.map((e) => e.itemKey) : []), [wishes])
  const names = tradedNames(snaps.chat, snaps.ah)
  const factsOf = useItemFacts(names)
  const traded = keptOwnItems(snaps.ah)
  // A getter: the fold runs when the Quest box opens (AuctionFilterPanel), not on every render here.
  const quests = useCallback(() => kept(questsSlot, [names, factsOf], () => questNamesOf(names, factsOf)), [names, factsOf])
  // Both boxes' text is deferred: the letter shows at once and the lists follow when React has a moment.
  const text = useDeferredValue(ctl.text)
  const quest = useDeferredValue(ctl.quest)
  const { hideNoTrade, tradeskill, cls, kind, src, dir, minPrice, sinceDays } = ctl
  const facts = useMemo<FactsFilter>(() => ({ hideNoTrade, tradeskill, quest, cls, kind }), [hideNoTrade, tradeskill, quest, cls, kind])
  const show = useMemo(() => keeperOf(ctl.show, wished, watch), [ctl.show, wished, watch])
  const keep = useMemo(() => keepOf(show, facts, factsOf, traded), [show, facts, factsOf, traded])
  const lines = keptLedgerLines(snaps)
  const ledger = useLedger(lines, { src, dir, days: sinceDays, today, minPrice, text, asksItem: show !== undefined || asksWhatItIs(facts), itemKept: keep })
  const all = keptAuctionItems(snaps, ctl, today)
  const sum = useAuctionItems(all, { text, dir, sort, keep, minPrice })
  // Hide No Drop is on by default: the tab says how many items it alone keeps off (owner, 2026-12-15).
  const noDrop = useNoDropHidden(all, { text, dir, minPrice }, { show, facts, factsOf, traded })
  return { snaps, merchants: snaps.ah?.merchant ?? NO_MERCHANTS, watch, wished, factsOf, quests, lines, ledger, every: all.items, sum, noDrop }
}

/** Nothing to list: which module is still being read, or that nothing matches, with the way back. */
function Nothing({ src, snaps, ctl, onClear }: { src: AuctionControlState['src']; snaps: ReturnType<typeof useTradeSnaps>; ctl: AuctionControlState; onClear: () => void }): JSX.Element {
  if (src !== 'chat' && snaps.ah === null) return <LogReadInline module={AUCTION_HOUSE_MODULE} served={false} />
  if (src !== 'ah' && snaps.chat === null) return <LogReadInline module={BAZAAR_MODULE_ID} served={false} />
  if (!narrowed(ctl)) return <Typography variant="body2">No Auction House trades or trade chat offers in your log yet.</Typography>
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-testid="bazaar-nothing">
      <Typography variant="body2">Nothing matches.</Typography>
      <ClearFilters view="bazaar" label="Clear all" onClear={onClear} />
    </Stack>
  )
}

export default function AuctionView({ onOpenLoot }: { onOpenLoot: (item: string) => void }): JSX.Element {
  // Opened from an Overview saved search: that search's fields and order (bazaarSeed.ts).
  // The controls are a filter (lib/viewHistory.ts): kept by every door, unless an Overview saved search
  // brought its own; the sort and the picked item ride the history entry a link leaves.
  const [seed] = useState(peekBazaarSeed)
  const [ctl, setCtl] = useFilterState<AuctionControlState>('bazaar', 'controls', AUCTION_START, seed ? { ...AUCTION_START, ...seed.fields } : undefined)
  const [sort, setSort] = useHistoryState<BazaarSort>('bazaar', 'sort', () => seed?.sort ?? DEFAULT_BAZAAR_SORT)
  useEffect(clearBazaarSeed, [])
  const [pick, setPick] = useHistoryState<string | null>('bazaar', 'pick', null)
  const [who, setWho] = useHistoryState<string | null>('bazaar', 'who', null)
  const [shown, setShown] = useShown(seed !== null)
  const [detailHidden, setDetailHidden] = useDetailHidden()
  const today = localDayKey(Date.now())
  const { snaps, merchants, watch, wished, factsOf, quests, lines, ledger, every, sum, noDrop } = useTrades(ctl, sort, today)
  const detailRef = useRef<HTMLDivElement>(null)
  // A pick brings its panel up once it is drawn: it stands over the list, so with the page scrolled down to the rows
  // it opened out of sight and the press looked like it did nothing (review, 2026-12-16).
  const [jump, setJump] = useState(0)
  useEffect(() => {
    if (jump > 0) detailRef.current?.scrollIntoView({ block: 'start' })
  }, [jump])

  const set = (patch: Partial<AuctionControlState>): void => {
    const next = { ...ctl, ...patch }
    // Popular ranks by platinum traded, and leaves out what sells for under a platinum.
    if (patch.popular === true) {
      setSort({ key: 'volume', desc: true })
      if (next.minPrice === 0) next.minPrice = 1
    }
    setCtl(next)
  }
  const onClear = (): void => {
    setWho(null)
    setCtl(cleared(ctl))
  }
  const onSort = (next: BazaarSort): void => {
    setSort(next)
    if (ctl.popular && next.key !== 'volume') setCtl({ ...ctl, popular: false })
  }
  const onPick = useCallback(
    (key: string) => {
      setPick(key)
      setDetailHidden(false)
      setJump((n) => n + 1)
    },
    [setDetailHidden, setPick]
  )
  const onPickName = useCallback((item: string, tier: number) => onPick(`${item}|${String(tier)}`), [onPick])
  const onClose = useCallback(() => setPick(null), [setPick])
  const fold = useMemo(() => ({ hidden: detailHidden, setHidden: setDetailHidden }), [detailHidden, setDetailHidden])

  const byItem = shown === 'items'
  const picked = byItem ? (pickedItem(sum.items, pick) ?? sum.items.at(0) ?? null) : ledgerItem(every, ledger.rows, pick)
  const pickedLines = useMemo(() => linesOf(lines, picked, { src: ctl.src, sinceDays: ctl.sinceDays }, today), [lines, picked, ctl.src, ctl.sinceDays, today])
  const nothing = <Nothing src={ctl.src} snaps={snaps} ctl={ctl} onClear={onClear} />

  return (
    <Stack spacing={1.5} sx={{ p: 2 }} data-testid="bazaar-view">
      <AuctionToolbar state={ctl} set={set} onClear={onClear} quests={quests} onExport={() => void exportCsv(ledger, today)} search={() => bazaarSavedSearchOf(ctl, sort)} />
      <AuctionTiles ledger={ledger} src={ctl.src} />
      <AuctionGraphs ledger={ledger} src={ctl.src} today={today} merchants={merchants} />
      <HeardAlerts />
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <ViewToggle
          label="View"
          value={shown}
          options={[
            { value: 'ledger', label: 'Ledger', testId: 'bazaar-view-ledger' },
            { value: 'items', label: 'By item', testId: 'bazaar-view-items' }
          ]}
          onChange={setShown}
        />
        {byItem && <ItemTools ctl={ctl} set={set} />}
        <HiddenByFiltersNote count={noDrop} reason="No Drop" onShow={() => set({ hideNoTrade: false })} testId="bazaar-notrade-hidden" />
      </Stack>
      <Box ref={detailRef} sx={{ '&:empty': { display: 'none' } }}>
        {picked !== null && (
          <AuctionDetail
            item={picked}
            src={ctl.src}
            today={today}
            chatDay={sum.lastDay}
            ignoreOutliers={ctl.ignoreOutliers}
            lines={pickedLines}
            awaySales={awaySales(ledger)}
            onOpenLoot={onOpenLoot}
            {...(byItem ? { fold } : {})}
            onClose={onClose}
          />
        )}
      </Box>
      {byItem ? (
        <AuctionItemList items={sum.items} sort={sort} onSort={onSort} src={ctl.src} today={today} picked={picked?.key ?? null} wished={wished} watch={watch} factsOf={factsOf} onPick={onPick} empty={nothing} />
      ) : (
        <AuctionLedger ledger={ledger} src={ctl.src} who={who} onWho={setWho} factsOf={factsOf} onPick={onPickName} empty={nothing} />
      )}
    </Stack>
  )
}
