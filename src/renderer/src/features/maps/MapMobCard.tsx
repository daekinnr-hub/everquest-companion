// MapMobCard.tsx — the Zone page's MOB CARD (owner, 2026-12-14: "can we do like hover cards or click cards on the mob
// names or something?"; requirements/map-improvements.md).
//
// IT IS THE APP'S ONE MOB CARD (lib/hoverCards.tsx `MobCard`, the Timers tab's and the factions' hover), fed what
// the Zone page knows and that card's other hosts do not:
//   - where: the spawn points the wiki states, in /loc order (the row's own pins, mobPins.ts);
//   - resists: the con card's notable resists and its words (overlay/conCardRows.ts `notableChips`, `chipLabelParts`),
//     from the same `resistProfile` answer the con card and the mob page read;
//   - the drops with this character's marks (useZoneLootHere.ts): an upgrade with its gain, the wish list.
//   - the page's common loot as its own short list (`MobCardDrops.common`): the upgrade marker counts it, so the card
//     shows it (owner, 2026-12-15, Battle Master Ska`tu's Sarnak Skullsplitter).
// The level and zone line, the drop table, "also looted by you" and the quests are the card's own, unchanged.
//
// TWO WAYS TO OPEN IT. A hover on a mob's name is the quick card (MUI Tooltip, no pointer, as on the Timers tab). A
// click pins it (`PinnedMobCard`): it stays until Escape, its close button or a click outside, and its drop names are
// the app's item card anchors, so each can be hovered. One card is pinned at a time (useMapPane.ts `card`).

import { useEffect, useMemo, useState, type JSX, type ReactElement } from 'react'
import { Box, ClickAwayListener, IconButton, Popper } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import TrendingUpIcon from '@mui/icons-material/TrendingUp'
import { conCardChips } from '@shared/conCard'
import { goodBadVar } from '@shared/goodBad'
import { JUNK_TITLE } from '@shared/junkItem'
import { upgradeText, upgradeTitle, type LootMarks } from '@shared/lootHere'
import { RESIST_AXIS_WORDS } from '@shared/resistTypes'
import { CARD_BG, CARD_LABEL, MOB_CARD_SLOT_PROPS, MobCard, type MobCardDrops, type MobCardNote } from '../../lib/hoverCards'
import { mainCardIcon } from '../../lib/mainCardDrops'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { Tooltip } from '../../lib/Tooltip'
import { chipLabelParts, conCardTotalN, notableChips } from '../../overlay/conCardRows'
import { countText } from '../resists/resistRow'
import { DonorName } from '../planner/PlannerChips'
import { mainMobLookup } from '../timers/mobLookup'
import { rowNote } from './MapMobPaneRow'
import type { MapPaneRow, MobPaneRow } from './mobPins'
import { useZoneLoot } from './useZoneLootHere'
import { coordText } from './waypoint'
import { saveHideJunk, useHideJunk, useModeSeen, usePlaceMode } from './zonePlace'
import { LIGHTBOX_ATTR, MobPortraitLarge, lightboxOpen } from './MobPortrait'

/** The quick card lists this many drops; a pinned card lists every one the page states (up to this). */
const QUICK_DROPS = 8
const PINNED_DROPS = 60
/** Common loot (the page's shared, often ultra rare table) lists this many before "+N common loot" (owner, 2026-12-15). */
const QUICK_COMMON = 3
const PINNED_COMMON = 12
/** Spawn points listed on the card; the rest are on the map. */
const WHERE_LINES = 4

/** The attribute on everything whose click pins a mob card: a click there is not a click outside the pinned one. */
export const CARD_DOOR = 'data-card-door'

/** A pinned card: whose, and where it was opened (the row or pin's box), and which side of it it opens on. */
export interface PinnedCard {
  row: MobPaneRow
  rect: { left: number; top: number; width: number; height: number }
  placement: 'left-start' | 'right-start'
}

/** "Where:" — the spawn points the page states (the row's pins, in /loc order), or why there are none. */
export function whereNote(row: MobPaneRow): MobCardNote {
  const lines = row.pins.slice(0, WHERE_LINES).map((p) => `${coordText(p)}${p.pct === undefined ? '' : ` · ${String(p.pct)}% of spawns`}`)
  if (row.pins.length > WHERE_LINES) lines.push(`+${String(row.pins.length - WHERE_LINES)} more on the map`)
  return { label: 'Where:', text: rowNote(row) ?? 'one spawn point', lines }
}

/** One answer per mob for the window's life: the con card's profile read (main's ledger), asked on first open. */
const RESISTS = new Map<string, MobCardNote | null>()

/** The con card's resist block as a card note: the notable axes in its words, or its empty sentence. */
export function resistNoteOf(profile: Parameters<typeof conCardChips>[0] | null): MobCardNote | null {
  if (profile === null) return null
  const chips = conCardChips(profile)
  const notable = notableChips(chips)
  const total = conCardTotalN(chips)
  if (notable.length === 0) return { label: 'Resists:', text: total > 0 ? `no notable resists · ${countText(total)}` : 'no notable resists · nothing seen yet' }
  const lines = notable.map((c) => {
    const { word, count } = chipLabelParts(c)
    return `${RESIST_AXIS_WORDS[c.axis]}: ${word}${count === undefined ? '' : ` · ${count}`}`
  })
  return { label: 'Resists:', text: 'from your logs', lines }
}

function useResistNote(mob: string): MobCardNote | null {
  const [note, setNote] = useState<MobCardNote | null>(() => RESISTS.get(mob) ?? null)
  useEffect(() => {
    if (RESISTS.has(mob)) {
      setNote(RESISTS.get(mob) ?? null)
      return
    }
    let alive = true
    void window.eq.resistProfile(mob).then(
      (p) => {
        const n = resistNoteOf(p)
        RESISTS.set(mob, n)
        if (alive) setNote(n)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [mob])
  return note
}

const GOOD = goodBadVar('good', '#66bb6a')

/** A drop's marks for this character, after its name: the upgrade's gain and slot, then the lists it is on. */
export function DropMarks({ name, marks }: { name: string; marks: LootMarks | undefined }): JSX.Element | null {
  if (marks === undefined) return null
  const lists = [marks.wish === true && 'wish list', marks.quest === true && 'quest', marks.collection === true && 'collection'].filter((t) => t !== false)
  return (
    <>
      {marks.upgrade !== undefined && (
        <span data-testid="drop-mark-upgrade" title={upgradeTitle(name, marks.upgrade)} style={{ color: GOOD, marginLeft: 5, whiteSpace: 'nowrap' }}>
          {`▲ ${upgradeText(marks.upgrade)}`}
        </span>
      )}
      {lists.map((t) => (
        <span key={t} data-testid={`drop-mark-${t.replace(' ', '-')}`} style={{ color: CARD_LABEL, marginLeft: 5, whiteSpace: 'nowrap' }}>
          {`· ${t}`}
        </span>
      ))}
    </>
  )
}

/** A drop's name: on a pinned card the app's item card and Loot link; on the quick card plain text (no pointer there). */
function DropName({ item, live, onOpenLoot }: { item: string; live: boolean; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  if (!live) return <span style={{ color: '#5fe08a' }}>{item}</span>
  return (
    <KnownItemTooltip name={item} clickThrough>
      <span>
        <DonorName name={item} onOpen={onOpenLoot} noTitle />
      </span>
    </KnownItemTooltip>
  )
}

/** The card's "View:" line under Normal or Raid: whose loot its "seen" counts. */
const MODE_NOTE = { normal: 'Normal: your loot counted from the open world, Dungeon Crawls and private instances', raid: 'Raid: your loot counted from raid instances only' } as const

/** THE card for one mob row (file header). */
export function ZoneMobCard({ row, pinned, onOpenLoot }: { row: MobPaneRow; pinned: boolean; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  const { markOf, junkOf } = useZoneLoot()
  const resists = useResistNote(row.name)
  // The Raid / Normal choice counts only the copies looted in that place; Hide junk drops plain merchant gear (zonePlace.tsx).
  const mode = usePlaceMode()
  const seen = useModeSeen(row.name)
  const hideJunk = useHideJunk()
  const notes = useMemo(() => [whereNote(row), ...(resists === null ? [] : [resists]), ...(mode === 'all' ? [] : [{ label: 'View:', text: MODE_NOTE[mode] }])], [row, resists, mode])
  const drops = useMemo<MobCardDrops>(
    () => ({
      ...(seen === undefined ? {} : { seen }),
      // The pinned card takes the pointer: its count carries the Show that turns Hide junk off (the quick card does not).
      ...(hideJunk ? { hide: { test: junkOf, word: 'junk', title: JUNK_TITLE, ...(pinned ? { onShow: () => { saveHideJunk(false) } } : {}) } } : {}),
      max: pinned ? PINNED_DROPS : QUICK_DROPS,
      common: pinned ? PINNED_COMMON : QUICK_COMMON,
      icon: mainCardIcon,
      render: (item) => (
        <>
          <DropName item={item} live={pinned} onOpenLoot={onOpenLoot} />
          <DropMarks name={item} marks={markOf(item)} />
        </>
      )
    }),
    [pinned, onOpenLoot, markOf, seen, hideJunk, junkOf]
  )
  return <MobCard mob={row.name} notes={notes} drops={drops} lookup={mainMobLookup} />
}

/**
 * The quick card on a mob's name: shown after a short rest, takes no pointer (a click on the row pins the card), and
 * says nothing while this row's card is pinned (an empty title closes a MUI tooltip, the Timers row's rule).
 */
export function MobCardHover({ row, pinned, children }: { row: MobPaneRow; pinned: boolean; children: ReactElement }): JSX.Element {
  return (
    <Tooltip
      title={pinned ? '' : <ZoneMobCard row={row} pinned={false} />}
      slotProps={MOB_CARD_SLOT_PROPS}
      placement="left-start"
      enterDelay={350}
      enterNextDelay={200}
      disableInteractive
      disableFocusListener
    >
      {children}
    </Tooltip>
  )
}

/** The pinned card (file header): Escape, its × or a click outside close it. */
export function PinnedMobCard({ card, onClose, onOpenLoot }: { card: PinnedCard; onClose: () => void; onOpenLoot?: ((name: string) => void) | undefined }): JSX.Element {
  const { rect } = card
  const anchor = useMemo(() => ({ getBoundingClientRect: () => DOMRect.fromRect({ x: rect.left, y: rect.top, width: rect.width, height: rect.height }) }), [rect])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // An open portrait lightbox takes Escape first; the card stays.
      if (e.key === 'Escape' && !lightboxOpen()) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  return (
    <Popper open anchorEl={anchor} placement={card.placement} sx={{ zIndex: (t) => t.zIndex.modal }}>
      {/* The item cards a pinned card opens are portals: a click on one is not a click outside. Nor is a click on another
          card's door (a mob row, a pin, a loot row's mob), which pins that card in this one's place. */}
      <ClickAwayListener onClickAway={(e) => { if (!(e.target instanceof Element && e.target.closest(`[data-hover-card], .MuiPopper-root, [${CARD_DOOR}], [${LIGHTBOX_ATTR}], .MuiDialog-root`) !== null)) onClose() }}>
        <Box data-testid="maps-mob-card-pinned" sx={{ position: 'relative', mx: 1, maxHeight: '80vh', overflow: 'auto' }}>
          <IconButton size="small" aria-label="Close the card" data-testid="maps-mob-card-close" onClick={onClose} sx={{ position: 'absolute', top: 2, right: 2, color: CARD_LABEL, p: 0.25 }}>
            <CloseIcon sx={{ fontSize: 14 }} />
          </IconButton>
          {/* The picture, large; a click shows it whole (MobPortrait.tsx). */}
          <MobPortraitLarge name={card.row.name} />
          <ZoneMobCard row={card.row} pinned onOpenLoot={onOpenLoot} />
          {/* The pin's help, here and not as the pin's browser tooltip, which drew over this card's head (owner, 2026-12-15). */}
          {/* On the card's own ground: drawn bare, it mixed with the map's legend under it at 1600 (review 2026-12-16). */}
          <Box data-testid="maps-mob-card-help" sx={{ color: CARD_LABEL, fontSize: 10, px: 0.5, py: 0.25, mt: 0.25, bgcolor: CARD_BG, borderRadius: '4px' }}>
            On the map: double-click a pin to copy its /waypoint, right-click to track it.
          </Box>
        </Box>
      </ClickAwayListener>
    </Popper>
  )
}

// ---- the mob list's anchors (moved out of MapMobPane.tsx at its line ceiling) ----------------------------------------

/** The mob list's upgrade marker (2026-12-14): this mob drops an item that beats what you wear; the hover says which. */
export function UpgradeMark({ mob }: { mob: string }): JSX.Element | null {
  const best = useZoneLoot().mobUpgradeOf(mob)
  if (best === undefined) return null
  return (
    <Tooltip title={`Drops an upgrade for you: ${upgradeTitle(best.item, best.upgrade, best.common)}`}>
      <Box component="span" data-testid="maps-pane-upgrade" aria-label={`upgrade ${best.item} ${upgradeText(best.upgrade)}`} sx={{ display: 'flex', flexShrink: 0, pointerEvents: 'auto' }}>
        <TrendingUpIcon sx={{ fontSize: 15, color: 'success.main' }} />
      </Box>
    </Tooltip>
  )
}

/** A mob row's card opens beside the row (to its left, over the map); a label row has none. */
export function cardAt(row: MapPaneRow, el: Element): PinnedCard | null {
  if (row.kind !== 'mob') return null
  const r = el.getBoundingClientRect()
  return { row, rect: { left: r.left, top: r.top, width: r.width, height: r.height }, placement: 'left-start' }
}

/** A mob's name: its quick card on hover. On a row that cannot ring a pin, the name alone takes the click that pins the card. */
export function MobRowName({ row, locatable, pinned, onCard }: { row: MapPaneRow; locatable: boolean; pinned: boolean; onCard: (card: PinnedCard) => void }): JSX.Element {
  if (row.kind !== 'mob') return <>{row.name}</>
  const open = (e: { currentTarget: Element }): void => {
    const c = cardAt(row, e.currentTarget.closest('li') ?? e.currentTarget)
    if (c !== null) onCard(c)
  }
  return (
    <MobCardHover row={row} pinned={pinned}>
      <span data-testid="maps-pane-mob-name" style={locatable ? undefined : { pointerEvents: 'auto', cursor: 'pointer' }} onClick={locatable ? undefined : open}>
        {row.name}
      </span>
    </MobCardHover>
  )
}
