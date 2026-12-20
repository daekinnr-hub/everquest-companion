// macros/LoadoutPane.tsx — one loadout's pages, tools, buttons and what can be done with them. The
// Characters section shows one at full width, or two side by side (fork #32), each with its own game file
// and so its own changes, Review and send, and Discard.

import { type JSX, type ReactNode, type RefObject, useRef } from 'react'
import { ListSubheader, MenuItem, Paper, Stack, Tab, Tabs, TextField } from '@mui/material'
import type { PageTab } from '@shared/macros/buttons'
import { discardChanges } from '@shared/macros/gameMerge'
import { groupTargets, heldSelection, usedButtons, usedText } from '@shared/macros/groups'
import { assignSlot } from '@shared/macros/sets'
import { characterFileKey } from '@shared/macros/socials'
import type { CharacterFileMacros, Macro } from '@shared/macros/types'
import { ButtonActions } from './ButtonActions'
import { ButtonGrid } from './ButtonGrid'
import type { ShelfPlacing } from './ButtonSearch'
import { SelectToggle, type Selection, SelectionBar, useSelection } from './ButtonSelection'
import type { ButtonDrag } from './buttonDrag'
import { GameBar, GameFileTools, SideGameStatus } from './GameFileSend'
import { HotbarsPanel } from './HotbarsView'
import { CopyFromCharacter, LayoutsMenu } from './LayoutsMenu'
import type { LoadoutView } from './loadoutView'
import { GroupsButton } from './TagGroups'
import type { ButtonMoves, GoTo } from './useButtonMoves'
import type { GameFilesState } from './useGameFiles'
import { type GameWriter, useGameWriter } from './useGameWriter'
import type { MacroStore } from './useMacroLibrary'

/** What every loadout on screen works with. */
export interface Desk {
  store: MacroStore
  game: GameFilesState
  files: CharacterFileMacros[]
  goTo: GoTo
  drag: ButtonDrag
  moves: ButtonMoves
  /** The search and the drop choice of the library, on whichever button they are open. */
  shelfPlacing: ShelfPlacing
  /** A library macro waiting for a click on a button. */
  toPlace: Macro | null
  onPlaced: () => void
  onEdit: (macro: Macro) => void
  /** The hotbars under the buttons are open. */
  hotbars: boolean
  onHotbars: (open: boolean) => void
}

export interface PaneProps {
  desk: Desk
  view: LoadoutView
  /** The other loadout on screen; null when there is one. */
  other: LoadoutView | null
}

/** What a loadout on screen keeps for itself: its send, its selected buttons, its grid. */
export interface PaneState {
  writer: GameWriter
  selection: Selection
  selected: string[]
  gridRef: RefObject<HTMLDivElement | null>
}

export function usePane(desk: Desk, view: LoadoutView): PaneState {
  const writer = useGameWriter(view.file.file, desk.game.reload)
  const selection = useSelection()
  const gridRef = useRef<HTMLDivElement>(null)
  return { writer, selection, selected: heldSelection(desk.store.library, view.set, selection.slots), gridRef }
}

/** "Page 2" to "Page 10", each with how many of its buttons are filled, and the loadout's tools right after them. */
export function PageRow({ tabs, page, onPage, children }: { tabs: PageTab[]; page: number; onPage: (page: number) => void; children?: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', '& > button, & > span': { flexShrink: 0, whiteSpace: 'nowrap' } }}>
      <Tabs
        value={page}
        variant="scrollable"
        scrollButtons="auto"
        onChange={(_e, next: number) => {
          onPage(next)
        }}
        sx={{ minHeight: 32, minWidth: 0, '& .MuiTab-root': { minHeight: 32, py: 0.5, minWidth: 0 } }}
      >
        {tabs.map((t) => (
          <Tab key={t.page} value={t.page} label={t.filled > 0 ? `Page ${String(t.page)} (${String(t.filled)})` : `Page ${String(t.page)}`} data-testid="macro-set-page" />
        ))}
      </Tabs>
      {children}
    </Stack>
  )
}

/** Select, Groups, Copy from character and Layouts, for one loadout. */
export function LoadoutTools({ desk, view, pane }: PaneProps & { pane: PaneState }): JSX.Element {
  const { store, game, files, toPlace, goTo } = desk
  const { file, set, page, changes } = view
  const { selection } = pane
  return (
    <>
      <SelectToggle
        selection={selection}
        // While a macro waits for a button, selecting cannot begin; it can always be left.
        disabled={toPlace !== null && !selection.on}
        onStart={() => {
          goTo(set.id, page, null)
        }}
      />
      <GroupsButton store={store} set={set} disabled={selection.on || toPlace !== null} />
      <CopyFromCharacter store={store} game={game} file={file} files={files} set={set} macros={changes.macros} />
      <LayoutsMenu store={store} game={game} file={file} files={files} set={set} macros={changes.macros} />
    </>
  )
}

/** The bar over the buttons while several are being selected. */
export function PaneSelection({ desk, view, pane }: PaneProps & { pane: PaneState }): JSX.Element | null {
  const { selection, selected } = pane
  if (!selection.on) return null
  return (
    <SelectionBar
      store={desk.store}
      file={view.file}
      files={desk.files}
      set={view.set}
      page={view.page}
      selection={selection}
      selected={selected}
      onDelete={() => {
        desk.moves.remove(view.set.id, selected)
        selection.clear()
      }}
    />
  )
}

/** The page's buttons, and over them what can be done with the picked one. */
export function LoadoutButtons({ desk, view, other, pane }: PaneProps & { pane: PaneState }): JSX.Element {
  const { store, goTo, shelfPlacing, toPlace } = desk
  const { set, page, cells, cell } = view
  const { selection, selected, gridRef } = pane
  const pick = (slot: string, anchor: HTMLElement): void => {
    if (selection.on) {
      selection.toggle(slot)
      return
    }
    goTo(set.id, page, slot)
    const empty = cells.find((c) => c.slot === slot)?.macro === null
    if (toPlace === null && empty) shelfPlacing.search({ setId: set.id, slot }, anchor)
    else shelfPlacing.close()
    if (toPlace === null) return
    store.change((current) => assignSlot(current, set.id, slot, toPlace.id))
    desk.onPlaced()
  }
  return (
    <div ref={gridRef}>
      <ButtonActions
        store={store}
        view={view}
        other={other}
        moves={desk.moves}
        onEdit={desk.onEdit}
        onDelete={(slot) => {
          desk.moves.remove(set.id, [slot])
          // Delete greys out with the macro gone: the keyboard goes on from its button.
          gridRef.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)?.focus()
        }}
      />
      <ButtonGrid
        setId={set.id}
        buttons={cells}
        selected={cell?.slot ?? null}
        clashes={view.clashes}
        checked={selection.on ? selected : null}
        hotbars={view.file.hotbars}
        drag={desk.drag}
        onPick={pick}
        onDropMacro={shelfPlacing.drop}
      />
    </div>
  )
}

/** The game's hotbars for this loadout; a macro button on one shows the button it fires. */
export function PaneHotbars({ desk, view, pane }: PaneProps & { pane: PaneState }): JSX.Element {
  return (
    <HotbarsPanel
      file={view.file}
      open={desk.hotbars}
      onOpen={desk.onHotbars}
      onGo={(page, slot) => {
        desk.goTo(view.set.id, page, slot)
        pane.gridRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }}
    />
  )
}

/** Whether this loadout matches its game file, and its own Review and send: the bar under one loadout, or a side's row. */
export function PaneGameBar({ desk, view, other, pane }: PaneProps & { pane: PaneState }): JSX.Element {
  const { file, changes, clashes } = view
  const status = {
    file,
    changes,
    clashes,
    writer: pane.writer,
    onDiscard: () => {
      desk.store.change((current) => discardChanges(current, characterFileKey(file), file.macros))
    }
  }
  return other === null ? <GameBar {...status} game={desk.game} /> : <SideGameStatus {...status} />
}

interface PickProps {
  desk: Desk
  view: LoadoutView
  other: LoadoutView
  label: string
  onPick: (fileKey: string) => void
}

/** Which loadout a side shows: every one in the game folder but the one on the other side. */
function LoadoutPick({ desk, view, other, label, onPick }: PickProps): JSX.Element {
  const { library } = desk.store
  return (
    <TextField
      select
      size="small"
      fullWidth
      label={`${label} · ${usedText(usedButtons(library, view.set))}`}
      value={characterFileKey(view.file)}
      onChange={(e) => {
        onPick(e.target.value)
      }}
      data-testid="macro-side-pick"
      slotProps={{ select: { renderValue: () => view.name } }}
    >
      {groupTargets(library, desk.files, characterFileKey(other.file)).map((g) => [
        <ListSubheader key={g.key} sx={{ lineHeight: 2, pointerEvents: 'none' }}>
          {g.character} ({g.server})
        </ListSubheader>,
        ...g.targets.map((t) => (
          <MenuItem key={t.fileKey} value={t.fileKey} data-testid="macro-side-option">
            {t.label}
          </MenuItem>
        ))
      ])}
    </TextField>
  )
}

interface SideProps extends PaneProps {
  other: LoadoutView
  label: string
  testid: string
  onPick: (fileKey: string) => void
  /** What stands over the buttons (the built-ins' offer). */
  children?: ReactNode
}

/** One of the two loadouts shown side by side, with all that one at full width has. */
export function LoadoutSide({ label, testid, onPick, children, ...props }: SideProps): JSX.Element {
  const { desk, view, other } = props
  const pane = usePane(desk, view)
  return (
    <Paper variant="outlined" sx={{ p: 1, pt: 1.5, minWidth: 0 }} data-testid={testid} aria-label={view.name}>
      <Stack spacing={1}>
        <LoadoutPick desk={desk} view={view} other={other} label={label} onPick={onPick} />
        <PaneGameBar {...props} pane={pane} />
        <PageRow
          tabs={view.tabs}
          page={view.page}
          onPage={(page) => {
            desk.goTo(view.set.id, page, null)
          }}
        />
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <LoadoutTools {...props} pane={pane} />
        </Stack>
        <PaneSelection {...props} pane={pane} />
        {children}
        <LoadoutButtons {...props} pane={pane} />
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <GameFileTools file={view.file} writer={pane.writer} game={desk.game} />
        </Stack>
        <PaneHotbars {...props} pane={pane} />
      </Stack>
    </Paper>
  )
}
