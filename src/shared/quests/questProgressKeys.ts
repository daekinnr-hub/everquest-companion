// shared/quests/questProgressKeys.ts — stored progress keyed by the wiki's page id (plan D19), so a
// renamed wiki page does not orphan a player's plan, pins, ticks or start-over times. Pure.
//
// EVERYTHING ABOVE THE SEAM SPEAKS PAGE TITLES (the graph, `nodeTickKeys`, the pages, the plan list).
// The seam (features/quests/questProgressSeam.ts) encodes on every write and decodes what it shows;
// main stores whatever strings it is given and knows neither titles nor ids.
//
// STORED FORMS
//   a quest page        `#<pageId>`                         "Zimel's Blades (SoulFire)" -> "#15206"
//   a tick key          `#<pageId>|<inner>`, where inside `inner` the page's own title after
//                       `r:`, `s:`, `c:` and `g:@` becomes `~`, and a sub-quest node `q:<other>`
//                       becomes `q:#<otherId>`:
//                         "Zimel's Blades (SoulFire)|s:Zimel's Blades (SoulFire):st3" -> "#15206|s:~:st3"
//                         "<page>|r:<page>#helm" -> "#<id>|r:~#helm"
//                         "The Torrid Corruptor|q:Zimel's Blades (SoulFire)" -> "#15207|q:#15206"
//                       item keys (`i:`) and named-faction keys (`g:<faction>:`) are unchanged.
//   a page with no known id stays as its title, and so does every tick key of it (legacy form).
//
// An id the catalog no longer knows (the quest left the data) decodes to itself ("#15206"), so the
// plan chip can say "no longer in the quest data" and nothing is dropped.

import type { QuestDetailIndex, QuestProgressState } from './types'

export interface QuestIdMaps {
  pageToId: ReadonlyMap<string, number>
  idToTitle: ReadonlyMap<number, string>
}

/** Both directions of the page id table, from the details' `pageId`. */
export function questIdMaps(details: QuestDetailIndex): QuestIdMaps {
  const pageToId = new Map<string, number>()
  const idToTitle = new Map<number, string>()
  for (const [page, d] of Object.entries(details)) {
    if (d.pageId === undefined) continue
    pageToId.set(page, d.pageId)
    idToTitle.set(d.pageId, page)
  }
  return { pageToId, idToTitle }
}

const ID = /^#(\d+)$/
const SEP = '|'

/** A page as stored: `#<id>` when the page has one, else its title. */
export function encodePage(page: string, pageToId: ReadonlyMap<string, number>): string {
  const id = pageToId.get(page)
  return id === undefined ? page : '#' + String(id)
}

/** A stored page back to its title; an id the catalog no longer knows stays as it is. */
export function decodePage(stored: string, idToTitle: ReadonlyMap<number, string>): string {
  const m = ID.exec(stored)
  return m === null ? stored : (idToTitle.get(Number(m[1])) ?? stored)
}

/** The node-key prefixes that embed the quest's own title. */
const OWN_PREFIXES = ['r:', 's:', 'c:', 'g:@'] as const

function encodeInner(inner: string, page: string, pageToId: ReadonlyMap<string, number>): string {
  for (const p of OWN_PREFIXES) {
    const head = p + page
    const rest = inner.slice(head.length)
    // the title must end where a key part ends: `:` for steps, coins and gates, `#` or the end for roots
    if (inner.startsWith(head) && (rest === '' || rest.startsWith(':') || rest.startsWith('#'))) return p + '~' + rest
  }
  // a picked way (questOtherWays.ts): the step's own key behind its mark
  if (inner.startsWith('w:')) return 'w:' + encodeInner(inner.slice(2), page, pageToId)
  if (inner.startsWith('q:')) return 'q:' + encodePage(inner.slice(2), pageToId)
  return inner
}

function decodeInner(inner: string, page: string, idToTitle: ReadonlyMap<number, string>): string {
  for (const p of OWN_PREFIXES) {
    const rest = inner.slice(p.length + 1)
    if (inner.startsWith(p + '~') && (rest === '' || rest.startsWith(':') || rest.startsWith('#'))) return p + page + rest
  }
  if (inner.startsWith('w:')) return 'w:' + decodeInner(inner.slice(2), page, idToTitle)
  if (inner.startsWith('q:#')) return 'q:' + decodePage(inner.slice(2), idToTitle)
  return inner
}

/** A tick key as stored. A page with no id keeps the whole key as it is. */
export function encodeTickKey(tick: string, pageToId: ReadonlyMap<string, number>): string {
  const i = tick.indexOf(SEP)
  if (i < 0) return tick
  const page = tick.slice(0, i)
  const id = pageToId.get(page)
  if (id === undefined) return tick
  return '#' + String(id) + SEP + encodeInner(tick.slice(i + 1), page, pageToId)
}

/** A stored tick key back to titles; one whose id the catalog no longer knows stays as it is. */
export function decodeTickKey(stored: string, idToTitle: ReadonlyMap<number, string>): string {
  const i = stored.indexOf(SEP)
  if (i < 0) return stored
  const m = ID.exec(stored.slice(0, i))
  if (m === null) return stored
  const page = idToTitle.get(Number(m[1]))
  if (page === undefined) return stored
  return page + SEP + decodeInner(stored.slice(i + 1), page, idToTitle)
}

/** The page part of a stored tick key (`#15206`, or a legacy title), undefined when it has none. */
function tickPage(stored: string): string | undefined {
  const i = stored.indexOf(SEP)
  return i < 0 ? undefined : stored.slice(0, i)
}

/**
 * The title-keyed progress the tab reads. A legacy title entry and its id form decode to one entry:
 * the list keeps its first place, a tick true beats false, a start-over keeps the later time.
 */
export function decodeQuestProgress(stored: QuestProgressState, idToTitle: ReadonlyMap<number, string>): QuestProgressState {
  const list = (xs: readonly string[]): string[] => [...new Set(xs.map((x) => decodePage(x, idToTitle)))]
  const ticks: Record<string, boolean> = {}
  for (const [k, v] of Object.entries(stored.ticks)) {
    const t = decodeTickKey(k, idToTitle)
    ticks[t] = v || (t in ticks && ticks[t])
  }
  const out: QuestProgressState = { ticks, plan: list(stored.plan), pins: list(stored.pins) }
  if (stored.since === undefined) return out
  const since: Record<string, number> = {}
  for (const [k, at] of Object.entries(stored.since)) {
    const p = decodePage(k, idToTitle)
    since[p] = Math.max(since[p] ?? 0, at)
  }
  return { ...out, since }
}

/**
 * Stored entries still keyed by a title that now has an id (progress from before ids), as a
 * `{ from: to }` map of exact stored keys for `rekeyQuestProgress`. Empty when there is nothing to
 * carry over: a title with no id stays as it is, which is the steady state, not a reason to ask again.
 */
export function legacyRekeyMap(stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): Record<string, string> {
  const map: Record<string, string> = {}
  const page = (k: string): void => {
    const to = encodePage(k, pageToId)
    if (to !== k) map[k] = to
  }
  for (const k of [...stored.plan, ...stored.pins, ...Object.keys(stored.since ?? {})]) page(k)
  for (const k of Object.keys(stored.ticks)) {
    if (tickPage(k)?.startsWith('#') === true) continue
    const to = encodeTickKey(k, pageToId)
    if (to !== k) map[k] = to
  }
  return map
}

/** The stored forms a title-keyed page may sit under: its id form, and its legacy title when different. */
export function storedPageForms(page: string, pageToId: ReadonlyMap<string, number>): string[] {
  const enc = encodePage(page, pageToId)
  return enc === page ? [page] : [enc, page]
}

// ---- writes: which stored keys an edit made in titles touches ---------------------------------
// A write goes to the id form. Taking something away (remove from the plan, unpin, start over, a tick
// changed) also reaches a LEGACY title entry still in the store, so nothing gets stuck.

/** The stored plan entries removing `page` takes off (its id form and any legacy title entry). */
export function planRemovals(page: string, stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): string[] {
  return storedPageForms(page, pageToId).filter((f) => stored.plan.includes(f))
}

/** The stored pin entries a pin toggle flips: every stored form that is pinned (unpin), else the id form (pin). */
export function pinToggles(page: string, stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): string[] {
  const on = storedPageForms(page, pageToId).filter((f) => stored.pins.includes(f))
  return on.length ? on : [encodePage(page, pageToId)]
}

/** The stored pages a Start over is sent for: the id form, and a legacy title holding ticks or a time. */
export function startOverPages(page: string, stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): string[] {
  const [enc, legacy] = storedPageForms(page, pageToId)
  if (legacy === undefined) return [enc]
  const held = (stored.since?.[legacy] ?? 0) > 0 || Object.keys(stored.ticks).some((k) => tickPage(k) === legacy)
  return held ? [enc, legacy] : [enc]
}

/** A tick write: the id-form keys to set, and the legacy keys still stored for them to clear. */
export function tickWrites(keys: readonly string[], stored: QuestProgressState, pageToId: ReadonlyMap<string, number>): { set: string[]; clear: string[] } {
  const set = keys.map((k) => encodeTickKey(k, pageToId))
  const clear = keys.filter((k, i) => set[i] !== k && k in stored.ticks)
  return { set, clear }
}
