// shared/quests/questBrowse.ts — the Quests tab's list: one search box, the filters, the facet
// options, alphabetical order with pinned pages on top, and the epic rule (plan D4). Pure; relative
// imports only, so the renderer never filters the catalog itself (owner ruling 4).
//
// ERA: a quest out of era (`questOutOfEra`, the Factions tab's rule) is not listed, except an epic
// under the "Epic quests" chip, which is listed locked with the day its era opens. The Era chip's "Also
// show what is not out yet" (`later`, owner 2026-12-15: nothing hidden without a way back) lists them all,
// locked the same way; while it is off the list counts what it keeps out (`notOutYet`).
//
// WIKI DELETED: a page whose `{{Delete}}` tag gives a reason (`questHiddenByDefault`, questWikiDeleted.ts)
// is out of scope, like an out-of-era quest, unless `showWikiDeleted` is on ("Show not in game", owner
// 2026-12-02): not listed, not counted in `scope`, not in the facet counts. A pinned one stays listed; a
// bare `{{Delete}}` stays listed (the UI marks it).
//
// TRIALS OF CABILIS (Malkil 2026-12-18, questTrials.ts): a row tag and a chip like the epics', from a curated list
// keyed by page; no era exception (the trials are Kunark quests and follow the era rule like any other).
//
// PINNED = FAVORITE (owner, 2026-12-04; questFavorites.ts): the star's stored list. "Favorites only" lists
// the favorites alone.

import type { ClassAbbr } from '../classCombo'
import { eraNow } from '../eraScope'
import { EXPANSIONS } from '../expansions'
import { eraFromTag } from '../planner/era'
import { questOutOfEra } from '../questEra'
import type { QuestEntry } from '../types'
import type { QuestDetail, QuestDetailIndex } from './types'
import type { QuestHereMatch } from './questHere'
import { isCabilisTrial } from './questTrials'
import { questHiddenByDefault, questWikiDeletedHasReason, questWikiDeletedLabel, questWikiDeletedReason } from './questWikiDeleted'

// ---- classes ----------------------------------------------------------------------------------

/** Abbr, display name, then the other spellings quest pages use for the class. */
const CLASS_TABLE: readonly (readonly [ClassAbbr, string, ...string[]])[] = [
  ['BRD', 'Bard'],
  ['BST', 'Beastlord'],
  ['BER', 'Berserker'],
  ['CLR', 'Cleric', 'cle'],
  ['DRU', 'Druid'],
  ['ENC', 'Enchanter'],
  ['MAG', 'Magician'],
  ['MNK', 'Monk'],
  ['NEC', 'Necromancer'],
  ['PAL', 'Paladin'],
  ['RNG', 'Ranger'],
  ['ROG', 'Rogue'],
  ['SHD', 'Shadow Knight', 'shadowknight', 'sk'],
  ['SHM', 'Shaman'],
  ['WAR', 'Warrior'],
  ['WIZ', 'Wizard']
]

/** The class filter's options, in display order. */
export const QUEST_CLASS_OPTIONS: readonly { abbr: ClassAbbr; name: string }[] = CLASS_TABLE.map(([abbr, name]) => ({ abbr, name }))

const TOKEN_TO_ABBR: ReadonlyMap<string, ClassAbbr> = new Map(
  CLASS_TABLE.flatMap(([abbr, name, ...more]) => [abbr, name, ...more].map((t) => [t.toLowerCase(), abbr] as const))
)

function tokenAbbrs(token: string): ClassAbbr[] | null {
  const t = token.trim().toLowerCase()
  const direct = TOKEN_TO_ABBR.get(t)
  if (direct !== undefined) return [direct]
  // An abbr run in one cell ("WAR PAL RNG"): every word resolves or the cell is unreadable.
  const words = t.split(/\s+/)
  if (words.length < 2) return null
  const out: ClassAbbr[] = []
  for (const w of words) {
    const a = TOKEN_TO_ABBR.get(w)
    if (a === undefined) return null
    out.push(a)
  }
  return out
}

/** The classes a quest is for, or null when it is open to all (or stated in words no table reads). */
export function questClassSet(classes: readonly string[] | undefined): Set<ClassAbbr> | null {
  if (classes === undefined || classes.length === 0) return null
  const out = new Set<ClassAbbr>()
  for (const token of classes) {
    const abbrs = tokenAbbrs(token)
    if (abbrs === null) return null
    for (const a of abbrs) out.add(a)
  }
  return out.size === 0 ? null : out
}

/** "WAR MNK", "All", the page's own words when unreadable, or '' when the page names none. */
export function questClassesLabel(classes: readonly string[] | undefined): string {
  const set = questClassSet(classes)
  if (set !== null) return QUEST_CLASS_OPTIONS.filter((c) => set.has(c.abbr)).map((c) => c.abbr).join(' ')
  if (classes === undefined || classes.length === 0) return ''
  return classes.some((c) => /^(all|any)\b/i.test(c.trim())) ? 'All' : classes.join(', ')
}

function classesMatch(q: QuestEntry, picked: readonly ClassAbbr[]): boolean {
  if (picked.length === 0) return true
  const set = questClassSet(q.classes)
  return set === null || picked.some((c) => set.has(c))
}

// ---- epics and era ----------------------------------------------------------------------------

/** An epic: the page says so, its era banner is Epics / EpicQuests, or it is a `<Class> Epic Quest`. */
export function isEpicQuest(q: Pick<QuestEntry, 'name' | 'eraTag'>, detail: QuestDetail | undefined): boolean {
  if (detail?.epic === true) return true
  if (q.eraTag !== undefined && /^epic(s|quests)$/i.test(q.eraTag.trim())) return true
  return /\bepic quest$/i.test(q.name.trim())
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The lock label of an out-of-era quest: the day its expansion opens ("Dec 8"), else "Out of era". */
export function questLockLabel(eraTag: string | undefined, now: Date): string {
  const era = eraTag === undefined ? null : eraFromTag(eraTag)
  const at = era === null ? null : (EXPANSIONS.find((x) => x.era === era)?.released ?? null)
  if (at !== null && at.getTime() > now.getTime()) return `${MONTHS[at.getMonth()]} ${String(at.getDate())}`
  return 'Out of era'
}

// ---- filters ----------------------------------------------------------------------------------

/** Where the list's filters are stored (useQuestTabState.ts). Search criteria: a launch clears all but "Show not in game" (renderer lib/searchReset.ts). */
export const QUEST_FILTERS_KEY = 'eq.quests.filters'

export interface QuestFilters {
  query: string
  /** start zone, '' = any */
  zone: string
  /** one class abbr, '' = any */
  cls: string
  /** the character's own classes */
  mine: boolean
  /** a faction the quest's receipt moves, '' = any */
  faction: string
  minLevel: number | null
  maxLevel: number | null
  epic: boolean
  /** "Trials of Cabilis": only the Iksar class trials (questTrials.ts; Malkil 2026-12-18); absent / false = any */
  trials?: boolean
  repeatable: boolean
  exp: boolean
  steps: boolean
  /** "Zone I'm in": only quests with something to do in the player's zone (`questHereMatch`; applies
   *  only while the context knows the zone) */
  hereOnly: boolean
  /** "Favorites only": only the pinned (favorite) pages (owner, 2026-12-04) */
  favorites: boolean
  /** "Show not in game": list the pages whose {{Delete}} tag gives a reason; absent / false hides them (the default). A bare tag is always listed */
  showWikiDeleted?: boolean
  /** the Era chip's "Also show what is not out yet": list the out-of-era quests too, locked; absent / false leaves them out (the default) */
  later?: boolean
}

export const NO_ERA = '(none)'

export const EMPTY_QUEST_FILTERS: QuestFilters = {
  query: '',
  zone: '',
  cls: '',
  mine: false,
  faction: '',
  minLevel: null,
  maxLevel: null,
  epic: false,
  trials: false,
  repeatable: false,
  exp: false,
  steps: false,
  hereOnly: false,
  favorites: false,
  showWikiDeleted: false,
  later: false
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const bool = (v: unknown): boolean => v === true
const level = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null)

/** Filters read back from storage: anything malformed is the default. */
export function sanitizeQuestFilters(raw: unknown): QuestFilters {
  if (raw === null || typeof raw !== 'object') return EMPTY_QUEST_FILTERS
  const r = raw as Record<string, unknown>
  return {
    query: str(r.query),
    zone: str(r.zone),
    cls: str(r.cls),
    mine: bool(r.mine),
    faction: str(r.faction),
    minLevel: level(r.minLevel),
    maxLevel: level(r.maxLevel),
    epic: bool(r.epic),
    trials: bool(r.trials),
    repeatable: bool(r.repeatable),
    exp: bool(r.exp),
    steps: bool(r.steps),
    hereOnly: bool(r.hereOnly),
    favorites: bool(r.favorites),
    showWikiDeleted: bool(r.showWikiDeleted),
    later: bool(r.later)
  }
}

/** Is any filter narrowing the list (the search box aside)? "Show not in game" widens it, so it does
 *  not count: it is a view choice, remembered, and "Clear filters" leaves it alone (QuestBrowse.tsx). */
export function questFiltersActive(f: QuestFilters): boolean {
  return (Object.keys(f) as (keyof QuestFilters)[]).some((k) => k !== 'query' && k !== 'showWikiDeleted' && f[k] !== EMPTY_QUEST_FILTERS[k])
}

const eraKey = (tag: string | undefined): string => (tag === undefined || tag.trim() === '' ? NO_ERA : tag.trim().toLowerCase())

/** The app's name for an era (the Expansions registry: "Classic", "Rulers of Kunark"). */
function eraLabel(era: string): string {
  const x = EXPANSIONS.find((e) => e.era === era)
  return x?.shortLabel ?? x?.label ?? era
}

/**
 * The era a quest's banner names, as the app names eras: every token one era maps to ("Sky", "Temple",
 * "Paineel" are all Classic) is one option; a token naming no era stays as written.
 */
export function questEraFacet(tag: string | undefined): { value: string; label: string } {
  const key = eraKey(tag)
  if (key === NO_ERA) return { value: NO_ERA, label: 'No era stated' }
  const era = eraFromTag(key)
  return era === null ? { value: key, label: (tag ?? '').trim() } : { value: 'era:' + era, label: eraLabel(era) }
}

function levelMatches(q: QuestEntry, f: QuestFilters): boolean {
  if (f.minLevel === null && f.maxLevel === null) return true
  if (q.minLevel === undefined) return false
  return (f.minLevel === null || q.minLevel >= f.minLevel) && (f.maxLevel === null || q.minLevel <= f.maxLevel)
}

function facetsMatch(q: QuestEntry, f: QuestFilters): boolean {
  if (f.zone !== '' && q.startZone !== f.zone) return false
  if (f.faction !== '' && !(q.factions ?? []).some((h) => h.name === f.faction)) return false
  return levelMatches(q, f)
}

interface RowFacts {
  epic: boolean
  detail: QuestDetail | undefined
  /** the page is a favorite (pinned) */
  pinned: boolean
}

/** The tag chips: Favorites only, Epic quests, Trials of Cabilis. */
function tagsMatch(q: QuestEntry, f: QuestFilters, facts: RowFacts): boolean {
  if (f.favorites && !facts.pinned) return false
  if (f.epic && !facts.epic) return false
  return f.trials !== true || isCabilisTrial(q)
}

function flagsMatch(q: QuestEntry, f: QuestFilters, facts: RowFacts): boolean {
  if (!tagsMatch(q, f, facts)) return false
  if (f.repeatable && q.repeatable !== true) return false
  if (f.exp && q.expReward !== true) return false
  return !f.steps || (facts.detail?.steps?.length ?? 0) > 0
}

function classMatch(q: QuestEntry, f: QuestFilters, myClasses: readonly ClassAbbr[]): boolean {
  if (f.cls !== '' && !classesMatch(q, [f.cls as ClassAbbr])) return false
  return !f.mine || classesMatch(q, myClasses)
}

/**
 * The search, ranked: 0 = the quest's name, 1 = its giver, zones or a step's NPC ("Merko" finds Zimel's
 * Blades), 2 = a required item or reward it names (the row says which).
 */
function searchHit(q: QuestEntry, needle: string, detail: QuestDetail | undefined): { match: boolean; rank: number; item?: string } {
  if (needle === '') return { match: true, rank: 0 }
  if (q.name.toLowerCase().includes(needle)) return { match: true, rank: 0 }
  const people = [q.giver ?? '', q.startZone ?? '', ...(q.relatedZones ?? []), ...(q.relatedNpcs ?? []), ...(detail?.steps ?? []).map((st) => st.npc ?? '')]
  if (people.join(' | ').toLowerCase().includes(needle)) return { match: true, rank: 1 }
  const items = [...(q.rewards ?? []).map((r) => r.name), ...(q.requiredItems ?? [])]
  const item = items.find((n) => n.toLowerCase().includes(needle))
  return item === undefined ? { match: false, rank: 3 } : { match: true, rank: 2, item }
}

// ---- the list ---------------------------------------------------------------------------------

export interface QuestBrowseRow {
  quest: QuestEntry
  pinned: boolean
  epic: boolean
  /** one of the Trials of Cabilis (questTrials.ts): the row's "Trial of Cabilis" label */
  trial?: true
  /** set when the quest is out of era (listed only under the Epic chip): "Dec 8" */
  lock?: string
  /** the item the search matched, when it matched no name, giver or zone */
  hit?: string
  /** how the search matched: 0 name, 1 giver / zone / NPC, 2 item (pins still on top) */
  rank: number
  /** the wiki tags the page {{Delete}}: the mark's words and its hover (`questGoneMark`) */
  gone?: QuestGoneMark
  /** "Zone I'm in" is on: what the quest has in the zone (the row's "starts here" / "N steps here") */
  here?: QuestHereMatch
}

export interface QuestBrowseResult {
  rows: QuestBrowseRow[]
  /** quests the list could show before any filter: the count line's "of N" */
  scope: number
  /** rows listed locked (out-of-era epics) */
  locked: number
  /** a search's hits hidden only because their era is not in yet; `epics` of them the Epic chip shows */
  later?: { count: number; epics: number; era: string }
  /** rows the filters and search would list that are hidden only because their {{Delete}} tag gives a reason ("Show not in game" lists them); absent when none */
  notInGame?: number
  /** rows the filters and search would list that are hidden only because they are not out yet (`later` lists them); absent when none */
  notOutYet?: number
}

export interface QuestBrowseContext {
  details: QuestDetailIndex
  /** pinned quest pages */
  pins: readonly string[]
  /** the character's classes, for "My classes" */
  myClasses: readonly ClassAbbr[]
  /** the era rule; defaults to `questOutOfEra` at the current era */
  outOfEra?: (q: QuestEntry) => boolean
  /** the clock the lock label reads; defaults to the era clock */
  now?: Date
  /** "Zone I'm in": the quests with something in the player's zone (`questsHere` over the per-zone
   *  index); absent while the zone is not known (the filter then does nothing) */
  hereQuests?: ReadonlyMap<string, QuestHereMatch>
}

function byPinThenName(a: QuestBrowseRow, b: QuestBrowseRow): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  if (a.rank !== b.rank) return a.rank - b.rank
  return a.quest.name.localeCompare(b.quest.name, undefined, { sensitivity: 'base' }) || a.quest.page.localeCompare(b.quest.page)
}

interface BrowseRun {
  f: QuestFilters
  ctx: QuestBrowseContext
  outOfEra: (q: QuestEntry) => boolean
  now: Date
  pins: ReadonlySet<string>
  needle: string
}

export interface QuestGoneMark {
  /** "The wiki has this page marked for deletion", led by "No longer in game" when its reason says so (questWikiDeleted.ts) */
  label: string
  /** the hover: the wiki's reason, or that it gives none */
  hover: string
}

/** The quiet mark a page the wiki tags {{Delete}} wears wherever it shows (browse row, quest page, Plan
 *  chip), hidden by default or not; undefined for a live page. */
export function questGoneMark(detail: QuestDetail | undefined): QuestGoneMark | undefined {
  const label = questWikiDeletedLabel(detail)
  if (label === undefined) return undefined
  const hover = questWikiDeletedHasReason(detail) ? `The wiki's reason: ${questWikiDeletedReason(detail) ?? ''}` : 'The wiki gives no reason'
  return { label, hover }
}

/** The row's mark, when the page carries one. */
function goneMark(detail: QuestDetail | undefined): Pick<QuestBrowseRow, 'gone'> {
  const gone = questGoneMark(detail)
  return gone === undefined ? {} : { gone }
}

/** The menus, the chips and the class pick all keep the quest. */
const filtersMatch = (q: QuestEntry, f: QuestFilters, facts: RowFacts, myClasses: readonly ClassAbbr[]): boolean => facetsMatch(q, f) && flagsMatch(q, f, facts) && classMatch(q, f, myClasses)

/** The era rule keeps the quest: in era, or "Also show what is not out yet", or an epic under the Epic chip. */
const eraKeeps = (out: boolean, epic: boolean, f: QuestFilters): boolean => !out || f.later === true || (f.epic && epic)

/** The row a quest makes; null when a filter or the search drops it, undefined when it is out of scope. */
function rowOf(q: QuestEntry, run: BrowseRun): QuestBrowseRow | null | undefined {
  const { f, ctx } = run
  const detail = ctx.details[q.page]
  const epic = isEpicQuest(q, detail)
  const out = run.outOfEra(q)
  if (!eraKeeps(out, epic, f)) return undefined
  const pinned = run.pins.has(q.page)
  if (!pinned && !f.showWikiDeleted && questHiddenByDefault(detail)) return undefined
  if (!filtersMatch(q, f, { epic, detail, pinned }, ctx.myClasses)) return null
  const here = hereFact(q, run)
  if (here === null) return null
  const hit = searchHit(q, run.needle, detail)
  if (!hit.match) return null
  return {
    quest: q,
    pinned,
    epic,
    ...(isCabilisTrial(q) ? { trial: true as const } : {}),
    rank: hit.rank,
    ...(out ? { lock: questLockLabel(q.eraTag, run.now) } : {}),
    ...(hit.item === undefined ? {} : { hit: hit.item }),
    ...goneMark(detail),
    ...(here === undefined ? {} : { here })
  }
}

/** "Zone I'm in": undefined when it does not apply (off, or the zone is unknown), null when the quest has
 *  nothing in the zone, else what it has there. */
function hereFact(q: QuestEntry, run: BrowseRun): QuestHereMatch | null | undefined {
  const here = run.ctx.hereQuests
  if (!run.f.hereOnly || here === undefined) return undefined
  return here.get(q.page) ?? null
}

/** An out-of-era quest the search and filters would list: it waits for its era. */
function laterHit(q: QuestEntry, run: BrowseRun): { epic: boolean } | null {
  const detail = run.ctx.details[q.page]
  if (!run.f.showWikiDeleted && questHiddenByDefault(detail)) return null
  const epic = isEpicQuest(q, detail)
  const f = { ...run.f, epic: false }
  if (!facetsMatch(q, f) || !flagsMatch(q, f, { epic, detail, pinned: run.pins.has(q.page) }) || !classMatch(q, f, run.ctx.myClasses)) return null
  if (hereFact(q, run) === null) return null
  return searchHit(q, run.needle, detail).match ? { epic } : null
}

function laterSummary(hidden: readonly { q: QuestEntry; epic: boolean }[], showsEpics: boolean): QuestBrowseResult['later'] {
  if (!hidden.length) return undefined
  const era = questEraFacet(hidden[0].q.eraTag).label
  return { count: hidden.length, epics: showsEpics ? 0 : hidden.filter((h) => h.epic).length, era }
}

/** A page hidden by default (a {{Delete}} tag with a reason) that only the default hides: "Show not in game" would list it (era, filters and search pass). */
function hiddenNotInGame(q: QuestEntry, run: BrowseRun): boolean {
  if (run.f.showWikiDeleted === true || !questHiddenByDefault(run.ctx.details[q.page])) return false
  return Boolean(rowOf(q, { ...run, f: { ...run.f, showWikiDeleted: true } }))
}

/** An out-of-era quest that only the era rule hides: "Also show what is not out yet" would list it (filters and search pass). */
function hiddenNotOut(q: QuestEntry, run: BrowseRun): boolean {
  if (run.f.later === true || !run.outOfEra(q)) return false
  return Boolean(rowOf(q, { ...run, f: { ...run.f, later: true } }))
}

/** What the out-of-scope quests add up to: a search's hits waiting for their era, and what each default alone hides. */
interface OutTally {
  hidden: { q: QuestEntry; epic: boolean }[]
  notInGame: number
  notOutYet: number
}

function tallyOut(q: QuestEntry, run: BrowseRun, out: OutTally): void {
  if (hiddenNotInGame(q, run)) out.notInGame++
  if (hiddenNotOut(q, run)) out.notOutYet++
  const later = run.needle === '' ? null : laterHit(q, run)
  if (later !== null) out.hidden.push({ q, epic: later.epic })
}

export function browseQuests(quests: readonly QuestEntry[], f: QuestFilters, ctx: QuestBrowseContext): QuestBrowseResult {
  const run: BrowseRun = {
    f,
    ctx,
    outOfEra: ctx.outOfEra ?? ((q: QuestEntry) => questOutOfEra(q)),
    now: ctx.now ?? eraNow(),
    pins: new Set(ctx.pins),
    needle: f.query.trim().toLowerCase()
  }
  const rows: QuestBrowseRow[] = []
  const out: OutTally = { hidden: [], notInGame: 0, notOutYet: 0 }
  let scope = 0
  let locked = 0
  for (const q of quests) {
    const row = rowOf(q, run)
    if (row === undefined) {
      tallyOut(q, run, out)
      continue
    }
    scope++
    if (row === null) continue
    if (row.lock !== undefined) locked++
    rows.push(row)
  }
  rows.sort(byPinThenName)
  const later = laterSummary(out.hidden, f.epic)
  const { notInGame, notOutYet } = out
  return { rows, scope, locked, ...(later === undefined ? {} : { later }), ...(notInGame > 0 ? { notInGame } : {}), ...(notOutYet > 0 ? { notOutYet } : {}) }
}

// ---- facet options ----------------------------------------------------------------------------

export interface QuestFacetOption {
  value: string
  label: string
  count: number
}

/** The menus' options. The era is the tab's Era chip (EraFilterChip, the app-wide control), not a menu here: the
 *  old Era menu beside it was the same question twice (2026-12-12). */
export interface QuestFacets {
  zones: QuestFacetOption[]
  factions: QuestFacetOption[]
}

function tally(map: Map<string, QuestFacetOption>, value: string, label: string): void {
  const held = map.get(value)
  if (held) held.count++
  else map.set(value, { value, label, count: 1 })
}

const byLabel = (a: QuestFacetOption, b: QuestFacetOption): number => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })

/** What the facet counts leave out beside the era rule: the {{Delete}} pages hidden by default (a reason given), unless "Show not in game" is on. */
export interface QuestFacetScope {
  details?: QuestDetailIndex
  showWikiDeleted?: boolean
}

/** The filter menus' options with counts, over the quests the list can show (in era; a {{Delete}} page with a reason only with `showWikiDeleted`). */
export function questFacets(quests: readonly QuestEntry[], outOfEra: (q: QuestEntry) => boolean = (q) => questOutOfEra(q), scope: QuestFacetScope = {}): QuestFacets {
  const zones = new Map<string, QuestFacetOption>()
  const factions = new Map<string, QuestFacetOption>()
  for (const q of quests) {
    if (outOfEra(q)) continue
    if (scope.showWikiDeleted !== true && questHiddenByDefault(scope.details?.[q.page])) continue
    if (q.startZone !== undefined && q.startZone !== '') tally(zones, q.startZone, q.startZone)
    for (const name of new Set((q.factions ?? []).map((h) => h.name))) tally(factions, name, name)
  }
  return { zones: [...zones.values()].sort(byLabel), factions: [...factions.values()].sort(byLabel) }
}
