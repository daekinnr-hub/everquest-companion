// MobsView (Task #64) — the MODULE HOME for creature knowledge.
//
// WHY A TAB OF ITS OWN. Three surfaces already knew things about mobs and none of them was a
// place you could go: the events overlay's con rows (a glance, over the game), the Raid Targets
// tab's "recently considered" strip (lodging with raid progression because it needed a roof),
// and a modal that opened over whichever list you happened to be in. "What is this thing and
// what does it drop" is a question you ask deliberately, about any of 7,866 mobs — most of
// which you have never conned and none of which are raid targets. That is a tab.
//
// THE HIERARCHY, as shipped:
//   Mobs (this view)                    the creature knowledge home
//     ├── search                        the whole committed catalog, fuzzy, offline
//     ├── In <zone>                     what lives WHERE YOU ARE  ← the default surface
//     ├── Recently considered           what you've been sizing up  ← moved off Raid Targets
//     └── MobPage                       THE detail surface, app-wide
//   Raid Targets                        raid progression only — a roster + your kills; its
//                                       cards now route HERE instead of opening their own modal.
//
// THE BROWSE SURFACE IS AN OVERVIEW OF WHERE YOU ARE. It used to open on "Recently considered"
// + "Most considered" — two views of the same con ring, one of which ("what you keep coming back
// to") answered a question nobody was asking while a "Most considered" chip cloud pushed
// everything else down the page. What you actually want when you open this tab mid-session is
// the bestiary of the room you are standing in, and then what you were just sizing up. So the
// zone roster leads, in a fixed-height scroll box (AGENTS.md — a growing list never grows the
// page), the con strip sits below it with its own bounded height, and "Most considered" is gone.
//
// TWO STATES, one view: the BROWSE surface (search box + zone roster + con strip) and the DRILL
// page, with a breadcrumb back — the same shape the combat tab uses for a fight drill-down,
// rather than a second modal.
//
// SEARCH is client-side and instant (AGENTS.md "Search"): the input echoes immediately, the
// filter runs on a deferred value, and the catalog is an ES-imported JSON already bundled for
// main's mob lookup. No IPC, no network, works offline.

import { type JSX, memo, useDeferredValue, useEffect, useMemo, useRef } from 'react'
import {
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import PetsIcon from '@mui/icons-material/Pets'
import type {
  CharacterSnap,
  ConsiderSnap,
  KillMap,
  KillsSnap,
  MobEntry
} from '@shared/types'
import { killIndex, killsFor } from '@shared/kills'
import type { ZoneShort } from '@shared/maps'
import type { NavBack } from '../../appRouting'
import { useBackTarget } from '../../appBack'
import { useFilterState, useHistoryState } from '../../lib/useViewHistory'
import { useModule } from '../../lib/useModule'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { CellLink } from '../../lib/CellLink'
import { dropZoneTarget } from '../gear/dropLinks'
import { useMetVersion } from '../../lib/useMetInLog'
import { MobEraChip } from '../planner/PlannerChips'
import { MobPage } from './MobPage'
import { RecentlyConsidered } from './RecentlyConsidered'
import { MOB_CATALOG, searchLeftOut, searchMobs, type MobHit } from './mobSearch'
import { rosterInZone, rosterNotOutYet, rosterUnticked } from './mobZone'
import { useRosterEra } from './useRosterEra'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import type { MobTarget } from './mobTarget'
import type { MapFocus } from '../maps/mapFocus'
import { GameCommand } from '../../lib/GameCommand'
import { ClearFilters } from '../../lib/ClearFilters'
import { useEraShowAll, useEraView } from '../../lib/useEraFilter'
import { EraFilterChip } from '../../components/EraFilterChip'
import { mobHidden, zoneHiddenHere } from '@shared/eraView'

/**
 * The kills module: per-mob WHOLESALE replace plus the shape guard (shared/kills.ts) — a delta
 * written under a different kill-record shape re-hydrates the baseline instead of merging into
 * it, so a stale narrow entry cannot outlive an update in a running window.
 *
 * WHAT IT RETURNS IS THE JOIN INDEX, not the raw snapshot map (JOS-350): re-keyed by `mobKey`,
 * so every reader below — the search row's "N killed", the roster's, and the mob page itself —
 * looks a mob up through the ONE fold in `shared/kills.killsFor`. Memoized on the snapshot
 * object, which `useModule` replaces exactly when the map can have changed.
 */
function useKills(): KillMap {
  const snap = useModule<KillsSnap>('kills')
  return useMemo(() => killIndex(snap?.mobs ?? {}), [snap])
}


/** Every result row is this tall: one line (the zones are `noWrap`), so the roster can window. */
const RESULT_ROW_HEIGHT = 30

/** ONE search result. The catalog row IS the row — level, zones and drop count, all local.
 *  Memoized on the entry, the kills index and the met version (the 2026-11-06 renderer pass): the
 *  zone roster is a few hundred rows of a name, chips and a link each, and it redrew whole on every
 *  kills push and every keystroke in the search box. `met` is read ONCE above (useMetVersion) and
 *  handed down, so a met-in-log bump still redraws the era chips. */
const MobResultRow = memo(function MobResultRow({
  entry,
  kills,
  onOpen,
  onOpenMapZone,
  met
}: {
  entry: MobEntry
  kills: KillMap
  /** a zone spelling's door to its map (fork decision, kaltinril 2026-08-18: cross-link things); the row's
   *  own click still opens the mob — CellLink stops the propagation */
  onOpenMapZone?: ((zone: ZoneShort) => void) | undefined
  onOpen: (t: MobTarget) => void
  /** The met-in-log version the parent read; a bump redraws the row's era chip. */
  met: number
}): JSX.Element {
  void met
  const drops = entry.drops?.length ?? 0
  // THE ONE JOIN (JOS-350). The catalog spells `Innoruuk's Chosen` with an apostrophe and the log
  // spells it with a backtick; `killsFor` folds both, so this row and the page it opens agree.
  const kill = killsFor(kills, entry.name)
  return (
    <Stack
      direction="row"
      spacing={1}
      role="button"
      tabIndex={0}
      data-testid="mobs-result-row"
      onClick={() => onOpen({ mob: entry.name, entry })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen({ mob: entry.name, entry })
      }}
      sx={{
        alignItems: 'center',
        height: RESULT_ROW_HEIGHT,
        boxSizing: 'border-box',
        py: 0,
        px: 0.75,
        borderRadius: 1,
        cursor: 'pointer',
        minWidth: 0,
        '&:hover': { bgcolor: 'action.hover' }
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: 600, flexShrink: 0 }}>
        {entry.name}
      </Typography>
      {entry.level && (
        <Typography variant="caption" sx={{ color: 'text.secondary', flexShrink: 0 }}>
          Lvl {entry.level}
        </Typography>
      )}
      <Typography variant="caption" noWrap sx={{ color: 'text.secondary', minWidth: 0 }}>
        {(entry.zones ?? []).map((z, i) => {
          const stem = onOpenMapZone === undefined ? null : dropZoneTarget(z)
          return (
            <Box key={z} component="span">
              {i > 0 && ', '}
              {stem === null || onOpenMapZone === undefined ? (
                z
              ) : (
                <CellLink text={z} onOpen={() => { onOpenMapZone(stem) }} />
              )}
            </Box>
          )
        })}
      </Typography>
      <Box sx={{ flexGrow: 1 }} />
      {/* A search is a lookup, so an out-of-era mob stays listed and says so. The roster never
          reaches this: `rosterInZone` has already left those mobs off it. */}
      <MobEraChip mob={entry} />
      {kill && kill.count > 0 && (
        <Typography variant="caption" sx={{ color: 'success.main', flexShrink: 0 }}>
          {kill.count} killed
        </Typography>
      )}
      {/* Drop COUNT, not the drops: the page lists them out. Absent when the page had no loot
          section at all — an honest 0 is a different claim and this row can't make it. */}
      {drops > 0 && (
        <Chip
          size="small"
          variant="outlined"
          label={`${drops} drop${drops === 1 ? '' : 's'}`}
          sx={{ height: 18, fontSize: 10, flexShrink: 0, '& .MuiChip-label': { px: 0.6 } }}
        />
      )}
    </Stack>
  )
})

/** Why the roster is empty: the zone's release is unticked, every mob is not out yet, or the catalog has none. */
function emptyRosterText(zone: string, leftOut: boolean, notOut: number, unticked = 0): string {
  if (leftOut) return `${zone} is hidden by the Era filter above.`
  if (unticked > 0) return `The Era filter above hides every mob the catalog lists for ${zone}.`
  return notOut > 0 ? `Every mob the catalog lists for ${zone} is not out yet.` : `The catalog lists no mobs for ${zone}.`
}

/**
 * IN <ZONE> — the roster of the place you are standing in, lowest level first.
 *
 * The zone name is displayed RAW, exactly as the game printed it ("The Ruins of Old Paineel -
 * Solo 4 (Refined)"), because that is what your client's zone line says and matching it is how
 * you know the app is talking about where you are. The folding that turns it into catalog rows
 * is mobZone's business, not the heading's.
 *
 * SIZE IS A CONTRACT, AND IT IS CONDITIONAL. With rows, this is the panel that must survive, so
 * it takes `flexGrow:1` + `minHeight:0` and owns its own `overflow:auto` (AGENTS.md — "a growing
 * list lives in a FIXED-height scroll box"). Kael Drakkel is 343 rows; the page itself still
 * never scrolls.
 *
 * With ZERO rows there is nothing to grow: a `flexGrow:1` panel containing one sentence ate the
 * whole viewport and pushed "Recently considered" to the bottom edge, so an empty answer was the
 * loudest thing on the tab. Empty ⇒ `flexShrink:0` and auto height (header + the quiet line), and
 * the freed space goes to the strip below (see the browse branch).
 */
function ZoneRoster({
  zone,
  leftOut,
  notOut,
  unticked,
  rows,
  kills,
  onOpen,
  met
}: {
  zone: string
  /** the Era menu leaves this zone's release out, which is why the roster is empty */
  leftOut: boolean
  /** The mobs left out only because they are not out yet, and the switch that lists them (useRosterEra). */
  notOut: { count: number; onShow: () => void }
  /** The mobs of a release the Era menu unticks (rosterUnticked), and Show: every release ticked (useEraShowAll). */
  unticked: { count: number; onShow: () => void }
  rows: MobEntry[]
  kills: KillMap
  onOpen: (t: MobTarget) => void
  met: number
}): JSX.Element {
  const empty = rows.length === 0
  // Windowed the Loot ledger's way: a zone's few hundred rows mount a screenful (useWindowedRows).
  const scrollRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({ count: rows.length, rowHeight: RESULT_ROW_HEIGHT, scrollRef })
  return (
    <Paper
      variant="outlined"
      data-testid="mobs-zone-roster"
      sx={
        empty
          ? { p: 1, flexShrink: 0 }
          : { p: 1, flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }
      }
    >
      <Typography variant="subtitle2" sx={{ color: 'primary.main', flexShrink: 0 }}>
        In {zone}{' '}
        {rows.length > 0 && (
          <Typography component="span" variant="caption" sx={{ color: 'text.secondary' }}>
            - {rows.length} in the catalog
          </Typography>
        )}{' '}
        <HiddenByFiltersNote count={notOut.count} reason="not out yet" onShow={notOut.onShow} testId="mobs-roster-not-out-hidden" dot={rows.length > 0} title="Show lists them (the Era chip's not out yet row)" />{' '}
        <HiddenByFiltersNote count={unticked.count} reason="unticked releases" onShow={unticked.onShow} testId="mobs-roster-era-hidden" dot={rows.length + notOut.count > 0} title="Show ticks every release in the Era chip" />
      </Typography>
      {rows.length > 0 ? (
        <Box ref={scrollRef} sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
          <div style={{ height: win.topPad }} />
          {rows.slice(win.start, win.end).map((e) => (
            <MobResultRow key={e.page} entry={e} kills={kills} onOpen={onOpen} met={met} />
          ))}
          <div style={{ height: win.bottomPad }} />
        </Box>
      ) : (
        // The catalog and the game don't always spell a place the same way (mobZone documents
        // which ones). Say so plainly rather than showing an empty box or a guessed roster.
        <Typography
          data-testid="mobs-zone-empty"
          variant="body2"
          sx={{ color: 'text.disabled', p: 1 }}
        >
          {emptyRosterText(zone, leftOut, notOut.count, unticked.count)}
        </Typography>
      )}
    </Paper>
  )
}

/** The search's hits, the count of matches the Era menu leaves off, and the empty answer. */
function SearchResults({ query, hits, leftOut, onShowAll, row }: {
  query: string
  hits: MobHit[]
  /** matches of a release unticked in the Era menu (searchLeftOut) */
  leftOut: number
  onShowAll: () => void
  row: { kills: KillMap; onOpen: (t: MobTarget) => void; met: number; onOpenMapZone?: (zone: ZoneShort) => void }
}): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 1, flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
      {hits.length > 0 ? (
        <>
          <Stack direction="row" spacing={0.5} sx={{ px: 0.75, alignItems: 'baseline' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {hits.length} of {MOB_CATALOG.length} mobs
            </Typography>
            <HiddenByFiltersNote count={leftOut} reason="unticked releases" onShow={onShowAll} testId="mobs-search-era-hidden" dot title="Show ticks every release in the Era chip" />
          </Stack>
          {hits.map((h) => (
            <MobResultRow key={h.entry.page} entry={h.entry} kills={row.kills} onOpen={row.onOpen} met={row.met} onOpenMapZone={row.onOpenMapZone} />
          ))}
        </>
      ) : (
        <Typography variant="body2" sx={{ color: 'text.disabled', p: 1 }}>
          {leftOut > 0 ? `${leftOut === 1 ? '1 mob matches' : `${String(leftOut)} mobs match`} “${query.trim()}”, hidden by the Era filter above.` : `No mob in the catalog matches “${query.trim()}”.`}
        </Typography>
      )}
    </Paper>
  )
}

/**
 * NO ZONE YET — the log hasn't printed a zone line this session, so there is nothing to be an
 * overview OF. Rather than head a section with a blank, the roster is skipped entirely and this
 * says what the tab will fill itself with once you play.
 */
function NoZoneYet({ hasConsidered }: { hasConsidered: boolean }): JSX.Element {
  return (
    <Box
      sx={{
        flexGrow: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
        color: 'text.secondary',
        textAlign: 'center'
      }}
    >
      {!hasConsidered && <PetsIcon sx={{ fontSize: 44, opacity: 0.5 }} />}
      <Typography variant="body2" sx={{ maxWidth: 460 }}>
        {hasConsidered
          ? 'Zone into somewhere and this becomes an overview of what lives there. Until then, search the catalog by name or zone.'
          : `Your zone, cons and kills show up here as you play - a roster of whatever you're standing in. Meanwhile, search ${MOB_CATALOG.length.toLocaleString()} creatures by name or zone: levels, zones and full drop tables, all offline.`}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        Anything you <GameCommand cmd="/con" /> in game shows up here too.
      </Typography>
    </Box>
  )
}

/**
 * THE DRILL STATE: one mob page under one Back.
 *
 * THE BUTTON NAMES ITS DESTINATION, which is why it never just said "Back". Normally that is this
 * tab's own browse surface ("Mobs"). But a mob page reached by a DEEP LINK — an Overview kill row,
 * a raid card, a Sky dropper, an overlay con row — belongs to the tab that sent you, and since
 * JOS-43 Back returns there and says so ("Overview", "Raid Targets"). `nav.back()` reports whether
 * it navigated, so with nothing parked this is exactly the button it has always been.
 */
function MobDrill({
  target,
  kills,
  nav,
  onClose,
  onOpenLoot,
  onOpenMapZone,
  onOpenMapAt,
  onOpenMob
}: {
  target: MobTarget
  kills: KillMap
  nav?: NavBack
  onClose: () => void
  /** the drop dialog's route to the Loot tab (fork decision, kaltinril 2026-08-17) — MobPage passes it through */
  onOpenLoot?: (item: string) => void
  /** the page's zone line's route to the Maps tab — MobPage passes it through the same way */
  onOpenMapZone?: (zone: ZoneShort) => void
  /** the page's "Show on map ›": the Zone map with the mob's pin ringed */
  onOpenMapAt?: ((focus: MapFocus) => void) | undefined
  /** a placeholder link on the page's spawn line: that mob's page, in this drill */
  onOpenMob: (t: MobTarget) => void
}): JSX.Element {
  // ONE expression, read by TWO things (JOS-201): the button below, and the mouse's Back button,
  // which registers it for as long as this page is on screen. The browse surface behind it
  // registers nothing, so a press there falls through to the app-level origin walk.
  // The tab it returns to comes back as it was left (the Maps view, a quest page): lib/viewHistory.ts.
  const back = (): boolean => {
    if (!nav?.back()) onClose()
    return true
  }
  useBackTarget(back)
  return (
    <Stack spacing={1} sx={{ height: '100%' }}>
      <Box>
        <Button size="small" data-testid="mobs-back" startIcon={<ArrowBackIcon />} onClick={back}>
          {nav?.origin?.label ?? 'Mobs'}
        </Button>
      </Box>
      <Box sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
        <MobPage
          key={`${target.mob}#${target.entry?.page ?? ''}`}
          target={target}
          kills={kills}
          onOpenLoot={onOpenLoot}
          onOpenMapZone={onOpenMapZone}
          onOpenMapAt={onOpenMapAt}
          onOpenMob={onOpenMob}
        />
      </Box>
    </Stack>
  )
}

/**
 * THE DRILL STATE, AND THE PAGE THAT COMES BACK WITH THE TAB (fork decision, kaltinril 2026-08-25;
 * owner 2026-12-05). This view unmounts on every tab switch, so a drop dialog's "Open in Loot"
 * used to say `Back to Mobs` and land on the search list. The drill rides the history entry a link
 * leaves (lib/viewHistory.ts) and comes back on Back or Forward; a deep-linked `target` still wins
 * (it is the first value; the view's effect applies it again, keyed on its nonce), and every other
 * arrival - the nav row, a bare opener - opens on the browse surface as before.
 */
function useDrill(target: MobTarget | null | undefined): [MobTarget | null, (t: MobTarget | null) => void] {
  return useHistoryState<MobTarget | null>('mobs', 'drill', () => target ?? null)
}

/**
 * @param target             a mob to open on arrival (a deep link from the events overlay, or a
 *                           raid target card). Re-applied whenever `targetNonce` changes, so
 *                           asking for the SAME mob twice opens it twice instead of looking
 *                           broken.
 * @param onTargetConsumed   told the moment the target has been opened, so the router drops it.
 *                           Load-bearing: this view unmounts when you switch tabs, and a target
 *                           still parked in the router would silently re-open a page you'd
 *                           already backed out of the next time you came here.
 * @param nav                the app's ONE back contract (appRouting `NavBack`, JOS-43). A mob
 *                           page reached from the Overview, a raid card, a Sky dropper or an
 *                           overlay row backs out to THERE; one reached from this tab's own
 *                           search/roster/con strip backs out to the browse surface, unchanged.
 */
export default function MobsView({
  target,
  targetNonce,
  onTargetConsumed,
  nav,
  onOpenLoot,
  onOpenMapZone,
  onOpenMapAt
}: {
  target?: MobTarget | null
  targetNonce?: number
  onTargetConsumed?: () => void
  nav?: NavBack
  /**
   * The item drill-down's route to the Loot tab (fork decision, kaltinril 2026-08-17) — App's `openLoot`,
   * the same contract the Gear and Wishlist names use. Threaded, never imported: this view
   * knows nothing about the router, only that a page it shows may hand an item onward.
   */
  onOpenLoot?: (item: string) => void
  /** The page's zone line's route to the Maps tab — App's `openMapZone`, same posture. */
  onOpenMapZone?: (zone: ZoneShort) => void
  /** The page's "Show on map ›" to the mob's pin — App's `openMapAt`, same posture. */
  onOpenMapAt?: (focus: MapFocus) => void
}): JSX.Element {
  const [query, setQuery] = useFilterState('mobs', 'query', '')
  const deferred = useDeferredValue(query)
  const [drill, setDrill] = useDrill(target)
  // A NATIVE drill — a row on this tab's own surfaces. It ends whatever journey a link parked, so
  // Back below means the browse surface, which is where the reader genuinely came from.
  const openNative = (t: MobTarget): void => {
    nav?.clear()
    setDrill(t)
  }

  const kills = useKills()
  const considered = useModule<ConsiderSnap>('consider') ?? []
  // WHERE YOU ARE. The character module carries the RAW display zone off the `zone` log event;
  // it is undefined until the log prints one (a fresh log, or before the replay reaches a zone
  // line), and that absence is a state this view renders — never a blank heading.
  const zone = useModule<CharacterSnap>('character')?.zone

  // An inbound target (deep link / raid card) opens the page, then is consumed. Keyed on the
  // NONCE, not the target's identity: the same mob asked for twice must open twice.
  useEffect(() => {
    if (!target) return
    setDrill(target)
    onTargetConsumed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetNonce])

  // The tab's Era menu. A search is a lookup, so it lists what is not out yet (chipped) and drops only
  // the releases unticked here; the roster offers, so it asks the current era too, while its switch is on
  // (useRosterEra, the chip's "Also show what is not out yet" row).
  const [rosterEraOnly, setRosterEraOnly] = useRosterEra()
  const era = useEraView('mobs', true)
  const offered = useEraView('mobs', !rosterEraOnly)
  const showAllEras = useEraShowAll('mobs')
  const hits = useMemo(() => searchMobs(deferred, undefined, (m) => !mobHidden(m, era)), [deferred, era])
  const leftOut = useMemo(() => searchLeftOut(deferred, era), [deferred, era])
  const searching = deferred.trim().length > 0
  // A filter over 7,866 rows — cheap (render-bound, AGENTS.md "Search"), but it only changes
  // when you zone, so memoize on the zone string.
  // Out-of-era mobs (their own page bannered so) are left off the roster: it OFFERS a zone's mobs.
  // …and a mob the player's own log met is back on it (lib/useMetInLog), so the evidence keys it too.
  const met = useMetVersion()
  const zoneRows = useMemo(() => {
    void met
    return zone ? rosterInZone(zone, MOB_CATALOG, offered) : []
  }, [zone, met, offered])
  const notOut = useMemo(() => {
    void met
    return { count: zone ? rosterNotOutYet(zone, MOB_CATALOG, offered) : 0, onShow: () => setRosterEraOnly(false) }
  }, [zone, met, offered, setRosterEraOnly])
  const unticked = useMemo(() => {
    void met
    return { count: zone ? rosterUnticked(zone, MOB_CATALOG, offered) : 0, onShow: showAllEras }
  }, [zone, met, offered, showAllEras])

  if (drill)
    return (
      <MobDrill
        target={drill}
        kills={kills}
        nav={nav}
        onClose={() => setDrill(null)}
        onOpenLoot={onOpenLoot}
        onOpenMapZone={onOpenMapZone}
        onOpenMapAt={onOpenMapAt}
        onOpenMob={setDrill}
      />
    )

  return (
    <Stack spacing={1.5} sx={{ height: '100%' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <TextField
          size="small"
          placeholder="Search mobs…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{ htmlInput: { 'data-testid': 'mobs-search' } }}
          sx={{ maxWidth: 420, flexGrow: 1 }}
        />
        <ClearFilters view="mobs" />
        <EraFilterChip tab="mobs" later={!rosterEraOnly} onLater={(later) => setRosterEraOnly(!later)} />
      </Stack>

      {searching ? (
        <SearchResults query={deferred} hits={hits} leftOut={leftOut} onShowAll={showAllEras} row={{ kills, onOpen: openNative, met, onOpenMapZone }} />
      ) : (
        // BROWSE = where you are, then what you were just sizing up. The roster leads and takes
        // the leftover height; the con strip keeps its own bounded height below it. With no zone
        // known there is nothing to lead WITH, so the strip (which renders nothing when empty)
        // moves to the top and the invitation takes the space the roster would have had.
        //
        // EMPTY ROSTER is the third case: the roster goes compact (see ZoneRoster) and the
        // leftover height is handed DOWNWARD instead, so the con strip sits directly under the
        // one-line answer rather than being pinned to the bottom of an otherwise blank panel.
        // The strip keeps its own fixed-height scroll box either way — that is its law, not a
        // reaction to this state; the wrapper only decides where the slack lives.
        <>
          {zone ? (
            <>
              <ZoneRoster zone={zone} leftOut={zoneHiddenHere(zone, offered)} notOut={notOut} unticked={unticked} rows={zoneRows} kills={kills} onOpen={openNative} met={met} />
              {zoneRows.length === 0 ? (
                <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <RecentlyConsidered rows={considered} onOpen={openNative} />
                </Box>
              ) : (
                <RecentlyConsidered rows={considered} onOpen={openNative} />
              )}
            </>
          ) : (
            <>
              <RecentlyConsidered rows={considered} onOpen={openNative} />
              <NoZoneYet hasConsidered={considered.length > 0} />
            </>
          )}
        </>
      )}
    </Stack>
  )
}
