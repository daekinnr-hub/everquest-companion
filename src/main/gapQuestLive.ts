// gapQuestLive.ts — the one wiki read the Gaps tab makes: a quest page's current wikitext, when the
// player presses Copy on a Quests row (owner, 2026-10-23: "COPY does a live lookup (i'd have to go
// look it up myself anyways ...)"; one page read per click, as their own visit would be).
//
// Never on a timer, a render or a list: only the click's IPC call reaches `readQuestPage`. The shared
// wiki client (wikiClient.ts) does the request on its own queue, under the app's one-per-second budget
// and Retry-After cooldown. `redirects` follows a redirect (the wiki's `What`s going on here?` lands on
// `What's going on here`), so the answer carries the title it landed on.
//
// One read answers the same title's clicks for COPY_READ_KEEP_MS (30 min, as a mob page read does),
// and two clicks while a read is out share it (2026-12-09: up to 3 requests a click, every click). An
// answer that could not be read (offline, a cooldown) is never kept.
//
// At most one more read on the same click, for one of two misses the game's title makes:
//   * a title ending in `?` the wiki lacks is asked without it (task names carry one pages drop);
//   * a page that is only a link to another spelling of its title (Unfortunate news, a stub that
//     links Unfortunate News, where the walkthrough is) is followed, and the stub is named.
//
// The answer also names the item pages a broken link nearly spells (`nearItemPages`), from the item
// catalog, which only main holds: Unfortunate News links Curt Dismissal, no page, where the item is
// A Curt Dismissal. No further request: the catalog is local.

import { ipcMain } from 'electron'
import { IPC } from '../shared/ipc'
import { itemTitles, nearItemPages, stubLinkTarget, type ItemTitle, type LiveQuestPage } from '../shared/gapQuestMerge'
import { COPY_READ_KEEP_MS, createWikiClient, onePerKey } from './wikiClient'
// The corpus is a file read on first use, not an inlined import (data/corpusFiles.ts).
import { readCorpus } from './data/corpusFiles'
import { itemsByAnyName } from './itemOtherNames'
import { itemKey, type ItemDbFile } from './itemsDb'

const wiki = createWikiClient('quest copy')
const oneRead = onePerKey<LiveQuestPage | null>()
/** The pages read, by the title asked, with when: each answers COPY_READ_KEEP_MS. */
const reads = new Map<string, { at: number; page: LiveQuestPage }>()

/** Keep one read, dropping the ones past COPY_READ_KEEP_MS first, so the map never only grows. */
function keepRead(title: string, page: LiveQuestPage): void {
  const now = Date.now()
  for (const [k, r] of reads) if (now - r.at >= COPY_READ_KEEP_MS) reads.delete(k)
  reads.set(title, { at: now, page })
}

/** One page fetch of a click's read; null when it could not be read. */
type PageFetch = (title: string) => Promise<LiveQuestPage | null>

/** The page, or the bare title's when the asked one ends in `?` and the wiki lacks it. */
async function pageOrBare(fetchPage: PageFetch, title: string): Promise<LiveQuestPage | null> {
  const page = await fetchPage(title)
  if (page?.text !== '' || !/\?\s*$/.test(title)) return page
  const bare = await fetchPage(title.replace(/\?+\s*$/, ''))
  return (bare?.text ?? '') === '' ? page : bare
}

/** Every item by any name the wiki gives it (a redirect finds it), and the page titles, built on first use. */
let catalog: { byName: Readonly<Record<string, unknown>>; titles: ItemTitle[] } | null = null
function itemCatalog(): NonNullable<typeof catalog> {
  if (catalog !== null) return catalog
  const byName = itemsByAnyName((readCorpus('items') as ItemDbFile).items)
  const pages = new Set(Object.values(byName).map((i) => i.page).filter((p): p is string => p !== undefined))
  catalog = { byName, titles: itemTitles(pages) }
  return catalog
}

/** The item pages a broken link on the page nearly names, from the catalog (shared `nearItemPages`). */
function itemPagesNear(text: string): string[] {
  const { byName, titles } = itemCatalog()
  return nearItemPages(text, (link) => byName[itemKey(link)] !== undefined, titles)
}

/** A quest page as it stands on the wiki: null when it could not be read, text '' when it has none.
 *  A title read within COPY_READ_KEEP_MS asks nothing. */
export function readQuestPage(title: string): Promise<LiveQuestPage | null> {
  const held = reads.get(title)
  if (held !== undefined && Date.now() - held.at < COPY_READ_KEEP_MS) return Promise.resolve(held.page)
  return oneRead(title, () =>
    wiki.enqueue(async () => {
      // A fetch that failed anywhere in the click (the bare title, the stub's target) makes the
      // answer a partial one: returned, never kept.
      let missed = false
      const fetchPage: PageFetch = async (t) => {
        const got = await wiki.fetchPage(t)
        if (got === null) missed = true
        return got
      }
      const page = await pageOrBare(fetchPage, title)
      const target = page === null || page.text === '' ? undefined : stubLinkTarget(page.title, page.text)
      const read = page === null || target === undefined ? page : await stubTarget(fetchPage, page, target)
      const near = read === null || read.text === '' ? [] : itemPagesNear(read.text)
      const answer = read === null || near.length === 0 ? read : { ...read, itemPages: near }
      if (answer !== null && !missed) keepRead(title, answer)
      return answer
    })
  )
}

/** The page a stub links to, the stub named; the stub itself when that page cannot be read. */
async function stubTarget(fetchPage: PageFetch, page: LiveQuestPage, target: string): Promise<LiveQuestPage> {
  const real = await fetchPage(target)
  return real === null || real.text === '' ? page : { ...real, stubOf: page.title }
}

export function registerGapQuestLiveIpc(): void {
  ipcMain.handle(IPC.gapQuestPage, (_e, title: unknown) =>
    typeof title === 'string' && title.trim() !== '' && title.length <= 200 ? readQuestPage(title.trim()) : null
  )
}
