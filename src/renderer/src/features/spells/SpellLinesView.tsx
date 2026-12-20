// spells/SpellLinesView.tsx - THE SPELL SETS TAB (fork #13; view id `spellLines`, once "Lines").
//
// A player's ask (2026-11-29): after a reincarnation, finding the most recent buffs and damage
// spells takes too long; "just a reference with the spell lines showing the most recent spells you
// can memorize". Pick the classes (the picker and pin the Loadout tab had, `LoadoutClasses`, so a
// stored pin carries over) and a level (your level from the log by default).
//
// THE SUGGESTED SET COMES FIRST (owner, 2026-11-30: "sure spell sets", asked "Rename the tab 'Spell
// sets', with the suggested set on top and the newest-version list below it?"): what the player
// wants is "at level 23, what are the best buff spells I can use". So the first pane is the
// suggested set per kind (`SuggestedSpellSet.tsx`). The second pane lists the sets the game has
// saved (`SavedSpellSets.tsx`). The third, "Spell lines", is the reference the suggested set picks
// from: every line's top rung, with the rung after it and when (under the suggested set until
// 2026-12-01, when the owner found the one pane "way too much information"). The classes and level
// are drawn on the two panes that read them and are one pick for both. The view id stays
// `spellLines`: the last view is persisted by id, and the overlay and tests name it.
//
// THE LOADOUT TAB FOLDED IN (owner, 2026-11-30: "to me loadout and spell set should be combined into
// 1 no?"). Its sets are the suggested set's (Pet, the group, the totals, figures, Simulate upgrade:
// SuggestedSpellSet.tsx, SuggestedBuffSide.tsx); a stored `spellLoadout` view opens this one.
//
// NOTHING HERE FILTERS OR SORTS (ruling 4): `spellLineReference` in src/shared does all of it,
// node-tested in tests/spellLineRef.test.mts. Plan: docs/community/plans/BASICALLY_DONE/2026-11-29-spell-sets.md.

import { type JSX, useEffect, useMemo } from 'react'
import { Alert, Box, Chip, Stack, Tab, TextField, Typography } from '@mui/material'
import { FilterChip } from '../../components/FilterChip'
import { SectionTabs } from '../../components/SectionTabs'
import type { ClassAbbr } from '@shared/classCombo'
import { spellLineReference, type LineRefPick } from '@shared/spellLineRef'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
import { SpellTooltip } from '../../lib/SpellCard'
import { ClassLevelText, GainLevelText } from '../../lib/SpellLevelText'
import LoadoutClasses, { useLoadoutClasses } from './LoadoutClasses'
import { TINY_CHIP } from './LoadoutRows'
import SpellIcon from './SpellIcon'
import SavedSpellSets from './SavedSpellSets'
import SuggestedSpellSet from './SuggestedSpellSet'
import { bumpLinesClasses, setLinesTypedLevel } from './spellLinesPicks'
import { setSpellSetsView, useSpellSetsView, type SpellSetsPane } from './spellSetsViewPicks'
import { useSpellSetLevel } from './useSpellSetSuggestInputs'

/** One line's top rung: icon, name, level, who casts it, the line, and the next stop. */
function LineRow({ p, casters }: { p: LineRefPick; casters: number }): JSX.Element {
  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      data-testid="spell-lines-pick"
      data-spell={p.name}
      data-category={p.category}
      sx={{ alignItems: 'center', flexWrap: 'wrap', py: 0.35 }}
    >
      <SpellIcon iconId={p.iconId} />
      <SpellTooltip name={p.name} placement="right">
        <Typography variant="body1" sx={{ fontWeight: 600, minWidth: 190 }}>
          {p.name}
        </Typography>
      </SpellTooltip>
      <Chip size="small" variant="outlined" label={<>L<GainLevelText gain={p} /></>} sx={TINY_CHIP} />
      {casters > 1 && <Chip size="small" variant="outlined" label={p.classes.join(' / ')} sx={TINY_CHIP} />}
      <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="spell-lines-line">
        {p.line ?? 'not part of a line'}
      </Typography>
      {p.next !== undefined && (
        <Typography variant="caption" sx={{ color: 'info.main' }} data-testid="spell-lines-next">
          next: {p.next.name} at <ClassLevelText pair={p.next} />
        </Typography>
      )}
    </Stack>
  )
}

/** The level box: the log's level until the player types another, and a chip to go back. */
function LevelPicker({
  level,
  mine,
  cap,
  onLevel
}: {
  level: number
  mine: number
  cap: number
  onLevel: (next: number | null) => void
}): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
      <TextField
        size="small"
        type="number"
        label="Level"
        value={level}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10)
          if (Number.isFinite(n)) onLevel(Math.min(Math.max(n, 1), cap))
        }}
        slotProps={{ htmlInput: { min: 1, max: cap, 'data-testid': 'spell-lines-level' } }}
        sx={{ width: 110 }}
      />
      {level !== mine && (
        <Chip
          size="small"
          variant="outlined"
          color="warning"
          label={`use my level (${String(mine)})`}
          data-testid="spell-lines-my-level"
          onClick={() => onLevel(null)}
        />
      )}
    </Stack>
  )
}

/**
 * The classes and level, on both panes that read them (Suggested set, Spell lines). Saved spell sets
 * reads no level, so they are not drawn above the pane tabs. One value each for the window: the
 * classes are the stored pin, the level is spellLinesPicks.ts, so both panes follow one pick.
 */
function usePanePicks(): { classes: readonly ClassAbbr[]; level: number; cap: number; header: JSX.Element } {
  const picked = useLoadoutClasses()
  const classes = picked.combo.resolved
  // The typed level, else the log's, else the cap, never above the cap: the rule Fill and the
  // Spell set overlay's feed read too (spellSetLevel.ts). The typed level and a class change are
  // shared with them (spellLinesPicks.ts).
  const { level, mine, cap } = useSpellSetLevel()
  const classesKey = classes.join('/')
  useEffect(() => {
    bumpLinesClasses()
  }, [classesKey])
  const header = (
    <>
      <LoadoutClasses state={picked} />
      <LevelPicker level={level} mine={mine} cap={cap} onLevel={setLinesTypedLevel} />
    </>
  )
  return { classes, level, cap, header }
}

function NoClasses(): JSX.Element {
  return (
    <Alert severity="info" data-testid="spell-lines-no-classes">
      Pick your classes above, or this fills in once the log has named your loadout.
    </Alert>
  )
}

/** The first pane: the classes and level, then the suggested set. */
function LinesPane(): JSX.Element {
  const { classes, header } = usePanePicks()
  return (
    <Stack data-testid="spell-lines-pane">
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
        The best spells to memorize for these classes at this level.
      </Typography>
      {header}
      {classes.length === 0 ? <NoClasses /> : <SuggestedSpellSet classes={classes} />}
    </Stack>
  )
}

/**
 * The third pane (owner, 2026-12-01: "this feels like way too much information on 1 tab ... should
 * that be side/by/side or a different tab?"; a pane of its own, since 70-odd rows beside the
 * suggested set would crush both): the newest rung of each line, the list the suggested set picks
 * from, with the rung after it and when.
 */
function LineListPane(): JSX.Element {
  const data = useLevelUnlocks()
  const { classes, level, cap, header } = usePanePicks()
  const { linesOnly } = useSpellSetsView()
  const setLinesOnly = (next: boolean): void => setSpellSetsView({ linesOnly: next })
  const ref = useMemo(
    () => spellLineReference(data.spells, classes, level, { cap, linesOnly }),
    [data.spells, classes, level, cap, linesOnly]
  )
  return (
    <Stack data-testid="spell-lines-ref-pane">
      {header}
      {classes.length === 0 ? (
        <NoClasses />
      ) : (
        <>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
            <Typography variant="h6" data-testid="spell-lines-heading">
              Newest version of each spell line
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {String(ref.count)} spells at level {String(level)}
            </Typography>
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
            What the suggested set picks from: the newest spell of each line at this level, by job,
            and the next one in its line.
          </Typography>
          <Box sx={{ mb: 1 }}>
            <FilterChip
              label="Only spells in a line"
              on={linesOnly}
              onChange={setLinesOnly}
              title="Hide spells that are not part of any spell line the app knows (one-off spells)."
              testId="spell-lines-only-lines"
            />
          </Box>
          {ref.count === 0 ? (
            <Alert severity="info" data-testid="spell-lines-empty">
              No spell for these classes at this level yet.
            </Alert>
          ) : (
            ref.groups.map((g) => (
              <Box key={g.role} sx={{ mb: 1 }}>
                <Typography variant="overline" sx={{ color: 'text.secondary' }} data-testid="spell-lines-group">
                  {g.label} ({String(g.picks.length)})
                </Typography>
                <Stack>
                  {g.picks.map((p) => (
                    <LineRow key={p.name} p={p} casters={ref.casters} />
                  ))}
                </Stack>
              </Box>
            ))
          )}
        </>
      )}
    </Stack>
  )
}

/**
 * Three panes: the suggested set, the sets the game has saved, and the newest rung of each line.
 * MUI `Tabs` directly, as the Loadout tab did: these are one view's own state, not app views. The
 * pane ids and test ids keep their first names (`lines`, `sets`, `ref`) so a stored pane and the
 * tests still work; the open one is remembered (spellSetsViewPicks.ts). The words are the owner's
 * (2026-12-01): "name the tabs Suggested | Saved Set Workbench | Spell Lines".
 */
export default function SpellLinesView(): JSX.Element {
  // The open pane outlives the tab (owner, 2026-12-01; spellSetsViewPicks.ts).
  const { pane } = useSpellSetsView()
  return (
    <Stack sx={{ maxWidth: pane === 'sets' ? 1500 : 900, pb: 4 }} data-testid="spell-lines-view">
      <SectionTabs value={pane} onChange={(_e, v: SpellSetsPane) => setSpellSetsView({ pane: v })} data-testid="spell-lines-panes" sx={{ mb: 1.5 }}>
        <Tab value="lines" label="Suggested" data-testid="spell-lines-pane-lines" />
        <Tab value="sets" label="Saved Set Workbench" data-testid="spell-lines-pane-sets" />
        <Tab value="ref" label="Spell Lines" data-testid="spell-lines-pane-ref" />
      </SectionTabs>
      {pane === 'lines' ? <LinesPane /> : pane === 'sets' ? <SavedSpellSets /> : <LineListPane />}
    </Stack>
  )
}
