// spells/SpellSetPalette.tsx - THE WORKBENCH'S RIGHT PANEL: THE SPELL PALETTE (fork #13, design B).
//
// Where the spells come from: a suggested kind (Buffs, Heals, Combat, Pet: the same `suggestSpellSet`
// call and inputs as the Suggested pane, useSpellSetSuggestInputs.ts) or All spells (the Spell Lines
// pane's newest spell of each line for the tab's classes and level, and with a search, any spell of
// those classes in the player's spell file). Click a spell to put it in the picked gem (the pick then
// moves to the next empty gem), or drag it onto a gem. Spells the set already holds are faded. Hover a
// spell for the app's spell card (lib/SpellCard.tsx, as on the gems). A suggested kind can become a
// new set at once, or fill the picked set (the old Fill from Suggested set, SpellSetFill.tsx until
// 2026-12-01). Staged until Send.

import { type JSX, useEffect, useMemo, useState } from 'react'
import { Box, Button, Stack, Typography } from '@mui/material'
import type { ClassAbbr } from '@shared/classCombo'
import type { SpellIdRow } from '@shared/macros/spellIds'
import { spellCanonKey } from '@shared/spellKey'
import { spellLineReference } from '@shared/spellLineRef'
import { hasPermanentBuffs, hasPetBuffs } from '@shared/spellSetBuffSide'
import { addSet, fillSet, suggestedIds, suggestedSetName, type SpellSetDraft } from '@shared/spellSetsEdit'
import { paletteFromReference, paletteWithMore, type PaletteSpell } from '@shared/spellSetStage'
import { isBuffKind, suggestPaneKinds, suggestSpellSet, type SuggestPaneKind } from '@shared/spellSetSuggest'
import { ViewToggle, type ViewChoiceOption } from '../../components/ViewToggle'
import { SearchField } from '../../lib/SearchField'
import { SpellTooltip } from '../../lib/SpellCard'
import SpellIcon from './SpellIcon'
import { DRAG_TYPE } from './SpellSetSlots'
import { setSpellSetsView, useSpellSetsView, type PaletteSource } from './spellSetsViewPicks'
import { seedSpellIds, useSpellIdsFor } from './useSpellIdsFor'
import type { SpellSetEditor } from './useSpellSetEditor'
import { useSpellSetSuggestInputs } from './useSpellSetSuggestInputs'

const SEARCH_DELAY_MS = 150

/** Spells of the classes in the player's spell file whose name holds the words (the old gem finder's search). */
function useFileSearch(text: string, classes: readonly string[], iconOf: (name: string) => number | undefined): PaletteSpell[] {
  const [rows, setRows] = useState<SpellIdRow[]>([])
  const asked = text.trim()
  const ck = classes.join(',')
  useEffect(() => {
    if (asked.length < 2) {
      setRows([])
      return undefined
    }
    let live = true
    const timer = setTimeout(() => {
      const list = ck === '' ? [] : ck.split(',')
      void window.eq.spellIdLookup({ text: asked, ids: [], classes: list }).then((reply) => {
        seedSpellIds(list, reply.rows)
        if (live) setRows(reply.rows)
      })
    }, SEARCH_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [asked, ck])
  return useMemo(() => rows.map((r) => ({ name: r.name, iconId: iconOf(r.name) })), [rows, iconOf])
}

interface PaletteProps {
  editor: SpellSetEditor
  set: SpellSetDraft | undefined
  classes: readonly ClassAbbr[]
  onPlace: (id: number, name: string) => void
  onNewSet: (key: string) => void
  iconOf: (name: string) => number | undefined
}

/**
 * One spell in the palette, wearing the app's spell card on hover (fork #13, 2026-12-05: "it shows
 * what the spell does", as the gems do). The card hangs on a wrapper because a disabled button fires
 * no pointer events (it gets `pointer-events: none`, so the wrapper takes the hover); `link={false}`
 * because a click here places the spell, never opens its page. The old native `title` is the card's note.
 */
function PaletteChip({ p, id, has, onPick }: { p: PaletteSpell; id: number | null | undefined; has: boolean; onPick: () => void }): JSX.Element {
  const usable = typeof id === 'number'
  const note = id === null ? 'Not in your EverQuest spell file' : has ? 'Already in this set' : undefined
  return (
    <SpellTooltip name={p.name} placement="left" link={false} note={note}>
      <Box data-testid="spell-sets-palette-cell" data-spell={p.name} sx={{ display: 'flex', minWidth: 0 }}>
        <Box
          component="button"
          type="button"
          disabled={!usable}
          draggable={usable}
          onDragStart={(e) => {
            if (usable) e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ id, name: p.name }))
          }}
          onClick={onPick}
          data-testid="spell-sets-palette-spell"
          data-spell={p.name}
          data-has={has ? '1' : '0'}
          sx={{
            display: 'flex',
            flex: '1 1 auto',
            gap: 0.75,
            alignItems: 'center',
            textAlign: 'left',
            font: 'inherit',
            fontSize: 13,
            color: 'text.primary',
            bgcolor: 'action.hover',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            px: 0.75,
            py: 0.4,
            cursor: usable ? 'grab' : 'default',
            pointerEvents: usable ? 'auto' : 'none',
            opacity: !usable ? 0.35 : has ? 0.45 : 1,
            minWidth: 0,
            '&:hover': usable ? { borderColor: 'primary.main' } : {}
          }}
        >
          <SpellIcon iconId={p.iconId} />
          <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {p.name}
          </Box>
        </Box>
      </Box>
    </SpellTooltip>
  )
}

/** The suggested set of one kind, or every spell of the classes, as palette spells. */
function usePaletteSpells(source: PaletteSource, classes: readonly ClassAbbr[], search: string, iconOf: (name: string) => number | undefined) {
  const kind: SuggestPaneKind | null = source === 'all' ? null : source
  const { data, level, cap, query } = useSpellSetSuggestInputs(classes, isBuffKind(kind))
  const hasPet = useMemo(() => hasPetBuffs(data.spells, classes, level), [data.spells, classes, level])
  const hasPermanent = useMemo(() => hasPermanentBuffs(data.spells, classes, level, query.views), [data.spells, classes, level, query.views])
  const usable = (kind === 'pet' && !hasPet) || (kind === 'permanent' && !hasPermanent) ? 'buff' : kind
  const suggested = useMemo(
    () => (usable === null || classes.length === 0 ? null : suggestSpellSet(data, classes, level, { ...query, kind: usable })),
    [data, classes, level, query, usable]
  )
  const ref = useMemo(
    () => (usable !== null || classes.length === 0 ? null : spellLineReference(data.spells, classes, level, { cap })),
    [data.spells, classes, level, cap, usable]
  )
  const more = useFileSearch(usable === null ? search : '', classes, iconOf)
  const spells = useMemo((): PaletteSpell[] => {
    if (suggested !== null) return suggested.gems.map((g) => ({ name: g.name, iconId: g.iconId }))
    return ref === null ? [] : paletteWithMore(paletteFromReference(ref, search), more)
  }, [suggested, ref, search, more])
  return { kind: usable, hasPet, hasPermanent, level, spells }
}

/** "New set from it" and "Fill <set> with it", for a suggested kind. */
function SuggestedActions(p: PaletteProps & { kind: SuggestPaneKind; names: readonly string[]; idOf: (n: string) => number | null | undefined }): JSX.Element {
  const [said, setSaid] = useState<string | null>(null)
  const take = (): number[] | null => {
    const known: Record<string, number> = {}
    for (const n of p.names) {
      const id = p.idOf(n)
      if (typeof id === 'number') known[n] = id
    }
    const { ids, missing } = suggestedIds(p.names, known)
    p.editor.learn(Object.fromEntries(Object.entries(known).map(([n, id]) => [String(id), n])))
    setSaid(missing.length === 0 ? null : `Not in your spell file: ${missing.join(', ')}.`)
    return ids
  }
  const ready = p.names.every((n) => p.idOf(n) !== undefined) && p.names.some((n) => typeof p.idOf(n) === 'number')
  return (
    <Box sx={{ mt: 0.75 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <Button
          size="small"
          variant="contained"
          disabled={!ready}
          data-testid="spell-sets-palette-new"
          onClick={() => {
            const ids = take()
            if (ids === null) return
            const next = addSet(p.editor.sets, suggestedSetName(p.editor.sets, p.classes, p.kind), ids)
            p.editor.edit(() => next)
            const made = next.at(-1)
            if (made !== undefined) p.onNewSet(made.key)
          }}
        >
          New set from it
        </Button>
        <Button
          size="small"
          variant="outlined"
          disabled={!ready || p.set === undefined}
          data-testid="spell-sets-palette-fill"
          onClick={() => {
            const ids = take()
            const key = p.set?.key
            if (ids !== null && key !== undefined) p.editor.edit((s) => fillSet(s, key, ids))
          }}
        >
          {p.set === undefined ? 'Fill a set with it' : `Fill "${p.set.name}" with it`}
        </Button>
      </Stack>
      {said !== null && (
        <Typography variant="caption" component="p" sx={{ color: 'warning.main' }}>
          {said}
        </Typography>
      )}
    </Box>
  )
}

export default function SpellSetPalette(p: PaletteProps): JSX.Element {
  const source = useSpellSetsView().palette
  const [search, setSearch] = useState('')
  const { kind, hasPet, hasPermanent, level, spells } = usePaletteSpells(source, p.classes, search, p.iconOf)
  const names = useMemo(() => spells.map((s) => s.name), [spells])
  const idOf = useSpellIdsFor(names, p.classes)
  const inSet = new Set((p.set?.gems ?? []).map((g) => (g === null ? '' : spellCanonKey(p.editor.nameOf(g)))))
  // Short words, the whole ones on the hover: six of them share a narrow column.
  const view = (value: PaletteSource, label: string, title: string): ViewChoiceOption<PaletteSource> => ({ value, label, title, testId: `spell-sets-palette-${value}` })
  const views = [...suggestPaneKinds(hasPet, hasPermanent).map((k) => view(k.kind, k.label, `Suggested ${k.label}`)), view('all', 'All', 'All spells')]
  const shown = kind ?? 'all'
  return (
    <Box data-testid="spell-sets-palette" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography variant="subtitle2">Palette</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="spell-sets-palette-for">
          {p.classes.length === 0 ? 'no classes picked' : `${p.classes.join('/')}, level ${String(level)}`}
        </Typography>
        <Button size="small" sx={{ minWidth: 0, p: 0 }} onClick={() => setSpellSetsView({ pane: 'lines' })} data-testid="spell-sets-palette-change">
          change
        </Button>
      </Stack>
      <Box sx={{ mt: 0.5 }}>
        <ViewToggle label="Spells to pick from" value={shown} options={views} onChange={(palette) => setSpellSetsView({ palette })} />
      </Box>
      {kind === null ? (
        <SearchField
          query={search}
          onChange={setSearch}
          placeholder="Find a spell"
          testid="spell-sets-palette-search"
          clearTestid="spell-sets-palette-search-clear"
          ariaLabel="Find a spell by name"
          clearLabel="Clear the spell search"
          sx={{ mt: 0.75, width: '100%' }}
        />
      ) : (
        <SuggestedActions {...p} kind={kind} names={names} idOf={idOf} />
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 0.5, mt: 0.75, maxHeight: 470, overflow: 'auto' }}>
        {spells.map((s) => (
          <PaletteChip
            key={s.name}
            p={s}
            id={idOf(s.name)}
            has={inSet.has(spellCanonKey(s.name))}
            onPick={() => {
              const id = idOf(s.name)
              if (typeof id === 'number') p.onPlace(id, s.name)
            }}
          />
        ))}
      </Box>
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 0.5 }}>
        {spells.length === 0 ? (p.classes.length === 0 ? 'Pick your classes on the Suggested pane.' : 'No spell to show.') : 'Faded: already in this set.'}
      </Typography>
    </Box>
  )
}
