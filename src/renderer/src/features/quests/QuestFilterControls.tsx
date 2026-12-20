// quests/QuestFilterControls.tsx — the browse screen's filter row (start zone, class, faction, level)
// and its chips (Favorites only, My classes, Epic quests, Repeatable, Gives exp, Zone I'm in, Era, Has steps).
// The Era chip is the app-wide era control; the Era menu that sat in the row as well was dropped (2026-12-12).

import { EraFilterChip } from '../../components/EraFilterChip'
import { type JSX, memo } from 'react'
import { Box, Button, MenuItem, Stack, TextField } from '@mui/material'
import type { ClassAbbr } from '@shared/classCombo'
import { QUEST_CLASS_OPTIONS, type QuestFacetOption, type QuestFacets, type QuestFilters } from '@shared/quests/questBrowse'
import { CABILIS_TRIALS_LABEL } from '@shared/quests/questTrials'
import { FilterChip } from '../../components/FilterChip'
import { LevelRange } from '../../components/LevelRange'

type SetFilters = (patch: Partial<QuestFilters>) => void

function FacetSelect({ label, value, options, onChange, testId }: { label: string; value: string; options: readonly QuestFacetOption[]; onChange: (v: string) => void; testId: string }): JSX.Element {
  // A stored pick the data no longer offers still shows, so it can be cleared.
  const known = value === '' || options.some((o) => o.value === value)
  return (
    <TextField select size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} slotProps={{ htmlInput: { 'data-testid': testId } }} fullWidth>
      <MenuItem value="">Any</MenuItem>
      {!known && <MenuItem value={value}>{value}</MenuItem>}
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label} ({o.count})
        </MenuItem>
      ))}
    </TextField>
  )
}

/** The four menus (the level range one of them), in a grid that wraps to the window. */
export const QuestFilterRow = memo(function QuestFilterRow({ f, facets, set }: { f: QuestFilters; facets: QuestFacets; set: SetFilters }): JSX.Element {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 1, my: 1.25 }}>
      <FacetSelect label="Start zone" value={f.zone} options={facets.zones} onChange={(zone) => set({ zone })} testId="quests-filter-zone" />
      <TextField select size="small" label="Class" value={f.cls} onChange={(e) => set({ cls: e.target.value })} slotProps={{ htmlInput: { 'data-testid': 'quests-filter-class' } }} fullWidth>
        <MenuItem value="">Any</MenuItem>
        {QUEST_CLASS_OPTIONS.map((c) => (
          <MenuItem key={c.abbr} value={c.abbr}>
            {c.name}
          </MenuItem>
        ))}
      </TextField>
      <FacetSelect label="Faction" value={f.faction} options={facets.factions} onChange={(faction) => set({ faction })} testId="quests-filter-faction" />
      <LevelRange value={{ min: f.minLevel, max: f.maxLevel }} onChange={({ min, max }) => set({ minLevel: min, maxLevel: max })} testId="quests-level" />
    </Box>
  )
})

/** "Zone I'm in" (owner, relayed 2026-12-02: "you can add a 'zone I'm in' to the app's Quests tab"):
 *  names the zone while on; disabled, with the reason, while the app does not know the zone. */
function HereChip({ on, here, onClick }: { on: boolean; here: string | undefined; onClick: () => void }): JSX.Element {
  const known = here !== undefined
  return (
    <FilterChip
      label={on && known ? `In ${here}` : "Zone I'm in"}
      on={on && known}
      onChange={onClick}
      title={known ? `Quests with something to do in ${here}: the giver is there, or a step is` : 'The app does not know your zone yet: it reads it from your log when you zone'}
      testId="quests-chip-here"
      disabled={!known}
    />
  )
}

/** The chips, and a reset when anything narrows the list. */
export const QuestFlagChips = memo(function QuestFlagChips({ f, set, myClasses, active, onClear, notInGame = 0, here }: { f: QuestFilters; set: SetFilters; myClasses: readonly ClassAbbr[]; active: boolean; onClear: () => void; /** rows the default hides (questBrowse `notInGame`) */ notInGame?: number; /** the player's zone; undefined while unknown */ here?: string }): JSX.Element {
  const mineTitle = myClasses.length > 0 ? `Quests for ${myClasses.join(' / ')}, the classes this character runs` : 'No classes seen in your log yet: play a while and this turns on'
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
      <FilterChip label="Favorites only" on={f.favorites} onChange={() => set({ favorites: !f.favorites })} title="Only the quests you starred as favorites" testId="quests-chip-favorites" />
      <FilterChip label="My classes" on={f.mine} onChange={() => set({ mine: !f.mine })} title={mineTitle} testId="quests-chip-mine" disabled={myClasses.length === 0 && !f.mine} />
      <FilterChip label="Epic quests" on={f.epic} onChange={() => set({ epic: !f.epic })} testId="quests-chip-epic" />
      <FilterChip label={CABILIS_TRIALS_LABEL} on={f.trials === true} onChange={() => set({ trials: f.trials !== true })} title="The Iksar class trials of Cabilis, one per class" testId="quests-chip-trials" />
      <FilterChip label="Repeatable" on={f.repeatable} onChange={() => set({ repeatable: !f.repeatable })} testId="quests-chip-repeatable" />
      <FilterChip label="Gives exp" on={f.exp} onChange={() => set({ exp: !f.exp })} testId="quests-chip-exp" />
      <HereChip on={f.hereOnly} here={here} onClick={() => set({ hereOnly: !f.hereOnly })} />
      <EraFilterChip tab="quests" later={f.later === true} onLater={(later) => set({ later })} />
      <FilterChip label="Has steps" on={f.steps} onChange={() => set({ steps: !f.steps })} title="Quests whose wiki page lists its steps" testId="quests-chip-steps" />
      <FilterChip label="Show not in game" count={notInGame > 0 ? notInGame : undefined} on={f.showWikiDeleted === true} onChange={() => set({ showWikiDeleted: f.showWikiDeleted !== true })} title="Also list the pages the wiki marks for deletion with a reason (most are no longer in game); remembered" testId="quests-chip-not-in-game" />
      {active && (
        <Button size="small" onClick={onClear} data-testid="quests-clear-filters">
          Clear filters
        </Button>
      )}
    </Stack>
  )
})
