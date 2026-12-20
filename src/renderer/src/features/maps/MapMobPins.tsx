// The WIKI PIN LAYER — where the catalog says this zone's named mobs spawn.
//
// A SECOND, CLEARLY DIFFERENT SYMBOL. `MapPointsLayer` draws the map file's own labels in the
// pack author's colours, because those colours ENCODE a category (zone connection, banker,
// merchant…) and recolouring them would destroy meaning. These pins are not that: they come from
// a different authority (the wiki catalog, not the map file), so they get one deliberate colour
// of their own — the theme's warning tone, the same one the search-jump ring already uses — and
// a triangular pin shape rather than a round dot. A user must never have to ask which source a
// mark came from.
//
// IT ONLY DRAWS WHAT THE PANE IS SHOWING. The pins follow the pane's filtered mob list, so
// typing "sarnak" narrows the map as well as the list. That is also what keeps the layer honest
// at scale: unfiltered Kael Drakkel is 343 named mobs, several of which state eight spawn points
// each, and `pinsForRows` caps the drawn set (reported, never silently trimmed).
//
// INERT TO DRAGS, like the label layer: `pointerEvents:'none'` on the container so drag-to-pan
// works straight through it, re-enabled on each pin. Clicking a pin ROUTES THROUGH THE PANE'S
// OWN selection (`mark`) — selection still lives in exactly one place (useMapPane), so the ring,
// the raised pin and the highlighted pane row cannot fall out of sync: the pin is a second way to
// REACH the one selection, never a second copy of it. The clicked pin itself is passed as the
// target, so a mob with eight spawn points rings the one under the cursor, not its first. And it
// does NOT centre: the pin is already under the cursor, and centring moved it out from under the
// second click of a double-click (mobPins.ts `paneGestures` carries the split).
//
// A pin whose page drops a wish-list item paints `success.main` — its own lane, because the /loc
// crosshair already owns the user-stated `info` tone (MapLocMarker.tsx) and two different marks
// on one surface must never share a colour and differ only by shape. The pane's rows read the
// same `wishes` derivation, so list and map agree.
//
// DOUBLE-CLICK COPIES THE PIN'S `/waypoint` (owner, 2026-10-13: "double-click the position to
// get the way command"). It opened the mob's page from 2026-08-18; the page stays one click away
// on the pane row's door. RIGHT-CLICK adds the mob to the track list or takes it off.

import { useMemo, useState, type JSX } from 'react'
import { useTheme } from '@mui/material'
import { mobKey } from '@shared/mobKey'
// The bundled boss roster (profile-keyed) — handed to mobArt.ts, which stays pure and node-tested.
import { getBossData } from '../../data'
import { PIN_PX, PinHoverCard, onActivateKey, teardropStyle } from './mapPinChrome'
import { mobPortraitUrl } from './mobArt'
import type { MobPin, MobPaneRow, PlacedPin } from './mobPins'
import type { MapViewport } from './useMapViewport'
import { coordText } from './waypoint'
import { commonLootText, upgradeText, type MobUpgrade } from '@shared/lootHere'
import { CARD_DOOR, type PinnedCard } from './MapMobCard'
import { useZoneLoot } from './useZoneLootHere'

/** Name, level, the spot in the /waypoint's order (`?` for a height the page did not state) and
 *  spawn share exactly as the page states them, plus any wish-list drops and the best upgrade it drops
 *  (useZoneLootHere.ts, 2026-12-14). */
function pinText(row: MobPaneRow, pin: MobPin, wished?: readonly string[], upgrade?: MobUpgrade): string {
  const level = row.level === undefined ? '' : ` (${row.level})`
  const share = pin.pct === undefined ? '' : ` - ${String(pin.pct)}% of spawns`
  const wish = wished == null || wished.length === 0 ? '' : ` - drops ${wished.join(', ')} (wish list)`
  const up = upgrade === undefined ? '' : ` - upgrade: ${upgrade.item} ${upgradeText(upgrade.upgrade)}${upgrade.common === undefined ? '' : ` (${commonLootText(upgrade.common)})`}`
  return `${row.name}${level} at ${coordText(pin)}${share}${wish}${up}`
}

/** The hovered pin's label: the name and level only (owner, 2026-12-15: the long line ran across the map); the spot,
 *  share, wish-list drops and upgrade are on the mob card a click pins. */
function pinName(row: MobPaneRow): string {
  return row.level === undefined || row.level === '' ? row.name : `${row.name} (${row.level})`
}

export interface MapMobPinsProps {
  /** The pins to draw — already capped and keyed by `pinsForRows`, in list order. */
  pins: readonly PlacedPin[]
  vp: MapViewport
  /**
   * The pane's selected row id. It raises that row's pins above the rest; the RING around the
   * selection is drawn once by MapsView, for mobs and map labels alike, so there is exactly one
   * "this is the thing you clicked" symbol on the surface.
   */
  selectedId: string | null
  /** Row id → the wish-list drops that mob carries — useMapPane's one derivation. */
  wishes: ReadonlyMap<string, readonly string[]>
  /** The pane's `mark`, with the clicked pin as the position to ring — never centred (header). */
  onMark: (row: MobPaneRow, at: { x: number; y: number }) => void
  /** Double-click: copy this spawn point's `/waypoint`. */
  onCopy: (pin: MobPin, name: string) => void
  /** Row ids on the track list, and right-click's toggle. */
  tracked: ReadonlySet<string>
  onToggleTrack: (row: MobPaneRow) => void
  /** Crawl mode: mobs killed this visit (`mobKey`s), drawn faint. */
  crawled: ReadonlySet<string>
  /** A click also pins the mob's card beside the pin (MapMobCard.tsx). */
  onCard: (card: PinnedCard) => void
  /** A mob card is pinned open: the pins drop their browser tooltip, which drew over the card's head (the card says it). */
  cardOpen?: boolean
}

/** A pin's opacity: raised when selected, faint when Crawl mode says you killed it here. */
function pinOpacity(selected: boolean, crawled: boolean): number {
  if (selected) return 1
  return crawled ? 0.3 : 0.85
}

export function MapMobPins(props: MapMobPinsProps): JSX.Element {
  const { pins, vp, selectedId, wishes, onMark, onCopy, tracked, onToggleTrack, crawled, onCard, cardOpen = false } = props
  const { mobUpgradeOf } = useZoneLoot()
  const { toScreen } = vp
  // The hovered pin's key. Its text is drawn INSTANTLY as DOM beside the pin — the same deferred
  // -text gesture the label layer's dots use, and for the same reason the surface bans poppers
  // (JOS-143): the native `title` stays as the delayed backstop, but a hunter reading a zone
  // should not wait a second per pin to learn a name.
  const [hover, setHover] = useState<string | null>(null)
  // The SAME token the search-jump marker paints with (`warning.main`), read from the theme
  // rather than spelled as a hex literal so a theme change can never leave the two disagreeing.
  const { palette } = useTheme()
  const pinColor = palette.warning.main
  // The wish lane (see header): its own tone, never the /loc crosshair's `info`.
  const wishColor = palette.success.main
  // Keyed on the pin array and the projection, exactly like the label layer's declutter memo:
  // this recomputes per view CHANGE, not per frame.
  const placed = useMemo(() => pins.map((p) => ({ ...p, at: toScreen(p.pin.x, p.pin.y) })), [pins, toScreen])
  const hovered = placed.find((pp) => pp.key === hover)

  return (
    <div
      data-testid="maps-mob-pins"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      {placed.map(({ row, pin, key, at }) => {
        const selected = row.id === selectedId
        const wished = wishes.get(row.id)
        const killed = crawled.size > 0 && crawled.has(mobKey(row.name))
        const mark = (): void => {
          onMark(row, { x: pin.x, y: pin.y })
        }
        return (
          <span
            key={key}
            data-testid="maps-mob-pin"
            data-wished={wished == null ? undefined : 'true'}
            data-crawled={killed ? 'true' : undefined}
            {...{ [CARD_DOOR]: '' }}
            title={cardOpen ? undefined : `${pinText(row, pin, wished, mobUpgradeOf(row.name))}\nDouble-click: copy /waypoint. Right-click: ${tracked.has(row.id) ? 'untrack' : 'track'}.`}
            // Keyboard-reachable (mapPinChrome.tsx): a pin is a control, and a control a
            // keyboard cannot reach is a mouse-only feature on a surface the pane already
            // drives from the keyboard.
            role="button"
            tabIndex={0}
            onKeyDown={onActivateKey(mark)}
            onMouseEnter={() => {
              setHover(key)
            }}
            onMouseLeave={() => {
              setHover(null)
            }}
            // NO pointer-down stop: the press falls through to the surface so a drag can START
            // on a pin (400 of them in Kael Drakkel is a lot of un-draggable map). The surface
            // takes pointer capture only once the pointer has MOVED (useMapViewport.ts), so a
            // still click — and a double-click — still lands here.
            onClick={(e) => {
              mark()
              const r = e.currentTarget.getBoundingClientRect()
              onCard({ row, rect: { left: r.left, top: r.top, width: r.width, height: r.height }, placement: 'right-start' })
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              onCopy(pin, row.name)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              onToggleTrack(row)
            }}
            style={{
              position: 'absolute',
              left: at.px,
              top: at.py,
              marginLeft: -PIN_PX / 2,
              marginTop: -PIN_PX / 2,
              ...teardropStyle(wished == null ? pinColor : wishColor),
              opacity: pinOpacity(selected, killed),
              pointerEvents: 'auto',
              cursor: 'pointer',
              zIndex: selected ? 3 : 1
            }}
          />
        )
      })}
      {/* The hovered pin's card, drawn from the same `placed` array as the pins so the two can
          never disagree about position: bundled portrait when one exists (mobArt.ts), and the
          pin's text. */}
      {hovered !== undefined && (
        <PinHoverCard
          testId="maps-mob-pin-name"
          at={hovered.at}
          lift={PIN_PX}
          color={wishes.has(hovered.row.id) ? wishColor : pinColor}
          art={mobPortraitUrl(hovered.row.name, getBossData().targets)}
          text={pinName(hovered.row)}
        />
      )}
    </div>
  )
}
