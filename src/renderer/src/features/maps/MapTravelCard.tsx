// maps/MapTravelCard — "what is this zone for, and how do I get here".
//
// Two owner asks in one strip (kaltinril 2026-09-11): the nearest druid / wizard / boat / item
// port, and the zone's level range. `useZoneTravel` gathers the three witnesses; this only draws.
//
// IT NEVER SAYS "BOAT". Legends replaced the boats with translocator NPCs at the docks (owner,
// 2026-09-11) and the map files still print the old word; `zoneTravel.ts` translates it once, and
// the copy here says dock and translocator because that is what the player walks up to.
//
// ── ONE LINE PER ZONE YOU CAN LAND IN, NEAREST FIRST ─────────────────────────────────────────
//
// The first version drew one row per SPELL, and the owner read two rows that differed only by
// which wizard spell (2026-09-12): *"if there is a SOLO and GROUP port and alternate class, combine
// them to 1 line ... the point is to show the top 2-3 closest zones that you can port into"*. The
// unit of the answer is the zone you land in; the spells are how, and they fold onto the line, with
// every level still a click through to its spell. The fold itself is `zoneTravel.landings`, because
// a renderer never groups a domain collection.
//
// THE ROW READS AS THE TRIP (owner, 2026-12-08, of `[WIZ 19 28 37] [DRU 17 25 32] lands in ...`:
// *"can we make this better"*): "Port to Toxxulia Forest (Wizard L19/28/37, Druid L17/25/32) → walk
// to Erudin → translocator to Erud's Crossing". The numbers are the port spells' caster levels; the
// rows are ranked for the character (what he takes alone first) and marked with what they need.
// The row is `TravelRoutes.RouteRow`, shared with the Quests tab's zone hover card.
//
// ── EVERY ROUTE AS SHORT AS THE CLOSEST, QUICKEST FIRST ───────────────────────────────────────
//
// Owner, 2026-12-16, on Chardok showing only "Port to The Dreadlands → walk to The Burning Wood → walk to Chardok":
// *"why didn't this say Skyfire Mountains > The Burning Woods > Chardok also?"*, then *"much faster, The Dreadlands
// is a HUGE zone and the port is at the OPPOSITE side of the zone"*. Every route as few zones away as the closest, or
// one more, is listed; each row starts with its time measured on the zone maps (`shared/routeTime.ts`, "~3:44 run",
// or at the player's measured speed), and the rows run quickest first.
//
// ── WHOLE LINES, AND "CAN USE" ───────────────────────────────────────────────────────────────
//
// Owner, 2026-12-16: *"why do we have so much space still?"*, then a fifth route drawn half under the box's edge.
// The folded body is exactly `LINES` one-line rows (`BODY_H`); a row never wraps, its item names cut to "+N". The
// head's "+N more routes" opens every route (his click may move the map; facts arriving never do). The head's
// "Can use" chip (remembered, off by default) keeps only the routes he takes now: a ritual in his book from ANY
// loadout (the Rituals tab: "I can cast a spell from Rituals, so just because I'm WAR/MNK/SHM doesn't mean I can't
// use DRU or WIZ ports") or an item he holds and can click; what it hides is counted on a line of its own.
//
// ── A LINK HAS TO LOOK LIKE ONE ───────────────────────────────────────────────────────────────
//
// The first cut drew the zone links in the sentence's own colour, and the owner asked the only
// question that matters about a link nobody can see (2026-09-12): *"how do i know i'm supposed to
// click on toxxulia forest to look at that zone?"*. They take the app's link colour and a dotted
// underline now - the same dotted underline every item name in the app wears when it opens a card.
//
// ── IT HAS A NAME, AND IT FOLDS AWAY ─────────────────────────────────────────────────────────
//
// Owner, same night: *"make the closest port have a title for the section saying 'closest port'
// and be collapsible so someone doesn't have to use up much space on the map page if they don't
// want to"*. Everything under the one-line head folds, remembered the way the sidebar is
// (`useMapData.TRAVEL_OPEN_KEY`); folded, the head still states the band and the nearest landing.
//
// ── A ROW ABOVE THE MAP, ITS HEIGHT FIXED BEFORE IT KNOWS ANYTHING ───────────────────────────
//
// Owner, 2026-11-28, of the card floated over the map's corner since 2026-10-27: *"No it should be
// a row/panel instead above it, they can collapse"*. The float existed because the card in the
// column pushed the map down 71 px when it answered (JOS-205): its band, ports and zone graph each
// arrive on their own clock and its height varied by zone. As a row (`fixed`) its height is set by
// the fold alone: the head is one line that never wraps, the open body a box of `BODY_H` holding
// whole lines, and a zone with nothing known keeps the box, hidden. So the map below moves
// only when the player folds or opens the row, never when the facts arrive. The no-map panel still
// draws the card at its natural height, inside its own scroll box.
//
// ── THE BAND IS THE HEADLINE AND THE EXTREMES ARE THE HOVER ──────────────────────────────────
//
// `zoneLevels.ts` carries the argument: Befallen's catalog rows run 4 to 61 and the band is 7-25.
// The caption states the band, the title states both plus the count it rests on, because `n` is
// what makes the band honest and a number nobody can weigh is worse than no number.
//
// NOTHING IS INVENTED WHEN NOTHING IS KNOWN. A zone whose map labels no seams and whose bestiary
// states no levels draws NO card at all rather than a row of blanks (as a row: the space, hidden).

import { useState, type JSX } from 'react'
import { Box, Chip, IconButton, Link, Paper, Stack, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { MAX_HOPS } from '@shared/zoneTravel'
import type { ZoneLevelBand } from '@shared/zoneLevels'
import type { ZoneTravel } from './useZoneTravel'
import { loadTravelOpen, saveTravelOpen } from './useMapData'
// The row itself (the route chain, its levels, items and need) is shared with the Quests tab's zone
// hover card (owner, 2026-12-08), so both read the same.
import { RouteRow, TINY, ZoneLink, useRankedLandings, useRouteSpeed, type OpenItem } from './TravelRoutes'
import { foldRoutes, type RouteFold } from '@shared/travelRoute'
import { loadoutSwapAt } from '@shared/zoneLoadoutSwap'
import { zoneKeyFor } from '@shared/zoneKeys'
import { ZoneKeyLine } from './ZoneKeyLine'
import { ZoneSwapLine } from './ZoneSwapLine'
// "Can use" on the head, remembered; off by default so nothing is hidden until asked (owner, 2026-12-16).
import { saveCanUse, useCanUse } from './travelCanUse'
// "Succor tricks" on the head, remembered; ON by default (fork #42, travelSuccorTricks.ts).
import { SUCCOR_TRICKS_HINT, saveSuccorTricks, useSuccorTricksOn } from './travelSuccorTricks'
import { SuccorMinSaveField } from './SuccorMinSaveField'

/** The row's head: one line, never wrapped, so its height is known before any fact is. */
const HEAD_H = '1.5rem'
/** One line of the open body: a route, a crossing, the key. Fixed, so the row holds whole lines (owner, 2026-12-16). */
const LINE_H = '1.25rem'
/** The lines the folded body holds; "+N more routes" on the head opens the rest. */
const LINES = 3
/** The body's gap between lines (Stack spacing 0.5). */
const GAP = '4px'
/** The folded body: exactly `LINES` lines, so no line is ever drawn half under its edge. */
const BODY_H = `calc(${String(LINES)} * ${LINE_H} + ${String(LINES - 1)} * ${GAP})`
/** A folded line: one line high, never wrapped, cut at the right edge. */
const LINE_SX = { height: LINE_H, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', '& > *': { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } } as const
const OPEN_LINE_SX = { minWidth: 0, overflow: 'hidden' } as const

/** The level band, or nothing. `n` rides the hover — see the header. */
function LevelLine({ band }: { band: ZoneLevelBand | null }): JSX.Element | null {
  if (band === null) return null
  const [low, high] = band.typical
  return (
    <Typography
      variant="caption"
      sx={{ color: 'text.secondary' }}
      data-testid="map-level-band"
      title={`${String(band.n)} catalog mobs (vendors and guildmasters left out). The band is the tenth to ninetieth percentile after ${band.outliers === 1 ? '1 outlier' : `${String(band.outliers)} outliers`} left - what the zone is for. The worst that can walk into you: level ${String(band.max)}.`}
    >
      Levels{' '}
      <Box component="span" sx={{ color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}>
        {low === high ? low : `${String(low)} to ${String(high)}`}
      </Box>
      {band.max > high && ` · worst ${String(band.max)}`}
    </Typography>
  )
}

/** The lines before the routes, each one line: the key, the loadout swap, the crossings, the empty note. */
function leadLines(travel: ZoneTravel, zone: string | null | undefined): number {
  const empty = travel.ready && travel.landings.length === 0 ? 1 : 0
  return (zoneKeyFor(zone) === null ? 0 : 1) + (loadoutSwapAt(zone) === null ? 0 : 1) + travel.rides.length + empty
}

/** Everything under the "Closest port" head: the crossings, the landings, and the honest empties. */
function TravelBody({
  travel,
  zone,
  fold,
  folded,
  onShowAll,
  onPick,
  onOpenItem
}: {
  travel: ZoneTravel
  zone?: string | null
  fold: RouteFold
  /** one line per line, never wrapped: the folded row above the map */
  folded: boolean
  /** "Show" on the hidden count: turns "Can use" off */
  onShowAll: () => void
  onPick?: (zone: string) => void
  onOpenItem?: OpenItem
}): JSX.Element {
  const { rides, landings, ready } = travel
  const speed = useRouteSpeed()
  const timed = fold.routes.some((r) => r.landing.estimate != null)
  const line = folded ? LINE_SX : OPEN_LINE_SX
  return (
    <Stack spacing={0.5} data-testid="map-travel-body">
      {/* The key the zone needs to enter, first: no port or walk gets you in without it (owner, 2026-12-08). */}
      {zoneKeyFor(zone) !== null && (
        <Box sx={line}>
          <ZoneKeyLine stem={zone} onOpenItem={onOpenItem} fontSize="0.75rem" />
        </Box>
      )}
      {loadoutSwapAt(zone) !== null && (
        <Box sx={line}>
          <ZoneSwapLine stem={zone} fontSize="0.75rem" />
        </Box>
      )}
      {/* The crossings somebody built, read as arrivals - what the ask called the "boat". */}
      {rides.map((ride) => (
        <Stack key={`${ride.kind}-${ride.zone}`} direction="row" spacing={0.75} sx={{ ...line, alignItems: 'center' }} data-testid="map-travel-ride">
          <Chip size="small" variant="outlined" label={ride.kind === 'translocator' ? 'dock' : 'portal'} sx={{ ...TINY, flexShrink: 0 }} />
          <Typography variant="caption" component="span" sx={{ color: 'text.primary', flexShrink: 0 }}>
            <ZoneLink zone={ride.zone} name={ride.name} onPick={onPick} />
          </Typography>
          <Typography variant="caption" noWrap sx={{ color: 'text.secondary', minWidth: 0 }}>
            {ride.kind === 'translocator' ? 'translocator at the dock' : 'portal from here'}
          </Typography>
        </Stack>
      ))}
      {fold.routes.map((r) => (
        <Box key={r.landing.zone} sx={line}>
          <RouteRow ranked={r} onPick={onPick} onOpenItem={onOpenItem} speed={speed} timed={timed} />
        </Box>
      ))}
      {ready && landings.length === 0 && (
        <Typography variant="caption" noWrap={folded} sx={{ ...line, color: 'text.disabled' }}>
          {`No port lands within ${String(MAX_HOPS)} zones of here, by the seams the maps label.`}
        </Typography>
      )}
      {/* No silent hides: what "Can use" left out is counted, with the way back. */}
      {fold.hidden > 0 && (
        <Typography variant="caption" noWrap={folded} sx={{ ...line, color: 'text.disabled' }} data-testid="map-travel-hidden">
          {`${String(fold.hidden)} hidden: needs a class or item you don't have · `}
          <Link component="button" variant="caption" data-testid="map-travel-show-hidden" onClick={onShowAll} sx={{ ml: 0.5 }}>
            Show
          </Link>
        </Typography>
      )}
    </Stack>
  )
}

/** The open head's controls: "Can use" and "+N more routes" / "show fewer". */
function HeadControls({ landings, canUse, onCanUse, more, showAll, onShowAll }: { landings: number; canUse: boolean; onCanUse: (next: boolean) => void; more: number; showAll: boolean; onShowAll: (next: boolean) => void }): JSX.Element {
  return (
    <>
        {landings > 0 && (
          <Chip
            size="small"
            variant={canUse ? 'filled' : 'outlined'}
            color={canUse ? 'success' : 'default'}
            label="Can use"
            data-testid="map-travel-can-use"
            aria-pressed={canUse}
            title="Only the routes you can take now: a port in your spellbook (any loadout: the Rituals tab), or an item you hold and can click"
            onClick={() => {
              onCanUse(!canUse)
            }}
            sx={{ ...TINY, flexShrink: 0 }}
          />
        )}
        {landings > 0 && <SuccorTricksChip />}
        {landings > 0 && <SuccorMinSaveWhenOn />}
        {more > 0 && (
          <Link
            component="button"
            variant="caption"
            data-testid="map-travel-more"
            onClick={() => {
              onShowAll(!showAll)
            }}
            sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
          >
            {showAll ? 'show fewer' : `+${String(more)} more ${more === 1 ? 'route' : 'routes'}`}
          </Link>
        )}
    </>
  )
}

/** "Succor tricks": routes may start a leg at a zone's succor point by a succor spell or Pick Difficulty (fork #42). */
function SuccorTricksChip(): JSX.Element {
  const on = useSuccorTricksOn()
  return (
    <Chip
      size="small"
      variant={on ? 'filled' : 'outlined'}
      color={on ? 'info' : 'default'}
      label="Succor tricks"
      data-testid="map-travel-succor-tricks"
      aria-pressed={on}
      title={SUCCOR_TRICKS_HINT}
      onClick={() => {
        saveSuccorTricks(!on)
      }}
      sx={{ ...TINY, flexShrink: 0 }}
    />
  )
}

/** The player's cutoff beside the chip, while the tricks are on. */
function SuccorMinSaveWhenOn(): JSX.Element | null {
  return useSuccorTricksOn() ? <SuccorMinSaveField fontSize={11} /> : null
}

/** The "Closest port" head: the fold, the name, "Can use" and "+N more routes" open, the nearest landing folded. */
function TravelHead({
  travel,
  fold,
  keyName,
  open,
  onOpen,
  canUse,
  onCanUse,
  more,
  showAll,
  onShowAll
}: {
  travel: ZoneTravel
  /** what the body lists: folded, the head names its first route and counts the rest ("Can use" applied) */
  fold: RouteFold
  /** the key this zone needs, shown on the head while the row is folded */
  keyName: string | null
  open: boolean
  onOpen: (next: boolean) => void
  canUse: boolean
  onCanUse: (next: boolean) => void
  /** routes the folded body has no line for */
  more: number
  /** every route listed ("+N more routes" pressed) */
  showAll: boolean
  onShowAll: (next: boolean) => void
}): JSX.Element {
  const { band, landings } = travel
  return (
    <Stack
      direction="row"
      spacing={0.5}
      useFlexGap
      sx={{ alignItems: 'center', flexWrap: 'nowrap', minWidth: 0, height: HEAD_H, overflow: 'hidden' }}
    >
      <IconButton
        size="small"
        data-testid="map-travel-toggle"
        aria-label={open ? 'Collapse closest port' : 'Expand closest port'}
        onClick={() => {
          onOpen(!open)
        }}
        sx={{ p: 0.25 }}
      >
        {open ? <ExpandMoreIcon fontSize="small" /> : <ChevronRightIcon fontSize="small" />}
      </IconButton>
      {band !== null && (
        <Box sx={{ flexShrink: 0, whiteSpace: 'nowrap', mr: 0.5 }}>
          <LevelLine band={band} />
        </Box>
      )}
      <Typography variant="caption" noWrap sx={{ color: 'text.secondary', fontWeight: 600, flexShrink: 0 }}>
        Closest port
      </Typography>
      {open && <HeadControls landings={landings.length} canUse={canUse} onCanUse={onCanUse} more={more} showAll={showAll} onShowAll={onShowAll} />}
      {!open && keyName !== null && (
        <Chip size="small" variant="outlined" color="warning" label={`Key: ${keyName}`} data-testid="map-travel-key" sx={{ ...TINY, flexShrink: 0 }} />
      )}
      {!open && landings.length > 0 && (
        <Typography variant="caption" noWrap sx={{ color: 'text.disabled', minWidth: 0 }} data-testid="map-travel-folded">
          {foldedText(fold)}
        </Typography>
      )}
    </Stack>
  )
}

/** The folded head's words: the first route the body lists and how many more, with what "Can use" hid
 *  (review 2026-12-16: it named routes "Can use" had taken off). */
function foldedText(fold: RouteFold): string {
  const [first, ...rest] = fold.listed
  const hid = fold.hidden > 0 ? `${String(fold.hidden)} hidden by Can use` : ''
  if (first === undefined) return hid
  const head = `${first.landing.zoneName}${rest.length > 0 ? ` and ${String(rest.length)} more` : ''}`
  return hid === '' ? head : `${head} · ${hid}`
}

/** The card's list state: the ranking, "Can use" (remembered), "+N more routes" (per zone), and the fold. */
function useTravelFold(travel: ZoneTravel, zone: string | null | undefined): { fold: RouteFold; canUse: boolean; pickCanUse: (next: boolean) => void; showAll: boolean; setShowAll: (next: boolean) => void } {
  const canUse = useCanUse()
  // "+N more routes" opens per zone: a new zone starts folded.
  const [allFor, setAllFor] = useState<string | null>(null)
  const here = zone ?? ''
  const showAll = allFor !== null && allFor === here
  // Best first for this character (owner, 2026-12-08): what he takes alone, then what needs a caster, then items
  // he does not hold; quickest first within each (`shared/travelRoute.rankLandings`).
  const ranked = useRankedLandings(travel.landings)
  // Until the port table has crossed from main, drawing "no ports" would be a claim about the corpus rather than
  // about the wait (law 1).
  const fold = travel.ready ? foldRoutes(ranked, { canUse, room: LINES - leadLines(travel, zone), open: showAll }) : NO_FOLD
  return { fold, canUse, pickCanUse: saveCanUse, showAll, setShowAll: (next) => setAllFor(next ? here : null) }
}

const NO_FOLD: RouteFold = { routes: [], listed: [], more: 0, hidden: 0 }

/** The key this zone needs, or null (`shared/zoneKeys`). */
const keyOf = (zone: string | null | undefined): string | null => zoneKeyFor(zone)?.key ?? null

export default function MapTravelCard({
  travel,
  zone,
  onPick,
  onOpenItem,
  fixed = false
}: {
  travel: ZoneTravel
  /** the zone's map stem: its key, when the wiki states one (`shared/zoneKeys`) */
  zone?: string | null
  /** open a zone's map by stem - the view's own `pick`; absent, the zone names are plain text */
  onPick?: (zone: string) => void
  /** open an item's page - the app's `openLoot` deep link; absent, the item names are hover-only */
  onOpenItem?: OpenItem
  /** the row above the map: its height set by the fold alone, held even while nothing is known */
  fixed?: boolean
}): JSX.Element | null {
  const { band, exits, landings } = travel
  const [open, setOpen] = useState(loadTravelOpen)
  const { fold, canUse, pickCanUse, showAll, setShowAll } = useTravelFold(travel, zone)
  const keyName = keyOf(zone)
  const empty = band === null && exits.length === 0 && landings.length === 0 && keyName === null
  if (empty && !fixed) return null
  // Held, not shown: an empty row keeps the map where it will be once the facts arrive.
  const hidden = empty ? { visibility: 'hidden' } : {}
  // Folded to whole lines, the body is exactly `LINES` high, loading or not; "+N more routes" lets it grow (the
  // player's own click may move the map; facts arriving never do).
  const folded = fixed && !showAll
  return (
    <Paper
      variant="outlined"
      data-testid="map-travel-card"
      aria-hidden={empty || undefined}
      sx={{ px: 1, py: 0.5, flexShrink: 0, minWidth: 0, ...hidden }}
    >
      <Stack spacing={0.5}>
        <TravelHead
          travel={travel}
          fold={fold}
          keyName={keyName}
          open={open}
          onOpen={(next) => {
            setOpen(next)
            saveTravelOpen(next)
          }}
          canUse={canUse}
          onCanUse={pickCanUse}
          more={fold.more}
          showAll={showAll}
          onShowAll={setShowAll}
        />
        {open && (
          <Box sx={folded ? { height: BODY_H, overflow: 'hidden' } : undefined} data-testid="map-travel-scroll">
            <TravelBody travel={travel} zone={zone} fold={fold} folded={folded} onShowAll={() => pickCanUse(false)} onPick={onPick} onOpenItem={onOpenItem} />
          </Box>
        )}
      </Stack>
    </Paper>
  )
}
