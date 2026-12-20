// macros/CharactersSection.tsx — the Characters section: pick a character, click a button to edit
// it, press Send. Top to bottom: the characters found in the game folder, what a drag does with Side by
// side and Undo, the pages, the page's twelve buttons with the picked one beside them (ButtonPanel.tsx)
// and the library to drag from or search (LibraryShelf.tsx, ButtonSearch.tsx), the game's hotbars folded
// under them (HotbarsView.tsx), and the bar that says whether the buttons match the game, sends them or
// discards them (GameFileSend.tsx). Side by side shows two loadouts (LoadoutPane.tsx).

import { type JSX, type ReactNode, useState } from 'react'
import { Alert, Box, Button, Stack } from '@mui/material'
import { changesText } from '@shared/macros/buttons'
import { besideLoadout } from '@shared/macros/characters'
import { findMacro } from '@shared/macros/library'
import { chosenSet } from '@shared/macros/sets'
import { characterFileKey, parseSlotKey } from '@shared/macros/socials'
import type { CharacterFileMacros, GameFilesReason, MacroSet } from '@shared/macros/types'
import { Tooltip } from '../../lib/Tooltip'
import { useRawPref } from '../combat/useCombatPrefs'
import { BuiltInsOffer } from './BuiltIns'
import { ButtonPanel } from './ButtonPanel'
import { shelfPickId, useShelfPlacing } from './ButtonSearch'
import { DragHint, useButtonDrag } from './buttonDrag'
import { CharacterPicker } from './CharacterPicker'
import { LibraryShelf } from './LibraryShelf'
import { type Desk, LoadoutButtons, LoadoutSide, LoadoutTools, PageRow, PaneGameBar, PaneHotbars, PaneSelection, usePane } from './LoadoutPane'
import { FIRST_SPOT, type LoadoutView, type Spot, loadoutView } from './loadoutView'
import { Quiet, UndoRedo } from './macroParts'
import { useMacroUi } from './macroUi'
import { type GoTo, useButtonMoves } from './useButtonMoves'
import type { GameFilesState } from './useGameFiles'
import type { MacroStore } from './useMacroLibrary'

/** '1' while two loadouts are shown. */
const SIDE_BY_SIDE_KEY = 'eq.macros.sideBySide'
/** The second loadout last picked (shared `characterFileKey`). */
const BESIDE_KEY = 'eq.macros.beside'

const NO_FOLDER: Record<GameFilesReason, string> = {
  'no-log': 'No game folder found yet. Set the EverQuest install folder in Preferences, then read again.',
  unreadable: 'The game folder could not be read. Check the EverQuest install folder in Preferences, then read again.'
}

interface CharactersProps {
  store: MacroStore
  game: GameFilesState
  /** The picked file's key (shared `characterFileKey`); the first file when it names none. */
  selected: string | null
  onSelect: (key: string) => void
  spot: Spot
  onSpot: (spot: Spot) => void
  /** The same for the second loadout of Side by side. At most one of the two has a button picked. */
  besideSpot: Spot
  onBesideSpot: (spot: Spot) => void
  /** A library macro waiting to be put on a button ("Put on a button..." in the Library). */
  placing: string | null
  onPlaced: () => void
  /** Stop placing: the macros still waiting stay in the library. */
  onPlaceCancel: () => void
  /** The built-ins are offered over the buttons ("Add as in-game buttons" in the Exports menu). */
  offer: boolean
  onOfferClose: () => void
  /** Put these library macros on buttons the player clicks, one after another. */
  onPlaceAll: (ids: string[]) => void
}

/** Why there is no character to show: still reading, no folder, or a folder with no character file. */
function listStatus(game: GameFilesState): string {
  const { reply } = game
  if (reply === null) return 'Reading the game folder.'
  if (reply.gameFolder === null) return NO_FOLDER[reply.reason ?? 'unreadable']
  return 'No character file in the game folder yet. Log in to a character once, then read again.'
}

function NoCharacters({ game }: { game: GameFilesState }): JSX.Element {
  return (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Quiet testid="macro-files-status">{listStatus(game)}</Quiet>
      {game.reply !== null && (
        <Button size="small" variant="outlined" onClick={game.reload} disabled={game.reading} data-testid="macro-files-reload">
          Read again
        </Button>
      )}
    </Stack>
  )
}

/** The buttons, the picked one's panel and the library: three columns wide, the library under the buttons narrower. */
const BUTTONS_SX = {
  display: 'grid',
  gap: 2,
  alignItems: 'start',
  gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(340px, 440px)', xl: 'minmax(0, 1fr) minmax(340px, 440px) auto' },
  gridTemplateAreas: { xs: '"grid" "shelf" "panel"', md: '"grid panel" "shelf panel"', xl: '"grid panel shelf"' },
  gridTemplateRows: { md: 'auto 1fr', xl: 'auto' }
} as const

/** The same round two loadouts: the panel and the library under them, in a column beside them on a very wide window. */
const SIDES_SX = {
  display: 'grid',
  gap: 2,
  alignItems: 'start',
  gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 300px', xl: 'minmax(0, 1fr) 400px' },
  gridTemplateAreas: { xs: '"sides" "panel" "shelf"', md: '"sides sides" "panel shelf"', xl: '"sides panel" "sides shelf"' },
  gridTemplateRows: { xl: 'auto 1fr' }
} as const

const SCROLL_SX = { flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' } as const

/** What the panel beside the buttons says while none is open. */
function panelHint(selecting: boolean, none: boolean): string {
  if (selecting) return 'Click buttons to select them, on any page.'
  return none ? 'No macros yet. Click a button to add one, or use Copy from character.' : 'Click a button to edit it.'
}

interface ShelfAreaProps {
  store: MacroStore
  open: boolean
  onOpen: (open: boolean) => void
  selecting: boolean
  fill?: boolean
  onPlaceAll: (ids: string[]) => void
}

/** The library beside the buttons; a clicked row is placed like the Library's "Put on a button...". */
function ShelfArea({ store, open, onOpen, selecting, fill, onPlaceAll }: ShelfAreaProps): JSX.Element {
  return (
    <Box sx={{ gridArea: 'shelf', minWidth: 0 }}>
      <LibraryShelf
        store={store}
        open={open}
        onOpen={onOpen}
        disabled={selecting}
        fill={fill}
        onPick={(row) => {
          const id = selecting ? null : shelfPickId(store, row)
          if (id !== null) onPlaceAll([id])
        }}
      />
    </Box>
  )
}

/** A library macro is waiting for a button: say so, with Cancel. */
function PlacingAlert({ name, onCancel }: { name: string; onCancel: () => void }): JSX.Element {
  return (
    <Alert
      severity="info"
      data-testid="macro-placing"
      action={
        <Button color="inherit" size="small" onClick={onCancel} data-testid="macro-placing-cancel">
          Cancel
        </Button>
      }
    >
      Click a button to put {name === '' ? 'the macro' : name} on it.
    </Alert>
  )
}

interface WorkProps {
  desk: Desk
  /** What the built-ins' offer shows over the buttons, if it is asked for. */
  offer: ReactNode
  panel: (hint: string) => JSX.Element
  shelf: { open: boolean; onOpen: (open: boolean) => void; onPlaceAll: (ids: string[]) => void }
}

/** Neither the loadout's layout nor its game file holds a macro. */
function holdsNothing(view: LoadoutView): boolean {
  return view.changes.macros.length === 0 && view.file.macros.length === 0
}

/** One loadout at full width: its pages, the page's buttons, the picked button beside them, and the game bar. */
function OneLoadout({ desk, view, offer, panel, shelf }: WorkProps & { view: LoadoutView }): JSX.Element {
  const pane = usePane(desk, view)
  const props = { desk, view, other: null, pane }
  const selecting = pane.selection.on
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} data-testid="macro-file-detail">
      <Box sx={SCROLL_SX}>
        <Stack spacing={1.5}>
          <PageRow
            tabs={view.tabs}
            page={view.page}
            onPage={(page) => {
              desk.goTo(view.set.id, page, null)
            }}
          >
            <LoadoutTools {...props} />
          </PageRow>
          <PaneSelection {...props} />
          {offer}
          <Box sx={BUTTONS_SX}>
            <Box sx={{ gridArea: 'grid', minWidth: 0 }}>
              <LoadoutButtons {...props} />
            </Box>
            <ShelfArea store={desk.store} {...shelf} selecting={selecting} />
            <Box sx={{ gridArea: 'panel', minWidth: 0 }}>{panel(panelHint(selecting, holdsNothing(view)))}</Box>
          </Box>
          <PaneHotbars {...props} />
        </Stack>
      </Box>
      <PaneGameBar {...props} />
    </Box>
  )
}

interface SidesProps extends WorkProps {
  left: LoadoutView
  right: LoadoutView
  onLeft: (fileKey: string) => void
  onRight: (fileKey: string) => void
}

/** Two loadouts beside each other, one over the other in a narrow window; the picked button's panel and the library under them, or beside them on a very wide one. */
function SideBySide({ desk, offer, panel, shelf, left, right, onLeft, onRight }: SidesProps): JSX.Element {
  return (
    <Box sx={SCROLL_SX} data-testid="macro-side-by-side">
      <Box sx={SIDES_SX}>
        <Box sx={{ gridArea: 'sides', display: 'grid', gap: 1.5, alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
          <LoadoutSide key={`left ${left.file.file}`} desk={desk} view={left} other={right} label="First loadout" testid="macro-side-left" onPick={onLeft}>
            {offer}
          </LoadoutSide>
          <LoadoutSide key={`right ${right.file.file}`} desk={desk} view={right} other={left} label="Second loadout" testid="macro-side-right" onPick={onRight} />
        </Box>
        <Box sx={{ gridArea: 'panel', minWidth: 0 }}>{panel(panelHint(false, holdsNothing(left) && holdsNothing(right)))}</Box>
        <ShelfArea store={desk.store} {...shelf} selecting={false} fill />
      </Box>
    </Box>
  )
}

interface TopRowProps {
  desk: Desk
  /** The second loadout on screen; null when there is one. */
  beside: LoadoutView | null
  /** There is another loadout to show. */
  canOpen: boolean
  onOpen: (open: boolean) => void
}

/** Over the buttons: Side by side, Undo, and what a drag does. At the left, over the buttons they act on: at the far right
 *  of a wide window nobody sees them (owner, 2026-12-16). The hint's words change during a drag, so it stands last. */
function TopRow({ desk, beside, canOpen, onOpen }: TopRowProps): JSX.Element {
  const ui = useMacroUi()
  const toggle = (): void => {
    // Its changes are kept, but out of sight: say so.
    if (beside !== null && beside.changes.total > 0) ui.notify(`${beside.name}: ${changesText(beside.changes.total)}. Pick it above to send.`)
    onOpen(beside === null)
  }
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
      <Tooltip title={canOpen ? 'Show a second loadout beside this one, to drag or copy macros between them.' : 'No other character or loadout in the game folder.'}>
        <span>
          <Button size="small" variant="outlined" disabled={!canOpen} onClick={toggle} data-testid="macro-side-toggle">
            {beside === null ? 'Side by side' : 'Close side by side'}
          </Button>
        </span>
      </Tooltip>
      <UndoRedo store={desk.store} />
      <DragHint library={desk.store.library} drag={desk.drag} />
    </Stack>
  )
}

interface BenchProps extends Omit<CharactersProps, 'selected'> {
  files: CharacterFileMacros[]
  main: { file: CharacterFileMacros; set: MacroSet }
  /** The second loadout, when it is on screen. */
  second: { file: CharacterFileMacros; set: MacroSet } | null
  canOpen: boolean
  onSideBySide: (open: boolean) => void
  onSecond: (fileKey: string) => void
  /** The hotbars under the buttons are open; kept while another character is picked. */
  hotbars: boolean
  onHotbars: (open: boolean) => void
  /** The library beside the buttons is open; kept while another character is picked. */
  shelf: boolean
  onShelf: (open: boolean) => void
}

/** The loadout or two on screen, and what they share: the picked button, a drag, the library, Undo. */
function Bench(props: BenchProps): JSX.Element {
  const { store, game, files, main, second, spot, onSpot, besideSpot, onBesideSpot } = props
  /** The macro whose name box takes the focus once (New, or Edit), and how often Edit was clicked. */
  const [fresh, setFresh] = useState<string | null>(null)
  const [edits, setEdits] = useState(0)
  const { library } = store
  const left = loadoutView(library, main.file, main.set, spot)
  const right = second === null ? null : loadoutView(library, second.file, second.set, besideSpot)
  const goTo: GoTo = (setId, page, slot) => {
    setFresh(null)
    const inMain = setId === main.set.id
    ;(inMain ? onSpot : onBesideSpot)({ page, slot })
    // One button is picked at a time, on either side.
    if (slot === null || right === null) return
    if (inMain) onBesideSpot({ page: right.page, slot: null })
    else onSpot({ page: left.page, slot: null })
  }
  const moves = useButtonMoves(store, right === null ? [left] : [left, right], goTo)
  const shelfPlacing = useShelfPlacing(store, (at) => {
    goTo(at.setId, parseSlotKey(at.slot)?.page ?? left.page, at.slot)
  })
  const toPlace = findMacro(library, props.placing)
  const desk: Desk = {
    store,
    game,
    files,
    goTo,
    drag: useButtonDrag((move) => {
      shelfPlacing.close()
      moves.run(move)
    }),
    moves,
    shelfPlacing,
    toPlace,
    onPlaced: props.onPlaced,
    onEdit: (macro) => {
      setFresh(macro.id)
      setEdits((n) => n + 1)
    },
    hotbars: props.hotbars,
    onHotbars: props.onHotbars
  }
  const [picked, other] = right !== null && right.cell !== null ? [right, left] : [left, right]
  const work: WorkProps = {
    desk,
    offer: props.offer && toPlace === null && (
      <BuiltInsOffer
        store={store}
        file={main.file}
        set={main.set}
        onPlaceAll={props.onPlaceAll}
        onGo={(page, slot) => {
          goTo(main.set.id, page, slot)
        }}
        onClose={props.onOfferClose}
      />
    ),
    panel: (hint) => <ButtonPanel store={store} files={files} view={picked} other={other} moves={moves} hint={hint} fresh={fresh} edits={edits} onFresh={setFresh} />,
    shelf: { open: props.shelf, onOpen: props.onShelf, onPlaceAll: props.onPlaceAll }
  }
  return (
    <Stack spacing={1.5} sx={{ flexGrow: 1, minHeight: 0 }}>
      <TopRow desk={desk} beside={right} canOpen={props.canOpen} onOpen={props.onSideBySide} />
      {toPlace !== null && <PlacingAlert name={toPlace.name} onCancel={props.onPlaceCancel} />}
      {right === null ? (
        <OneLoadout key={main.file.file} {...work} view={left} />
      ) : (
        <SideBySide {...work} left={left} right={right} onLeft={props.onSelect} onRight={props.onSecond} />
      )}
      {shelfPlacing.view}
    </Stack>
  )
}

export function CharactersSection(props: CharactersProps): JSX.Element {
  const { store, game, selected, onSelect, onBesideSpot } = props
  const [hotbars, setHotbars] = useState(false)
  const [shelf, setShelf] = useState(true)
  const [sideBySide, setSideBySide] = useRawPref(SIDE_BY_SIDE_KEY)
  const [besideKey, setBesideKey] = useRawPref(BESIDE_KEY)
  const files = game.reply?.files ?? []
  const picked = files.find((f) => characterFileKey(f) === selected) ?? files.at(0) ?? null
  if (picked === null) return <NoCharacters game={game} />
  const set = chosenSet(store.library, characterFileKey(picked))
  const beside = besideLoadout(files, picked, besideKey)
  const besideSet = beside === null ? null : chosenSet(store.library, characterFileKey(beside))
  const second = sideBySide === '1' && beside !== null && besideSet !== null ? { file: beside, set: besideSet } : null
  const pickSecond = (key: string): void => {
    setBesideKey(key)
    onBesideSpot(FIRST_SPOT)
  }
  const pick = (key: string): void => {
    // The loadout already on the other side: the two change places.
    if (second !== null && key === characterFileKey(second.file)) pickSecond(characterFileKey(picked))
    onSelect(key)
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, gap: 1.5 }}>
      {/* Side by side, each side has its own list of loadouts. */}
      {(second === null || set === null) && <CharacterPicker store={store} files={files} picked={picked} onSelect={pick} />}
      {set === null ? (
        <Quiet testid="macro-file-loading">Reading this character&apos;s macros.</Quiet>
      ) : (
        <Bench
          {...props}
          files={files}
          main={{ file: picked, set }}
          second={second}
          canOpen={beside !== null}
          onSideBySide={(open) => {
            setSideBySide(open ? '1' : null)
            // Kept by name from here on: a read that finds another loadout newer must not change the side.
            if (open && beside !== null) setBesideKey(characterFileKey(beside))
            onBesideSpot(FIRST_SPOT)
          }}
          onSelect={pick}
          onSecond={pickSecond}
          hotbars={hotbars}
          onHotbars={setHotbars}
          shelf={shelf}
          onShelf={setShelf}
        />
      )}
    </Box>
  )
}
