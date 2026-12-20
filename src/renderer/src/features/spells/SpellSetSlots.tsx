// spells/SpellSetSlots.tsx - THE WORKBENCH'S MIDDLE: THE PICKED SET (fork #13, design B).
//
// Its name (15 characters, the editor's name rules: spellSetsEdit.ts), Duplicate, Delete, and its 14
// gems in order with icon and name. Click a gem to pick it (a spell clicked in the palette then lands
// there), × to empty it, drag a gem onto another to swap the two, or drop a palette spell on a gem.
// Owner, 2026-12-01: the old "Edit sets, then Gems, then Change" was "combersome". Staged until Send.

import { type DragEvent, type JSX, useState } from 'react'
import { Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { deleteSets, renameSet, setGem, SPELL_SET_NAME_MAX, type SpellSetDraft } from '@shared/spellSetsEdit'
import { duplicateSet, swapGems, type LikenessTag } from '@shared/spellSetStage'
import { SpellTooltip } from '../../lib/SpellCard'
import SpellIcon from './SpellIcon'
import type { SpellSetEditor } from './useSpellSetEditor'

/** What a drag carries: a gem of this set, or a palette spell (id and name). */
export const DRAG_TYPE = 'application/x-eq-spell-set'

export type SpellDrop = { gem: number } | { id: number; name: string }

export function readDrop(e: DragEvent): SpellDrop | null {
  try {
    const v: unknown = JSON.parse(e.dataTransfer.getData(DRAG_TYPE))
    if (typeof v !== 'object' || v === null) return null
    const o = v as { gem?: unknown; id?: unknown; name?: unknown }
    if (typeof o.gem === 'number') return { gem: o.gem }
    if (typeof o.id === 'number' && typeof o.name === 'string') return { id: o.id, name: o.name }
    return null
  } catch {
    return null
  }
}

interface SlotsProps {
  editor: SpellSetEditor
  set: SpellSetDraft
  gem: number
  onGem: (gem: number) => void
  /** A spell put in a gem (the pick moves on); the palette's own click goes through the same. */
  onPlace: (gem: number, id: number, name: string) => void
  onDeleted: () => void
  onDuplicated: (key: string) => void
  iconOf: (name: string) => number | undefined
  like?: LikenessTag
}

/** The name, then its counter, Duplicate and Delete, which go under it where a narrow window leaves the name no room. */
function NameRow({ editor, set, onDeleted, onDuplicated }: Pick<SlotsProps, 'editor' | 'set' | 'onDeleted' | 'onDuplicated'>): JSX.Element {
  const len = set.name.trim().length
  const long = len > SPELL_SET_NAME_MAX && !editor.file.sets.some((s) => s.name === set.name.trim())
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <TextField
        size="small"
        value={set.name}
        onChange={(e) => editor.edit((s) => renameSet(s, set.key, e.target.value), `rename:${set.key}`)}
        slotProps={{ htmlInput: { 'aria-label': 'Set name', 'data-testid': 'spell-sets-name' } }}
        sx={{ flex: '1 1 150px' }}
      />
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0, '& .MuiButton-root': { minWidth: 0 } }}>
        <Typography variant="caption" sx={{ color: long ? 'error.main' : 'text.secondary', minWidth: 34 }} data-testid="spell-sets-name-count">
          {`${String(len)}/${String(SPELL_SET_NAME_MAX)}`}
        </Typography>
        <Button
          size="small"
          onClick={() => {
            const next = duplicateSet(editor.sets, set.key)
            editor.edit(() => next)
            const made = next.at(-1)
            if (made !== undefined && made.key !== set.key) onDuplicated(made.key)
          }}
          data-testid="spell-sets-duplicate"
        >
          Duplicate
        </Button>
        <Button
          size="small"
          color="error"
          onClick={() => {
            editor.edit((s) => deleteSets(s, [set.key]))
            onDeleted()
          }}
          data-testid="spell-sets-delete"
        >
          Delete
        </Button>
      </Stack>
    </Stack>
  )
}

export default function SpellSetSlots(p: SlotsProps): JSX.Element {
  const { editor, set, gem } = p
  const [over, setOver] = useState<number | null>(null)
  const drop = (e: DragEvent, to: number): void => {
    e.preventDefault()
    setOver(null)
    const d = readDrop(e)
    if (d === null) return
    if ('gem' in d) {
      editor.edit((s) => swapGems(s, set.key, d.gem, to))
      p.onGem(to)
    } else p.onPlace(to, d.id, d.name)
  }
  return (
    <Box data-testid="spell-sets-slots-panel" sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1, minWidth: 0 }}>
      <NameRow editor={editor} set={set} onDeleted={p.onDeleted} onDuplicated={p.onDuplicated} />
      {p.like !== undefined && (
        <Typography variant="caption" sx={{ color: 'info.main' }} data-testid="spell-sets-like">
          {p.like.apart === 0 ? `Same spells as ${p.like.other}` : `${String(p.like.apart)} apart from ${p.like.other}`}
        </Typography>
      )}
      <Stack spacing={0.4} sx={{ mt: 0.75 }}>
        {set.gems.map((g, i) => {
          const name = g === null ? null : editor.nameOf(g)
          const on = i === gem
          return (
            <Stack
              key={i}
              direction="row"
              spacing={1}
              draggable={g !== null}
              data-testid="spell-sets-slot"
              data-gem={i}
              data-spell={name ?? ''}
              data-selected={on ? '1' : '0'}
              onClick={() => p.onGem(i)}
              onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ gem: i }))}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(i)
              }}
              onDragLeave={() => setOver((o) => (o === i ? null : o))}
              onDrop={(e) => drop(e, i)}
              sx={{
                alignItems: 'center',
                px: 1,
                py: 0.4,
                borderRadius: 1,
                cursor: 'pointer',
                border: 1,
                borderColor: on ? 'primary.main' : 'transparent',
                bgcolor: on ? 'action.selected' : 'action.hover',
                outline: over === i ? '2px dashed' : 'none',
                outlineColor: 'primary.main'
              }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary', width: 18, textAlign: 'right' }}>
                {i + 1}
              </Typography>
              <SpellIcon iconId={name === null ? undefined : p.iconOf(name)} />
              {name === null ? (
                <Typography variant="body2" sx={{ color: 'text.disabled', flexGrow: 1 }}>
                  empty
                </Typography>
              ) : (
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  {/* link={false}: a click on the gem picks it (owner 2026-12-01), never opens the spell page. */}
                  <SpellTooltip name={name} placement="right" link={false}>
                    <Typography variant="body2" noWrap>
                      {name}
                    </Typography>
                  </SpellTooltip>
                </Box>
              )}
              {g !== null && (
                <IconButton
                  size="small"
                  aria-label={`Empty gem ${String(i + 1)}`}
                  data-testid="spell-sets-slot-clear"
                  onClick={(e) => {
                    e.stopPropagation()
                    editor.edit((s) => setGem(s, set.key, i, null))
                  }}
                  sx={{ p: 0.25 }}
                >
                  <CloseIcon sx={{ fontSize: 14 }} />
                </IconButton>
              )}
            </Stack>
          )
        })}
      </Stack>
      <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 0.75 }}>
        Click a gem, then a spell on the right. Drag gems to swap them.
      </Typography>
    </Box>
  )
}
