import { type Dispatch, type JSX, type SetStateAction, useCallback, useEffect, useMemo, useState } from 'react'
import { Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { isNotUpgradeable } from '@shared/itemNotUpgradeable'
import { itemDroppers, mobCount, otherZones, viewDroppers, zoneCount } from '@shared/itemPage'
import { ITEM_MERGE_MAX_TIER, itemBaseName } from '@shared/itemStats'
import { itemFlavor } from '@shared/itemFlavor'
import { itemDisplayName } from '@shared/itemDisplayName'
import { rankedDrops } from '@shared/planner/sourceText'
import { hasWish } from '@shared/planner/wishlist'
import type { ItemKnowledge, LootEvent } from '@shared/types'
import type { Timeslice } from '@shared/timeslice'
import type { ItemUpgradeState } from '@shared/itemUpgrade'
import { isAcquisition } from '@shared/lootDisposition'
import { wikiPageUrl } from '@shared/wiki'
import { mobNameShared, sourceItemKey, sourcesFor } from '../../lib/itemSources'
import { EQ_ITEM_COLORS } from '../../lib/ItemWindow'
import { heldItemKnowledge, rememberItemKnowledge } from '../../lib/KnownItemTooltip'
import { useCrawlStays } from '../../lib/lootedByYou'
import { useMotesLink } from '../../lib/motesLink'
import { ObservedItemWindow } from '../../lib/ObservedItemWindow'
import { useMetVersion } from '../../lib/useMetInLog'
// THE ONE UPGRADE CONTROL: the Gear toolbar's slider, mounted under the item card (fork decision,
// kaltinril 2026-09-13) — same two sliders, same label, same calculator behind the numbers.
import UpgradeSlider from '../gear/UpgradeSlider'
import type { InventoryRow } from '../inventory/reconcile'
import { EraChip } from '../planner/PlannerChips'
import type { EraSubject } from '../planner/plannerData'
// THE ONE WISH CONTROL (JOS-343/346) and the ONE gear-wish builder (wishSearch.ts) — the drill-down
// writes the same bytes the Gear table's row control writes, through the same shared document.
import { useWishlist } from '../wishlist/useWishlist'
import WishToggle from '../wishlist/WishToggle'
import { wishFromGear } from '../wishlist/wishSearch'
import { ItemDroppers } from './itemPage/ItemDroppers'
import { ItemFacts, LootedOverTime } from './itemPage/ItemFacts'
import { ItemHeld } from './itemPage/ItemHeld'
import { ItemSellers } from './itemPage/ItemSellers'
import { ItemUses } from './itemPage/ItemUses'
import { ItemZones } from './itemPage/ItemZones'
import { NEW_ITEM_VIEW, type ItemView, type ItemViews } from './itemPage/itemView'
import { ItemPanel, type ItemPageDoors } from './itemPage/parts'
import { isWearable, itemWindowBlock, upgradeSeed, windowUpgrade } from './itemUpgradeSim'
import { fillMoteCalc } from './motes/moteStore'
import { useItemDropChance } from './useItemDropChance'
import { useItemZoneRates } from './useItemZoneRates'

/**
 * "What it's for" knowledge (Task #53): this item's lore, quests, recipes and merchants. It opens on the record a hover or
 * an earlier visit left (so Back draws the whole page at once and finds its scroll), and asks main again behind it. Main
 * never rejects: it degrades to a cached-negative or offline record.
 */
interface ItemKnowledgeState {
  data: ItemKnowledge | null
  loading: boolean
}

function useItemKnowledge(item: string, open: boolean): ItemKnowledgeState {
  const [data, setData] = useState<ItemKnowledge | null>(() => heldItemKnowledge(item))
  const [loading, setLoading] = useState(open)
  useEffect(() => {
    if (!open) return
    let alive = true
    setData(heldItemKnowledge(item))
    setLoading(true)
    void window.eq
      .lookupItem(item)
      .then((k) => {
        rememberItemKnowledge(item, k)
        if (alive) setData(k)
      })
      .catch(() => {
        /* main never rejects; guard anyway */
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [item, open])
  return { data, loading }
}

/**
 * ADD THIS ITEM TO THE WISH LIST, from the drill-down (fork decision, kaltinril 2026-08-15: the gesture the Gear
 * rows already have, on the surface where you are LOOKING at the item). Same control, same builder,
 * same key: `sourceItemKey(name)` is `itemKey(name)` re-applied renderer-side, so a wish written
 * here and one written from the Gear table are one wish — the document dedupes them by that key.
 *
 * NOTHING RENDERS UNTIL THE DOCUMENT HAS LOADED — the same absent-not-disabled rule the Gear
 * table's control follows (GearTableProps.onToggleWish): before `ready`, "not wished" would be a
 * default posing as an answer, and the control would offer the wrong action.
 */
function ItemWish({ item }: { item: string }): JSX.Element | null {
  const wishlist = useWishlist()
  if (!wishlist.ready) return null
  const key = sourceItemKey(item)
  const wished = hasWish(wishlist.list, key)
  return (
    <WishToggle
      name={item}
      wished={wished}
      testId="item-detail-wish"
      outlined
      onToggle={() => {
        // The BASE name, never the displayed one: a "+2" copy on a loot line is still one item,
        // and the corpus key the list joins on is the `+N`-stripped spelling.
        if (wished) wishlist.remove(key)
        else wishlist.add(wishFromGear({ key, name: itemBaseName(item) }, Date.now()))
      }}
    />
  )
}

/** The mote calculator on this item, from the tier and progress the slider reads (Loot > Motes). None at +11. */
function MoteCostButton({ item, upgrade }: { item: string; upgrade: ItemUpgradeState }): JSX.Element | null {
  const openMotes = useMotesLink()
  if (openMotes === null || upgrade.full > ITEM_MERGE_MAX_TIER) return null
  return (
    <Button
      size="small"
      variant="outlined"
      data-testid="item-detail-mote-cost"
      title={`How many motes or fragments +${String(upgrade.full)} to +${String(upgrade.full + 1)} takes`}
      onClick={() => {
        fillMoteCalc({ name: itemBaseName(item), tier: upgrade.full, fraction: upgrade.fraction })
        openMotes()
      }}
    >
      Mote cost
    </Button>
  )
}

/** The item's page on eqlwiki.com. A record with no page says so once it has landed, instead of a button to nowhere. */
function WikiPage({ knowledge }: { knowledge: ItemKnowledgeState }): JSX.Element | null {
  const url = wikiPageUrl(knowledge.data?.page)
  if (url !== undefined) {
    return (
      <Button size="small" variant="outlined" href={url} target="_blank" rel="noreferrer" title="Open on eqlwiki.com" data-testid="item-detail-wiki">
        Wiki page ↗
      </Button>
    )
  }
  if (knowledge.loading) return null
  return (
    <Typography variant="caption" data-testid="item-detail-no-wiki" sx={{ color: 'text.secondary', alignSelf: 'center' }}>
      The wiki has no page for it yet.
    </Typography>
  )
}

/* The item as the GAME shows it: wiki base data, drawn in the item-window language.
   `stats` (posky's scraped block) is the offline fallback when the wiki lookup hasn't
   structured one yet.

   AND AT ANY PLUS-STATE, for a WEARABLE item (fork decision, kaltinril 2026-09-13): the Gear
   toolbar's simulate-upgrade slider sits under the card, and the window draws the item at the
   state it reads. The slider opens where the name says the item IS (`upgradeSeed`), and the base
   block is drawn at that tier, its meter reading the name as always; a simulation is only ever
   tagged once the reader has asked for one (`windowUpgrade`). State is per item, not remembered:
   the column is keyed by `item`. */
function ItemWindowColumn({
  item,
  stats,
  knowledge
}: {
  item: string
  stats?: string
  knowledge: ItemKnowledgeState
}): JSX.Element {
  const block = useMemo(
    () => itemWindowBlock(knowledge.data?.stats, stats ?? knowledge.data?.statsBlock),
    [knowledge.data, stats]
  )
  const seed = upgradeSeed(item)
  const [upgrade, setUpgrade] = useState(seed)
  const drawn = windowUpgrade(upgrade, seed)
  const upgradeable = isWearable(block) && !isNotUpgradeable(item)
  return (
    <Box sx={{ minWidth: 0 }}>
      <ObservedItemWindow
        name={item}
        stats={block}
        iconId={knowledge.data?.iconId}
        flavor={itemFlavor(knowledge.data)}
        upgrade={drawn.upgrade}
        simulated={drawn.simulated}
        penaltiesGrow={knowledge.data?.penaltiesGrow === true}
      />
      {upgradeable && (
        <Box sx={{ mt: 1 }} data-testid="item-detail-upgrade">
          <UpgradeSlider state={upgrade} onChange={setUpgrade} testId="item" wrap />
        </Box>
      )}
      <Stack direction="row" useFlexGap sx={{ mt: 1, gap: 1, flexWrap: 'wrap' }}>
        <ItemWish item={item} />
        <WikiPage knowledge={knowledge} />
        {upgradeable && <MoteCostButton item={item} upgrade={upgrade} />}
      </Stack>
      {knowledge.loading && !knowledge.data && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1, color: 'text.secondary' }}>
          <CircularProgress size={14} />
          <Typography variant="caption">Looking up this item…</Typography>
        </Stack>
      )}
    </Box>
  )
}

export interface ItemDetailProps {
  item: string
  events: readonly LootEvent[]
  stats?: string
  isQuestItem: boolean
  /**
   * The timeslice the caller's `events` were already cut to (JOS-130), so the per-zone rates
   * divide by the SAME stretch those drops were counted over. Absent ⇒ the whole record, which is
   * what this drill-down has always measured and what the Mobs tab's dialog still wants: it opens
   * over a page that has no slice control, and a rate quietly measured over somebody else's
   * window is worse than a rate over all of it.
   */
  slice?: Timeslice
  /**
   * The item's WHOLE loot record, for the Dropped by drop chance only, when `events` were cut to a slice. The
   * chance's K is the kills module's whole record, which has no per-kill times to cut, so its drops must span
   * the same: 10 drops in the last hour over 400 kills of all time would read 2.5% for a 50% drop. Absent ⇒
   * `events` is already the whole record (the Mobs tab's dialog, or the Loot tab under All).
   */
  chanceEvents?: readonly LootEvent[]
  /** The Loot tab's reconciled row for the item, when the host has one: what came after the export, and a currency's own count
   *  (itemPage/ItemHeld.tsx). The copies in the export are read by the page itself. */
  held?: InventoryRow
}

/** The loot rows this page counts, the wiki's droppers and everything joined from the two. */
function useItemPage(p: Pick<ItemDetailProps, 'item' | 'events' | 'slice' | 'chanceEvents'>, data: ItemKnowledge | null) {
  const { item, events, slice, chanceEvents } = p
  /**
   * EVERY NUMBER BELOW IS ABOUT LOOTING, so the destroys come out here (JOS-401, the census): a destroy names no mob, it
   * is not a drop, and it happened in your bags. HERE rather than at the call sites (the Loot tab's pane and the Mobs
   * tab's dialog) because there are two of them and a third would inherit the answer.
   */
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives LootEvent. Becomes a view descriptor when the source lands.
  const looted = useMemo(() => events.filter(isAcquisition), [events])
  const crawls = useCrawlStays()
  // The per-zone RATES (JOS-78): their own hook, because they join the progression snapshot for the active time.
  const zoneRates = useItemZoneRates(looted, slice)
  // The drop chance over the WHOLE record, like its kills (ItemDetailProps.chanceEvents). Its join takes only
  // acquisitions with a source mob itself, so the unfiltered record goes in as it is.
  const { chanceOf, killsOf } = useItemDropChance(item, chanceEvents ?? looted)
  // What the log met is in the game, whatever the tables say (lib/useMetInLog).
  const met = useMetVersion()
  const known = useMemo(() => {
    void met
    return rankedDrops(sourcesFor(sourceItemKey(item)), data?.dropsFrom)
  }, [item, data, met])
  const droppers = useMemo(() => itemDroppers({ looted, record: chanceEvents, crawls, known, shared: mobNameShared, chanceOf, killsOf }), [looted, chanceEvents, crawls, known, chanceOf, killsOf])
  const wikiZones = useMemo(() => otherZones(known, looted), [known, looted])
  return { looted, zoneRates, droppers, wikiZones }
}

/** The item as the era join sees it, for the mark beside "Who drops it": its key and its own page's banner. */
function eraSubject(item: string, data: ItemKnowledge | null): EraSubject {
  return { key: sourceItemKey(item), ...(data?.eraTag === undefined ? {} : { eraTag: data.eraTag }) }
}

/** The Loot list's time and zone pick in words; undefined when it takes the whole log. */
function periodOf(slice: Timeslice | undefined): string | undefined {
  return slice === undefined || (slice.id === 'all' && slice.zoneKey === null) ? undefined : slice.caption
}

/** One column until there is room for two: the card and what you hold on the left, everything else on the right. The width is
 *  the page's own (a container query): the menu and the Mobs tab's dialog both leave it narrower than the window. */
const PAGE_SX = { display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)', '@container itempage (min-width: 800px)': { gridTemplateColumns: '300px minmax(0, 1fr)' } } as const
/** Narrow, the card stands beside what you hold and who sells it instead of over them. */
const LEFT_SX = { display: 'grid', gap: 1.5, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)', '@container itempage (min-width: 560px) and (max-width: 799.95px)': { gridTemplateColumns: '300px minmax(0, 1fr)' } } as const
const PAIR_SX = { display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)', '@container item (min-width: 640px)': { gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)' } } as const

/**
 * THE ITEM PAGE ITSELF, chrome-free (owner's mockup, 2026-12-16; requirements/item-page.md): the game's item window, what
 * you hold and who sells it, beside your totals, what it is for, who drops it and where.
 *
 * Split out of the dialog (2026-08-04) because the Loot tab retired its popover for a PANE TAKEOVER with a breadcrumb
 * (`ItemDetailPane`), while the Mobs tab's drop rows still open the same page as a dialog over a page they must not lose.
 * Two chromes, ONE body: a second copy would drift the moment either surface gained a section.
 *
 * `active` gates the knowledge fetch. The dialog passes its own `open` (a closed dialog stays mounted); the pane passes
 * true, because a pane that is rendered IS the screen. `memory`: the reader's picks by item, kept by the pane on the
 * history entry; the dialog keeps its own for as long as it is open.
 */
export function ItemDetailContent({
  item,
  events,
  stats,
  active,
  slice,
  chanceEvents,
  held,
  doors = NO_DOORS,
  memory
}: Omit<ItemDetailProps, 'isQuestItem'> & {
  active: boolean
  doors?: ItemPageDoors
  memory?: [ItemViews, Dispatch<SetStateAction<ItemViews>>]
}): JSX.Element {
  const knowledge = useItemKnowledge(item, active)
  const { data, loading } = knowledge
  const page = useItemPage({ item, events, slice, chanceEvents }, data)
  const own = useState<ItemViews>({})
  const [views, setViews] = memory ?? own
  const view = views[item] ?? NEW_ITEM_VIEW
  const setView = useCallback((change: Partial<ItemView>) => { setViews((v) => ({ ...v, [item]: { ...(v[item] ?? NEW_ITEM_VIEW), ...change } })) }, [item, setViews])
  const picks = { view, setView, doors }
  const { looted, zoneRates, droppers, wikiZones } = page
  return (
    <Box sx={{ containerType: 'inline-size', containerName: 'itempage' }}>
      <Box sx={PAGE_SX}>
        <Box sx={LEFT_SX}>
          <ItemWindowColumn key={item} item={item} stats={stats} knowledge={knowledge} />
          <Stack spacing={1.5} sx={{ minWidth: 0 }}>
            <ItemHeld item={item} row={held} />
            {data !== null && <ItemSellers data={data} {...picks} />}
          </Stack>
        </Box>
        <Box sx={{ containerType: 'inline-size', containerName: 'item', minWidth: 0 }}>
          <Stack spacing={2}>
            <ItemFacts looted={looted} mobs={mobCount(viewDroppers(droppers, 'seen'))} zones={zoneCount(zoneRates.rows)} period={periodOf(slice)} />
            {data !== null && <ItemUses data={data} {...picks} />}
            {data === null && loading && (
              <ItemPanel title="What it is for" testId="item-uses-loading">
                <CircularProgress size={14} />
              </ItemPanel>
            )}
            <Box sx={PAIR_SX} data-testid="loot-db-sources">
              <ItemDroppers rows={droppers} {...picks} cut={chanceEvents !== undefined} era={<EraChip subject={eraSubject(item, data)} outOnly />} />
              <ItemZones rows={zoneRates.rows} clipped={zoneRates.clipped} looted={looted.length > 0} wiki={wikiZones} {...picks} />
            </Box>
            <LootedOverTime looted={looted} />
          </Stack>
        </Box>
      </Box>
    </Box>
  )
}

const NO_DOORS: ItemPageDoors = {}

export function ItemDetailDialog({
  open,
  onClose,
  item,
  events,
  stats,
  isQuestItem,
  onOpenLoot
}: ItemDetailProps & {
  open: boolean
  onClose: () => void
  /**
   * The route OUT of the dialog chrome and into the Loot tab's own pane on this item (fork decision,
   * kaltinril 2026-08-17) — the same drill the Gear and Wishlist names deep-link to, with the breadcrumb,
   * the timeslice and the reconcile counts this dialog deliberately does not carry. Optional
   * because the dialog's host must have the router in hand (the Mobs tab does); absent draws
   * nothing rather than a dead button.
   */
  onOpenLoot?: (item: string) => void
}): JSX.Element {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pr: 6 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Box component="span" sx={{ color: EQ_ITEM_COLORS.name }}>
            {itemDisplayName(item)}
          </Box>
          {isQuestItem && <Chip size="small" color="primary" variant="outlined" label="Plane of Sky" />}
          {onOpenLoot !== undefined && (
            <Button
              size="small"
              onClick={() => {
                // Close first: navigation unmounts the host view, and a dialog left "open" on an
                // unmounting page is a transition the user never asked to watch. The page itself
                // is not lost with the view: the link keeps MobsView's drill on the history entry
                // it leaves (lib/viewHistory.ts), so `Back to Mobs` lands on the mob whose dialog
                // this was, not on the search list it used to.
                onClose()
                onOpenLoot(item)
              }}
            >
              Open in Loot
            </Button>
          )}
        </Stack>
        <IconButton onClick={onClose} sx={{ position: 'absolute', right: 8, top: 8 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <ItemDetailContent item={item} events={events} stats={stats} active={open} />
      </DialogContent>
    </Dialog>
  )
}
