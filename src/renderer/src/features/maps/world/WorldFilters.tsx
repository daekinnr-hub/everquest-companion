// maps/world/WorldFilters.tsx — the World map's search box and Filters popover (owner, 2026-12-04: "we need
// more filter options to display stuff on the overlay map"; then "the world map filters appear to relate
// mainly to plan/quests, which are useless if they are not planning a quest"). Two groups: Zones (level
// range, type, expansion, on my wish list, good to level now, druid or wizard port) always; Plan quests (ready now, step kind,
// plan quests) only while that layer is on. Remembered with the map's other choices; the rules are
// shared/worldMap/filters.ts.

import { useState, type JSX } from 'react'
import { Badge, Box, Button, IconButton, InputAdornment, Popover, Stack, TextField, Typography } from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import ClearIcon from '@mui/icons-material/Clear'
import FilterListIcon from '@mui/icons-material/FilterList'
import { NO_WORLD_FILTER, STEP_KIND_LABEL, ZONE_TYPE_LABEL, aroundLevel, levelEnd, worldFilterCount, type WorldFilter, type ZoneType } from '@shared/worldMap/filters'
import { PORT_CLASSES, PORT_CLASS_LABEL } from '@shared/worldMap/ports'
import type { WorldStepKind } from '@shared/worldMap/steps'
import { setWorldPrefs, useWorldPrefs } from './worldPrefs'
import { PLAN_COLORS } from './WorldPanel'
import { FilterChip } from '../../../components/FilterChip'

export interface FiltersProps {
  plan: readonly string[]
  questName: (page: string) => string
  /** the step kinds the plan has (only those get a chip) */
  kinds: readonly WorldStepKind[]
  /** the zone types the drawn zones have (only those get a chip) */
  zoneTypes: readonly ZoneType[]
  /** the character's level, null when the log has not said */
  levelOf: number | null
}

const setFilter = (f: WorldFilter, patch: Partial<WorldFilter>): void => setWorldPrefs({ filter: { ...f, ...patch } })

const flip = <T,>(list: readonly T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

const caption = { display: 'block', color: 'text.secondary', mt: 1.5, mb: 0.5 } as const
const chips = { display: 'flex', flexWrap: 'wrap', gap: 0.75 } as const

function Pick({ label, on, onClick, testId, icon, title }: { label: string; on: boolean; onClick: () => void; testId: string; icon?: JSX.Element; title?: string }): JSX.Element {
  return <FilterChip label={label} on={on} onChange={onClick} testId={testId} title={title} icon={icon} />
}

function GroupHead({ children, testId }: { children: string; testId: string }): JSX.Element {
  return (
    <Typography variant="overline" data-testid={testId} sx={{ display: 'block', color: 'text.secondary', mt: 1.5, lineHeight: 1.6, borderTop: 1, borderColor: 'divider', pt: 1 }}>
      {children}
    </Typography>
  )
}

function LevelFields({ f, levelOf }: { f: WorldFilter; levelOf: number | null }): JSX.Element {
  const field = (end: 'lo' | 'hi', label: string): JSX.Element => (
    <TextField
      size="small"
      type="number"
      label={label}
      value={f[end] ?? ''}
      onChange={(e) => setFilter(f, { [end]: levelEnd(e.target.value) })}
      sx={{ width: 84 }}
      slotProps={{ htmlInput: { min: 1, max: 70, 'data-testid': `world-filter-${end}` } }}
    />
  )
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {field('lo', 'From')}
        {field('hi', 'To')}
        {levelOf !== null && (
          <Button size="small" onClick={() => setFilter(f, aroundLevel(levelOf))} data-testid="world-filter-mylevel" sx={{ textTransform: 'none' }}>
            Around my level ({levelOf})
          </Button>
        )}
      </Stack>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Zones with little level data, like most cities, always stay.
      </Typography>
    </>
  )
}

/** The zone filters: they work with no plan at all. */
function ZoneGroup({ f, p }: { f: WorldFilter; p: FiltersProps }): JSX.Element {
  const types = p.zoneTypes
  return (
    <Box data-testid="world-filter-zones">
      <GroupHead testId="world-filter-zones-head">Zones</GroupHead>
      <Box sx={chips}>
        <Pick label="On my wish list" on={f.wish} onClick={() => setFilter(f, { wish: !f.wish })} testId="world-filter-wish" title="Only zones where an item on your wish list drops" />
        {p.levelOf !== null && <Pick label="Good to level now" on={f.good} onClick={() => setFilter(f, { good: !f.good })} testId="world-filter-good" title={`Zones on your level (${String(p.levelOf)}), and the Where to level tab's top picks`} />}
        {PORT_CLASSES.map((c) => (
          <Pick key={c} label={`${PORT_CLASS_LABEL[c]} port`} on={f.ports.includes(c)} onClick={() => setFilter(f, { ports: flip(f.ports, c) })} testId={`world-filter-port-${c}`} title={`Only zones a ${PORT_CLASS_LABEL[c].toLowerCase()} port lands in`} />
        ))}
      </Box>
      <Typography variant="caption" sx={caption}>
        Zone level
      </Typography>
      <LevelFields f={f} levelOf={p.levelOf} />
      {types.length > 1 && (
        <>
          <Typography variant="caption" sx={caption}>
            Zone type
          </Typography>
          <Box sx={chips}>
            {types.map((t) => (
              <Pick key={t} label={ZONE_TYPE_LABEL[t]} on={f.types.includes(t)} onClick={() => setFilter(f, { types: flip(f.types, t) })} testId={`world-filter-type-${t}`} />
            ))}
          </Box>
        </>
      )}
    </Box>
  )
}

/** The quest filters: only while Plan quests is on. */
function QuestGroup({ f, p }: { f: WorldFilter; p: FiltersProps }): JSX.Element {
  return (
    <Box data-testid="world-filter-quests">
      <GroupHead testId="world-filter-quests-head">Plan quests</GroupHead>
      <Pick label="Ready now only" on={f.ready} onClick={() => setFilter(f, { ready: !f.ready })} testId="world-filter-ready" />
      {p.kinds.length > 1 && (
        <>
          <Typography variant="caption" sx={caption}>
            Step kind
          </Typography>
          <Box sx={chips}>
            {p.kinds.map((k) => (
              <Pick key={k} label={STEP_KIND_LABEL[k]} on={f.kinds.includes(k)} onClick={() => setFilter(f, { kinds: flip(f.kinds, k) })} testId={`world-filter-kind-${k}`} />
            ))}
          </Box>
        </>
      )}
      {p.plan.length > 1 && (
        <>
          <Typography variant="caption" sx={caption}>
            Quests in your plan
          </Typography>
          <Box sx={chips}>
            {p.plan.map((q, i) => (
              <Pick
                key={q}
                label={p.questName(q)}
                on={f.quests.includes(q)}
                onClick={() => setFilter(f, { quests: flip(f.quests, q) })}
                testId="world-filter-quest"
                icon={<Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: PLAN_COLORS[i % PLAN_COLORS.length], ml: '8px !important' }} />}
              />
            ))}
          </Box>
        </>
      )}
    </Box>
  )
}

function FilterPanel({ f, p, planOn }: { f: WorldFilter; p: FiltersProps; planOn: boolean }): JSX.Element {
  return (
    <Box sx={{ p: 2, width: 340, maxWidth: 'calc(100vw - 32px)' }} data-testid="world-filter-panel">
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="subtitle2">Show on the map</Typography>
        <Button size="small" onClick={() => setWorldPrefs({ filter: NO_WORLD_FILTER })} data-testid="world-filter-clear" sx={{ textTransform: 'none' }}>
          Clear all
        </Button>
      </Stack>
      <ZoneGroup f={f} p={p} />
      {planOn && <QuestGroup f={f} p={p} />}
    </Box>
  )
}

export function WorldFilters(p: FiltersProps): JSX.Element {
  const prefs = useWorldPrefs()
  const f = prefs.filter
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const n = worldFilterCount(f, p.plan, prefs.plan)
  const placeholder = prefs.plan ? 'Find a zone, quest, NPC or item' : prefs.wish ? 'Find a zone or wished item' : 'Find a zone'
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
      <TextField
        size="small"
        placeholder={placeholder}
        value={f.q}
        onChange={(e) => setFilter(f, { q: e.target.value.slice(0, 80) })}
        sx={{ width: 250 }}
        slotProps={{
          htmlInput: { 'data-testid': 'world-search', 'aria-label': 'Find on the map' },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment:
              f.q === '' ? undefined : (
                <InputAdornment position="end">
                  <IconButton size="small" edge="end" onClick={() => setFilter(f, { q: '' })} aria-label="Clear the search" data-testid="world-search-clear">
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              )
          }
        }}
      />
      <Button
        size="small"
        variant={n > 0 ? 'contained' : 'outlined'}
        color="secondary"
        onClick={(e) => setAnchor(e.currentTarget)}
        startIcon={<FilterListIcon fontSize="small" />}
        data-testid="world-filters"
        title={prefs.plan ? 'Zones by level, type, wish list, leveling and ports; plan steps by kind, quest and ready now' : 'Zones by level, type, wish list, leveling and ports'}
        sx={{ textTransform: 'none' }}
      >
        <Badge badgeContent={n} color="primary" invisible={n === 0} sx={{ '& .MuiBadge-badge': { right: -10 } }}>
          Filters
        </Badge>
      </Button>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' } } }}
      >
        <FilterPanel f={f} p={p} planOn={prefs.plan} />
      </Popover>
    </Stack>
  )
}
