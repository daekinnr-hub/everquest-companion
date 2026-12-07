// WindowCompare - the "<> Compare" button and view on an Items row whose captured item window the wiki page
// states otherwise (owner, 2026-12-06, AH1: "it needs to be intuitive for the user, a normal copy should
// just copy, but they need a <> compare"; shared/itemWindowDiff.ts). Copy stays the row's ordinary Copy
// (the page built from the window). Compare shows, side by side, what the wiki says and what the player's
// game shows: the fields that differ first, highlighted, then both stat blocks whole, with the updated
// page one click away.

import { useState, type JSX, type ReactNode } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import CodeIcon from '@mui/icons-material/Code'
import type { GapRow } from '@shared/gaps'
import { wikiEditUrl } from '@shared/gapUrls'
import type { WindowUpdate } from '@shared/itemWindowDiff'
import { copyText } from '../../lib/clipboard'

type Action = (p: { compact: boolean; label: string; tip: string; icon: ReactNode; onClick?: () => void; testId: string }) => JSX.Element

/** A stat block as lines to read: the page's markup breaks and blank lines out. */
const statLines = (block: string): string[] =>
  block
    .split(/<br\s*\/?>|\n/i)
    .map((l) => l.trim())
    .filter(Boolean)

const DIFF_BG = 'rgba(255, 167, 38, 0.16)'

function StatsColumn({ title, block, icon, testId }: { title: string; block: string; icon: number | undefined; testId: string }): JSX.Element {
  const lines = statLines(block)
  return (
    <Box sx={{ flex: 1, minWidth: 0 }} data-testid={testId}>
      <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
        {title}
      </Typography>
      <Box component="pre" sx={{ m: 0, p: 1, bgcolor: 'action.hover', borderRadius: 1, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {lines.length === 0 ? '(nothing)' : lines.join('\n')}
        {icon === undefined ? '' : `\nIcon: ${String(icon)}`}
      </Box>
    </Box>
  )
}

function DiffTable({ update }: { update: WindowUpdate }): JSX.Element {
  return (
    <Table size="small" data-testid="window-compare-diffs">
      <TableHead>
        <TableRow>
          <TableCell>Field</TableCell>
          <TableCell>Wiki says</TableCell>
          <TableCell>Your game shows</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {update.diffs.map((d) => (
          <TableRow key={d.field}>
            <TableCell>{d.field}</TableCell>
            <TableCell sx={{ color: 'text.secondary' }}>{d.wiki}</TableCell>
            <TableCell sx={{ bgcolor: DIFF_BG, fontWeight: 600 }}>{d.game}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** The side-by-side view: what differs, both stat blocks, and the updated page to copy. */
export function WindowCompareDialog({ row, update, text, onClose }: { row: GapRow; update: WindowUpdate; text: () => string; onClose: () => void }): JSX.Element {
  const [copied, setCopied] = useState(false)
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth data-testid="window-compare">
      <DialogTitle>{row.name}: wiki page against your game window</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
          {update.diffs.length === 1 ? 'One field differs.' : `${String(update.diffs.length)} fields differ.`} Your game is the newer source: copy the updated page, then paste it over the page on the wiki.
        </Typography>
        <DiffTable update={update} />
        <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
          <StatsColumn title="Wiki says" block={update.wikiStats} icon={update.wikiIcon} testId="window-compare-wiki" />
          <StatsColumn title="Your game shows" block={update.gameStats} icon={update.gameIcon} testId="window-compare-game" />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button href={wikiEditUrl(update.page)} target="_blank" rel="noreferrer" data-testid="window-compare-edit">
          Edit {update.page}
        </Button>
        <Button onClick={() => void copyText(text()).then(setCopied)} data-testid="window-compare-copy">
          {copied ? 'Copied' : 'Copy the updated page'}
        </Button>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}

/** "<> Compare" on a row with a window update; nothing on any other row. */
export function WindowCompareButton({ row, compact, Action, text }: { row: GapRow; compact: boolean; Action: Action; text: () => string }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const update = row.windowUpdate
  if (update === undefined) return null
  return (
    <>
      <Action
        compact={compact}
        label="<> Compare"
        tip="Side by side: what the wiki page says and what your game's item window shows."
        icon={<CodeIcon fontSize="small" />}
        onClick={() => setOpen(true)}
        testId="gaps-window-compare"
      />
      {open && <WindowCompareDialog row={row} update={update} text={text} onClose={() => setOpen(false)} />}
    </>
  )
}
