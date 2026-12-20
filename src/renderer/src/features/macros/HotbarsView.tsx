// macros/HotbarsView.tsx — the folding Hotbars section under the buttons on Macros > Characters
// (owner, 2026-12-07: "where do i see my loadout bars that use the macros?", then "lets make hotbars
// a panel or something thats colapsable"): each hotbar the character's file holds, one page of its
// buttons at a time, each button with what it holds. Read only: the app never writes a hotbar
// section. A macro button links to that button in the grid. What each kind of hotbar button holds
// is decoded in shared/macros/hotbarEntries.ts. The header folds like the Library's (LibraryShelf.tsx).

import { type JSX, useEffect, useId, useState } from 'react'
import { Box, Button, Paper, Stack, Typography } from '@mui/material'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { type HotbarBar, type HotbarEntry, type HotbarNames, hotbarBars, hotbarRow, shownEntry, unnamedSpellIds } from '@shared/macros/hotbarEntries'
import { parseSlotKey } from '@shared/macros/socials'
import type { CharacterFileMacros } from '@shared/macros/types'
import { ViewToggle } from '../../components/ViewToggle'
import { Tooltip } from '../../lib/Tooltip'
import { Quiet } from './macroParts'

/** Names for the spell ids the game wrote no label on, asked of main's spell file once per set of ids. */
function useSpellNames(entries: readonly HotbarEntry[]): Record<string, string> {
  const key = unnamedSpellIds(entries).join(',')
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => {
    if (key === '') return undefined
    let live = true
    void window.eq.spellIdLookup({ text: '', ids: key.split(',').map(Number) }).then((reply) => {
      if (live) setNames(reply.names)
    })
    return () => {
      live = false
    }
  }, [key])
  return names
}

const SLOT_SX = {
  display: 'block',
  textAlign: 'left',
  textTransform: 'none',
  minWidth: 0,
  minHeight: 56,
  px: 0.75,
  py: 0.5,
  border: 1,
  borderColor: 'divider',
  borderRadius: 1
}

interface SlotProps {
  bar: number
  button: number
  entry: HotbarEntry | null
  names: HotbarNames
  onGo: (page: number, slot: string) => void
}

/** One hotbar button: its number, what it holds, and the kind and number it is stored as. */
function HotbarSlot({ bar, button, entry, names, onGo }: SlotProps): JSX.Element {
  if (entry === null) {
    return (
      <Box sx={{ ...SLOT_SX, borderStyle: 'dashed' }} data-testid="macro-hotbar-slot" data-kind="empty">
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {button}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.disabled' }}>
          Empty
        </Typography>
      </Box>
    )
  }
  const shown = shownEntry(entry, names)
  const body = (
    <>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {button}
      </Typography>
      <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
        {shown.title}
      </Typography>
      <Typography variant="caption" noWrap component="div" sx={{ color: 'text.secondary' }}>
        {shown.detail}
      </Typography>
    </>
  )
  const { slot } = shown
  const at = slot === null ? null : parseSlotKey(slot)
  if (slot !== null && at !== null) {
    return (
      <Tooltip title={`${shown.title}: ${shown.detail}. Click to show this button in the grid.`}>
        <Button
          variant="outlined"
          color="inherit"
          sx={{ ...SLOT_SX, borderColor: 'primary.main' }}
          aria-label={`Hotbar ${String(bar)} button ${String(button)}: ${shown.title}, ${shown.detail}`}
          data-testid="macro-hotbar-slot"
          data-kind={entry.kind}
          onClick={() => {
            onGo(at.page, slot)
          }}
        >
          {body}
        </Button>
      </Tooltip>
    )
  }
  return (
    <Tooltip title={`${shown.title}: ${shown.detail}. In the file: ${entry.code}.`}>
      <Box sx={SLOT_SX} data-testid="macro-hotbar-slot" data-kind={entry.kind}>
        {body}
      </Box>
    </Tooltip>
  )
}

interface BarProps {
  bar: HotbarBar
  entries: readonly HotbarEntry[]
  names: HotbarNames
  onGo: (page: number, slot: string) => void
}

/** One hotbar: its pages that hold something to pick from, and the picked page's buttons. */
function BarRow({ bar, entries, names, onGo }: BarProps): JSX.Element {
  const [picked, setPicked] = useState(bar.pages[0])
  const page = bar.pages.includes(picked) ? picked : bar.pages[0]
  const row = hotbarRow(entries, bar.bar, page)
  return (
    <Stack spacing={0.75} data-testid="macro-hotbar">
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="subtitle2">Hotbar {bar.bar}</Typography>
        <ViewToggle
          label={`Pages of hotbar ${String(bar.bar)}`}
          value={String(page)}
          options={bar.pages.map((p) => ({ value: String(p), label: `Page ${String(p)}`, testId: 'macro-hotbar-page' }))}
          onChange={(p) => {
            setPicked(Number(p))
          }}
        />
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(4, minmax(0, 1fr))', sm: 'repeat(6, minmax(0, 1fr))', lg: 'repeat(12, minmax(0, 1fr))' }, gap: 0.75 }}>
        {row.map((entry, i) => (
          <HotbarSlot key={i} bar={bar.bar} button={i + 1} entry={entry} names={names} onGo={onGo} />
        ))}
      </Box>
    </Stack>
  )
}

interface ViewProps {
  file: CharacterFileMacros
  /** Show a page of the grid with one of its buttons picked. */
  onGo: (page: number, slot: string) => void
}

/** Every hotbar of the character's file, as the game held them at the last read. */
function HotbarsView({ file, bars, bodyId, onGo }: ViewProps & { bars: HotbarBar[]; bodyId: string }): JSX.Element {
  const entries = file.hotbarButtons
  const spells = useSpellNames(entries)
  const names: HotbarNames = { macros: file.macros, spells }
  return (
    <Stack spacing={1.5} id={bodyId} sx={{ mt: 0.5, px: 0.5, pb: 0.5 }}>
      <Quiet>
        The game&apos;s hotbars for this loadout, as its file held them at the last read. The app never changes them. A macro button on a bar fires whatever macro sits on
        that page and button; click one to show it above.
      </Quiet>
      {bars.map((bar) => (
        <BarRow key={bar.bar} bar={bar} entries={entries} names={names} onGo={onGo} />
      ))}
    </Stack>
  )
}

/** "Hotbars · 3 bars", or "Hotbars · none in this file". */
function hotbarsHeader(count: number): string {
  if (count === 0) return 'Hotbars · none in this file'
  return `Hotbars · ${String(count)} ${count === 1 ? 'bar' : 'bars'}`
}

function Chevron({ open }: { open: boolean }): JSX.Element {
  return open ? <ExpandLessIcon /> : <ExpandMoreIcon />
}

interface PanelProps extends ViewProps {
  open: boolean
  onOpen: (open: boolean) => void
}

/** The folding section under the buttons: a header like the Library's, the hotbars when open. A file with no hotbar buttons does not open. */
export function HotbarsPanel({ file, open, onOpen, onGo }: PanelProps): JSX.Element {
  const bars = hotbarBars(file.hotbarButtons)
  const none = bars.length === 0
  // Side by side draws two of these, so the id is not a fixed one.
  const bodyId = useId()
  const shown = open && !none
  return (
    <Paper variant="outlined" sx={{ p: 1, minWidth: 0 }} data-testid="macro-hotbars" aria-label="Hotbars">
      <Tooltip title={none ? "This loadout's file holds no hotbar buttons." : "The game's hotbars for this loadout, and which macro buttons they use."}>
        <Box component="span" sx={{ display: 'block' }}>
          <Button
            size="small"
            color="inherit"
            disabled={none}
            aria-expanded={shown}
            aria-controls={shown ? bodyId : undefined}
            endIcon={none ? undefined : <Chevron open={shown} />}
            onClick={() => {
              onOpen(!open)
            }}
            data-testid="macro-hotbars-toggle"
            sx={{ textTransform: 'none', fontWeight: 600, justifyContent: 'space-between', width: '100%' }}
          >
            {hotbarsHeader(bars.length)}
          </Button>
        </Box>
      </Tooltip>
      {shown && <HotbarsView file={file} bars={bars} bodyId={bodyId} onGo={onGo} />}
    </Paper>
  )
}
