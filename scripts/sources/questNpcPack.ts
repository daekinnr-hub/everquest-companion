/**
 * questNpcs.json: for every NPC a quest names, what its mob page states. PURE.
 *
 * The names: each quest's giver and related NPCs, the NPC of each step, the speaker of each say
 * line. A name finds its mob page by, in order:
 *
 *   1. the page title (case and `_` folded), or a redirect that lands on a mob page
 *      (`cache/redirects/redirects.json`; the catalog also lists them as `otherNames`);
 *   2. the in-game name (`|name`), which several pages can share (`a bandit` is four pages, one a
 *      zone each). Then the quests that use the name decide: the page whose zone is one of the
 *      quest's own zones (start zone, related zones, the step's zone). All must agree on one page.
 *   3. questResolve.ts's later steps, when neither answers: the page title with a leading article
 *      added or taken off (`the Orc Prophet`, `barkeep`), then the last word singular (`polar bears`
 *      is `a polar bear`), then the spelling step (`Neuven F'Lok` is `Neuven F`Lok`: a misspelling,
 *      `npcSpellingFixes`). Taken only when the quests' zones settle ONE page (a single page too: a
 *      looser spelling must also stand where the quest is); the record names that page in `page`.
 *   4. A reader's misspelling claim the review accepted (`fixed`: READER.md `spellings`), when the
 *      steps above find nothing: the claimed page.
 *
 * A name that ends in a zone in brackets (`a froglok tuk warrior (Swamp of No Hope)`) and is no page title
 * or redirect itself is read as the bare name IN THAT ZONE: every step above keeps only the pages of that
 * zone, and a name no page of that zone answers is `noPage`, never another zone's page of the bare name.
 *
 * A name several pages share that the quests' zones do not settle keeps only what those pages
 * have in common: every zone they name, and the level, class or position when they all state the
 * same. A name no page answers is `noPage`.
 */
import type { QuestEntry } from '../../src/shared/types'
import type { MobEntry } from '../../src/shared/mobTypes'
import type { QuestDetailIndex, QuestNpcIndex, QuestNpcInfo } from '../../src/shared/quests/types'
import { zoneDisplayName, zoneEntryFromCatalog, zoneIsPlace, zoneKey } from '../../src/shared/zones'
import { titleKey } from './questPage'
import { NameIndex, numberKey, spellingKey } from './questResolve'

export interface NpcPackSources {
  quests: readonly QuestEntry[]
  details: QuestDetailIndex
  mobs: readonly MobEntry[]
  redirects: readonly { from: string; to: string }[]
  /** a reader's accepted misspellings (questPack.ts `readerFixes`): the name's title key -> the mob page it means */
  fixed?: ReadonlyMap<string, string>
}

/** Not a name: the header's way of saying "many" or "nobody". */
const NOT_A_NAME_RE = /^(?:various|none|n\/?a|unknown|many|multiple|\?+)$/i

interface Use {
  /** zone keys of the quest (and step) that uses the name */
  zones: Set<string>
}

/** A zone's key, one for every spelling the zone table knows (`Permafrost` and `Permafrost Keep`). */
const zoneId = (zone: string): string => zoneKey(zoneDisplayName(zoneEntryFromCatalog(zone), zone) ?? zone)

function zonesOf(q: QuestEntry, extra?: string): Set<string> {
  return new Set([q.startZone, ...(q.relatedZones ?? []), extra].filter((z): z is string => z !== undefined).map(zoneId))
}

/** name -> every use of it, in a stable order. */
function namedNpcs(src: NpcPackSources): Map<string, Use[]> {
  const out = new Map<string, Use[]>()
  const add = (name: string | undefined, zones: Set<string>): void => {
    if (name === undefined || NOT_A_NAME_RE.test(name.trim()) || name.trim() === '') return
    out.set(name, [...(out.get(name) ?? []), { zones }])
  }
  for (const q of src.quests) {
    add(q.giver, zonesOf(q))
    for (const n of q.relatedNpcs ?? []) add(n, zonesOf(q))
    const d = src.details[q.page]
    for (const s of d?.steps ?? []) add(s.npc, zonesOf(q, s.zone))
    for (const s of d?.sayLines ?? []) add(s.npc, zonesOf(q))
  }
  return out
}

interface MobIndex {
  byTitle: Map<string, MobEntry>
  byName: Map<string, MobEntry[]>
  /** by `looseName` of the in-game name: the fallback when neither the title nor the in-game name answers */
  byLoose: Map<string, MobEntry[]>
  /** by `looseName` of the page title, then by questResolve.ts `numberKey` (the last word singular) of
   *  the in-game name and the title: the last fallbacks, taken only when the quest's zones settle one page */
  byLooseTitle: Map<string, MobEntry[]>
  byNumber: Map<string, MobEntry[]>
  /** by questResolve.ts `spellingKey` of the in-game name and the title: the spelling step */
  bySpelling: Map<string, MobEntry[]>
}

/**
 * A name with its leading article off and hyphens read as spaces: `Ancient Cyclops` is the in-game
 * `an ancient cyclops`, `Cazic-Thule` the in-game `Cazic Thule` (its own title redirects to a lore page).
 */
export const looseName = (name: string): string =>
  titleKey(name)
    .replace(/^(?:an?|the) /, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function put(map: Map<string, MobEntry[]>, key: string, m: MobEntry): void {
  const list = map.get(key) ?? []
  if (key !== '' && !list.includes(m)) map.set(key, [...list, m])
}

function indexMobs(src: NpcPackSources): MobIndex {
  const ix: MobIndex = { byTitle: new Map(), byName: new Map(), byLoose: new Map(), byLooseTitle: new Map(), byNumber: new Map(), bySpelling: new Map() }
  for (const m of src.mobs) {
    ix.byTitle.set(titleKey(m.page), m)
    ix.byName.set(titleKey(m.name), [...(ix.byName.get(titleKey(m.name)) ?? []), m])
    ix.byLoose.set(looseName(m.name), [...(ix.byLoose.get(looseName(m.name)) ?? []), m])
    put(ix.byLooseTitle, looseName(m.page), m)
    for (const n of [m.name, m.page]) put(ix.byNumber, numberKey(n), m)
    for (const n of [m.name, m.page]) put(ix.bySpelling, spellingKey(n), m)
  }
  for (const m of src.mobs) for (const other of m.otherNames ?? []) if (!ix.byTitle.has(titleKey(other))) ix.byTitle.set(titleKey(other), m)
  for (const r of src.redirects) {
    const to = ix.byTitle.get(titleKey(r.to))
    if (to && !ix.byTitle.has(titleKey(r.from))) ix.byTitle.set(titleKey(r.from), to)
  }
  return ix
}

const mobZoneKeys = (m: MobEntry): string[] => [...(m.zones ?? []), ...(m.categoryZones ?? [])].map(zoneId)

/**
 * The pages a name can mean and how they were found: `name` by title, redirect or in-game name; `loose`
 * by the in-game name with its article off; `resolve` by questResolve.ts's later steps (the page
 * title with its article off, a plural), which count only when the quest's zones settle ONE page.
 */
interface Found {
  pages: MobEntry[]
  /** `spelling`: questResolve.ts's spelling step, a misspelling (the pack writes the mob page's title in its place) */
  how: 'name' | 'loose' | 'resolve' | 'spelling'
  /** the zone key the name's own `(Zone)` qualifier names: `pages` are only that zone's, so it settles them */
  zone?: string
}

/** Found by a questResolve.ts step: counts only when the quests' zones settle one page. */
const isLoose = (f: Found): boolean => f.how === 'resolve' || f.how === 'spelling'

const NONE: Found = { pages: [], how: 'name' }

/** Which pages a lookup may answer with: all, or only one zone's (a `(Zone)` qualifier). */
type Keep = (m: MobEntry) => boolean
const ALL: Keep = () => true

/** By title or redirect, else all that share the in-game name, else the in-game name loosely. */
function byName(ix: MobIndex, name: string, keep: Keep = ALL): Found {
  const key = titleKey(name)
  const titledAny = ix.byTitle.get(key)
  const titled = titledAny && keep(titledAny) ? titledAny : undefined
  const sameName = (ix.byName.get(key) ?? []).filter(keep)
  // A page titled exactly so, with no sibling of the same in-game name, is the answer.
  if (titled && sameName.every((m) => m === titled)) return { pages: [titled], how: 'name' }
  const named = [...new Set([...(titled ? [titled] : []), ...sameName])]
  if (named.length > 0) return { pages: named, how: 'name' }
  const loose = (ix.byLoose.get(looseName(name)) ?? []).filter(keep)
  return loose.length > 0 ? { pages: loose, how: 'loose' } : NONE
}

/** questResolve.ts's article, number and spelling steps, first that finds anything. */
function byResolve(ix: MobIndex, name: string, keep: Keep = ALL): Found {
  const titled = (ix.byLooseTitle.get(looseName(name)) ?? []).filter(keep)
  if (titled.length > 0) return { pages: titled, how: 'resolve' }
  const number = (ix.byNumber.get(numberKey(name)) ?? []).filter(keep)
  if (number.length > 0) return { pages: number, how: 'resolve' }
  const spelt = (ix.bySpelling.get(spellingKey(name)) ?? []).filter(keep)
  return spelt.length > 0 ? { pages: spelt, how: 'spelling' } : NONE
}

/** The one page the quests' zones pick out of several, or undefined. */
function pickByZone(pages: readonly MobEntry[], uses: readonly Use[]): MobEntry | undefined {
  const picks = new Set<MobEntry>()
  for (const use of uses) {
    const here = pages.filter((m) => mobZoneKeys(m).some((z) => use.zones.has(z)))
    if (here.length !== 1) return undefined
    picks.add(here[0])
  }
  return picks.size === 1 ? [...picks][0] : undefined
}

/** Every zone a mob's page names, its `|zone` first, then its categories'; the word "Various" is no zone. */
export function mobHomeZones(m: Pick<MobEntry, 'zones' | 'categoryZones'>): string[] {
  return [...(m.zones ?? []), ...(m.categoryZones ?? []).filter((z) => !(m.zones ?? []).includes(z))].filter((z) => !/^various$/i.test(z))
}

function infoOf(m: MobEntry): QuestNpcInfo {
  const info: QuestNpcInfo = {}
  const zones = mobHomeZones(m)
  if (zones.length > 0) info.zones = zones
  if (m.level) info.level = m.level
  const l = m.loc?.[0]
  if (l) info.loc = l.z === undefined ? { y: l.ns, x: l.ew } : { y: l.ns, x: l.ew, z: l.z }
  const cls = knownClass(m.class)
  if (cls !== undefined) info.class = cls
  if (m.factions?.length) info.factions = m.factions
  if (m.raidTarget === true) info.raid = true
  return info
}

const CLASS_WORDS = new Set(
  'warrior cleric paladin ranger shadow knight shadowknight druid monk bard rogue shaman necromancer wizard magician enchanter gm guildmaster merchant shopkeeper banker guard quest npc or'.split(' ')
)

/** A mob page's class when it is one: class names and roles only. A cell that carries a link or a note is dropped. */
export function knownClass(cls: string | undefined): string | undefined {
  const text = cls?.trim() ?? ''
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean)
  return words.length > 0 && /^[A-Za-z ,()]+$/.test(text) && words.every((w) => CLASS_WORDS.has(w)) ? text : undefined
}

/** What several pages of one name all state: their zones together; level and class when the same on each. */
function sharedInfo(pages: readonly MobEntry[]): QuestNpcInfo {
  const infos = pages.map(infoOf)
  const info: QuestNpcInfo = {}
  const zones = [...new Set(infos.flatMap((i) => i.zones ?? []))]
  if (zones.length > 0) info.zones = zones
  const same = <T>(values: (T | undefined)[]): T | undefined => (values.every((v) => v !== undefined && v === values[0]) ? values[0] : undefined)
  const level = same(infos.map((i) => i.level))
  if (level !== undefined) info.level = level
  const cls = same(infos.map((i) => i.class))
  if (cls !== undefined) info.class = cls
  if (infos.every((i) => i.raid === true)) info.raid = true
  return info
}

/** What a header cell adds after a name: `Groflah Steadirt (-211, -884)`, `Marlyn McMerin Loc: -3813, 1668`. */
const AFTER_NAME_RE = /\s*(?:\(|\bloc\b:?).*$/i

/** The names a header cell lists: `Kargek Redblade, Wenden Blackhammer`. One name gives itself. */
export function listedNames(name: string): string[] {
  return name
    .split(/\s*,\s*|\s+and\s+/)
    .map((n) => n.trim())
    .filter(Boolean)
}

/** A header cell's trailing note or position taken off, or undefined when there is none. */
function bareName(name: string): string | undefined {
  const bare = name.replace(AFTER_NAME_RE, '').trim()
  return bare !== name && bare !== '' ? bare : undefined
}

/** A trailing `(Zone)` that names a zone the table knows: its key, else undefined (`(-211, -884)`, `(Kunark)`). */
export function qualifierZone(name: string): string | undefined {
  const inner = /\(([^()]+)\)\s*$/.exec(name)?.[1]?.trim()
  return inner !== undefined && zoneIsPlace(inner) ? zoneId(inner) : undefined
}

/**
 * One name's pages: as written, else with a trailing note or position taken off; then the same by
 * questResolve.ts. A bare name taken from `<name> (<Zone>)` answers only with that zone's pages: until
 * 2026-12-18 it took any, so `a froglok tuk warrior (Swamp of No Hope)` (Beastlord Patriarch Tests) was
 * the Upper Guk page, levels and faction and all.
 */
function foundFor(ix: MobIndex, name: string): Found {
  const bare = bareName(name)
  const zone = bare === undefined ? undefined : qualifierZone(name)
  const keep: Keep = zone === undefined ? ALL : (m) => mobZoneKeys(m).includes(zone)
  for (const find of [byName, byResolve]) {
    const first = find(ix, name)
    if (first.pages.length > 0) return first
    const second = bare === undefined ? NONE : find(ix, bare, keep)
    if (second.pages.length > 0) return zone === undefined ? second : { ...second, zone }
  }
  return NONE
}

/** The pages by name alone (no questResolve.ts step): what a header cell's list is split by. */
const pagesFor = (ix: MobIndex, name: string): MobEntry[] => {
  const f = foundFor(ix, name)
  return isLoose(f) ? [] : f.pages
}

/** The ONE page a name stands for, or undefined: several pages (or any page a questResolve.ts step found) only when the quests' zones settle it. */
function onePage(f: Found, uses: readonly Use[]): MobEntry | undefined {
  if ((!isLoose(f) || f.zone !== undefined) && f.pages.length === 1) return f.pages[0]
  return f.pages.length > 0 ? pickByZone(f.pages, uses) : undefined
}

/** A page found by a loose step names itself, so the link goes to the page and not to the spelling. */
const withPage = (info: QuestNpcInfo, m: MobEntry, f: Found, name: string): QuestNpcInfo => (f.how !== 'name' && m.page !== name ? { ...info, page: m.page } : info)

/** A name no step found, settled by an accepted misspelling claim (`fixed`: the readings' `spellings`, questPack.ts `spellingTables`). */
const claimedPage = (ix: MobIndex, f: Found, name: string, fixed?: ReadonlyMap<string, string>): MobEntry | undefined =>
  f.pages.length === 0 ? ix.byTitle.get(titleKey(fixed?.get(titleKey(name)) ?? '')) : undefined

export function resolveNpc(ix: MobIndex, name: string, uses: readonly Use[], fixed?: ReadonlyMap<string, string>): QuestNpcInfo {
  const f = foundFor(ix, name)
  const one = onePage(f, uses)
  if (one) return withPage(infoOf(one), one, f, name)
  if (!isLoose(f) && f.pages.length > 1) return sharedInfo(f.pages)
  const claimed = claimedPage(ix, f, name, fixed)
  if (claimed) return withPage(infoOf(claimed), claimed, { pages: [claimed], how: 'spelling' }, name)
  // A cell that lists several NPCs: what their pages have in common, when every one has a page.
  const parts = listedNames(name)
  const each = parts.map((p) => pagesFor(ix, p))
  if (parts.length < 2 || each.some((p) => p.length !== 1)) return { noPage: true }
  return sharedInfo(each.map((p) => p[0]))
}

/** Build the whole index, keys sorted. A cell that lists several NPCs also gets each of them under its own name. */
export function buildQuestNpcs(src: NpcPackSources): QuestNpcIndex {
  const ix = indexMobs(src)
  const named = namedNpcs(src)
  for (const [name, uses] of [...named]) {
    if (pagesFor(ix, name).length > 0) continue
    const parts = listedNames(name)
    for (const part of parts.length > 1 ? parts : []) named.set(part, [...(named.get(part) ?? []), ...uses])
  }
  const out: QuestNpcIndex = {}
  for (const name of [...named.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    out[name] = resolveNpc(ix, name, named.get(name) ?? [], src.fixed)
  }
  return out
}

/**
 * The ONE mob page each NPC name of the quests stands for, by the same reading as `buildQuestNpcs`
 * (title or redirect, else the in-game name settled by the quests' zones). A name that several pages
 * share unsettled, or a cell listing several NPCs, has no entry: its kill states no faction hits. A name
 * settled only by an accepted misspelling claim (`src.fixed`) is that page here too, as in questNpcs.json:
 * until 2026-12-10 it was not, so the Druid Epic's kill of `Drusilla Sathir` (another page's reading claims
 * it means Drusella Sathir) linked to her page but took none of her faction hits.
 */
export function questNpcMobs(src: NpcPackSources): Map<string, MobEntry> {
  const ix = indexMobs(src)
  const out = new Map<string, MobEntry>()
  for (const [name, uses] of namedNpcs(src)) {
    const f = foundFor(ix, name)
    const page = onePage(f, uses) ?? claimedPage(ix, f, name, src.fixed)
    if (page) out.set(name, page)
  }
  return out
}

/**
 * The NPC names questResolve.ts's spelling step settles (a misspelling, one page by the quests' zones):
 * name as the quests write it -> the mob page's title. questPack.ts writes the page's title in its place (an NPC is in no step id or node key).
 */
export function npcSpellingFixes(src: NpcPackSources): Map<string, string> {
  const ix = indexMobs(src)
  const out = new Map<string, string>()
  for (const [name, uses] of namedNpcs(src)) {
    const f = foundFor(ix, name)
    const page = f.how === 'spelling' ? onePage(f, uses) : undefined
    if (page && page.page !== name) out.set(name, page.page)
  }
  return out
}

/** The mob pages as a questResolve.ts table (page title, in-game name, other names -> the page title): for
 *  `NameIndex.near`, the records a name no page answers may be a misspelling of. */
export function mobNameIndex(mobs: readonly MobEntry[]): NameIndex<string> {
  const ix = new NameIndex<string>((page) => titleKey(page))
  for (const m of mobs) for (const n of [m.page, m.name, ...(m.otherNames ?? [])]) ix.add(n, m.page)
  return ix
}

/** The mob index, for the tests and the audit. */
export function mobIndexOf(src: NpcPackSources): MobIndex {
  return indexMobs(src)
}

/**
 * Why a name is `noPage`, for the unresolved list (scripts/quest-unresolved.mts): `ambiguous` when
 * pages were found that the quests' zones do not settle to one (`pages` says how many), else `none`.
 */
export function npcMiss(src: NpcPackSources, name: string): { why: 'ambiguous' | 'none'; pages: number } {
  const ix = indexMobs(src)
  const uses = namedNpcs(src).get(name) ?? []
  const f = foundFor(ix, name)
  return f.pages.length > 0 && onePage(f, uses) === undefined ? { why: 'ambiguous', pages: f.pages.length } : { why: 'none', pages: 0 }
}
