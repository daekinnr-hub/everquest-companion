// quests/questProgressSeam.ts — THE ONE SEAM between the Quests tab's screens and the player's
// progress (plan, ticks, pins = favorites; stored per character + server in main) and the log's evidence
// (held items, hand-ins, standings). Everything below QuestsView takes both as props.
//
// PAGE IDS (plan D19): main stores quests by the wiki's page id so a renamed page keeps its plan,
// pins, ticks and start-over times. Everything above this seam speaks page titles; this file encodes
// every write and decodes what it shows (shared/quests/questProgressKeys.ts). Title-keyed progress
// from before ids is carried over ONCE per character, after both the progress and the quest data
// have loaded (`rekeyOnce`); entries whose page has no id stay as titles, the steady state.

import { useEffect, useMemo } from 'react'
import {
  decodeQuestProgress,
  legacyRekeyMap,
  pinToggles,
  planRemovals,
  questIdMaps,
  startOverPages,
  tickWrites,
  encodePage
} from '@shared/quests/questProgressKeys'
import { questFavoritePages } from '@shared/quests/questFavorites'
import { questCountKey } from '@shared/quests/questEvidence'
import { questEvidenceAliased } from '@shared/quests/questEvidenceAlias'
import { questItemAliases } from '@shared/quests/questLootWarn'
import { EMPTY_QUEST_PROGRESS, type QuestDetailIndex, type QuestEvidence, type QuestItemIndex, type QuestProgressState } from '@shared/quests/types'
import { kept, type Kept } from '../../lib/kept'
import { useQuestEvidence } from './useQuestEvidence'
import { useQuestProgress, type UseQuestProgress } from './useQuestProgress'

export interface QuestTabProgress {
  /** empty until main answers for this character, and again right after a character switch */
  progress: QuestProgressState
  /** true until main answers: plan, pin and tick controls wait, the screen says it is loading */
  loading: boolean
  evidence: QuestEvidence
  /** add the quest page to the plan (explicit: never inverts while the state is unknown) */
  addToPlan: (page: string) => void
  /** take the quest page off the plan */
  removeFromPlan: (page: string) => void
  /** start a quest over: hand-ins before now stop counting for it, its ticks clear */
  startOver: (page: string) => void
  /** pin the quest page to the top of the list, or unpin it */
  togglePin: (page: string) => void
  /** tick a graph node by hand (true), take a detected mark back (false), or clear (null); keys are
   *  `<page>|<node key>` tick keys (questProgressStore.ts `nodeTickKeys`) */
  setTick: (keys: readonly string[], value: boolean | null) => void
}

/** What the seam needs of the quest data: the page ids, whether they have loaded, and the items (their game spellings). */
export interface QuestSeamData {
  loading: boolean
  details: QuestDetailIndex
  items?: QuestItemIndex
}

/**
 * The evidence as the Quests tab's readers take it: the game's spelling of a quest item (`Small Gem` for the Shaman
 * Epic's `A Small Gem`, `Head of Sir Edwin Motte` for `Head`) also filed under the quest's key
 * (shared/quests/questEvidenceAlias.ts), so the step boxes, their held words, the overlay and the item warning read the
 * same counts (owner, 2026-12-10). As it is while the quest data has not loaded. One answer per evidence and data load.
 */
export function questTabEvidenceOf(evidence: QuestEvidence, items: QuestItemIndex | undefined): QuestEvidence {
  return items === undefined ? evidence : questEvidenceAliased(evidence, questItemAliases(items, questCountKey))
}

type Writers = Pick<QuestTabProgress, 'addToPlan' | 'removeFromPlan' | 'startOver' | 'togglePin' | 'setTick'>
type StoreWriters = Pick<UseQuestProgress, 'addToPlan' | 'removeFromPlan' | 'startOver' | 'togglePin' | 'setTicks'>

/** The pin (favorite) toggle in titles: every stored form that is pinned comes off, else the id form goes on. */
function pinWriter(toggle: UseQuestProgress['togglePin'], stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): (page: string) => void {
  return (page) => pinToggles(page, stored, pageToId).forEach((f) => void toggle(f))
}

/** The title-speaking writers, each encoded to the stored form (and reaching legacy title entries). */
function seamWriters(p: StoreWriters, stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): Writers {
  return {
    addToPlan: (page) => void p.addToPlan(encodePage(page, pageToId)),
    removeFromPlan: (page) => planRemovals(page, stored, pageToId).forEach((f) => void p.removeFromPlan(f)),
    startOver: (page) => startOverPages(page, stored, pageToId).forEach((f) => void p.startOver(f)),
    togglePin: pinWriter(p.togglePin, stored, pageToId),
    setTick: (keys, value) => {
      const w = tickWrites(keys, stored, pageToId)
      void p.setTicks(w.set, value)
      if (w.clear.length) void p.setTicks(w.clear, null)
    }
  }
}

const MAPS: Kept<ReturnType<typeof questIdMaps>> = { last: null }
const DECODED: Kept<QuestProgressState> = { last: null }

/** The page id tables, one per window for the session's quest data. */
const idMapsOf = (details: QuestDetailIndex): ReturnType<typeof questIdMaps> => kept(MAPS, [details], () => questIdMaps(details))

/**
 * The stored progress as the screens read it (titles, not ids), or the empty progress while either
 * the store or the quest data is loading. One answer per window (lib/kept.ts), so the tab, its
 * overlay feed and the item warning hand the plan graph the same object (questGraphHooks.ts).
 */
export function questTabProgressOf(stored: QuestProgressState | null, data: QuestSeamData): QuestProgressState {
  if (stored === null || data.loading) return EMPTY_QUEST_PROGRESS
  const maps = idMapsOf(data.details)
  return kept(DECODED, [stored, maps.idToTitle], () => decodeQuestProgress(stored, maps.idToTitle))
}

export function useQuestTabProgress(data: QuestSeamData): QuestTabProgress {
  const { state: stored, rekeyOnce, addToPlan, removeFromPlan, startOver, togglePin, setTicks } = useQuestProgress()
  const evidence = useQuestEvidence()
  const maps = idMapsOf(data.details)
  const ready = stored !== null && !data.loading
  useEffect(() => {
    // never while either is loading: an empty id table would carry nothing, or the wrong thing
    if (stored === null || data.loading) return
    void rekeyOnce(legacyRekeyMap(stored, maps.pageToId))
  }, [stored, data.loading, maps, rekeyOnce])
  return useMemo(
    () => ({
      progress: questTabProgressOf(stored, data),
      loading: !ready,
      evidence: questTabEvidenceOf(evidence, data.items),
      ...seamWriters({ addToPlan, removeFromPlan, startOver, togglePin, setTicks }, stored ?? EMPTY_QUEST_PROGRESS, maps.pageToId)
    }),
    [ready, stored, data, maps, evidence, addToPlan, removeFromPlan, startOver, togglePin, setTicks]
  )
}

/** The favorite quests as a tab outside the Quests tab reads them (shared/quests/questFavorites.ts: a
 *  favorite is the Quests tab's pin, the same stored list). */
export interface QuestFavorites {
  /** the favorite quest pages, by title; empty while loading */
  pages: ReadonlySet<string>
  /** true until both the store and the quest data have answered: a star click then does nothing (it could invert) */
  loading: boolean
  /** favorite the page, or take it off favorites */
  toggle: (page: string) => void
}

const FAVORITES: Kept<ReadonlySet<string>> = { last: null }
const NO_TOGGLE = (): void => undefined

/**
 * The favorites for the Factions tab's quest lines: the list the Quests tab's stars write, read and written
 * in titles through this seam. `data` may be loading (that tab loads the quest data only once it needs the
 * stars); no evidence is read and no rekey is asked here (the Quests tab does that, and a legacy title entry
 * still decodes and still comes off with a toggle).
 */
export function useQuestFavorites(data: QuestSeamData): QuestFavorites {
  const { state: stored, togglePin } = useQuestProgress()
  return useMemo(() => {
    const pins = questTabProgressOf(stored, data).pins
    const pages = kept(FAVORITES, [pins], () => questFavoritePages({ pins }))
    if (stored === null || data.loading) return { pages, loading: true, toggle: NO_TOGGLE }
    return { pages, loading: false, toggle: pinWriter(togglePin, stored, idMapsOf(data.details).pageToId) }
  }, [stored, data, togglePin])
}
