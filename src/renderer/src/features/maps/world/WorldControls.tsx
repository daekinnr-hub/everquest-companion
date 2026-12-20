// maps/world/WorldControls.tsx — the World map's controls row: the search and the Filters popover
// (WorldFilters.tsx), the map style (Painted, Dark, Parchment, Ink; remembered), the optional layers (off by
// default, remembered: Plan quests, Ports, Clickables, Consumables, Wish list, Where to level), the line settings
// (WorldLineSettings.tsx),
// and, while Plan quests is on, where the route starts, its order, whether it shows and whether it may take the
// character's ports (Use my ports: on by default, in use once some are known). The plan's controls
// come last, so turning the layer on or off never moves a chip under the pointer.

import { useState, type JSX } from 'react'
import { Box, IconButton, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material'
import TuneIcon from '@mui/icons-material/Tune'
import { WORLD_STYLES, WORLD_STYLE_LABEL, type WorldStyle } from '@shared/worldMap/linePrefs'
import { ROUTE_MODES, type RouteMode } from '@shared/worldMap/route'
import { setWorldPrefs, useWorldPrefs } from './worldPrefs'
import { WorldLineSettings } from './WorldLineSettings'
import { WorldFilters, type FiltersProps } from './WorldFilters'
import { FilterChip } from '../../../components/FilterChip'
import { SUCCOR_TRICKS_HINT, saveSuccorTricks, useSuccorTricksOn } from '../travelSuccorTricks'
import { SuccorMinSaveField } from '../SuccorMinSaveField'

const MODE_LABEL: Readonly<Record<RouteMode, string>> = { short: 'Fewest hops', near: 'Nearest next', gain: 'Most per hop' }
const MODE_HINT: Readonly<Record<RouteMode, string>> = {
  short: 'Visit the zones in the order that crosses the fewest zone lines',
  near: 'Always go to the nearest zone with a ready step',
  gain: 'Go where the most ready steps per zone line are'
}

export interface ControlsProps {
  options: readonly { id: string; name: string; ready: number }[]
  start: string | null
  here: string | null
  onStart: (zone: string) => void
  /** how many ports the route may take (routePorts.ts); null while Use my ports is off or not answered yet */
  known: number | null
  filters: FiltersProps
}

function Toggle({ label, on, onClick, testId, title }: { label: string; on: boolean; onClick: () => void; testId: string; title: string }): JSX.Element {
  return <FilterChip label={label} on={on} onChange={onClick} testId={testId} title={title} />
}

/** Where the route starts, its order and whether it shows: only while Plan quests is on. */
function portsHint(known: number | null): string {
  if (known === null) return 'Let the route take your ports: your rituals (from your spellbook export) and the clickable items you hold'
  if (known === 0) return 'No ports known yet: type /outputfile spellbook in game so the route knows your rituals'
  return `The route may take ${String(known)} of your ports (a port leg is dotted, with its mark); the side panel says where they come from`
}

function PlanControls({ options, start, here, onStart, known }: Omit<ControlsProps, 'filters'>): JSX.Element {
  const prefs = useWorldPrefs()
  return (
    <Stack direction="row" useFlexGap spacing={1.25} sx={{ flexWrap: 'wrap', alignItems: 'center', rowGap: 1 }} data-testid="world-plan-controls">
      <TextField
        select
        size="small"
        label="Start in"
        value={start ?? ''}
        onChange={(e) => onStart(e.target.value)}
        sx={{ minWidth: 200, maxWidth: 260 }}
        slotProps={{ htmlInput: { 'data-testid': 'world-start' } }}
      >
        {options.map((o) => (
          <MenuItem key={o.id} value={o.id} data-testid="world-start-option">
            {o.name}
            {o.id === here ? ' (you are here)' : ''}
            {o.ready > 0 ? ` · ${String(o.ready)} ready` : ''}
          </MenuItem>
        ))}
      </TextField>
      <ToggleButtonGroup size="small" exclusive value={prefs.mode} onChange={(_e, v: RouteMode | null) => v !== null && setWorldPrefs({ mode: v })} aria-label="Route order">
        {ROUTE_MODES.map((m) => (
          <ToggleButton key={m} value={m} title={MODE_HINT[m]} data-testid={`world-mode-${m}`} sx={{ py: 0.25, textTransform: 'none' }}>
            {MODE_LABEL[m]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Toggle label="Route" on={prefs.route} onClick={() => setWorldPrefs({ route: !prefs.route })} testId="world-route-toggle" title="Show the suggested route" />
      {prefs.route && (
        <Toggle label="Use my ports" on={prefs.myPorts && known !== null && known > 0} onClick={() => setWorldPrefs({ myPorts: !prefs.myPorts })} testId="world-route-ports" title={portsHint(prefs.myPorts ? known : null)} />
      )}
      {prefs.route && <SuccorTricksToggle />}
    </Stack>
  )
}

/** "Succor tricks", the Closest port row's own switch (one choice for both, travelSuccorTricks.ts; fork #42). */
function SuccorTricksToggle(): JSX.Element {
  const on = useSuccorTricksOn()
  return (
    <>
      <Toggle label="Succor tricks" on={on} onClick={() => saveSuccorTricks(!on)} testId="world-route-succor-tricks" title={SUCCOR_TRICKS_HINT} />
      {on && <SuccorMinSaveField />}
    </>
  )
}

export function WorldControls({ filters, ...plan }: ControlsProps): JSX.Element {
  const prefs = useWorldPrefs()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <Stack direction="row" useFlexGap spacing={1.25} sx={{ flexWrap: 'wrap', alignItems: 'center', rowGap: 1 }} data-testid="world-controls">
      <WorldFilters {...filters} />
      <ToggleButtonGroup size="small" exclusive value={prefs.style} onChange={(_e, v: WorldStyle | null) => v !== null && setWorldPrefs({ style: v })} aria-label="Map style">
        {WORLD_STYLES.map((s) => (
          <ToggleButton key={s} value={s} data-testid={`world-style-${s}`} sx={{ py: 0.25, textTransform: 'none' }}>
            {WORLD_STYLE_LABEL[s]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Toggle label="Plan quests" on={prefs.plan} onClick={() => setWorldPrefs({ plan: !prefs.plan })} testId="world-layer-plan" title="Show your quest plan's steps by zone, and a route through them" />
        <Toggle label="Ports" on={prefs.ports} onClick={() => setWorldPrefs({ ports: !prefs.ports })} testId="world-layer-ports" title="Mark zones a druid port (D) or a wizard port (W) lands in, and what Timorous Deep's portal room reaches (TD); hover a mark for more" />
        <Toggle label="Clickables" on={prefs.clicks} onClick={() => setWorldPrefs({ clicks: !prefs.clicks })} testId="world-layer-clicks" title="Mark zones an item's click ports you to (C); hover a mark for the items, a gold ring means you have one" />
        <Toggle label="Consumables" on={prefs.consumables} onClick={() => setWorldPrefs({ consumables: !prefs.consumables })} testId="world-layer-consumables" title="Mark zones a port potion or other used-up item lands you in (P); hover a mark for the items, a gold ring means you have one" />
        <Toggle label="Wish list" on={prefs.wish} onClick={() => setWorldPrefs({ wish: !prefs.wish })} testId="world-layer-wish" title="Mark zones where items on your wish list drop" />
        <Toggle label="Voidlings" on={prefs.voidlings} onClick={() => setWorldPrefs({ voidlings: !prefs.voidlings })} testId="world-layer-voidlings" title="Mark zones where a raid voidling stands (V): seen in your log, or named on the wiki; hover a mark for when and what it opens" />
        <Toggle label="Where to level" on={prefs.level} onClick={() => setWorldPrefs({ level: !prefs.level })} testId="world-layer-level" title="Ring zones by how they suit your level" />
      </Box>
      <IconButton size="small" onClick={(e) => setAnchor(e.currentTarget)} aria-label="Map settings" title="Map settings: route and zone line colour, glow, width, type" data-testid="world-settings">
        <TuneIcon fontSize="small" />
      </IconButton>
      <WorldLineSettings anchor={anchor} onClose={() => setAnchor(null)} />
      {prefs.plan && <PlanControls {...plan} />}
    </Stack>
  )
}
