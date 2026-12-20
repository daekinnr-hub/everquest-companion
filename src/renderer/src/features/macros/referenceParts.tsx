// macros/referenceParts.tsx — the command and AA lists (fork #12), drawn the same in the editor's
// finders and in the Reference section: one row each, picked to insert or to copy.

import type { JSX } from 'react'
import { Chip, List, ListItemButton, Stack, Typography } from '@mui/material'
import { type AaActivation, activationWho } from '@shared/macros/aaActivations'
import { COMMAND_GROUPS, type CommandGroup, GROUP_LABEL, type MacroCommand, SOURCE_TEXT } from '@shared/macros/commands'
import { FilterChip } from '../../components/FilterChip'
import { Tooltip } from '../../lib/Tooltip'
import { MONO_SX } from './macroParts'

/** "guide" rows say so on hover, so a player knows which forms were not checked in EQL. */
export function SourceMark({ source }: { source: 'game' | 'guide' | 'measured' }): JSX.Element | null {
  if (source !== 'guide') return null
  return (
    <Tooltip title={SOURCE_TEXT.guide}>
      <Chip size="small" variant="outlined" label="guide" sx={{ height: 18, fontSize: 11 }} data-testid="macro-ref-guide" />
    </Tooltip>
  )
}

interface CommandRowsProps {
  rows: readonly MacroCommand[]
  /** Picking a row: insert it (editor) or copy it (Reference). Null shows the rows unclickable. */
  onPick: ((c: MacroCommand) => void) | null
  maxHeight?: number | string
  pickTitle?: string
}

export function CommandRows({ rows, onPick, maxHeight, pickTitle }: CommandRowsProps): JSX.Element {
  return (
    <List dense disablePadding sx={{ maxHeight, overflow: 'auto' }} data-testid="macro-command-list">
      {rows.map((c) => (
        <ListItemButton
          key={`${c.group}:${c.command}`}
          disabled={onPick === null}
          title={pickTitle}
          data-testid="macro-command-row"
          sx={{ display: 'block', borderRadius: 1, py: 0.5, '&.Mui-disabled': { opacity: 1 } }}
          onClick={() => {
            onPick?.(c)
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" sx={{ ...MONO_SX, fontWeight: 600 }}>
              {c.syntax}
            </Typography>
            <SourceMark source={c.source} />
          </Stack>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {c.does}
          </Typography>
          {c.example !== undefined && (
            <Typography variant="caption" sx={{ color: 'text.secondary', ...MONO_SX, fontSize: 12 }} component="div">
              e.g. {c.example}
            </Typography>
          )}
        </ListItemButton>
      ))}
    </List>
  )
}

/** The group chips over the command list; picking the picked one again shows every group. */
export function GroupChips({ group, onGroup }: { group: CommandGroup | null; onGroup: (g: CommandGroup | null) => void }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }} data-testid="macro-command-groups">
      {COMMAND_GROUPS.map((g) => {
        return (
          <FilterChip
            key={g}
            label={GROUP_LABEL[g]}
            on={g === group}
            onChange={(on) => {
              onGroup(on ? g : null)
            }}
            testId="macro-command-group"
          />
        )
      })}
    </Stack>
  )
}

interface AaRowsProps {
  rows: readonly AaActivation[]
  onPick: ((a: AaActivation) => void) | null
  maxHeight?: number | string
  /** The Reference shows each AA's description; the editor's finder keeps rows short. */
  full?: boolean
  pickTitle?: string
}

/** "every 3 min" from the wiki's "0:03:00". */
function refreshText(refresh: string): string {
  const parts = refresh.split(':').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ''
  const [h, m, s] = parts
  if (h > 0) return m > 0 ? `reuse ${String(h)} h ${String(m)} min` : `reuse ${String(h)} h`
  if (m > 0) return s > 0 ? `reuse ${String(m)} min ${String(s)} s` : `reuse ${String(m)} min`
  return `reuse ${String(s)} s`
}

export function AaRows({ rows, onPick, maxHeight, full = false, pickTitle }: AaRowsProps): JSX.Element {
  return (
    <List dense disablePadding sx={{ maxHeight, overflow: 'auto' }} data-testid="macro-aa-list">
      {rows.map((a) => {
        const reuse = refreshText(a.refresh)
        return (
          <ListItemButton
            key={`${a.section}:${a.className ?? ''}:${a.name}`}
            disabled={onPick === null}
            title={pickTitle}
            data-testid="macro-aa-row"
            sx={{ display: 'block', borderRadius: 1, py: 0.5, '&.Mui-disabled': { opacity: 1 } }}
            onClick={() => {
              onPick?.(a)
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {a.name}
              </Typography>
              <Typography variant="body2" sx={{ ...MONO_SX, flexShrink: 0 }} data-testid="macro-aa-command">
                /alt act {a.id}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary' }} component="div">
              {[activationWho(a), reuse].filter((t) => t !== '').join(', ')}
            </Typography>
            {full && a.text !== '' && (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {a.text}
              </Typography>
            )}
          </ListItemButton>
        )
      })}
    </List>
  )
}
