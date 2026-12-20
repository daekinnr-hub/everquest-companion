// macros/ButtonPanel.tsx — beside a character's buttons: the picked one. A filled button is its
// macro's editor, with the rarer things to do with it there (the common ones are over the buttons,
// ButtonActions.tsx); an empty one is New macro and the library
// to pick from; nothing picked is one line of help.

import { type JSX, useState } from 'react'
import { Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material'
import { changedButtons, touchedHotbarText, touchedLoadouts } from '@shared/macros/buttonMoves'
import { type GridButton, alsoOn, macroAt, moveButton, ownCopyAt, placeNewMacro, sameButton } from '@shared/macros/buttons'
import { takeGameButton } from '@shared/macros/gameMerge'
import { BUTTONS_PER_PAGE } from '@shared/macros/limits'
import { assignSlot } from '@shared/macros/sets'
import { characterFileKey, slotKey } from '@shared/macros/socials'
import { macrosToText } from '@shared/macros/text'
import type { CharacterFileMacros, Macro, MacroSet } from '@shared/macros/types'
import type { LoadoutView } from './loadoutView'
import { MacroEditor } from './MacroEditor'
import { MacroPicker } from './MacroPicker'
import { Quiet } from './macroParts'
import { useMacroUi } from './macroUi'
import type { ButtonMoves } from './useButtonMoves'
import type { MacroStore } from './useMacroLibrary'

/** What every pane of the panel works on: the character's layout and the picked button of it. */
interface Picked {
  store: MacroStore
  set: MacroSet
  cell: GridButton
  page: number
}

interface MoveProps extends Picked {
  /** The loadout the button is on. */
  view: LoadoutView
  /** The other loadout on screen; null when there is one. */
  other: LoadoutView | null
  moves: ButtonMoves
  onCancel: () => void
}

interface ChoiceProps {
  label: string
  testid: string
  value: string
  onChange: (value: string) => void
  options: { value: string; text: string }[]
}

function Choice({ label, testid, value, onChange, options }: ChoiceProps): JSX.Element {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(e) => {
        onChange(e.target.value)
      }}
      sx={{ minWidth: 84 }}
      data-testid={testid}
    >
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.text}
        </MenuItem>
      ))}
    </TextField>
  )
}

const numbers = (list: readonly number[]): ChoiceProps['options'] => list.map((n) => ({ value: String(n), text: String(n) }))

/** "Move or copy to...": the loadout, page and button, for what a drag and a Ctrl + drag do without the mouse. */
function MoveForm({ store, view, other, cell, page, moves, onCancel }: MoveProps): JSX.Element {
  const views = other === null ? [view] : [view, other]
  const [toSet, setToSet] = useState(view.set.id)
  const [toPage, setToPage] = useState(page)
  const [toButton, setToButton] = useState(cell.button)
  const goal = views.find((v) => v.set.id === toSet) ?? view
  const from = { setId: view.set.id, slot: cell.slot }
  const to = { setId: goal.set.id, slot: slotKey(toPage, toButton) }
  const here = sameButton(from, to)
  const holder = macroAt(store.library, to)
  const buttons = Array.from({ length: Math.max(BUTTONS_PER_PAGE, cell.button) }, (_, i) => i + 1)
  const move = { from, to, copy: false }
  const onHotbar = here ? null : touchedHotbarText(moveButton(store.library, move), touchedLoadouts(views, changedButtons(move)))
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="macro-move-form">
      {other !== null && <Choice label="Loadout" testid="macro-move-loadout" value={goal.set.id} onChange={setToSet} options={views.map((v) => ({ value: v.set.id, text: v.name }))} />}
      <Choice
        label="Page"
        testid="macro-move-page"
        value={String(toPage)}
        onChange={(value) => {
          setToPage(Number(value))
        }}
        options={numbers(goal.tabs.map((t) => t.page))}
      />
      <Choice
        label="Button"
        testid="macro-move-button"
        value={String(toButton)}
        onChange={(value) => {
          setToButton(Number(value))
        }}
        options={numbers(buttons)}
      />
      <Button
        size="small"
        variant="contained"
        disabled={here}
        onClick={() => {
          moves.run(move)
        }}
        data-testid="macro-move-confirm"
      >
        Move
      </Button>
      <Button
        size="small"
        variant="outlined"
        disabled={here}
        onClick={() => {
          moves.run({ ...move, copy: true })
        }}
        data-testid="macro-move-copy"
      >
        Copy
      </Button>
      <Button size="small" onClick={onCancel} data-testid="macro-move-cancel">
        Cancel
      </Button>
      {holder !== null && !here && <Quiet testid="macro-move-swap">{holder.name === '' ? 'A macro' : holder.name} is there: Move swaps the two, Copy replaces it.</Quiet>}
      {onHotbar !== null && (
        <Typography variant="body2" sx={{ color: 'warning.main' }} data-testid="macro-move-hotbar">
          If you move it: {onHotbar}
        </Typography>
      )}
    </Stack>
  )
}

interface GameVersionProps extends Picked {
  file: CharacterFileMacros
  /** The game's copy of this button changed too. */
  clash: boolean
}

/** What the game file holds on a button, in a few words. */
function gameHas(cell: GridButton): string {
  if (cell.game === null) return 'The game has this button empty.'
  return `The game has ${cell.game.name === '' ? 'an unnamed macro' : cell.game.name} here.`
}

/**
 * "Use the game's version" (owner, 2026-12-07): on a button changed in the app, or changed in game
 * too, the game file's macro goes back on it (or it empties). One Undo step.
 */
function GameVersion({ store, cell, file, clash }: GameVersionProps): JSX.Element | null {
  const ui = useMacroUi()
  if (cell.mark === null && !clash) return null
  const take = (): void => {
    store.change((current) => takeGameButton(current, { fileKey: characterFileKey(file), slot: cell.slot, gameMacros: file.macros }))
    ui.notify("This button has the game's version again")
  }
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="macro-game-version">
      <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="macro-panel-game">
        {cell.macro === null && cell.game !== null ? `The game still has ${cell.game.name} here until you send.` : gameHas(cell)}
      </Typography>
      <Button size="small" variant="outlined" onClick={take} data-testid="macro-use-game">
        Use the game&apos;s version
      </Button>
    </Stack>
  )
}

/** Where else the macro sits, and the way to stop an edit reaching those places. */
function AlsoOn({ store, set, cell, macro }: Picked & { macro: Macro }): JSX.Element | null {
  const ui = useMacroUi()
  const elsewhere = alsoOn(store.library, macro.id, set.id, cell.slot)
  if (elsewhere.length === 0) return null
  const ownCopy = (): void => {
    const made = ownCopyAt(store.library, set.id, cell.slot)
    if (made.macro === null) return
    store.change(() => made.library)
    ui.notify('This button has its own copy now')
  }
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
      <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="macro-also-on">
        Also on: {elsewhere.join(', ')}. An edit changes it there too.
      </Typography>
      <Button size="small" variant="outlined" onClick={ownCopy} data-testid="macro-own-copy">
        Change only here
      </Button>
    </Stack>
  )
}

interface FilledProps extends Picked {
  file: CharacterFileMacros
  clash: boolean
  files: readonly CharacterFileMacros[]
  macro: Macro
  view: LoadoutView
  other: LoadoutView | null
  moves: ButtonMoves
  focusName: boolean
}

/** A filled button: its macro's editor, under what can be done with the macro on this button. */
function FilledPane({ store, file, clash, files, set, cell, page, macro, view, other, moves, focusName }: FilledProps): JSX.Element {
  const ui = useMacroUi()
  const [mode, setMode] = useState<'edit' | 'replace' | 'move'>('edit')
  const where = `page ${String(page)}, button ${String(cell.button)}`
  const edit = (): void => {
    setMode('edit')
  }
  if (mode === 'replace') {
    return (
      <Stack spacing={1.5} data-testid="macro-panel-replace">
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="subtitle1">Replace {where}</Typography>
          <Button size="small" onClick={edit} data-testid="macro-replace-cancel">
            Cancel
          </Button>
        </Stack>
        <MacroPicker
          store={store}
          files={files}
          onPick={(id) => {
            store.change((current) => assignSlot(current, set.id, cell.slot, id))
            edit()
          }}
        />
      </Stack>
    )
  }
  const top = (
    <Stack spacing={1}>
      <Typography variant="subtitle1" data-testid="macro-panel-where">
        Page {page}, button {cell.button}
      </Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        <Button
          size="small"
          variant="outlined"
          data-testid="macro-slot-replace"
          onClick={() => {
            setMode('replace')
          }}
        >
          Replace...
        </Button>
        <Button
          size="small"
          variant="outlined"
          data-testid="macro-slot-move"
          onClick={() => {
            setMode(mode === 'move' ? 'edit' : 'move')
          }}
        >
          Move or copy to...
        </Button>
        <Button
          size="small"
          variant="outlined"
          data-testid="macro-copy"
          onClick={() => {
            ui.copy(macrosToText([macro]))
          }}
        >
          Copy as text
        </Button>
      </Stack>
      <GameVersion store={store} set={set} cell={cell} page={page} file={file} clash={clash} />
      {mode === 'move' && <MoveForm store={store} set={set} cell={cell} page={page} view={view} other={other} moves={moves} onCancel={edit} />}
      <AlsoOn store={store} set={set} cell={cell} page={page} macro={macro} />
    </Stack>
  )
  return <MacroEditor key={macro.id} store={store} macro={macro} focusName={focusName} top={top} />
}

/** An empty button: a new macro made right on it, or one of the library's put there. */
interface EmptyProps extends Picked {
  file: CharacterFileMacros
  clash: boolean
  files: readonly CharacterFileMacros[]
  onFresh: (macroId: string) => void
}

function EmptyPane({ store, file, clash, files, set, cell, page, onFresh }: EmptyProps): JSX.Element {
  const create = (): void => {
    const made = placeNewMacro(store.library, set.id, cell.slot)
    if (made.macro === null) return
    store.change(() => made.library)
    onFresh(made.macro.id)
  }
  return (
    <Stack spacing={1.5} data-testid="macro-panel-add">
      <Typography variant="subtitle1" data-testid="macro-panel-where">
        Add to page {page}, button {cell.button}
      </Typography>
      <GameVersion store={store} set={set} cell={cell} page={page} file={file} clash={clash} />
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Button size="small" variant="contained" onClick={create} data-testid="macro-slot-new">
          New macro
        </Button>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          or pick one of yours:
        </Typography>
      </Stack>
      <MacroPicker
        store={store}
        files={files}
        onPick={(id) => {
          store.change((current) => assignSlot(current, set.id, cell.slot, id))
        }}
      />
    </Stack>
  )
}

interface PanelProps {
  store: MacroStore
  /** Every character file of the game folder: where the pick list says a macro sits. */
  files: readonly CharacterFileMacros[]
  /** The loadout whose button is picked (the first one when none is). */
  view: LoadoutView
  /** The other loadout on screen; null when there is one. */
  other: LoadoutView | null
  moves: ButtonMoves
  /** What is said while no button is picked. */
  hint: string
  /** The macro New just made, or Edit just asked for: its name box takes the focus once. */
  fresh: string | null
  /** Counts the Edit clicks: each one opens the editor afresh, whatever the panel was showing. */
  edits: number
  onFresh: (macroId: string) => void
}

export function ButtonPanel({ store, files, view, other, moves, hint, fresh, edits, onFresh }: PanelProps): JSX.Element {
  const { file, set, page, cell } = view
  let body: JSX.Element
  if (cell === null) body = <Quiet testid="macro-panel-hint">{hint}</Quiet>
  else {
    const picked = { store, file, files, set, cell, page, clash: view.clashes.includes(cell.slot) }
    const key = `${set.id} ${cell.slot}`
    if (cell.macro === null) body = <EmptyPane key={key} {...picked} onFresh={onFresh} />
    else body = <FilledPane key={`${key} ${String(edits)}`} {...picked} macro={cell.macro} view={view} other={other} moves={moves} focusName={cell.macro.id === fresh} />
  }
  return (
    <Paper variant="outlined" sx={{ p: 1.5, minWidth: 0 }} data-testid="macro-panel">
      {body}
    </Paper>
  )
}
