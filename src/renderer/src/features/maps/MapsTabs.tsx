// maps/MapsTabs — the Maps tab's views: the World map (the landing view), one zone's map, the advice, and
// the pointer to the leveling guide; never two at once.
//
// Owner, minutes after the advice panel landed (2026-09-12): *"do you see how the map is now so
// small in the map tab?"* and *"the worth your time should be maybe a new tab inside maps because
// i don't need that taking up all my space"*. He was right on both counts - two stacked cards had
// pushed the map itself into a strip at the bottom of its own tab.
//
// THE WORLD MAP IS THE LANDING VIEW (owner, 2026-12-04: "the map would be the main page they go to, and
// individual ZONE maps would be its own tab that we can 'jump' to"). It is lazily loaded (its own chunk:
// world/WorldMapView.tsx). A zone picked there jumps to the Zone view on that zone, and the Zone view then
// shows "World map" to go back (always; the mouse's Back too after a jump from the World map). An
// arrival that names a zone (another tab's "Show on map") parks 'map' (mapsSubView.ts) and lands on the
// zone's map as it always did.
//
// ── ITS OWN COMPONENT FOR THE COMPLEXITY BAR, NOT FOR REUSE ──────────────────────────────────
//
// `MapsView` sits at the measured complexity ceiling (12) and a tab state plus a branch would put
// it over. Owning the state here keeps the view exactly as it was and gives the tab one place to
// live. It is not a general tabs widget and should not grow into one.
//
// PICKING A ZONE FROM THE ADVICE LIST OPENS THE MAP TAB, because that is what the click means -
// "show me this zone" - and leaving the reader on the list with the map hidden behind it would
// make the click look like it did nothing.
//
// VOIDLINGS (owner, 2026-12-08): where the raid voidlings stand, from the log and the wiki, and the wiki export
// (MapVoidlings.tsx). A zone picked there opens its map, as the advice list does.
//
// The fifth tab, a pointer to the leveling guide, is gone (2026-12-11 UI review); a saved view that names it
// falls back to the arrival's view (`firstView`). MapZoneHistory.tsx is kept, unmounted; shared/zoneHistory.ts
// still feeds the Leveling Stats range table (zoneExtras).

import { Suspense, useState, type JSX, type ReactNode } from 'react'
import { lazyView } from '../../lazyTab'
import { Box, Button, CircularProgress, Stack, Tab } from '@mui/material'
import { SECTION_ROW_SX, SectionTabs } from '../../components/SectionTabs'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { useBackTarget } from '../../appBack'
import { useRestored, useViewPart } from '../../lib/useViewHistory'
import { EraFilterChip } from '../../components/EraFilterChip'
import { saveTravelEra, useTravelEra } from './useMapData'
import MapZoneAdvice from './MapZoneAdvice'
import { setLevelingSection } from '../leveling/levelingSection'
import MapVoidlings from './MapVoidlings'
import { takeMapsView, type MapsTab } from './mapsSubView'

const WorldMapView = lazyView(() => import('./world/WorldMapView'))

export interface MapsTabsProps {
  /** open a zone's map by stem — the view's own `pick` */
  onPick: (zone: string) => void
  /** the Leveling tab, on its last section; Where to level's guide button sets that to Guide first */
  onOpenLeveling: () => void
  /** the Quests tab's plan with one step's panel open (a step on the World map) */
  onOpenStep: (key: string) => void
  /** an item's Loot drill-down (the World map's wish list) */
  onOpenLoot: (item: string) => void
  /** the map tab's contents: the toolbar, the travel card and the map body */
  children: ReactNode
}

interface Parked {
  tab: MapsTab
  fromWorld: boolean
}

const TABS: readonly MapsTab[] = ['world', 'map', 'advice', 'voidlings']

/** The view a Back (or Forward) brought this tab back to (lib/viewHistory.ts), else the arrival's (mapsSubView.ts). */
function firstView(back: Partial<Parked> | undefined): Parked {
  const asked = takeMapsView()
  const tab = TABS.find((t) => t === back?.tab)
  return tab === undefined ? { tab: asked, fromWorld: false } : { tab, fromWorld: back?.fromWorld === true }
}

/** The Era chip for the world, zone and voidling views; Where to level has its own, with its own choice (owner, 2026-12-09). */
function MapsEraChip({ tab }: { tab: MapsTab }): JSX.Element | null {
  const eraOnly = useTravelEra()
  if (tab === 'advice') return null
  return <EraFilterChip tab="maps" later={!eraOnly} onLater={(later) => saveTravelEra(!later)} />
}

export default function MapsTabs({ onPick, onOpenLeveling, onOpenStep, onOpenLoot, children }: MapsTabsProps): JSX.Element {
  const back = useRestored<Parked>('maps', 'view')
  const [first] = useState(() => firstView(back))
  const [tab, setTab] = useState<MapsTab>(first.tab)
  // the Zone view was opened from the World map: "World map" and Back return there
  const [fromWorld, setFromWorld] = useState(first.fromWorld)
  // a link out keeps the view on the history entry, so a Back from another tab (a mob's page) comes back to it
  useViewPart('maps', 'view', (): Parked => ({ tab, fromWorld }))
  const toWorld = (): boolean => {
    if (tab !== 'map' || !fromWorld) return false
    setTab('world')
    setFromWorld(false)
    return true
  }
  useBackTarget(toWorld)
  const jump = (zone: string): void => {
    onPick(zone)
    setFromWorld(true)
    setTab('map')
  }
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0, ...SECTION_ROW_SX }}>
      <SectionTabs
        divider={false}
        value={tab}
        onChange={(_e, v: MapsTab) => {
          setFromWorld(false)
          setTab(v)
        }}
      >
        <Tab value="world" label="World" data-testid="maps-tab-world" />
        <Tab value="map" label="Zone" data-testid="maps-tab-map" />
        <Tab value="advice" label="Where to level" data-testid="maps-tab-advice" />
        <Tab value="voidlings" label="Voidlings" data-testid="maps-tab-voidlings" />
      </SectionTabs>
      <MapsEraChip tab={tab} />
      </Stack>
      {tab === 'advice' && (
        <MapZoneAdvice
          onOpenGuide={() => {
            setLevelingSection('guide')
            onOpenLeveling()
          }}
          onPick={(zone) => {
            onPick(zone)
            setTab('map')
          }}
        />
      )}
      {tab === 'voidlings' && (
        <MapVoidlings
          onPick={(zone) => {
            onPick(zone)
            setTab('map')
          }}
        />
      )}
      {tab === 'world' && (
        <Suspense fallback={<CircularProgress size={20} />}>
          <WorldMapView onJumpZone={jump} onOpenStep={onOpenStep} onOpenLoot={onOpenLoot} onOpenLeveling={onOpenLeveling} />
        </Suspense>
      )}
      {tab === 'map' && (
        <Box sx={{ flexShrink: 0, mb: -0.5 }}>
          <Button
            size="small"
            startIcon={<ArrowBackIcon />}
            onClick={() => {
              setFromWorld(false)
              setTab('world')
            }}
            data-testid="maps-world-back"
          >
            World map
          </Button>
        </Box>
      )}
      {tab === 'map' && children}
    </>
  )
}
