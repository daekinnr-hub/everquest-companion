// shared/collections/view.ts — THE COLLECTIONS TAB'S VIEW, derived here so the renderer only draws
// (the no-domain-munging ruling): per chapter its held and total counts and done state; per page
// its items with where they are held, whether the filter shows them, and where each hangs on the
// one layout.

import type { BodySpot, CollectionBook, CollectionCatalogue, CollectionChapter, CollectionItem, CollectionPage } from './catalogue'
import { itemsOfPage, placePage } from './catalogue'
import { hasSpare, heldPlace, type HeldCopy, type HeldPlace } from './held'
import { chapterAchievementName } from './search'
import type { TierSeen, TierSeenEntry } from './tierSeen'
import { loggedAchievements, type AchievementLogRow } from '../achievementLog'
import type { LoggedTier } from '../collectionLog'
import type { AchievementBook } from '../outputs/achievementBook'
import { achievementKey } from '../outputs/slayer'
import { ownershipKey } from '../planner/ownership'

export type CollectionFilter = 'all' | 'miss' | 'have' | 'spare'

export interface ItemView {
  item: CollectionItem
  copies: readonly HeldCopy[] | undefined
  place: HeldPlace | null
  /** the highest ` +N` held, 0 for none */
  topTier: number
  /** false when the filter dims it (cases) or hides it (list) */
  shows: boolean
}

export interface PageView {
  page: CollectionPage
  items: ItemView[]
  /** the list look: the items the filter shows */
  shown: ItemView[]
  body: { view: ItemView; spot: BodySpot }[]
  rack: ItemView[]
  held: number
  total: number
  /** every item is in the collection book (the page's achievement is complete) */
  complete: boolean
}

export interface ChapterView {
  chapter: CollectionChapter
  bookTitle: string
  held: number
  total: number
  /** from the achievements dump or the log (`chapterDoneOf`); undefined when neither says */
  done: boolean | undefined
  /** every page of it is complete (every piece in the book, as `PageView.complete`): hidden until Show completed */
  complete: boolean
}

export interface BookView {
  book: CollectionBook
  chapters: ChapterView[]
}

export interface CollectionsSummary {
  books: BookView[]
  chapters: ChapterView[]
  held: number
  total: number
  done: number
}

type Held = ReadonlyMap<number, readonly HeldCopy[]>

const NO_LOGGED: ReadonlySet<string> = new Set()

export function topTier(copies: readonly HeldCopy[] | undefined): number {
  let top = 0
  for (const c of copies ?? []) top = Math.max(top, c.tier ?? 0)
  return top
}

function shows(filter: CollectionFilter, copies: readonly HeldCopy[] | undefined): boolean {
  if (filter === 'miss') return heldPlace(copies) === null
  if (filter === 'have') return heldPlace(copies) !== null
  if (filter === 'spare') return hasSpare(copies)
  return true
}

function itemView(item: CollectionItem, held: Held, filter: CollectionFilter): ItemView {
  const copies = held.get(item.itemId)
  return { item, copies, place: heldPlace(copies), topTier: topTier(copies), shows: shows(filter, copies) }
}

/**
 * chapterId -> done. The achievements dump's `Collections: <chapter>` row, OR the log's completion of
 * it (the `achievementLog` ledger: `You have completed achievement: Collections: <chapter>` or the
 * client's `You have completed the collection chapter <chapter>.`). A completed achievement never
 * un-completes (shared/achievementLog.ts), so the log only ever turns a chapter done, with or without
 * a dump. Absent when neither says.
 */
export function chapterDoneOf(
  chapters: readonly CollectionChapter[],
  book: AchievementBook | null,
  logged: readonly AchievementLogRow[] | null | undefined
): Map<number, boolean> {
  const dumped = new Map<string, boolean>()
  for (const g of book?.groups ?? []) for (const a of g.achievements) dumped.set(a.name, a.done)
  const done = loggedAchievements(logged)
  const out = new Map<number, boolean>()
  for (const c of chapters) {
    const name = chapterAchievementName(c.title)
    const state = done.has(achievementKey(name)) ? true : dumped.get(name)
    if (state !== undefined) out.set(c.id, state)
  }
  return out
}

/**
 * pageId -> done (2026-12-08, Rulers of Kunark: the owner, "we'll have to count the achievements when they
 * don't have the items then"). Done means completed once (`withCollected`). The player moves a page's pieces into the Collections window from bags, bank,
 * hoard and equipment (nothing goes in by itself), so the inventory dump stops showing them; the page's own achievement says they are in the book.
 * Done when the achievements dump marks the page's achievement `C`, or the log completed it (the
 * `achievementLog` ledger files `You have completed the collection page <title>.` as `Collections: <title>`).
 * The achievement's name comes from the client's `AchievementsClient.txt` (an epic page `Bard` is
 * `Collections: Bard Epic`); a logged `Collections: <title>` also counts when that title names one page
 * only (the page line prints the title; `Bard` is a Plane of Sky page and an epic page). A page with no
 * achievement has no done state.
 */
export function pageDoneOf(
  pages: readonly CollectionPage[],
  book: AchievementBook | null,
  logged: readonly AchievementLogRow[] | null | undefined
): Map<number, boolean> {
  const dumped = new Map<string, boolean>()
  for (const g of book?.groups ?? []) for (const a of g.achievements) dumped.set(achievementKey(a.name), a.done)
  const done = loggedAchievements(logged)
  const titleCount = new Map<string, number>()
  for (const p of pages) titleCount.set(p.title, (titleCount.get(p.title) ?? 0) + 1)
  const out = new Map<number, boolean>()
  for (const p of pages) {
    const state = pageState(p, titleCount.get(p.title) === 1, done, dumped)
    if (state !== undefined) out.set(p.id, state)
  }
  return out
}

/** One page's done state for `pageDoneOf`: the log first (it never un-completes), then the dump. */
function pageState(p: CollectionPage, uniqueTitle: boolean, done: ReadonlySet<string>, dumped: ReadonlyMap<string, boolean>): boolean | undefined {
  if (p.achievementId === null) return undefined
  const byTitle = achievementKey(chapterAchievementName(p.title))
  const name = p.achievementName === undefined ? byTitle : achievementKey(p.achievementName)
  if (done.has(name) || (uniqueTitle && done.has(byTitle))) return true
  return dumped.get(name)
}

/** A piece in the collection book: on a done page (`pageDoneOf`) or filed there by the log's Auto-collect line
 *  (`collectionLog`), and named nowhere in the inventory export. */
export interface CollectedItem {
  itemId: number
  name: string
  pageId: number
  pageTitle: string
  /** the +N the newest older export that named it stated (`tierSeen.ts`); absent when none did: unknown */
  tier?: number
  /** that export's own time, or the log line's when `tierFromLog` */
  tierSeenAt?: string
  /** the +N is the log's (`collectionLog`: Auto-collect stored or merged it at that tier), newer than any export */
  tierFromLog?: true
}

/** What else `collectedItems` reads: the +N history (`tierSeen.ts`), and the pieces the log says Auto-collect
 *  stored in the book (`loggedCollected` keys). */
export interface CollectedFrom {
  tiers?: TierSeen
  logged?: ReadonlySet<string>
  /** the +N the log stated when it filed a piece (`loggedTiers`), by `ownershipKey`; it wins over an older export's */
  loggedTiers?: ReadonlyMap<string, LoggedTier>
}

/** A collected piece's +N: the log's when it stated one after the newest export that named the piece (the export
 *  stays the authority when it is newer), else that export's, else none (unknown). */
function tierOf(seen: TierSeenEntry | undefined, log: LoggedTier | undefined): Pick<CollectedItem, 'tier' | 'tierSeenAt' | 'tierFromLog'> {
  const seenAt = seen === undefined ? Number.NEGATIVE_INFINITY : Date.parse(seen.at)
  if (log !== undefined && !(log.ts <= seenAt)) return { tier: log.tier, tierSeenAt: new Date(log.ts).toISOString(), tierFromLog: true }
  return seen === undefined ? {} : { tier: seen.tier, tierSeenAt: seen.at }
}

/** Every piece in the book: each item of a done page, or that the log says Auto-collect stored in the book
 *  (`from.logged`, 2026-12-08, so the piece counts at once, before its page's achievement),
 *  that the inventory dump names nowhere. The page's
 *  achievement says it was completed ONCE, not that the pieces are still in the book (owner, 2026-12-08:
 *  "the page no longer shows complete, but the achivement is not removed, i have indocite on after i put
 *  them in collection"); a piece taken back out prints nothing but shows in the dump again (worn, bags,
 *  bank, hoard, key ring, depot), so a copy in the dump means it is out of the book. One entry per item id.
 *  The one rule `withCollected` (this tab) and shared/owned.ts (every other screen) both read. */
export function collectedItems(catalogue: CollectionCatalogue, held: Held, pageDone: ReadonlyMap<number, boolean>, from: CollectedFrom = {}): CollectedItem[] {
  const { tiers = {}, logged = NO_LOGGED, loggedTiers } = from
  const title = new Map(catalogue.pages.map((p) => [p.id, p.title]))
  const seen = new Set<number>()
  const out: CollectedItem[] = []
  for (const i of catalogue.items) {
    if (seen.has(i.itemId) || (pageDone.get(i.pageId) !== true && !logged.has(ownershipKey(i.name)))) continue
    if ((held.get(i.itemId)?.length ?? 0) > 0) continue
    seen.add(i.itemId)
    const key = ownershipKey(i.name)
    out.push({ itemId: i.itemId, name: i.name, pageId: i.pageId, pageTitle: title.get(i.pageId) ?? '', ...tierOf(tiers[key], loggedTiers?.get(key)) })
  }
  return out
}

/** `held` with an `In collection` copy on every collected piece (`collectedItems`). A new map: the dump's own is not changed. */
export function withCollected(catalogue: CollectionCatalogue, held: Held, pageDone: ReadonlyMap<number, boolean>, logged: ReadonlySet<string> = NO_LOGGED): Map<number, HeldCopy[]> {
  const out = new Map<number, HeldCopy[]>()
  for (const [id, copies] of held) out.set(id, [...copies])
  for (const c of collectedItems(catalogue, held, pageDone, { logged })) out.set(c.itemId, [{ place: 'collection', count: 1 }])
  return out
}

export function collectionsSummary(catalogue: CollectionCatalogue, held: Held, chapterDone: ReadonlyMap<number, boolean>): CollectionsSummary {
  const chapterOfPage = new Map(catalogue.pages.map((p) => [p.id, p.chapterId]))
  const counts = new Map<number, { held: number; total: number; inBook: number }>()
  let heldAll = 0
  for (const i of catalogue.items) {
    const c = chapterOfPage.get(i.pageId)
    if (c === undefined) continue
    const n = counts.get(c) ?? { held: 0, total: 0, inBook: 0 }
    n.total++
    const place = heldPlace(held.get(i.itemId))
    if (place !== null) {
      n.held++
      heldAll++
    }
    if (place === 'collection') n.inBook++
    counts.set(c, n)
  }
  const bookTitle = new Map(catalogue.books.map((b) => [b.id, b.title]))
  const chapters = catalogue.chapters.map((chapter) => ({
    chapter,
    bookTitle: bookTitle.get(chapter.bookId) ?? '',
    held: counts.get(chapter.id)?.held ?? 0,
    total: counts.get(chapter.id)?.total ?? 0,
    done: chapterDone.get(chapter.id),
    complete: (counts.get(chapter.id)?.total ?? 0) > 0 && counts.get(chapter.id)?.inBook === counts.get(chapter.id)?.total
  }))
  const books = catalogue.books.map((book) => ({ book, chapters: chapters.filter((c) => c.chapter.bookId === book.id) }))
  return { books, chapters, held: heldAll, total: catalogue.items.length, done: chapters.filter((c) => c.done === true).length }
}

export function chapterPages(catalogue: CollectionCatalogue, chapterId: number, held: Held, filter: CollectionFilter): PageView[] {
  return catalogue.pages
    .filter((p) => p.chapterId === chapterId)
    .map((page) => {
      const raw = itemsOfPage(catalogue, page.id)
      const items = raw.map((i) => itemView(i, held, filter))
      const byId = new Map(items.map((v) => [v.item.slotId, v]))
      const placed = placePage(raw)
      const pick = (i: CollectionItem): ItemView => byId.get(i.slotId) ?? itemView(i, held, filter)
      return {
        page,
        items,
        shown: items.filter((v) => v.shows),
        body: placed.body.map((b) => ({ view: pick(b.item), spot: b.spot })),
        rack: placed.rack.map((r) => pick(r.item)),
        held: items.filter((v) => v.place !== null).length,
        total: items.length,
        complete: items.length > 0 && items.every((v) => v.place === 'collection')
      }
    })
}

/** The pages a filter leaves on screen (owner, 2026-12-08): Missing drops a page every item of which
 *  is held, Have it a page none of which is, Spare copy a page with no spare; All keeps every page.
 *  A page's own held/total counts are untouched: they always count the whole page.
 *  A complete page (`pv.complete`, every piece in the book) is hidden unless `showCompleted` (owner,
 *  2026-12-08: "lets hide automatically collections that were completed as achievements and have a button
 *  show completed"); `keepPageId` keeps one page a search pick jumps to. */
export function visiblePages(pages: readonly PageView[], filter: CollectionFilter, showCompleted: boolean, keepPageId?: number): PageView[] {
  return pages.filter((pv) => (filter === 'all' || pv.shown.length > 0) && (showCompleted || !pv.complete || pv.page.id === keepPageId))
}

/** How many pages the filter shows that "Show completed" off hides: for the "N completed pages hidden" line. */
export function hiddenCompleted(pages: readonly PageView[], filter: CollectionFilter, showCompleted: boolean, keepPageId?: number): number {
  if (showCompleted) return 0
  return visiblePages(pages, filter, true).length - visiblePages(pages, filter, false, keepPageId).length
}

/** The chapter list with complete chapters (`ChapterView.complete`) left out unless `showCompleted` (owner,
 *  2026-12-08, "hide automatically collections that were completed": the coordinator's ruling extends it to
 *  a chapter every page of which is complete); `keepChapterId` keeps the chapter a search pick opened. A book
 *  left with no chapter is dropped. */
export function visibleBooks(books: readonly BookView[], showCompleted: boolean, keepChapterId?: number | null): BookView[] {
  if (showCompleted) return [...books]
  return books
    .map((b) => ({ book: b.book, chapters: b.chapters.filter((c) => !c.complete || c.chapter.id === keepChapterId) }))
    .filter((b) => b.chapters.length > 0)
}

/** How many chapters "Show completed" off leaves off the chapter list (`visibleBooks`): the rail's "N hidden:
 *  completed · Show" line (owner, 2026-12-15: nothing hidden without a way back). A book dropped for want of a
 *  chapter is counted by its chapters. */
export function hiddenChapters(books: readonly BookView[], showCompleted: boolean, keepChapterId?: number | null): number {
  if (showCompleted) return 0
  const count = (list: readonly BookView[]): number => list.reduce((n, b) => n + b.chapters.length, 0)
  return count(books) - count(visibleBooks(books, false, keepChapterId))
}

/** The chapter on screen: the picked one if listed, else the first listed, else the first of all (every chapter
 *  hidden still leaves the pane, and its Show completed button, on screen). */
export function shownChapter(books: readonly BookView[], all: readonly ChapterView[], chapterId: number | null): ChapterView | undefined {
  const listed = books.flatMap((b) => b.chapters)
  return listed.find((c) => c.chapter.id === chapterId) ?? listed[0] ?? all[0]
}
