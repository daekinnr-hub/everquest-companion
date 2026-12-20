// macros/BuiltIns.tsx — the macros the app ships (shared/macros/builtIns.ts), in two places: the offer over a
// character's buttons that the Exports menu's "Add as in-game buttons" opens (first free buttons, or the player picks
// them), and the Library's Built-in group, where each is added to the library or put on a button like any macro.
// Nothing here writes the game file: that stays Review and send on the bar under the buttons.

import type { JSX } from 'react'
import { Alert, Box, Button, Stack, Typography } from '@mui/material'
import { BUILT_IN_MACROS, type BuiltInMacro, builtInsStatus, builtInsText, builtInsToPlace, ensureBuiltIns, libraryBuiltIn, putBuiltInsOn } from '@shared/macros/builtIns'
import { loadoutLabel, loadoutText } from '@shared/macros/characters'
import { systemMint } from '@shared/macros/library'
import { parseSlotKey } from '@shared/macros/socials'
import type { CharacterFile, MacroSet } from '@shared/macros/types'
import { Tooltip } from '../../lib/Tooltip'
import { ColorMark } from './MacroColor'
import { MONO_SX } from './macroParts'
import { useMacroUi } from './macroUi'
import type { MacroStore } from './useMacroLibrary'

/** A built-in's name, with what it does and what to open first on its hover. */
function BuiltInName({ builtIn }: { builtIn: BuiltInMacro }): JSX.Element {
  return (
    <Tooltip title={builtIn.hover}>
      <Box component="span" sx={{ fontWeight: 600 }} data-testid={`macro-built-in-name-${builtIn.id}`}>
        {builtIn.name}
      </Box>
    </Tooltip>
  )
}

interface OfferProps {
  store: MacroStore
  file: CharacterFile
  /** The character's own layout. */
  set: MacroSet
  /** Put these library macros on buttons the player clicks, one after another (the Library's placing). */
  onPlaceAll: (ids: string[]) => void
  onGo: (page: number, slot: string | null) => void
  onClose: () => void
}

/** "Add as in-game buttons", over the character's buttons: where the built-ins would go, and the two ways to put them. */
export function BuiltInsOffer({ store, file, set, onPlaceAll, onGo, onClose }: OfferProps): JSX.Element {
  const ui = useMacroUi()
  const status = builtInsStatus(store.library, set)
  const where = `${file.character}, ${loadoutText(file, loadoutLabel(store.library, file))}`
  const first = status.landing.at(0)
  const put = (): void => {
    store.change((current) => putBuiltInsOn(current, set.id, systemMint))
    const at = first === undefined ? null : parseSlotKey(first.slot)
    if (at !== null && first !== undefined) onGo(at.page, first.slot)
    ui.notify(`Put ${String(status.landing.length)} on empty buttons. Review and send writes them to the game.`)
    onClose()
  }
  const pick = (): void => {
    const made = builtInsToPlace(store.library, set, systemMint)
    if (made.ids.length === 0) return
    store.change(() => made.library)
    onPlaceAll(made.ids)
    onClose()
  }
  const todo = status.landing.length + status.left.length
  return (
    <Alert
      severity="info"
      onClose={onClose}
      data-testid="macro-built-ins-offer"
      action={
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Button color="inherit" size="small" variant="outlined" disabled={status.landing.length === 0} onClick={put} data-testid="macro-built-ins-put">
            Put on first free buttons
          </Button>
          <Button color="inherit" size="small" disabled={todo === 0} onClick={pick} data-testid="macro-built-ins-pick">
            Pick the buttons
          </Button>
        </Stack>
      }
    >
      <Typography variant="body2">
        Add <BuiltInName builtIn={BUILT_IN_MACROS[0]} /> and <BuiltInName builtIn={BUILT_IN_MACROS[1]} /> to {where}.
      </Typography>
      <Typography variant="body2" data-testid="macro-built-ins-status">
        {builtInsText(status)}
      </Typography>
      <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
        Then Review and send below writes them to the game file. The game must be closed for that; they are on your buttons the next time you log in.
      </Typography>
    </Alert>
  )
}

interface ListProps {
  store: MacroStore
  onSelect: (id: string) => void
  /** Go to the Characters section with a macro ready to put on a button. */
  onPlace: (id: string) => void
}

/** One built-in in the Library: its first command, Add (or Open once it is in the library) and Put on a button. */
function BuiltInRow({ store, builtIn, onSelect, onPlace }: ListProps & { builtIn: BuiltInMacro }): JSX.Element {
  const ui = useMacroUi()
  const have = libraryBuiltIn(store.library, builtIn)
  const ensure = (): string => {
    if (have !== null) return have.id
    const made = ensureBuiltIns(store.library, systemMint, [builtIn])
    store.change(() => made.library)
    return made.ids[0]
  }
  return (
    <Box sx={{ py: 0.5 }} data-testid={`macro-built-in-${builtIn.id}`}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
        <ColorMark color={builtIn.color} />
        <Typography variant="body2" sx={{ flexGrow: 1, minWidth: 0 }} noWrap>
          <BuiltInName builtIn={builtIn} />
        </Typography>
        <Button
          size="small"
          data-testid={`macro-built-in-add-${builtIn.id}`}
          onClick={() => {
            const id = ensure()
            onSelect(id)
            if (have === null) ui.notify(`Added ${builtIn.name} to the library`)
          }}
        >
          {have === null ? 'Add' : 'Open'}
        </Button>
        <Button
          size="small"
          data-testid={`macro-built-in-place-${builtIn.id}`}
          onClick={() => {
            onPlace(ensure())
          }}
        >
          Put on a button...
        </Button>
      </Stack>
      <Typography variant="body2" noWrap sx={{ color: 'text.secondary', ...MONO_SX }}>
        {builtIn.lines.length} commands: {builtIn.lines.at(0)}
      </Typography>
    </Box>
  )
}

/** The Library's Built-in group: the macros the app ships, each ready to add or place like any macro. */
export function BuiltInList(props: ListProps): JSX.Element {
  return (
    <Box data-testid="macro-built-ins">
      <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', lineHeight: 2 }}>
        Built-in
      </Typography>
      {BUILT_IN_MACROS.map((b) => (
        <BuiltInRow key={b.id} builtIn={b} {...props} />
      ))}
    </Box>
  )
}
