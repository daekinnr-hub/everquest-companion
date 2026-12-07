// components/HeldExportNotice.tsx — what a screen whose held counts read `/outputfile inventory` says about
// the export (owner, 2026-12-06: held items come from the export; "make sure it's obvious they need to run
// that command (with the bank open, and with the dragon hoard and tradeskill depot open)").
//
// Quiet since tonight's tracking between exports (owner, 2026-12-06, on the amber box: "maybe we don't be
// so annoying about this message?"): items the log shows arriving after the export ARE counted, and the
// title bar's Exports button (its dot, its off switch) is the reminder. So:
//   - no export loaded at all (counting cannot work): a short warning box;
//   - items arrived after the export: one muted line, no icon, no box, the full words in its hover;
//   - nothing to say, or `nothingLeft` (the page has nothing left to do): the quiet freshness line where the
//     screen asks for it, else nothing.
// The words are shared/outputs/heldExport.ts.

import type { JSX } from 'react'
import { Alert, AlertTitle, Tooltip, Typography } from '@mui/material'
import { heldExportSinceLine, heldExportState, heldExportWords, INVENTORY_EXPORT_COMMAND } from '@shared/outputs/heldExport'
import { CommandText } from '../lib/GameCommand'
import { formatAge } from '../lib/formatDate'
import { outputUpdatedMillis } from '../lib/outputFreshness'
import OutputKindLine, { useOutputStatus } from './OutputKindLine'

export interface HeldExportNoticeProps {
  /** when this app last read the export (`inventorySource.readAt`); null when none is loaded */
  loadedAt: number | null
  /** names of items this screen counts that the log shows looted after the export */
  lootedSince?: readonly string[]
  /** the quiet freshness line when there is nothing to warn about (off where the screen draws one) */
  freshLine?: boolean
  /** the page has nothing left to do (every step done): say nothing at all */
  nothingLeft?: boolean
  testId?: string
}

const CMDS = [INVENTORY_EXPORT_COMMAND]

/** Re-read the export now: main pushes the reload, the same path the automatic one takes. */
const refresh = (): void => {
  void window.eq.reloadInventory().catch(() => undefined)
}

/** The box, only when no export is loaded: counting truly cannot work then. */
function NoExportBox({ state, testId }: { state: string; testId: string }): JSX.Element | null {
  const words = heldExportWords(state === 'none' ? 'none' : 'fresh')
  if (words === null) return null
  return (
    <Alert severity="warning" data-testid={testId} data-state={state} sx={{ mb: 1.5 }}>
      <AlertTitle sx={{ mb: 0.25 }}>
        <CommandText text={words.title} cmds={CMDS} />
      </AlertTitle>
      <CommandText text={words.body} cmds={CMDS} />
    </Alert>
  )
}

/** The one muted line for items counted from the log since the export, the full words in its hover. */
function SinceLine({ names, age, testId }: { names: readonly string[]; age: string; testId: string }): JSX.Element | null {
  const since = heldExportSinceLine(names, age)
  if (since === null) return null
  return (
    <Tooltip title={since.hover}>
      <Typography variant="caption" component="div" color="text.secondary" data-testid={testId} data-state="looted-since" sx={{ mt: 0.5, mb: 1 }}>
        <CommandText text={since.text} cmds={CMDS} />
      </Typography>
    </Tooltip>
  )
}

export default function HeldExportNotice({ loadedAt, lootedSince = [], freshLine = true, nothingLeft = false, testId = 'held-export' }: HeldExportNoticeProps): JSX.Element | null {
  const { status, ready } = useOutputStatus('inventory')
  if (!ready || nothingLeft) return null
  const fileAt = outputUpdatedMillis(status?.updatedAt ?? undefined)
  const state = heldExportState(fileAt !== undefined && loadedAt !== null, lootedSince.length)
  if (state === 'none') return <NoExportBox state={state} testId={testId} />
  if (state === 'looted-since') return <SinceLine names={lootedSince} age={formatAge(fileAt, Date.now(), 'long')} testId={testId} />
  return freshLine ? <OutputKindLine kind="inventory" quiet loadedAt={loadedAt} onRefresh={refresh} testId={`${testId}-fresh`} /> : null
}
