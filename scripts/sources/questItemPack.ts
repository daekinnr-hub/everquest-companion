/**
 * questItems.json: for every item a quest names, where our data says it comes from. PURE.
 *
 * The items: each quest's `requiredItems` and rewards, what its steps hand over, need, yield or
 * combine in, and the ingredients of those items' recipes, one level down.
 *
 * The sources, in the contract's fixed order (QUEST_ITEM_SOURCE_ORDER), at most MAX_ROWS rows a
 * kind and era (REWARD_ROWS for an item that is only a reward; `capPerEra`); `counts` holds a kind's
 * real total where rows were left out:
 *
 *   dropped      the mob catalog's loot lists and the item page's `|dropsfrom`, as one list
 *                (src/shared/itemSources.ts `mergeItemSources`); in-era mobs first
 *   purchased    the item page's `|soldby` rows (questItemWhere.ts) and every merchant page that
 *                lists the item under `|items_sold`; the vendor's zone and position from its page
 *                where the row has none
 *   crafted      the item page's `|playercrafted` recipes; the first is `recipe`
 *   questReward  the quests whose Reward section names the item
 *   foraged      the item page's `|foraged` zones
 *   groundSpawn  the item page's own sentence that says so
 *
 * A bare word looted off a named mob (`Kill Sir Edwin Motte and loot his Head`) stands for the one
 * item that mob's own loot list names with that word (`Head of Sir Edwin Motte`): the page links that
 * item, and the quest item warning knows the game's name (`killDrop`). None, or two, and the word stays
 * unresolved.
 *
 * Nothing is inferred: an item with no row of a kind has no data of that kind, which is not the
 * same as "cannot be got that way".
 */
import type { ItemCraftRecipe, QuestEntry } from '../../src/shared/types'
import type { MobEntry } from '../../src/shared/mobTypes'
import { buildSourceIndex, sourceItemKey, witnessedItemSources } from '../../src/shared/itemSources'
import { QUEST_ITEM_SOURCE_ORDER } from '../../src/shared/quests/types'
import { questRankRows } from '../../src/shared/quests/questSourceEra'
import { pageNamedByIdOnly } from '../../src/shared/outputs/gameItemIds'
import { questCountKey } from '../../src/shared/quests/questEvidence'
import { zoneDisplayName, zoneEntryFromCatalog, zoneIsPlace } from '../../src/shared/zones'
import type { QuestDetailIndex, QuestItemIndex, QuestItemInfo, QuestItemRecipe, QuestItemSourceKind, QuestItemSourceRow, QuestLoc, QuestStep } from '../../src/shared/quests/types'
import { fromTuple } from './questItemWhere'
import type { ItemWhereFile, SoldByRow } from './questItemWhere'
import type { QuestNames } from './questNames'
import type { ItemRecord } from './questPackInputs'
import { mobHomeZones } from './questNpcPack'
import { titleKey } from './questPage'
import { NameIndex, articleKey, spellingWords } from './questResolve'

/** The most rows of one kind an item carries. */
export const MAX_ROWS = 5
/** The same for an item that is only ever a quest's reward: the tab shows it, nobody is sent to find it. */
export const REWARD_ROWS = 2

export interface ItemPackSources {
  quests: readonly QuestEntry[]
  details: QuestDetailIndex
  items: Record<string, ItemRecord>
  mobs: readonly MobEntry[]
  where: ItemWhereFile
  names: QuestNames
  /** a reader's accepted misspellings (questPack.ts `readerFixes`): the name's title key -> the item it means */
  fixed?: ReadonlyMap<string, string>
}

/** The steps of questResolve.ts that only it takes: a record found this way is linked by its own page. */
const LOOSE_STEPS = new Set(['article', 'number', 'spelling'])

/**
 * items.json as a questResolve.ts table: every key, page, in-game name and other name of a record.
 * The value is the record's key; two names of one record (one page) are one record.
 */
export function itemNameIndex(items: Record<string, ItemRecord>, names: Pick<QuestNames, 'redirect'>): NameIndex<string> {
  const ix = new NameIndex<string>((key) => titleKey(items[key].page ?? key), { redirect: (name) => names.redirect(name) })
  for (const [key, rec] of Object.entries(items)) for (const n of [key, rec.page, rec.name, ...(rec.otherNames ?? [])]) if (n) ix.add(n, key)
  return ix
}

/** The name the pack shows for a record: its page, else its in-game name, else its key. */
export const itemRecordName = (items: Record<string, ItemRecord>, key: string): string => items[key].page ?? items[key].name ?? key

/**
 * The record a name is a MISSPELLING of: `findItem` knows no record and questResolve.ts's spelling step
 * finds one (`Sleepers Key` is `Sleeper's Key`). Its name as the pack shows it, else undefined.
 */
export function itemSpellingFix(items: Record<string, ItemRecord>, names: QuestNames, index: NameIndex<string>, name: string): string | undefined {
  if (findItem(items, names, name)) return undefined
  const r = index.resolve(name)
  return r?.step === 'spelling' && r.value !== undefined ? itemRecordName(items, r.value) : undefined
}

/** A record of items.json for a name in any spelling: as written, `+N` off, a `#fragment` off, through a redirect. */
export function findItem(items: Record<string, ItemRecord>, names: QuestNames, name: string): ItemRecord | undefined {
  const hash = name.indexOf('#')
  const page = hash > 0 ? name.slice(0, hash).trim() : name
  for (const cand of [name, page, names.redirect(name)]) {
    const hit = items[sourceItemKey(cand)] ?? items[titleKey(cand)]
    if (hit) return hit
  }
  return undefined
}

interface Named {
  /** item name -> quest pages that need it */
  usedBy: Map<string, Set<string>>
  /** items named only as a quest's reward: nobody is sent to find them */
  rewardOnly: Set<string>
  /** item name -> the named mobs a kill or loot step takes it from */
  lootedOff: Map<string, Set<string>>
}

function note(n: Named, item: string, quest?: string, reward = false): void {
  const set = n.usedBy.get(item)
  if (set === undefined && reward) n.rewardOnly.add(item)
  if (!reward) n.rewardOnly.delete(item)
  const uses = set ?? new Set<string>()
  if (quest !== undefined) uses.add(quest)
  n.usedBy.set(item, uses)
}

/** What a step yields, and the named mob a kill or loot step takes it off (`killDrop`). */
function noteReceived(n: Named, s: QuestStep): void {
  const mob = s.npc !== undefined && (s.kind === 'kill' || s.kind === 'loot') ? s.npc : undefined
  for (const r of s.receives ?? []) {
    note(n, r)
    if (mob !== undefined) n.lootedOff.set(r, (n.lootedOff.get(r) ?? new Set<string>()).add(mob))
  }
}

/** The items one quest's detail names: what its steps take, yield and combine in. */
function noteDetail(n: Named, src: ItemPackSources, page: string): void {
  const d = src.details[page] ?? {}
  for (const h of d.handIns ?? []) note(n, h.item, page)
  for (const s of d.steps ?? []) {
    for (const need of [...(s.gives ?? []), ...(s.needs ?? [])]) note(n, need.item, page)
    noteReceived(n, s)
    // A combine's container is an item only when it has an item page (not a forge or a pottery wheel).
    if (s.container !== undefined && src.names.isItem(s.container)) note(n, s.container)
  }
}

/** Every item the quests and their details name; `usedBy` for the ones a quest needs. */
function namedItems(src: ItemPackSources): Named {
  const n: Named = { usedBy: new Map(), rewardOnly: new Set(), lootedOff: new Map() }
  for (const q of src.quests) {
    for (const item of q.requiredItems ?? []) note(n, item, q.page)
    for (const r of q.rewards ?? []) note(n, r.name, undefined, true)
    noteDetail(n, src, q.page)
  }
  return n
}

function recipeOf(r: ItemCraftRecipe): QuestItemRecipe {
  return {
    ...(r.tradeskill ? { tradeskill: r.tradeskill } : {}),
    ...(r.container ? { container: r.container } : {}),
    ...(r.trivial === undefined ? {} : { trivial: r.trivial }),
    ingredients: r.ingredients.map((i) => (i.qty !== undefined && i.qty > 1 ? { item: i.name, count: i.qty } : { item: i.name }))
  }
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

type Rows = QuestItemSourceRow[]

interface Lookups {
  src: ItemPackSources
  drops: ReturnType<typeof buildSourceIndex>
  mobByKey: Map<string, MobEntry>
  /** by page title alone: which of several mobs of one name a drop row means */
  mobByPage: Map<string, MobEntry>
  /** item key -> merchant pages that list it */
  sellers: Map<string, MobEntry[]>
  /** item key -> quests rewarding it */
  rewardOf: Map<string, QuestEntry[]>
  /** item page key -> the extract's title */
  whereTitle: Map<string, string>
  /** the loose steps of questResolve.ts, for a name `findItem` does not know */
  byName: NameIndex<string>
  /** an in-game name's held-count key -> the pages whose item the game names so (`gameNameIndex`) */
  gameNamed: Map<string, string[]>
}

function lookups(src: ItemPackSources): Lookups {
  const mobByKey = new Map<string, MobEntry>()
  const mobByPage = new Map(src.mobs.map((m) => [m.page, m]))
  const sellers = new Map<string, MobEntry[]>()
  for (const m of src.mobs) {
    for (const key of [m.page, m.name, ...(m.otherNames ?? [])].map(titleKey)) if (!mobByKey.has(key)) mobByKey.set(key, m)
    for (const item of m.sells ?? []) sellers.set(titleKey(item), [...(sellers.get(titleKey(item)) ?? []), m])
  }
  const rewardOf = new Map<string, QuestEntry[]>()
  for (const q of src.quests) {
    for (const r of q.rewards ?? []) rewardOf.set(titleKey(r.name), [...(rewardOf.get(titleKey(r.name)) ?? []), q])
  }
  const whereTitle = new Map([...Object.keys(src.where.soldBy), ...Object.keys(src.where.ground)].map((t) => [titleKey(t), t]))
  return { src, drops: buildSourceIndex(src.mobs), mobByKey, mobByPage, sellers, rewardOf, whereTitle, byName: itemNameIndex(src.items, src.names), gameNamed: gameNameIndex(src.items) }
}

const locOfMob = (m: MobEntry | undefined): QuestLoc | undefined => {
  const l = m?.loc?.[0]
  if (!l) return undefined
  return l.z === undefined ? { y: l.ns, x: l.ew } : { y: l.ns, x: l.ew, z: l.z }
}

/** Drop the unset fields of a row. */
function row(r: QuestItemSourceRow): QuestItemSourceRow {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(r)) if (v !== undefined && v !== '') out[k] = v
  return out as unknown as QuestItemSourceRow
}

/**
 * A row's `zones`: every zone of the mob's own page, when the one the row states does not say it all (a mob of several
 * zones; "Various", with the zones its page is filed under). Undefined when it does, or when the page names none.
 */
function rowZones(stated: string | undefined, mob: MobEntry | undefined): string[] | undefined {
  const known = [...new Set([...(stated === undefined ? [] : [stated]), ...(mob === undefined ? [] : mobHomeZones(mob))].filter(zoneIsPlace).map((z) => zoneDisplayName(zoneEntryFromCatalog(z), z) ?? z))]
  if (known.length === 0 || (known.length === 1 && zoneIsPlace(stated))) return undefined
  return known
}

function droppedRows(l: Lookups, name: string, rec: ItemRecord | undefined): Rows {
  // The catalog's rows under every name the record goes by (a mob page lists `Page of a Poem`, the quest `A Page of A
  // Poem`), so a dropper both pages name is not read as one-sided.
  const keys = [...new Set([name, rec?.page, rec?.name, ...(rec?.otherNames ?? [])].flatMap((n) => (n ? [sourceItemKey(n)] : [])))]
  const catalog = keys.flatMap((k) => l.drops.get(k) ?? []).filter((s, i, all) => all.findIndex((o) => o.mob === s.mob && o.mobPage === s.mobPage) === i)
  const merged = witnessedItemSources(catalog, rec?.dropsFrom)
  const rows = merged.map((s) => row({ kind: 'dropped', from: s.mobPage ?? s.mob, zone: s.zones[0], zones: rowZones(s.zones[0], s.mobPage === undefined ? undefined : l.mobByPage.get(s.mobPage)), level: s.levelText, outOfEra: s.outOfEra, eraTag: s.eraTag, witness: s.witness }))
  // In-era mobs first; within each, the droppers both witnesses name (owner, 2026-12-08: a Rhino Hoof "from a thorny
  // succulent", which only the item page says), then the catalog's own order. The build era's flag: readers re-rank at
  // today's era with the same function (questSourceEra.ts).
  return questRankRows(rows, buildFlag)
}

/** The data build's own verdict, raw: the pack never reads the clock (the readers lift it, questSourceEra.ts). */
const buildFlag = (r: QuestItemSourceRow): boolean => r.outOfEra === true

function vendorRow(l: Lookups, v: SoldByRow): QuestItemSourceRow {
  const mob = l.mobByKey.get(titleKey(v.vendor))
  return row({
    kind: 'purchased',
    from: v.vendor,
    zone: v.zone ?? mob?.zones?.[0],
    // the item page's own zone for the vendor stands; its page answers for a row that says none, or a vague one ("Felwithe")
    zones: rowZones(v.zone ?? mob?.zones?.[0], zoneIsPlace(v.zone) ? undefined : mob),
    loc: v.loc ?? locOfMob(mob),
    detail: v.area,
    outOfEra: mob?.outOfEra,
    eraTag: mob?.outOfEra === true ? mob.eraTag : undefined
  })
}

function purchasedRows(l: Lookups, name: string, rec: ItemRecord | undefined): Rows {
  const keys = [...new Set([titleKey(name), titleKey(rec?.page ?? name)])]
  const sold = keys.flatMap((k) => l.src.where.soldBy[l.whereTitle.get(k) ?? ''] ?? []).map(fromTuple)
  const listed = keys.flatMap((k) => l.sellers.get(k) ?? []).map((m): SoldByRow => ({ vendor: m.page }))
  const seen = new Set<string>()
  const rows: Rows = []
  for (const v of [...sold, ...listed]) {
    const key = titleKey(v.vendor)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(vendorRow(l, v))
  }
  return questRankRows(rows, buildFlag)
}

function craftedRows(rec: ItemRecord | undefined): Rows {
  const recipes = rec?.craftedBy ?? []
  if (recipes.length === 0) return rec?.playerCrafted ? [{ kind: 'crafted' }] : []
  return recipes.map((r) => row({ kind: 'crafted', from: r.tradeskill, detail: r.trivial === undefined ? undefined : `trivial ${String(r.trivial)}` }))
}

function groundRows(l: Lookups, name: string, rec: ItemRecord | undefined): Rows {
  const title = l.whereTitle.get(titleKey(rec?.page ?? name))
  const g = title === undefined ? undefined : l.src.where.ground[title]
  if (!g) return []
  const zone = (g.links ?? []).find((t) => l.src.names.isZone(t) && !l.src.names.isNpc(t))
  return [row({ kind: 'groundSpawn', zone, loc: g.loc, detail: g.text })]
}

function rowsByKind(l: Lookups, name: string, rec: ItemRecord | undefined): Record<QuestItemSourceKind, Rows> {
  return {
    dropped: droppedRows(l, name, rec),
    purchased: purchasedRows(l, name, rec),
    crafted: craftedRows(rec),
    // No zone on these rows: quests.json has each quest's start zone under the same page title.
    questReward: (l.rewardOf.get(titleKey(name)) ?? []).map((q) => ({ kind: 'questReward', from: q.page })),
    foraged: (rec?.foraged ?? []).map((zone) => ({ kind: 'foraged', zone })),
    groundSpawn: groundRows(l, name, rec)
  }
}

const FLAG_RE = /lore|drop|rent|temporary|quest|trade|attun/i

const escapeRe = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The one item the named mobs' own loot lists name with this word (`Head` off Sir Edwin Motte is
 * `Head of Sir Edwin Motte`), or undefined: no such mob, no such drop, or two different drops.
 */
export function killDrop(mobs: readonly Pick<MobEntry, 'drops'>[], name: string): string | undefined {
  const word = name.trim()
  if (word.length < 3) return undefined
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(word)}(?:$|[^a-z0-9])`, 'i')
  const hits = new Set<string>()
  for (const m of mobs) for (const drop of m.drops ?? []) if (titleKey(drop) !== titleKey(word) && re.test(drop)) hits.add(drop)
  return hits.size === 1 ? [...hits][0] : undefined
}

/** The record keyed by this exact name (findItem's first look), or undefined. */
const recordNamed = (items: Record<string, ItemRecord>, name: string): ItemRecord | undefined => items[sourceItemKey(name)] ?? items[titleKey(name)]

/**
 * The record's name when `name` reached it only through a wiki REDIRECT and is the same item spelled fuller
 * (owner, 2026-12-05: `enchanted platinum` is shown as Enchanted Platinum Bar): every word of the name (as the
 * spelling key reads words: no article, singular, no possessive) is in the record's name AND the record's name has
 * more of them, and it is no page title with a bracket (`Jade Chokidai Prod (nerfed)`). A redirect that groups other
 * items (`Large Bronze Bracers` -> Bronze Bracers: "large" is not in it) or only re-spells the name (`Copper Key` ->
 * A Copper Key, `Visions of Sebilite` -> Vision of Sebilite) gives undefined: the name stays as the page writes it.
 */
export function fullerRedirect(items: Record<string, ItemRecord>, names: Pick<QuestNames, 'redirect'>, name: string, rec: ItemRecord): string | undefined {
  const to = names.redirect(name)
  if (name.includes('#') || to === name || recordNamed(items, name) !== undefined || recordNamed(items, to) !== rec) return undefined
  const full = rec.page ?? rec.name ?? to
  if (full === name || /\(.*\)\s*$/.test(full)) return undefined
  const have = new Set(spellingWords(full))
  const want = new Set(spellingWords(name))
  return want.size > 0 && have.size > want.size && [...want].every((w) => have.has(w)) ? full : undefined
}

/**
 * The record a name stands for: `findItem`'s spellings, else the one record questResolve.ts's loose
 * steps find (a leading article, a plural: `bandage` is `Bandages`; a misspelling), else a reader's
 * accepted misspelling claim (`fixed`), else the one drop of the mob a step loots it off (`killDrop`).
 * `loose` is the page to link then, and the item's real name (`QuestItemInfo.realName`).
 */
function recordFor(l: Lookups, name: string, lootedOff: ReadonlySet<string> | undefined): { rec?: ItemRecord; loose?: string; fuller?: string } {
  const rec = findItem(l.src.items, l.src.names, name)
  if (rec) {
    const fuller = fullerRedirect(l.src.items, l.src.names, name, rec)
    return fuller === undefined ? { rec } : { rec, fuller }
  }
  const r = l.byName.resolve(name)
  if (r?.value !== undefined && LOOSE_STEPS.has(r.step)) return { rec: l.src.items[r.value], loose: itemRecordName(l.src.items, r.value) }
  const claimed = r?.value === undefined ? claimedRecord(l, name) : undefined
  if (claimed) return claimed
  return r === undefined && lootedOff !== undefined ? droppedRecord(l, name, lootedOff) : {}
}

/** The one drop of the mobs a step loots a bare word off (`killDrop`), linked by its page. */
function droppedRecord(l: Lookups, name: string, lootedOff: ReadonlySet<string>): { rec?: ItemRecord; loose?: string } {
  const mobs = [...lootedOff].flatMap((npc) => l.mobByKey.get(titleKey(npc)) ?? [])
  const drop = killDrop(mobs, name)
  const hit = drop === undefined ? undefined : findItem(l.src.items, l.src.names, drop)
  return hit === undefined ? {} : { rec: hit, loose: hit.page ?? hit.name ?? drop }
}

/** A reader's accepted claim for a name no step finds (`fixed`): the record it means, linked by its page. */
function claimedRecord(l: Lookups, name: string): { rec?: ItemRecord; loose: string } | undefined {
  const claimed = l.src.fixed?.get(titleKey(name))
  if (claimed === undefined) return undefined
  const fix = findItem(l.src.items, l.src.names, claimed)
  return { rec: fix, loose: fix?.page ?? fix?.name ?? claimed }
}

/**
 * At most `cap` rows OF EACH ERA, in the ranked order: the in-era rows, and each banner's flagged rows (`eraTag`), get a
 * `cap` of their own. The build ranks a flagged row last because its era is the BUILD's (classic), so one flat cut
 * dropped the droppers a later release lifts at runtime (2026-12-08, Kunark launch: a Kunark mob behind five classic
 * ones was never in the pack). A flagged row with no banner can never lift and shares one quota.
 */
export function capPerEra<T extends Pick<QuestItemSourceRow, 'outOfEra' | 'eraTag'>>(rows: readonly T[], cap: number): T[] {
  const taken = new Map<string, number>()
  return rows.filter((r) => {
    const era = r.outOfEra === true ? `out:${r.eraTag ?? ''}` : 'in'
    const n = taken.get(era) ?? 0
    taken.set(era, n + 1)
    return n < cap
  })
}

/** The rows, at most `cap` a kind and era in the fixed order (`capPerEra`), and a kind's real total where rows were left out. */
function sourcesOf(byKind: Record<QuestItemSourceKind, Rows>, cap: number): QuestItemInfo {
  const info: QuestItemInfo = { sources: [] }
  const counts: Partial<Record<QuestItemSourceKind, number>> = {}
  for (const kind of QUEST_ITEM_SOURCE_ORDER) {
    const kept = capPerEra(byKind[kind], cap)
    info.sources.push(...kept)
    if (byKind[kind].length > kept.length) counts[kind] = byKind[kind].length
  }
  if (Object.keys(counts).length > 0) info.counts = counts
  return info
}

function infoFor(l: Lookups, name: string, named: Named, cap: number): QuestItemInfo {
  const usedBy = named.usedBy.get(name) ?? new Set<string>()
  const { rec, loose, fuller } = recordFor(l, name, named.lootedOff.get(name))
  // The rows are the record's: an item found by a loose spelling is looked up under its own name.
  const info = sourcesOf(rowsByKind(l, loose ?? name, rec), cap)
  if (usedBy.size > 0) info.usedBy = [...usedBy].sort(byCodeUnit)
  if (!rec && !l.src.names.isItem(name) && !(loose !== undefined && l.src.names.isItem(loose))) info.noPage = true
  // a fuller redirect only names and links the record: its rows stay looked up as before
  notePage(info, name, info.noPage ? undefined : (loose ?? fuller ?? linkPage(l, name, rec)), loose !== undefined || fuller !== undefined)
  return rec ? { ...withGameName(info, l, name, rec), ...pageFacts(rec) } : info
}

/** The info with the record's in-game name noted when the game writes the item otherwise (`gameNameOf`). */
function withGameName(info: QuestItemInfo, l: Lookups, name: string, rec: ItemRecord): QuestItemInfo {
  const game = gameNameOf(rec, name, info.page, l.gameNamed)
  return game === undefined ? info : { ...info, gameName: game }
}

/** The name the game writes for a record: its `|itemname`, else its page title. */
const recordGameName = (key: string, rec: Pick<ItemRecord, 'name' | 'page'>): string => rec.name ?? rec.page ?? key

/** Every record's in-game name, folded as the held counts fold it (`questCountKey`), to the pages that carry it. */
export function gameNameIndex(items: Record<string, Pick<ItemRecord, 'name' | 'page'>>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [key, rec] of Object.entries(items)) {
    const k = questCountKey(recordGameName(key, rec))
    out.set(k, [...(out.get(k) ?? []), rec.page ?? key])
  }
  return out
}

/**
 * The record's in-game name (`|itemname`, items.json `name`) when it is neither the quest's words nor the linked page:
 * what the inventory export and the loot lines write (owner, 2026-12-17: the quest links page `A Sarnak War Braid`, whose
 * itemname is `Sarnak War Braid`; his export's five braids read 0 of 4).
 *
 * None when the name could be another item's. Another record the game names the same is the same item only when the two
 * page titles differ by a leading article (`A Sarnak War Braid` / `Sarnak War Braid`, one ID 12982 in the export); a
 * disambiguated twin is a different item (`Celestial Fists (book)` is no `Celestial Fists` weapon, `Preserved Eye (Left)`
 * no `(Right)`), and so is a page whose itemname is another item's (`Frostbitten Hide` states `Thurgadin Resonance
 * Crystal`). Never for a page the export tells from a same-named item by ID alone (gameItemIds.ts: both Monk Epic pipes
 * are `A Metal Pipe` in game): the ID keys those rows.
 */
export function gameNameOf(rec: Pick<ItemRecord, 'name' | 'page'>, name: string, page: string | undefined, gameNamed: ReadonlyMap<string, readonly string[]>): string | undefined {
  const game = rec.name
  const own = rec.page ?? name
  if (game === undefined || game === name || game === page || pageNamedByIdOnly(own)) return undefined
  const twins = (gameNamed.get(questCountKey(game)) ?? []).filter((p) => p !== own)
  return twins.every((p) => articleKey(p) === articleKey(own) && !pageNamedByIdOnly(p)) ? game : undefined
}

/** The page to link when the name is no page title. One record found by `recordFor` (a misspelling, a
 *  plural, an article, a bare kill-drop word, a reader's claim) is the item's REAL NAME and is SHOWN in the
 *  quest's words' place (owner, 2026-12-05: "I prefer the REAL item names, and not shortcuts";
 *  questItemShownName); a `#fragment` link only links (its page may be another item's). */
function notePage(info: QuestItemInfo, name: string, page: string | undefined, real: boolean): void {
  if (page === undefined || page === name) return
  info.page = page
  if (real) info.realName = true
}

/** A link with a #fragment is no page title: the page it lands on, for the link. Undefined for a page title. */
function linkPage(l: Lookups, name: string, rec: ItemRecord | undefined): string | undefined {
  if (!name.includes('#')) return undefined
  const page = rec?.page ?? l.src.names.redirect(name)
  return page === name ? undefined : page
}

/** What the item's own page adds: its first recipe, and the flags that bear on a quest. */
function pageFacts(rec: ItemRecord): Partial<QuestItemInfo> {
  const out: Partial<QuestItemInfo> = {}
  const recipe = rec.craftedBy?.[0]
  if (recipe) out.recipe = recipeOf(recipe)
  const flags = (rec.stats?.flags ?? []).filter((f) => FLAG_RE.test(f))
  if (flags.length > 0) out.flags = flags
  return out
}

/** Build the whole index, keys sorted. */
export function buildQuestItems(src: ItemPackSources): QuestItemIndex {
  const l = lookups(src)
  const named = namedItems(src)
  // One level down: what the items a player is sent for are made of.
  for (const name of [...named.usedBy.keys()].filter((k) => !named.rewardOnly.has(k))) {
    for (const ing of findItem(src.items, src.names, name)?.craftedBy?.[0]?.ingredients ?? []) note(named, ing.name)
  }
  const out: QuestItemIndex = {}
  for (const name of [...named.usedBy.keys()].sort(byCodeUnit)) {
    const cap = named.rewardOnly.has(name) ? REWARD_ROWS : MAX_ROWS
    out[name] = infoFor(l, name, named, cap)
  }
  return out
}
