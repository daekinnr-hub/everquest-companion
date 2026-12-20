// maps/TravelRoutes — a port landing drawn as a route, and the "How to get there" hover card built from it.
//
// Owner, 2026-12-08, on the Closest port row `[WIZ 19 28 37] [DRU 17 25 32] lands in Toxxulia Forest, then
// on foot and by translocator via Erudin to Erud's Crossing`: *"can we make this better, and somehow put it
// on the quests page or something when you hover over a zone name?"*. One row component for both places:
// the Maps tab's Closest port row (MapTravelCard) and the Quests tab's zone names (`ZoneRoutesTooltip`).
// The wording and the ranking are `shared/travelRoute.ts`; this only draws them, every zone a link to its
// map where the host can open one, every level a hover onto its spell.
//
// THE HOVER CARD IS MAIN WINDOW ONLY (it reads the port table and the zone graph over `window.eq`); the
// overlays carry no tooltips (JOS-358). It fetches nothing until opened: MUI mounts a Tooltip's `title`
// only while it is open, so a list of zone names costs nothing until one is hovered (KnownItemTooltip's rule).

import { type JSX, type ReactElement, useMemo } from 'react'
import { Box, Chip, Link, Stack, Typography } from '@mui/material'
import type { Landing, ZonePort } from '@shared/zoneTravel'
import { resolveZone } from '@shared/zoneTravel'
import { questCountKey } from '@shared/quests/questEvidence'
import type { ProgressionSnap } from '@shared/types'
import { blockedWhy, castTitle, needLabel, rankLandings, routeLine, seamWord, tripText, tripWhy, type RankedLanding, type RouteReach } from '@shared/travelRoute'
import { succorHopWord, succorStepText } from '@shared/succor'
import { hopSavingText, type SuccorHop } from '@shared/routeTime'
import { RUN_UPS, fastestMeasured } from '@shared/zoneSize'
import { SpellTooltip } from '../../lib/SpellCard'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { CARD_TIP_SX, Tooltip } from '../../lib/Tooltip'
import { CLICK_THROUGH_POPPER, useCloseOnPointerDown } from '../../lib/clickThroughHover'
import { useComboSnap, useCurrentClasses } from '../profiles/ClassComboData'
import { classesPlayed, ritualHas } from '@shared/worldMap/routePorts'
import { useSpellbookDump } from '../../lib/useSpellbookDump'
import { useOwnedProgress } from '../posky/ownedProgress'
import { useQuestEvidence } from '../quests/useQuestEvidence'
import { useZoneTravel } from './useZoneTravel'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useMoveSpeeds } from './useMoveSpeeds'

export const TINY = { height: 18, fontSize: 10, '& .MuiChip-label': { px: 0.6 } } as const

const LINK_SX = {
  verticalAlign: 'baseline',
  color: 'primary.main',
  textDecoration: 'underline dotted',
  textUnderlineOffset: 2,
  '&:hover': { textDecoration: 'underline solid' }
} as const

/**
 * A zone name that opens that zone's map (owner, 2026-09-12: *"i should be able to click on the
 * name of the 'lands in' portal to jump to the map for that"*). Inert text when the card was
 * mounted without an opener, the `onOpenLoot` rule: no control rather than a dead one.
 */
export function ZoneLink({ zone, name, onPick }: { zone: string; name: string; onPick?: (zone: string) => void }): JSX.Element {
  if (onPick === undefined) return <>{name}</>
  return (
    <Link
      component="button"
      variant="caption"
      underline="none"
      data-testid="map-travel-zone"
      title={`Open the ${name} map`}
      onClick={() => {
        onPick(zone)
      }}
      sx={LINK_SX}
    >
      {name}
    </Link>
  )
}

/** Open one item's page - the app's loot deep link. Absent, the names are hover-only text. */
export type OpenItem = (name: string) => void

/**
 * The item's name, under its card: a link when the view can open items, plain text otherwise. The
 * tooltip wraps the Box/Link HERE rather than wrapping this component: MUI's Tooltip clones its child
 * with a ref and the hover handlers, and a plain function component in that seat dropped both (errors.log,
 * 2026-09-13 on). `plain` (inside a hover card) draws the bare name: a card in a card is not offered.
 */
function ItemName({ name, onOpenItem, plain }: { name: string; onOpenItem?: OpenItem; plain?: boolean }): JSX.Element {
  if (plain === true) return <Box component="span" sx={{ ml: 0.5 }}>{name}</Box>
  return (
    <>
      <ItemIcon name={name} size={14} inline hold={false} sx={{ ml: 0.5 }} />
      <KnownItemTooltip name={name} clickThrough>
        {onOpenItem === undefined ? (
          <Box component="span" sx={{ ml: 0.5, textDecoration: 'underline dotted', textUnderlineOffset: 2 }}>
            {name}
          </Box>
        ) : (
          <Link
            component="button"
            variant="caption"
            underline="none"
            data-testid="map-travel-item"
            onClick={() => {
              onOpenItem(name)
            }}
            sx={{ ...LINK_SX, ml: 0.5 }}
          >
            {name}
          </Link>
        )}
      </KnownItemTooltip>
    </>
  )
}

/**
 * `[item]` — the clicks that land here, each name a card AND A CLICK THROUGH (owner, 2026-09-12:
 * *"looks like i can't click the items to see more info on this item that allows me to port"*).
 * Held items the player can click are marked green: he can take that port alone.
 *
 * NO NATIVE `title` ON THE CHIP (owner, 2026-12-14: "Tolan's Darkwood Breastplate (you hold it)" drew as a
 * browser tooltip on top of the item's own card). Each name is its own visible label under its card, and
 * whether he can click it is the need chip beside this one.
 */
/** Item names a Maps row names before "+N": its line never wraps (owner, 2026-12-16). */
const ITEMS_SHOWN = 2

function ItemChip({ ports, held, onOpenItem, plain }: { ports: readonly ZonePort[]; held: readonly ZonePort[]; onOpenItem?: OpenItem; plain?: boolean }): JSX.Element | null {
  if (ports.length === 0) return null
  // On the Maps row the line is one line high (MapTravelCard): the first names, then "+N" with the rest on hover.
  const shown = plain === true ? ports : ports.slice(0, ITEMS_SHOWN)
  const rest = ports.slice(shown.length).map((p) => p.item ?? p.spell)
  return (
    <Chip
      size="small"
      variant="outlined"
      color={held.length > 0 ? 'success' : 'default'}
      data-testid="map-travel-items"
      sx={{ ...TINY, flexShrink: 0 }}
      label={
        <>
          {ports.length === 1 ? 'item' : `items ${String(ports.length)}`}
          {shown.map((p) => (
            <ItemName key={p.item ?? p.spell} name={p.item ?? p.spell} onOpenItem={onOpenItem} plain={plain} />
          ))}
          {rest.length > 0 && (
            <Tooltip title={rest.join(', ')}>
              <Box component="span" data-testid="map-travel-items-more" sx={{ ml: 0.5, color: 'text.secondary' }}>
                {`+${String(rest.length)}`}
              </Box>
            </Tooltip>
          )}
        </>
      }
    />
  )
}

/** Each porting class its own colour, so the casters read apart from the zone names (owner, 2026-12-09:
 *  "the wiz/dru and levels need some difference in color or text"). Theme colours, not new hex values. */
const CASTER_COLOR = { Wizard: 'info.light', Druid: 'secondary.light' } as const

/**
 * "Wizard L19·28·37" as a small pill in the class's colour: the class, then each cast's level (dimmer,
 * tabular), each a hover onto its spell. The pill replaces the old "(Wizard L19/28/37, ...)" parentheses.
 *
 * ONE HOVER PER LEVEL: its spell card (coordinator's call, 2026-12-14, after the owner's report of a browser
 * tooltip over the item card in the same row). Where the levels wear spell cards the pill's `title` is EMPTY,
 * which also stops the route line's own `title` (the Typography around it) from drawing over a card; the
 * visible "Wizard L19·28·37" names the pill. Inside a hover card (`plain`) there are no spell cards, and the
 * spell names stay in the title.
 */
function Casts({ cls, ports, plain }: { cls: 'Wizard' | 'Druid'; ports: readonly ZonePort[]; plain?: boolean }): JSX.Element {
  return (
    <Box
      component="span"
      data-testid="map-travel-caster"
      title={plain === true ? ports.map((p) => castTitle(cls, p)).join(', ') : ''}
      sx={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 0.4,
        mx: 0.4,
        px: 0.6,
        border: 1,
        borderColor: CASTER_COLOR[cls],
        borderRadius: 999,
        lineHeight: 1.5,
        whiteSpace: 'nowrap'
      }}
    >
      <Box component="span" sx={{ color: CASTER_COLOR[cls], fontWeight: 600 }}>
        {cls}
      </Box>
      <Box component="span" sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
        L
        {ports.map((p, i) => {
          const level = <span>{p.level ?? '?'}</span>
          return (
            <span key={p.spell}>
              {i > 0 && '·'}
              {plain === true ? level : <SpellTooltip name={p.spell}>{level}</SpellTooltip>}
            </span>
          )
        })}
      </Box>
    </Box>
  )
}

/** The mark a row's need wears: what the player can take alone in green, what needs someone in amber. A held
 *  item he cannot click ("requires RNG") says why on hover, outside a hover card (no card in a card). */
function NeedChip({ ranked, plain }: { ranked: RankedLanding; plain?: boolean }): JSX.Element | null {
  const label = needLabel(ranked)
  if (label === null) return null
  const mine = ranked.need === 'self' || ranked.need === 'held'
  const chip = <Chip size="small" variant="outlined" color={mine ? 'success' : 'warning'} label={label} data-testid="map-travel-need" sx={{ ...TINY, flexShrink: 0 }} />
  if (ranked.need !== 'blocked' || plain === true) return chip
  return <Tooltip title={ranked.blocked.map(blockedWhy).join(' ')}>{chip}</Tooltip>
}

/** The pace a route's time is worked at: the player's fastest measured /loc pair, else run speed. */
export interface RouteSpeed {
  ups: number
  measured: boolean
}

/** The player's own measured speed when the log has one (the zone size card's "You, measured"), else run 39/s
 *  (owner, 2026-12-16: "use the player's measured speed when present, else run"). */
export function useRouteSpeed(): RouteSpeed {
  const { speeds } = useMoveSpeeds()
  const mine = fastestMeasured(speeds)
  const ups = mine?.ups
  return useMemo(() => (ups === undefined ? { ups: RUN_UPS, measured: false } : { ups, measured: true }), [ups])
}

/** "~3:44 run": the route's estimated time, its legs on hover. "time unknown" when another row has one and this
 *  route crosses a zone line its map does not place; nothing when no row has one. */
function TripChip({ ranked, speed, plain }: { ranked: RankedLanding; speed: RouteSpeed; plain?: boolean }): JSX.Element | null {
  const { landing } = ranked
  if (landing.estimate === undefined) return null
  const text = tripText(landing, speed) ?? 'time unknown'
  const chip = <Chip size="small" variant="outlined" label={text} data-testid="map-travel-time" sx={{ ...TINY, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }} />
  if (plain === true) return chip
  return <Tooltip title={tripWhy(landing, speed)}>{chip}</Tooltip>
}

/** " → Pick Difficulty" or " → Cast Lesser Succor" in a route row, where the estimate starts the next leg at the zone's
 *  succor point (fork issue #42); its hover is the step in plain words. Nothing for a plain walk. */
function HopStep({ hop, ups }: { hop: SuccorHop | undefined; ups: number }): JSX.Element | null {
  if (hop === undefined) return null
  return (
    <Box component="span" title={`${succorStepText(hop.point, hop.spell)}. ${hopSavingText(hop, ups)}.`} data-testid="map-travel-pick" data-spell={hop.spell?.name ?? ''} sx={{ color: 'info.main' }}>
      {` → ${succorHopWord(hop.spell)}`}
    </Box>
  )
}

/** The whole row in words, its hover: the route, what it needs, and every item that lands here. */
function rowTitle(ranked: RankedLanding): string {
  const need = needLabel(ranked)
  const items = ranked.landing.items.map((p) => p.item ?? p.spell)
  return [routeLine(ranked.landing), need, items.length === 0 ? null : `items: ${items.join(', ')}`].filter((t) => t !== null).join(' · ')
}

/**
 * One zone you can land in, read left to right as the trip: "Port to Toxxulia Forest (Wizard L19/28/37,
 * Druid L17/25/32) → walk to Erudin → translocator to Erud's Crossing", its need, then any items.
 */
export function RouteRow({
  ranked,
  onPick,
  onOpenItem,
  plain,
  speed,
  timed = true
}: {
  ranked: RankedLanding
  onPick?: (zone: string) => void
  onOpenItem?: OpenItem
  /** inside a hover card: no nested cards, no links */
  plain?: boolean
  /** the pace the time estimate is worked at; absent, no time is shown */
  speed?: RouteSpeed
  /** false when no route in the list has an estimate: then no row says "time unknown" */
  timed?: boolean
}): JSX.Element {
  const { landing, heldItems } = ranked
  const casts = [
    landing.wizard.length > 0 ? <Casts key="w" cls="Wizard" ports={landing.wizard} plain={plain} /> : null,
    landing.druid.length > 0 ? <Casts key="d" cls="Druid" ports={landing.druid} plain={plain} /> : null
  ].filter((c) => c !== null)
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }} data-testid="map-travel-landing" data-hops={landing.path.length} data-need={ranked.need}>
      {/* The time first, so the list reads as a column of times, fastest at the top, and a long route line never
          pushes it off the card's edge (owner, 2026-12-16). */}
      {speed !== undefined && timed && <TripChip ranked={ranked} speed={speed} plain={plain} />}
      {/* On the Maps row the zone chain is what gives way (an ellipsis, the whole row on its hover), so the need and
          item chips after it are never cut (review 2026-12-16: "needs a Wizard o" at 1280). The item chip names two
          items at most, so it cannot push the landing off as twelve names once did (owner, 2026-11-17). */}
      <Typography variant="caption" component="span" noWrap={plain !== true} sx={{ color: 'text.secondary', flexShrink: plain === true ? 0 : 1, minWidth: plain === true ? undefined : 0 }} title={rowTitle(ranked)}>
        {landing.path.length === 0 ? 'Port straight here: ' : 'Port to '}
        <Box component="span" sx={{ color: 'text.primary' }}>
          <ZoneLink zone={landing.zone} name={landing.zoneName} onPick={onPick} />
        </Box>
        {casts.length > 0 && (
          <>
            {' '}
            {casts.map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </>
        )}
        {landing.path.map((step, i) => (
          <span key={step.zone}>
            {/* Pick Difficulty before this step: the estimate starts the leg at the zone's succor point (issue #42). */}
            <HopStep hop={landing.estimate?.legs[i]?.hop} ups={speed?.ups ?? RUN_UPS} />
            {` → ${seamWord(step.kind)} `}
            <ZoneLink zone={step.zone} name={step.name} onPick={onPick} />
          </span>
        ))}
      </Typography>
      <NeedChip ranked={ranked} plain={plain} />
      <ItemChip ports={landing.items} held={heldItems} onOpenItem={onOpenItem} plain={plain} />
    </Stack>
  )
}

/** What the app knows of the character: the classes the combo says it runs, the items it holds, and the level
 *  the log last stated (a held clicky needs its class and its Req Level, `shared/travelRoute.itemPortReasons`).
 *  The rituals he casts are his whole book, any loadout (the Rituals tab, `routePorts.ritualHas`): the dump, and
 *  until it answers or without one, the classes the log has seen him play at his level. */
export function useRouteReach(): RouteReach {
  const classes = useCurrentClasses()
  const book = useSpellbookDump().book
  const intervals = useComboSnap().intervals
  const [progress] = useOwnedProgress()
  const inventory = progress?.inventory
  // The World map's own source: the held count (export and loot since, folded onto the counting key), not the raw export rows.
  const { held } = useQuestEvidence()
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  return useMemo(() => {
    const rituals = ritualHas({ book: book ?? null, classes: classesPlayed(intervals), level: level ?? null })
    // no book and no caster class seen: nothing known of his rituals, the loadout on now decides as before
    const casts = rituals.source.kind === 'none' ? undefined : rituals.has
    if (inventory === undefined) return { classes, level, casts }
    return { classes, level, casts, owned: (item: string) => (held[questCountKey(item)] ?? 0) > 0 }
  }, [classes, inventory, held, level, book, intervals])
}

/** The landings ranked for this character (`shared/travelRoute.rankLandings`). */
export function useRankedLandings(landings: readonly Landing[]): RankedLanding[] {
  const reach = useRouteReach()
  return useMemo(() => rankLandings(landings, reach), [landings, reach])
}

/** The hover card's routes: the owner's "top 2-3". */
const CARD_SHOWN = 3

/** The card's body, mounted only while open: the zone's routes from the same search the Maps tab runs. */
function ZoneRoutesCard({ stem, name }: { stem: string; name: string }): JSX.Element {
  const travel = useZoneTravel(stem, null, null)
  const ranked = useRankedLandings(travel.landings)
  const speed = useRouteSpeed()
  const shown = ranked.slice(0, CARD_SHOWN)
  const timed = ranked.some((r) => r.landing.estimate != null)
  return (
    <Stack spacing={0.5} data-testid="zone-routes-card" sx={{ py: 0.25 }}>
      <Typography variant="caption" sx={{ fontWeight: 600 }}>
        How to get to {name}
      </Typography>
      {!travel.ready && (
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          Reading the ports...
        </Typography>
      )}
      {travel.ready && shown.length === 0 && (
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          No port lands within a few zones of here, by the seams the maps label.
        </Typography>
      )}
      {shown.map((r) => (
        <RouteRow key={r.landing.zone} ranked={r} plain speed={speed} timed={timed} />
      ))}
      {ranked.length > CARD_SHOWN && (
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          {`and ${String(ranked.length - CARD_SHOWN)} more on the Maps tab`}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: 10 }}>
        Numbers are the port spells&apos; caster levels.
      </Typography>
    </Stack>
  )
}

const CARD_SLOTS = { popper: CLICK_THROUGH_POPPER, tooltip: { sx: { ...CARD_TIP_SX, maxWidth: 520, p: 1 } } } as const

/**
 * "How to get there" on a zone NAME (a quest step's zone, a zone header): the top routes into the zone.
 * A name the zone catalog cannot place is returned bare, with no card. Click-through mode
 * (lib/clickThroughHover.ts): it opens below, takes no pointer, and is gone on the first press, so the
 * name's own click (the zone panel) still works.
 */
export function ZoneRoutesTooltip({ zone, children }: { zone: string; children: ReactElement }): JSX.Element {
  const entry = resolveZone(zone)
  const controlled = useCloseOnPointerDown(true)
  if (entry === null) return children
  return (
    <Tooltip
      {...controlled}
      title={<ZoneRoutesCard stem={entry.short} name={entry.name} />}
      placement="bottom-start"
      disableInteractive
      enterDelay={350}
      enterNextDelay={350}
      slotProps={CARD_SLOTS}
    >
      {children}
    </Tooltip>
  )
}
