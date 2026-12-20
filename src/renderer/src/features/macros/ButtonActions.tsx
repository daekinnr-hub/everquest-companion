// macros/ButtonActions.tsx — the row over a loadout's buttons: what can be done with the picked macro, in
// plain sight (fork #32; owner, 2026-12-16: "i like the click to have options like duplicate or delete
// etc"). Always drawn, greyed until a macro is picked, so a click never moves the buttons. The editor and the rarer actions stay in the panel (ButtonPanel.tsx).

import type { JSX } from 'react'
import { Button, Stack } from '@mui/material'
import { copyTarget } from '@shared/macros/buttonMoves'
import type { Macro } from '@shared/macros/types'
import { Tooltip } from '../../lib/Tooltip'
import type { LoadoutView } from './loadoutView'
import type { ButtonMoves } from './useButtonMoves'
import type { MacroStore } from './useMacroLibrary'

interface ActionProps {
  label: string
  hint: string
  testid: string
  disabled: boolean
  danger?: boolean
  onClick: () => void
}

function Action({ label, hint, testid, disabled, danger = false, onClick }: ActionProps): JSX.Element {
  return (
    <Tooltip title={hint}>
      <span>
        <Button size="small" variant="outlined" color={danger ? 'error' : 'primary'} disabled={disabled} onClick={onClick} data-testid={testid}>
          {label}
        </Button>
      </span>
    </Tooltip>
  )
}

interface ActionsProps {
  store: MacroStore
  view: LoadoutView
  /** The other loadout on screen; null when there is one. */
  other: LoadoutView | null
  moves: ButtonMoves
  onEdit: (macro: Macro) => void
  onDelete: (slot: string) => void
}

export function ButtonActions({ store, view, other, moves, onEdit, onDelete }: ActionsProps): JSX.Element {
  const { cell } = view
  const macro = cell?.macro ?? null
  const none = macro === null
  const full = copyTarget(store.library, view.set, view.page) === null
  const otherFull = other !== null && copyTarget(store.library, other.set, other.page) === null
  const hint = (text: string): string => (none ? 'Click a macro first.' : text)
  const act = (run: (slot: string, picked: Macro) => void) => () => {
    if (cell !== null && macro !== null) run(cell.slot, macro)
  }
  return (
    <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1 }} role="group" aria-label="The picked macro" data-testid="macro-actions">
      <Action
        label="Edit"
        hint={hint('Go to its name and commands.')}
        testid="macro-action-edit"
        disabled={none}
        onClick={act((_slot, picked) => {
          onEdit(picked)
        })}
      />
      <Action
        label="Duplicate here"
        hint={hint(full ? 'This loadout has no empty button.' : 'Puts a copy of its own on the first empty button.')}
        testid="macro-action-duplicate"
        disabled={none || full}
        onClick={act((slot) => {
          moves.duplicate(view, slot)
        })}
      />
      {other !== null && (
        <Action
          label="Copy to other loadout"
          hint={hint(otherFull ? `${other.name} has no empty button.` : `Puts it on the first empty button of ${other.name} too.`)}
          testid="macro-action-copy-across"
          disabled={none || otherFull}
          onClick={act((slot) => {
            moves.copyTo({ setId: view.set.id, slot }, other)
          })}
        />
      )}
      <Action
        label="Delete"
        hint={hint('Takes it off this button. It stays in your library.')}
        testid="macro-action-delete"
        disabled={none}
        danger
        onClick={act(onDelete)}
      />
    </Stack>
  )
}
