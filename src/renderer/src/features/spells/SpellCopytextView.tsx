// spells/SpellCopytextView.tsx - SPELLS TO SHARE (PR #35, alathon: "its a frequent thing in /guild for people to be like,
// 'Anyone need any of these?'"; the owner's expansion of 2026-12-16 on top). Left: the spell scrolls carried, by class and
// level, each ticked or not. Right: the message made from the ticked ones, and which of other players' offers to hear about.

import { useMemo, useState, type JSX } from 'react'
import { Alert, Box, Button, Checkbox, List, ListItem, ListItemButton, ListItemText, Paper, Stack, Typography } from '@mui/material'
import { CLASS_ABBRS, type ClassAbbr } from '@shared/classCombo'
import { classDisplayName } from '@shared/spellLevels'
import type { SpellCopytextFilters, SpellCopytextResult, SpellCopytextRow } from '@shared/spellCopytext'
import { tickedSpells } from '@shared/spellOffers'
import ChipMultiSelect from '../../components/ChipMultiSelect'
import { LevelRange, levelsReversed, type Levels } from '../../components/LevelRange'
import OutputKindLine from '../../components/OutputKindLine'
import { ClearFilters } from '../../lib/ClearFilters'
import { useFilterState } from '../../lib/useViewHistory'
import { SpellOfferMessage } from './SpellOfferMessage'
import { SpellOfferWants } from './SpellOfferWants'
import { useSpellCopytext } from './useSpellCopytext'

const NO_ROWS: readonly SpellCopytextRow[] = []
const NO_CLASSES: ClassAbbr[] = []
const NO_LEVELS: Levels = { min: null, max: null }

/** Why there is no list to show; null when there is one. */
function ListStatus({ valid, result }: { valid: boolean; result: SpellCopytextResult | null }): JSX.Element | null {
  if (!valid) return <Alert severity="warning">The minimum level is above the maximum.</Alert>
  if (result === null) return <Typography role="status">Reading inventory…</Typography>
  if (result.status === 'missing') return <Alert severity="info">No inventory export for this character. Type /outputfile inventory in game.</Alert>
  if (result.status === 'error') return <Alert severity="error">Could not read the inventory. Try Refresh.</Alert>
  return result.rows.length > 0 ? null : <Typography data-testid="spell-copytext-empty">No spell scroll you carry matches.</Typography>
}

function ScrollList({ rows, off, onToggle }: { rows: readonly SpellCopytextRow[]; off: ReadonlySet<string>; onToggle: (name: string) => void }): JSX.Element {
  return (
    <List dense disablePadding sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      {rows.map((row) => (
        <ListItem key={row.name} divider disablePadding data-testid="spell-copytext-row">
          <ListItemButton
            dense
            onClick={() => {
              onToggle(row.name)
            }}
          >
            <Checkbox size="small" edge="start" checked={!off.has(row.name)} tabIndex={-1} disableRipple slotProps={{ input: { 'aria-label': `Offer ${row.name}` } }} />
            <ListItemText primary={row.name} secondary={row.classLevels || 'Unknown classes / levels'} />
            {row.count > 1 && (
              <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                {row.count} carried
              </Typography>
            )}
          </ListItemButton>
        </ListItem>
      ))}
    </List>
  )
}

export default function SpellCopytextView(): JSX.Element {
  const [classes, setClasses] = useFilterState<ClassAbbr[]>('spellCopytext', 'classes', NO_CLASSES)
  const [levels, setLevels] = useFilterState<Levels>('spellCopytext', 'levels', NO_LEVELS)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const filters = useMemo((): SpellCopytextFilters | null => {
    if (levelsReversed(levels)) return null
    const { min, max } = levels
    return { ...(classes.length === 0 ? {} : { classes }), ...(min === null ? {} : { minLevel: min }), ...(max === null ? {} : { maxLevel: max }) }
  }, [classes, levels])
  const { result, refresh } = useSpellCopytext(filters)
  const rows = result?.rows ?? NO_ROWS
  const ticked = useMemo(() => tickedSpells(rows, off), [rows, off])
  const setAll = (on: boolean): void => {
    setOff((was) => {
      const next = new Set(was)
      for (const r of rows) if (on) next.delete(r.name)
        else next.add(r.name)
      return next
    })
  }
  const toggle = (name: string): void => {
    setOff((was) => {
      const next = new Set(was)
      if (!next.delete(name)) next.add(name)
      return next
    })
  }
  return (
    <Stack spacing={1.5} sx={{ height: '100%', minHeight: 0 }} data-testid="spell-copytext-view">
      <OutputKindLine kind="inventory" quiet loadedAt={result?.loadedAt} onRefresh={refresh} why="Type /outputfile inventory in game to update the scrolls you carry." />
      <Box sx={{ display: 'grid', gap: 2, flex: 1, minHeight: 0, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, overflowY: { xs: 'auto', md: 'hidden' } }}>
        <Paper variant="outlined" sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1, minHeight: { xs: 360, md: 0 } }}>
          <Typography variant="subtitle2">Spell scrolls you carry</Typography>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <ChipMultiSelect options={CLASS_ABBRS} value={classes} onChange={setClasses} label="Classes" placeholder="every class" optionLabel={classDisplayName} minWidth={220} testId="spell-copytext-classes" />
            <LevelRange value={levels} onChange={setLevels} testId="spell-copytext" />
            <Button size="small" variant="outlined" onClick={() => { setAll(true) }} data-testid="spell-copytext-all">Tick all</Button>
            <Button size="small" variant="outlined" onClick={() => { setAll(false) }} data-testid="spell-copytext-none">Untick all</Button>
            <ClearFilters view="spellCopytext" />
          </Stack>
          <Typography variant="caption" color="text.secondary">
            In your bags only: the bank and the depot are left out.
          </Typography>
          <ListStatus valid={filters !== null} result={result} />
          <ScrollList rows={rows} off={off} onToggle={toggle} />
        </Paper>
        <Stack spacing={2} sx={{ minHeight: 0, overflowY: { md: 'auto' } }}>
          <Paper variant="outlined" sx={{ p: 1.5 }}>
            <SpellOfferMessage spells={ticked} />
          </Paper>
          <Paper variant="outlined" sx={{ p: 1.5 }}>
            <SpellOfferWants />
          </Paper>
        </Stack>
      </Box>
    </Stack>
  )
}
