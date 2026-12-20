// macros/MacrosView.tsx — the Macros tab (fork #11). Two sections over one library the app keeps
// for itself: Characters (pick a character, click a button to edit it, press Send) and Library
// (every macro: search, tag, paste in, delete); and Reference (commands, AA ids, the rules; #12).
//
// Every character file of the game folder gets its own buttons the first time the tab sees it,
// made from what the game holds. Nothing reaches the game until Send
// (docs/community/plans/2026-11-20-macro-editor.md, "Character-first flow").

import { type JSX, useEffect, useState } from 'react'
import { Alert, Box, Stack, Tab, Typography } from '@mui/material'
import { SectionTabs } from '../../components/SectionTabs'
import { AreaTitle } from '../../components/AreaTitle'
import { historyKey } from '@shared/macros/history'
import { characterLoadout } from '@shared/macros/characters'
import { mergeGameFiles, mergeText } from '@shared/macros/gameMerge'
import { characterFileKey } from '@shared/macros/socials'
import type { CharacterFileMacros } from '@shared/macros/types'
import type { View } from '../../appViews'
import { formatTime } from '../../lib/formatDate'
import { useRawPref } from '../combat/useCombatPrefs'
import { CharactersSection } from './CharactersSection'
import { LibrarySection } from './LibrarySection'
import { FIRST_SPOT, type Spot } from './loadoutView'
import { ReferenceSection } from './ReferenceSection'
import { Quiet } from './macroParts'
import { useBuiltInsAsk } from './builtInsAsk'
import { type MacroSection, macroSection } from './macroSection'
import { MacroUiProvider } from './macroUi'
import { useGameFiles, type GameFilesState } from './useGameFiles'
import { useMacroLibrary, type MacroStore } from './useMacroLibrary'
import { useHistoryState } from '../../lib/useViewHistory'

const SECTION_KEY = 'eq.macros.section'
/** The character last picked (shared `characterFileKey`). */
const CHARACTER_KEY = 'eq.macros.character'

const NO_FILES: readonly CharacterFileMacros[] = []

function Footer({ game, saveFailed }: { game: GameFilesState; saveFailed: boolean }): JSX.Element {
  return (
    <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'space-between', flexShrink: 0, pt: 1 }}>
      <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="macros-read-at">
        {game.readAt === null ? 'Game files not read yet' : `Game files read ${formatTime(game.readAt)}`}
      </Typography>
      {saveFailed && (
        <Typography variant="caption" sx={{ color: 'warning.main' }} data-testid="macros-save-failed">
          The last change was not saved.
        </Typography>
      )}
    </Stack>
  )
}

/**
 * The game's macros are simply there: whenever the game files or the library arrive, each read is
 * merged into the characters' buttons (gameMerge.ts). Returns the one line said when something
 * was brought in (null when nothing was, or once dismissed) and its dismiss.
 */
function useGameLayouts(store: MacroStore | null, game: GameFilesState): [string | null, () => void] {
  const [line, setLine] = useState<string | null>(null)
  const library = store?.library ?? null
  const absorb = store?.absorb
  const files = game.reply?.files
  useEffect(() => {
    if (library === null || absorb === undefined || files === undefined) return
    const made = mergeGameFiles(library, files)
    if (made.library === library) return
    // Not an Undo step: it is the game's doing, not the player's.
    absorb(files)
    const text = mergeText(made.report)
    if (text !== null) setLine(text)
  }, [library, absorb, files])
  return [
    line,
    () => {
      setLine(null)
    }
  ]
}

/** A key press that belongs to a text box (its own undo must keep working) or to an open dialog. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target.closest('input, textarea, select, [role="dialog"]') !== null
}

/** Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) undo and redo while the tab is open and no text box has the focus. */
function useHistoryKeys(store: MacroStore | null): void {
  const undo = store?.undo
  const redo = store?.redo
  useEffect(() => {
    if (undo === undefined || redo === undefined) return undefined
    const onKey = (e: KeyboardEvent): void => {
      const action = historyKey(e)
      if (action === null || isTyping(e.target)) return
      e.preventDefault()
      if (action === 'undo') undo()
      else redo()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [undo, redo])
}

interface SectionsProps {
  store: MacroStore
  game: GameFilesState
  section: MacroSection
  onSection: (section: MacroSection) => void
}

/** The two sections. What is picked in each is kept here, so a section switch does not lose it. */
function Sections({ store, game, section, onSection }: SectionsProps): JSX.Element {
  // the open macro and the button spot ride the history entry a link leaves (lib/viewHistory.ts)
  const [macroId, setMacroId] = useHistoryState<string | null>('macros', 'macro', null)
  const [fileKey, setFileKey] = useRawPref(CHARACTER_KEY)
  const [spot, setSpot] = useHistoryState<Spot>('macros', 'spot', FIRST_SPOT)
  const [besideSpot, setBesideSpot] = useHistoryState<Spot>('macros', 'besideSpot', FIRST_SPOT)
  /** Library macros waiting to be put on buttons of a character, the next one first. */
  const [placing, setPlacing] = useState<string[]>([])
  /** The built-ins offered over the picked character's buttons (the Exports menu's "Add as in-game buttons"). */
  const [offer, setOffer] = useState(false)
  const files = game.reply?.files ?? NO_FILES
  useBuiltInsAsk(game.reply !== null, (ask) => {
    const file = ask.character === null || ask.server === null ? null : characterLoadout(files, ask.character, ask.server)
    if (file !== null) {
      setFileKey(characterFileKey(file))
      setSpot(FIRST_SPOT)
    }
    setPlacing([])
    setOffer(true)
    if (section !== 'characters') onSection('characters')
  })
  if (section === 'reference') return <ReferenceSection />
  if (section === 'library') {
    return (
      <LibrarySection
        store={store}
        files={files}
        selected={macroId}
        onSelect={setMacroId}
        onPlace={(id) => {
          setPlacing([id])
          onSection('characters')
        }}
      />
    )
  }
  return (
    <CharactersSection
      store={store}
      game={game}
      selected={fileKey}
      onSelect={(key) => {
        setFileKey(key)
        setSpot(FIRST_SPOT)
      }}
      spot={spot}
      onSpot={setSpot}
      besideSpot={besideSpot}
      onBesideSpot={setBesideSpot}
      placing={placing.at(0) ?? null}
      onPlaced={() => {
        setPlacing((queue) => queue.slice(1))
      }}
      onPlaceCancel={() => {
        setPlacing([])
      }}
      offer={offer}
      onOfferClose={() => {
        setOffer(false)
      }}
      onPlaceAll={setPlacing}
    />
  )
}

function MacrosView(): JSX.Element {
  const { store, loadFailed, saveFailed } = useMacroLibrary()
  const game = useGameFiles()
  const [rawSection, setRawSection] = useRawPref(SECTION_KEY)
  const section = macroSection(rawSection)
  const [broughtIn, dismissBroughtIn] = useGameLayouts(store, game)
  useHistoryKeys(store)
  const open = (next: MacroSection): void => {
    setRawSection(next)
    // The game's files are read fresh each time the section is opened.
    if (next === 'characters') game.reload()
  }
  return (
    <Box data-testid="macros-view" sx={{ height: '100%', display: 'flex', flexDirection: 'column', p: 2, minHeight: 0 }}>
      <AreaTitle title="Macros" caption="Pick a character, click a button to edit it, then send." />
      <SectionTabs
        value={section}
        onChange={(_e, next: MacroSection) => {
          open(next)
        }}
        sx={{ mb: 1.5 }}
      >
        <Tab value="characters" label="Characters" data-testid="macros-tab-characters" />
        <Tab value="library" label="Library" data-testid="macros-tab-library" />
        <Tab value="reference" label="Reference" data-testid="macros-tab-reference" />
      </SectionTabs>
      {broughtIn !== null && (
        <Alert severity="info" onClose={dismissBroughtIn} sx={{ flexShrink: 0, mb: 1.5 }} data-testid="macros-brought-in">
          {broughtIn}
        </Alert>
      )}
      <Box sx={{ flexGrow: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {loadFailed && <Quiet testid="macros-load-failed">The macro library could not be loaded. Restart the app to try again.</Quiet>}
        {store !== null && (
          <MacroUiProvider library={store.library}>
            <Sections store={store} game={game} section={section} onSection={open} />
          </MacroUiProvider>
        )}
      </Box>
      <Footer game={game} saveFailed={saveFailed} />
    </Box>
  )
}

/** The Macros tab: nothing on any other view. Not keyed by character: the library is the app's. */
export function MacrosTab({ view }: { view: View }): JSX.Element | null {
  return view === 'macros' ? <MacrosView /> : null
}
