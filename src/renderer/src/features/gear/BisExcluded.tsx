// gear/BisExcluded.tsx — EXCLUDING AN ITEM FROM THE BEST IN SLOT SHEET, AND PUTTING IT BACK (Malkil,
// 2026-12-12). The button sits beside the wish list's on each card and next-best row; the chip in the
// controls counts what is excluded and opens the list. The store is excludedItems.ts. `MarksChip` is that chip and
// its list for any per-character set of items on the sheet: the Locked chip (BisLocked.tsx) is the other.
// `MarksList` is the list alone, which the Gaps tab's marked players open from their count (gaps/MarkedPlayers.tsx).

import { useMemo, useState, type JSX, type MouseEvent } from 'react'
import { Button, Chip, IconButton, Link, Popover, Stack, Tooltip, Typography } from '@mui/material'
import BlockIcon from '@mui/icons-material/Block'
import type { GearRow } from '@shared/planner/gear'
import { ItemIcon } from '../../lib/ItemIcon'
import type { ExcludedItems } from './excludedItems'

export function ExcludeButton({ row, excluded }: { row: GearRow; excluded: ExcludedItems }): JSX.Element {
  return (
    <Tooltip title={excluded.blocked ?? excluded.tip}>
      {/* The span carries the hover while the button is greyed. */}
      <span>
        <IconButton
          size="small"
          data-testid="bis-exclude"
          aria-label="Exclude item"
          disabled={excluded.blocked !== null}
          onClick={(e: MouseEvent) => {
            e.stopPropagation()
            excluded.toggle(row.key)
          }}
          sx={{ p: 0.25, color: 'text.secondary' }}
        >
          <BlockIcon sx={{ fontSize: 16 }} />
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** The excluded items by name, A to Z; a key the item data no longer holds shows as itself, so it can still be put back. */
function useExcludedNames(rows: readonly GearRow[], keys: ReadonlySet<string>): MarkRow[] {
  return useMemo(() => {
    const names = itemNames(rows, keys)
    return [...keys].map((key) => ({ id: key, name: names.get(key) ?? key })).sort((a, b) => a.name.localeCompare(b.name))
  }, [rows, keys])
}

/** The names of the item keys asked for (one walk over the rows; none when nothing is asked). */
export function itemNames(rows: readonly GearRow[], keys: ReadonlySet<string>): Map<string, string> {
  const names = new Map<string, string>()
  if (keys.size > 0) for (const r of rows) if (keys.has(r.key)) names.set(r.key, r.name)
  return names
}

/** One item in a chip's list: what the action undoes (`id`), its name, and the small words beside it (the slot). */
export interface MarkRow<Id extends string = string> {
  id: Id
  name: string
  note?: string
}

export interface MarksChipProps<Id extends string> {
  /** "Excluded", "Locked": the chip reads `<word> (n)`, the list's heading `<word> items` */
  word: string
  title: string
  rows: readonly MarkRow<Id>[]
  /** the button on each row ("Put back", "Unlock") and what it does */
  action: { label: string; run: (id: Id) => void }
  /** a button for every row at once ("Unlock all"), beside the heading */
  all?: { label: string; run: () => void }
  /** `bis-excluded`: the chip; `-list`, `-row`, `-back` and `-all` the rest */
  testId: string
  onOpenLoot?: (item: string) => void
}

export interface MarksListProps<Id extends string> extends Omit<MarksChipProps<Id>, 'word' | 'title'> {
  /** the list's heading ("Excluded items", "Marked as players") */
  heading: string
  anchor: HTMLElement
  onClose: () => void
  /** an item's icon before its name; off for a list that is not of items (the Gaps tab's marked players) */
  icons?: boolean
}

/** The list a marks chip opens, each row with its way back; also opened by a count's Show (the Gaps tab's marked players). */
export function MarksList<Id extends string>({ heading, anchor, onClose, rows, action, all, testId, onOpenLoot, icons = true }: MarksListProps<Id>): JSX.Element {
  return (
    <Popover open anchorEl={anchor} onClose={onClose} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
      <Stack spacing={0.5} sx={{ p: 1.5, width: 340, maxHeight: 420, overflow: 'auto' }} data-testid={`${testId}-list`}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary' }}>{heading}</Typography>
          {all !== undefined && (
            <Button size="small" onClick={all.run} data-testid={`${testId}-all`}>{all.label}</Button>
          )}
        </Stack>
        {rows.map((i) => (
          <Stack key={i.id} direction="row" spacing={0.75} sx={{ alignItems: 'center' }} data-testid={`${testId}-row`}>
            {icons && <ItemIcon name={i.name} />}
            {onOpenLoot === undefined ? (
              <Typography variant="body2" sx={{ flex: 1 }}>{i.name}</Typography>
            ) : (
              <Link component="button" variant="body2" underline="hover" onClick={() => onOpenLoot(i.name)} sx={{ flex: 1, textAlign: 'left' }}>
                {i.name}
              </Link>
            )}
            {i.note !== undefined && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{i.note}</Typography>}
            <Button size="small" onClick={() => action.run(i.id)} data-testid={`${testId}-back`}>{action.label}</Button>
          </Stack>
        ))}
      </Stack>
    </Popover>
  )
}

/** "<word> (n)", drawn only while n > 0: opens the list, each item with its way back. */
export function MarksChip<Id extends string>({ word, title, rows, action, all, testId, onOpenLoot }: MarksChipProps<Id>): JSX.Element | null {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (rows.length === 0) return null
  return (
    <>
      <Chip size="small" variant="outlined" label={`${word} (${String(rows.length)})`} title={title} data-testid={testId} onClick={(e) => setAnchor(e.currentTarget)} />
      {anchor !== null && (
        <MarksList heading={`${word} items`} anchor={anchor} onClose={() => setAnchor(null)} rows={rows} action={action} all={all} testId={testId} onOpenLoot={onOpenLoot} />
      )}
    </>
  )
}

/** "Excluded (n)", drawn only while something is: opens the list, each item with its way back. */
export function ExcludedChip({ rows, excluded, onOpenLoot }: { rows: readonly GearRow[]; excluded: ExcludedItems; onOpenLoot?: (item: string) => void }): JSX.Element | null {
  const items = useExcludedNames(rows, excluded.keys)
  return (
    <MarksChip
      word="Excluded"
      title="Items you took off this sheet. Click to see them and put them back."
      rows={items}
      action={{ label: 'Put back', run: excluded.toggle }}
      testId="bis-excluded"
      onOpenLoot={onOpenLoot}
    />
  )
}
