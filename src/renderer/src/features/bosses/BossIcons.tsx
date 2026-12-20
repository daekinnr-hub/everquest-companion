// BossIcons — the small icons row on every boss, in both views and densities (owner-approved mockup,
// 2026-12-11; the circle-i left it 2026-12-12): the voidling (a red portal, as voidlings are red in game;
// hover = its zone and /loc), the gold star when a drop is on your wish list, the gold quest scroll when a
// quest offered to one of your classes needs the boss (drawn only then; hover = those quests), and your
// note (hover = its first line). A cell with nothing to say stays a blank of the same width, so a List
// column's icons line up.
//
// THE NOTE IS A PENCIL, THE QUEST A CLIPBOARD (owner, 2026-12-15, on the clipboard beside the sticky note:
// "these icons are too similar"). The clipboard stays the quest mark (the app's quest symbol: Gaps' "Open in
// Quests"), in the primary gold; the note is a pencil, written lines and a pencil once there is a note
// (parchment, bright) and a bare pencil to add one (grey), so no two marks share a shape or a colour.
//
// Also the notepad's editor (one block: the List's popover and the detail panel).

import { type JSX, useState } from 'react'
import { Box, Button, Popover, TextField, Typography } from '@mui/material'
import AssignmentIcon from '@mui/icons-material/Assignment'
import StarIcon from '@mui/icons-material/Star'
import EditNoteIcon from '@mui/icons-material/EditNote'
import EditOutlinedIcon from '@mui/icons-material/EditOutlined'
import type { RaidTarget, RaidVoidling } from '@shared/types'
import { Tooltip } from '../../lib/Tooltip'
import { VoidlingGlyph } from '../../lib/VoidlingGlyph'
import { useDetail } from './BossInfo'
import { voidlingLine } from './raidEras'
import type { BossReading } from './bossReadings'
import { flushRaidNotes, setRaidNote, useRaidNote } from './useRaidNotes'

/** The hover of the voidling icon: where, the /loc or "no /loc yet", and where that came from. */
export const voidlingTitle = (v: RaidVoidling): string => `${voidlingLine(v)} (${v.source})`

/** An icon cell: a fixed box, so a row with nothing to say keeps its neighbours in line. */
function Cell({ size, children }: { size: number; children?: JSX.Element | false }): JSX.Element {
  return <Box sx={{ width: size + 2, height: size + 2, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{children}</Box>
}

/** The note icon: a pencil over written lines when the boss has a note, a bare pencil to add one. `onOpen` gets the icon (List anchors its popover there). */
export function NoteButton({ name, size, onOpen }: { name: string; size: number; onOpen: (el: HTMLElement) => void }): JSX.Element {
  const note = useRaidNote(name)
  const has = note.text !== ''
  return (
    <Box
      component="span"
      role="button"
      tabIndex={0}
      data-testid="boss-note"
      data-has-note={has ? 'true' : undefined}
      aria-label={has ? `Your note on ${name}` : `Add a note about ${name}`}
      title={has ? `Your note: ${note.firstLine} (click to edit)` : 'Add your own note about this boss'}
      onClick={(e) => {
        e.stopPropagation()
        onOpen(e.currentTarget)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        e.stopPropagation()
        onOpen(e.currentTarget)
      }}
      sx={{ display: 'inline-flex', cursor: 'pointer', borderRadius: 0.5, color: has ? '#e8d9a8' : 'text.disabled', opacity: has ? 1 : 0.7, '&:hover': { opacity: 1, color: has ? '#e8d9a8' : 'text.primary' } }}
    >
      {has ? <EditNoteIcon sx={{ fontSize: size }} /> : <EditOutlinedIcon sx={{ fontSize: size }} />}
    </Box>
  )
}

/**
 * The note grows from four lines to twelve and then scrolls, sized by the browser's own layout. MUI's
 * self-sizing field measures itself in script each time it is drawn, and the panel draws one per hovered
 * boss: every hover made the browser lay out the whole List, its columns included, once more (50-130 ms).
 */
const NOTE_SIZE = { fieldSizing: 'content', minHeight: '4lh', maxHeight: '12lh', overflowY: 'auto', resize: 'none' } as const

/** The note editor: saves as you type (useRaidNotes), Clear, and the List popover's Done. */
export function NoteEditor({ name, autoFocus, onDone }: { name: string; autoFocus?: boolean; onDone?: () => void }): JSX.Element {
  const note = useRaidNote(name)
  const [typed, setTyped] = useState(false)
  return (
    <Box data-testid="boss-note-editor" onClick={(e) => e.stopPropagation()}>
      <TextField
        multiline
        fullWidth
        size="small"
        autoFocus={autoFocus}
        disabled={!note.ready}
        placeholder="Strategy, what dropped, who to bring..."
        value={note.text}
        onChange={(e) => {
          setTyped(true)
          setRaidNote(name, e.target.value)
        }}
        onBlur={flushRaidNotes}
        slotProps={{ input: { inputComponent: 'textarea' }, htmlInput: { 'data-testid': 'boss-note-text', 'aria-label': `Your note on ${name}` } }}
        sx={{ '& textarea': { fontSize: 13, ...NOTE_SIZE } }}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
        <Typography sx={{ flex: 1, fontSize: 11, color: 'text.disabled' }}>{typed || note.text !== '' ? 'Saved · shared by all your characters' : 'Saves as you type · shared by all your characters'}</Typography>
        <Button size="small" color="inherit" sx={{ color: 'text.secondary', minWidth: 0 }} disabled={note.text === ''} onClick={() => setRaidNote(name, '')}>
          Clear
        </Button>
        {onDone && (
          <Button size="small" color="inherit" sx={{ color: 'text.secondary', minWidth: 0 }} onClick={onDone}>
            Done
          </Button>
        )}
      </Box>
    </Box>
  )
}

/** The List's notepad popover. */
function NotePopover({ name, anchor, onClose }: { name: string; anchor: HTMLElement | null; onClose: () => void }): JSX.Element {
  const close = (): void => {
    flushRaidNotes()
    onClose()
  }
  return (
    <Popover
      open={anchor !== null}
      anchorEl={anchor}
      onClose={close}
      onClick={(e) => e.stopPropagation()}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      transformOrigin={{ vertical: 'top', horizontal: 'center' }}
      slotProps={{ paper: { sx: { width: 320, p: 1.25 }, 'data-testid': 'boss-note-popover' } as object }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.75, color: '#e8d9a8', fontSize: 12, fontWeight: 600 }}>
        <EditNoteIcon sx={{ fontSize: 14 }} />
        Your notes · {name}
      </Box>
      <NoteEditor name={name} autoFocus onDone={close} />
    </Popover>
  )
}

/** Focus the detail panel's note editor once it has drawn (Tile, and List's pinned panel). */
function focusPanelNote(): void {
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      const ta = document.querySelector<HTMLTextAreaElement>('[data-testid="boss-detail"] [data-testid="boss-note-text"]')
      ta?.focus()
      ta?.scrollIntoView({ block: 'nearest' })
    })
  )
}

/** The quests offered to one of your classes that need this boss, as a hover. */
export const classQuestTitle = (quests: readonly string[]): string => `A quest for your class needs this boss: ${quests.join(', ')}`

/**
 * The row of four. `reading` is the boss as the board reads it (its `view` null while the catalogs load: no
 * star, no quest scroll). `popover`: the List opens the note in a popover; the Tile pins the boss and opens it in
 * the panel.
 */
export function BossIcons({ target, reading, size, popover }: { target: RaidTarget; reading: BossReading; size: number; popover: boolean }): JSX.Element {
  const { v, view } = reading
  const { store } = useDetail()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const wished = view?.facts.wished ?? []
  const mine = view?.facts.classQuests ?? []
  const openNote = (el: HTMLElement): void => {
    if (popover) {
      setAnchor(el)
      return
    }
    store.pin(target.name)
    focusPanelNote()
  }
  return (
    <Box data-testid="boss-icons" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, flexShrink: 0 }}>
      <Cell size={size}>
        {v !== undefined && (
          <Tooltip title={voidlingTitle(v)}>
            <Box component="span" data-testid="boss-icon-voidling" sx={{ display: 'inline-flex' }}>
              <VoidlingGlyph size={size} />
            </Box>
          </Tooltip>
        )}
      </Cell>
      <Cell size={size}>
        {wished.length > 0 && (
          <Tooltip title={`On your wish list: ${wished.join(', ')}`}>
            <StarIcon data-testid="boss-icon-wish" sx={{ fontSize: size, color: 'primary.main' }} />
          </Tooltip>
        )}
      </Cell>
      <Cell size={size}>
        {mine.length > 0 && (
          <Tooltip title={classQuestTitle(mine)}>
            <AssignmentIcon data-testid="boss-icon-quest" sx={{ fontSize: size, color: 'primary.main' }} />
          </Tooltip>
        )}
      </Cell>
      <Cell size={size}>
        <NoteButton name={target.name} size={size - 1} onOpen={openNote} />
      </Cell>
      {popover && <NotePopover name={target.name} anchor={anchor} onClose={() => setAnchor(null)} />}
    </Box>
  )
}
