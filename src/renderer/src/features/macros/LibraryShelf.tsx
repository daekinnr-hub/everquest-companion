// macros/LibraryShelf.tsx — the library beside a character's buttons (owner, 2026-12-07, on the mockup: "build the
// macro drag and search stuff"): a search over the built-ins and the player's own macros, each row dragged onto a
// button or clicked and then a button clicked. It folds away to one line so the buttons keep their room. The rows are
// drawn by ShelfRows, which the search on an empty button (ButtonSearch.tsx) draws too. What a drop does is
// shared/macros/shelf.ts.

import { type JSX, useState } from 'react'
import { Box, Button, List, Paper, Stack, Typography } from '@mui/material'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import type { Macro } from '@shared/macros/types'
import { type ShelfList, type ShelfPick, builtInAsMacro, shelfDragText, shelfList } from '@shared/macros/shelf'
import { SearchField } from '../../lib/SearchField'
import { MacroRow, Quiet } from './macroParts'
import type { MacroStore } from './useMacroLibrary'

const GROUP_SX = { color: 'text.secondary', display: 'block', lineHeight: 2, px: 1 } as const

interface RowsProps {
  list: ShelfList
  testid: string
  onPick: (pick: ShelfPick) => void
  /** The rows can be dragged onto a button. */
  drag?: boolean
  /** The row the arrow keys are on, counted from the first built-in; and the prefix of each row's element id. */
  active?: { index: number; idPrefix: string }
}

/** The rows of a shelf search: Built-in first, then Yours. */
export function ShelfRows({ list, testid, onPick, drag = false, active }: RowsProps): JSX.Element {
  if (list.builtIns.length === 0 && list.yours.length === 0) return <Quiet testid={`${testid}-none`}>No macro matches.</Quiet>
  const row = (pick: ShelfPick, index: number, macro: Macro): JSX.Element => (
    <MacroRow
      key={`${pick.kind}:${pick.id}`}
      macro={macro}
      selected={active?.index === index}
      testid={testid}
      showTags
      dragText={drag ? shelfDragText(pick) : undefined}
      optionId={active === undefined ? undefined : `${active.idPrefix}-${String(index)}`}
      onPick={() => {
        onPick(pick)
      }}
    />
  )
  const offset = list.builtIns.length
  return (
    <>
      {list.builtIns.length > 0 && (
        <>
          <Typography variant="overline" sx={GROUP_SX} role="presentation">
            Built-in
          </Typography>
          {list.builtIns.map((b, i) => row({ kind: 'built-in', id: b.id }, i, builtInAsMacro(b)))}
        </>
      )}
      {list.yours.length > 0 && (
        <>
          <Typography variant="overline" sx={GROUP_SX} role="presentation">
            Yours
          </Typography>
          {list.yours.map((m, i) => row({ kind: 'macro', id: m.id }, offset + i, m))}
        </>
      )}
    </>
  )
}

interface ShelfProps {
  store: MacroStore
  open: boolean
  onOpen: (open: boolean) => void
  /** Selecting buttons: rows are neither dragged nor clicked. */
  disabled: boolean
  /** Take the column's whole width on a very wide window too (side by side). */
  fill?: boolean
  /** A row was clicked: the next button clicked takes it. */
  onPick: (pick: ShelfPick) => void
}

export function LibraryShelf({ store, open, onOpen, disabled, fill = false, onPick }: ShelfProps): JSX.Element {
  const [query, setQuery] = useState('')
  const list = shelfList(store.library, query)
  const toggle = (
    <Button
      size="small"
      color="inherit"
      aria-expanded={open}
      aria-controls="macro-shelf-body"
      endIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      onClick={() => {
        onOpen(!open)
      }}
      data-testid="macro-shelf-toggle"
      sx={{ textTransform: 'none', fontWeight: 600, justifyContent: 'space-between', width: '100%' }}
    >
      Library
    </Button>
  )
  return (
    <Paper variant="outlined" sx={{ p: 1, minWidth: 0, width: fill ? '100%' : { xl: open ? 300 : 'auto' } }} data-testid="macro-shelf" aria-label="Library">
      {toggle}
      {open && (
        <Stack spacing={1} id="macro-shelf-body" sx={{ mt: 0.5 }}>
          <SearchField
            query={query}
            onChange={setQuery}
            placeholder="Search macros, commands or tags"
            testid="macro-shelf-search"
            clearTestid="macro-shelf-search-clear"
            ariaLabel="Search macros, commands or tags"
            clearLabel="Clear the search"
            sx={{ width: '100%' }}
          />
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {disabled ? 'Finish selecting to place macros.' : 'Drag one onto a button, or click it and then a button.'}
          </Typography>
          <Box sx={{ maxHeight: '60vh', overflow: 'auto', ...(disabled ? { opacity: 0.5, pointerEvents: 'none' } : {}) }} aria-disabled={disabled}>
            <List dense disablePadding data-testid="macro-shelf-list">
              <ShelfRows list={list} testid="macro-shelf-row" drag={!disabled} onPick={onPick} />
            </List>
          </Box>
        </Stack>
      )}
    </Paper>
  )
}
