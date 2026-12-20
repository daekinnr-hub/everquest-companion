// tradeskills/tradeskillData.ts — what the Tradeskills section reads: the recipe book (one fetch
// per window: it is committed data), its index under the era setting, the two community guides
// that ride on the same payload, the player's levels, the player's own combines and merchant
// prices (the engine's `crafting` module), and what the inventory dump holds. The guides are the
// newest pull unless the player picked an older one (shared/guideVersions.ts); an older pull is
// asked of main only when picked, once per window.
//
// No fold lives here: order, filter and the marks are shared/tradeskillBook.ts; the joins are
// shared/tradeskillHistory.ts, tradeskillMoney.ts and tradeskillGuide.ts.

import { eraLimited, type EraAsk } from '../../../../shared/eraView'
import { useEffect, useMemo, useState } from 'react'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import { ownershipIndexFrom, type OwnershipIndex } from '@shared/planner/ownership'
import { SKILLS_MODULE, type SkillRow, type SkillsSnap } from '@shared/skills'
import {
  EMPTY_BOOK,
  TRADESKILL_BOOK_VERSION,
  indexBook,
  type BookIndex,
  type TradeskillBookPayload
} from '@shared/tradeskillBook'
import { asGuideVersion, pulledDate } from '@shared/guideVersions'
import { NO_GUIDES, indexGuides, type GuideIndex, type GuidePayload } from '@shared/tradeskillGuide'
import { indexCrafting, type CraftBook } from '@shared/tradeskillHistory'
import { moneyBook, type MoneyBook } from '@shared/tradeskillMoney'
import { useMetVersion } from '../../lib/useMetInLog'
import { scopeGeneration } from '@shared/eraScope'
import { versionedMemo } from '@shared/versionedMemo'
import { useModule } from '../../lib/useModule'
import { eraHides } from '../planner/plannerData'
import { useGuideVersionPick } from './tradeskillMemory'
import { useGearOwnership } from '../gear/gearData'

/** One ask per era scope (2026-11-29): the book spreads main's layer 3, which follows Preferences >
 *  Expansions and the release dates (`main/planner/indexCurrent.ts`). */
const BOOK = versionedMemo<Promise<TradeskillBookPayload>>(scopeGeneration)
let got: TradeskillBookPayload | null = null

function fetchBook(): Promise<TradeskillBookPayload> {
  const p: Promise<TradeskillBookPayload> = BOOK.get(() =>
    window.eq.tradeskillBook().then(
      (book) => {
        // A payload from a version this build does not know is refused, as the Gear index's is.
        got = book.version === TRADESKILL_BOOK_VERSION ? book : EMPTY_BOOK
        return got
      },
      () => {
        BOOK.forget(p)
        return EMPTY_BOOK
      }
    )
  )
  return p
}

/** The book, or null until main has answered. Kept for the window: a remount paints at once, and
 *  a moved era scope asks again while the last book stays on screen. */
function useTradeskillBook(): TradeskillBookPayload | null {
  const [book, setBook] = useState<TradeskillBookPayload | null>(got)
  const met = useMetVersion()
  useEffect(() => {
    let alive = true
    void fetchBook().then((next) => {
      if (alive) setBook(next)
    })
    return () => {
      alive = false
    }
  }, [met])
  return book
}

/**
 * The book as the screens read it, or null while it loads. `eraOnly` is the shared Current era
 * setting: the verdict is `plannerData.eraHides`, the one the Gear tab injects into its filter.
 */
export function useBookIndex(eraOnly: EraAsk): BookIndex | null {
  const book = useTradeskillBook()
  // The player's own log outranks the wiki's era (lib/useMetInLog): rebuild when it meets more.
  const met = useMetVersion()
  return useMemo(() => {
    void met
    if (book === null) return null
    return indexBook(book, eraLimited(eraOnly) ? (recipe) => eraHides(recipe, eraOnly) : undefined)
  }, [book, eraOnly, met])
}

/** When the wiki data behind the book was scraped (ISO 8601); undefined until the book has loaded, or when it states none. */
export function useBookScrapedAt(): string | undefined {
  return useTradeskillBook()?.scrapedAt
}

const olderAsked = new Map<string, Promise<GuidePayload | null>>()
const olderGot = new Map<string, GuidePayload | null>()

function fetchOlder(date: string): Promise<GuidePayload | null> {
  let asked = olderAsked.get(date)
  if (asked === undefined) {
    asked = window.eq.tradeskillGuideVersion(date).then(
      (payload) => {
        olderGot.set(date, payload)
        return payload
      },
      () => {
        olderAsked.delete(date)
        return null
      }
    )
    olderAsked.set(date, asked)
  }
  return asked
}

/** An older pull of the guides, or null for none picked, while it loads, or when main has none for the date. */
function useOlderGuides(date: string | null): GuidePayload | null {
  const [got, setGot] = useState<{ date: string; payload: GuidePayload | null } | null>(null)
  useEffect(() => {
    if (date === null || olderGot.has(date)) return
    let alive = true
    void fetchOlder(date).then((payload) => {
      if (alive) setGot({ date, payload })
    })
    return () => {
      alive = false
    }
  }, [date])
  if (date === null) return null
  return olderGot.get(date) ?? (got?.date === date ? got.payload : null)
}

export interface GuideVersions {
  /** The newest pull's date; undefined until the book has loaded. */
  newest: string | undefined
  /** The older pulls' dates, newest first. */
  older: readonly string[]
  /** The older pull read, or null for the newest. */
  picked: string | null
  pick: (date: string | null) => void
}

const NO_DATES: readonly string[] = []

/** Which pulls of the guides the app holds, and which the player reads (remembered per install). */
export function useGuideVersions(): GuideVersions {
  const book = useTradeskillBook()
  const [raw, setRaw] = useGuideVersionPick()
  const older = book?.guideVersions ?? NO_DATES
  const stamp = book?.guides?.stamps?.[0]
  return {
    newest: stamp === undefined ? undefined : pulledDate(stamp.pulledAt),
    older,
    picked: asGuideVersion(raw, older),
    pick: setRaw
  }
}

/** The two community guides as the screens read them, the pull the player picked; empty until the book has loaded. */
export function useGuides(): GuideIndex {
  const book = useTradeskillBook()
  const { picked } = useGuideVersions()
  const older = useOlderGuides(picked)
  const payload = older ?? book?.guides
  return useMemo(() => (payload === undefined ? NO_GUIDES : indexGuides(payload)), [payload])
}

export interface CraftState {
  craft: CraftBook
  money: MoneyBook
}

/**
 * The player's combines, purchases, sales and depot counts (the engine's `crafting` module, joined
 * across archived logs), keyed for the workbench, and the cost of each recipe at those prices.
 * `craft.served` is false until the engine has answered.
 */
export function useCrafting(index: BookIndex): CraftState {
  const snap = useModule<CraftingSnap>(CRAFTING_MODULE)
  return useMemo(() => {
    const craft = indexCrafting(snap, index)
    return { craft, money: moneyBook(craft, index) }
  }, [snap, index])
}

const NO_ROWS: readonly SkillRow[] = []

export interface SkillLevels {
  rows: readonly SkillRow[]
  /** False until the engine has served the skills module. */
  served: boolean
}

/** The engine's skill rows: the level each tradeskill was last stated at. */
export function useSkillLevels(): SkillLevels {
  const snap = useModule<SkillsSnap>(SKILLS_MODULE)
  return useMemo(() => ({ rows: snap?.rows ?? NO_ROWS, served: snap !== null }), [snap])
}

export interface HeldState {
  /** What the newest inventory dump lists, or null when this character has written none. */
  index: OwnershipIndex | null
  /** When the player wrote the dump (the file's own time), epoch ms. */
  dumpedAt: number | null
  /** When this window last read it, for the dump line; null before the first read settles. */
  readAt: number | null
}


/**
 * The inventory dump's counts, through the Gear tab's own read (`useGearOwnership`: main keeps it by the file's
 * path and time, re-asked whenever main picks up a rewritten dump), with the collection book's pieces in it
 * (shared/owned.ts): a collected piece that is a material or a combine's gear counts as held.
 */
export function useHeld(): HeldState {
  const { payload, readAt } = useGearOwnership()
  return useMemo(() => {
    const dumped = payload.loadedAt === null ? NaN : Date.parse(payload.loadedAt)
    return {
      index: payload.path === null ? null : ownershipIndexFrom(payload.entries),
      dumpedAt: Number.isFinite(dumped) ? dumped : null,
      readAt
    }
  }, [payload, readAt])
}
