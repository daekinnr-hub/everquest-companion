/**
 * The quest pack, put together: the three renderer files the Quests tab reads beyond quests.json
 * (questDetails.json, questItems.json, questNpcs.json; types in src/shared/quests/types.ts).
 * `scripts/build-quest-pack.mts` is the I/O around this; the tests call it directly.
 *
 * Deterministic: the same committed inputs give the same bytes. Keys are sorted by code unit (not
 * by locale, which differs between machines), one record per line, so a refresh's diff shows the
 * records that moved.
 */
import type { SlimQuestDetailIndex, SlimQuestStep } from '../../src/shared/quests/questPackCodec'
import { stepIdsOf } from '../../src/shared/quests/questStepId'
import type { QuestDetail, QuestDetailIndex, QuestItemIndex, QuestNpcIndex, QuestSpelling, QuestStep } from '../../src/shared/quests/types'
import { withRecipeNeeds } from './questCombine'
import type { RecipeSource } from './questCombine'
import { buildQuestDetail } from './questDetail'
import { pageGateFactions, withGateFactions } from './questGateFaction'
import { buildQuestItems, findItem, itemNameIndex, itemSpellingFix } from './questItemPack'
import type { ItemWhereFile } from './questItemWhere'
import { buildQuestNpcs, mobNameIndex, npcSpellingFixes, questNpcMobs } from './questNpcPack'
import { questWikitext } from './questPackInputs'
import { withPartEras } from './questPartEra'
import type { QuestPackInputs } from './questPackInputs'
import { titleKey } from './questPage'
import { applyQuestReviews, withReadingRoles, type QuestReview } from './questReviewStore'
import { receiptBlocks, withMobFactions, withPageFacts } from './questStepFacts'
import { spawnLines, withSpawnNotes } from './questSpawnNotes'
import { withStatedCounts } from './questStatedCounts'
import type { SpawnLine } from './questSpawnNotes'
import type { PageFacts } from './questStepFacts'
import { ZONES, zoneDisplayName, zoneEntryFromCatalog } from '../../src/shared/zones'
import type { MobEntry } from '../../src/shared/mobTypes'
import { nameCore } from './questReviewText'
import { NameIndex, zoneNameIndex } from './questResolve'

export interface QuestPack {
  details: QuestDetailIndex
  items: QuestItemIndex
  npcs: QuestNpcIndex
  /** quest pages of quests.json whose wikitext the cache does not hold */
  missing: string[]
}

export const PACK_FILES = {
  details: 'src/renderer/src/data/eqlegends/questDetails.json',
  items: 'src/renderer/src/data/eqlegends/questItems.json',
  npcs: 'src/renderer/src/data/eqlegends/questNpcs.json'
} as const

export const ITEM_WHERE_FILE = 'scripts/sources/cache/quest-pack/item-where.json'

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** `prereqQuests` as catalog page titles: a link through a redirect lands on its quest; a name that is no quest goes. */
function questTitles(inp: QuestPackInputs): (name: string) => string | undefined {
  const pages = new Map(inp.quests.map((q) => [titleKey(q.page), q.page]))
  return (name) => pages.get(titleKey(name)) ?? pages.get(titleKey(inp.names.redirect(name)))
}

/** What the step-fact rules (questStepFacts.ts) need of each page, kept so they run again on overridden steps;
 *  `stated`: the factions the page's requirement sentences name (questGateFaction.ts rule a); `spawn`: its prose
 *  lines that state a spawn fact (questSpawnNotes.ts); `wikitext` and the catalog's `required` items: what
 *  questStatedCounts.ts reads. */
type FactsOf = Map<string, PageFacts & { stated: string[]; giver?: string; spawn: SpawnLine[]; wikitext: string; required: readonly string[] }>

function detailsOf(inp: QuestPackInputs, missing: string[], facts: FactsOf): QuestDetailIndex {
  const idOf = new Map(inp.members.map((m) => [m.title, m.pageid]))
  const questTitle = questTitles(inp)
  const out: QuestDetailIndex = {}
  for (const q of [...inp.quests].sort((a, b) => byCodeUnit(a.page, b.page))) {
    const pageid = idOf.get(q.page)
    const wikitext = pageid === undefined ? null : questWikitext(inp.root, pageid)
    if (pageid === undefined || wikitext === null) {
      missing.push(q.page)
      continue
    }
    const detail: QuestDetail = buildQuestDetail(q, wikitext, {
      names: inp.names,
      pageId: pageid,
      rev: inp.revs[String(pageid)],
      // a name with a #fragment keeps the page's own spelling in the steps; its item record carries `page` (questItemPack.ts)
      itemTitle: (name) => (name.includes('#') ? undefined : findItem(inp.items, inp.names, name)?.page),
      ingredientsOf: (name) => (findItem(inp.items, inp.names, name)?.craftedBy ?? []).flatMap((r) => r.ingredients.map((i) => i.name)),
      recipesOf: (name) => findItem(inp.items, inp.names, name)?.craftedBy ?? []
    })
    if (detail.prereqQuests) {
      const pre = [...new Set(detail.prereqQuests.map(questTitle).filter((p): p is string => p !== undefined && p !== q.page))]
      if (pre.length > 0) detail.prereqQuests = pre
      else delete detail.prereqQuests
    }
    const pageFacts: PageFacts = { catalog: q, blocks: receiptBlocks(wikitext, inp.names), key: (name) => nameCore(inp.names.redirect(name)) }
    facts.set(q.page, { ...pageFacts, giver: q.giver, stated: pageGateFactions(wikitext, (name) => inp.names.isFaction(name)), spawn: spawnLines(wikitext, (name) => inp.names.isNpc(name)), wikitext, required: q.requiredItems ?? [] })
    if (detail.steps) detail.steps = withPageFacts(detail.steps, pageFacts)
    if (Object.keys(detail).length > 0) out[q.page] = detail
  }
  return out
}

/** Build all three indexes from the committed inputs and the item-cache extract. */
/**
 * An applied override follows the shape rules the rule-read data follows: a prerequisite is a quest of
 * the catalog (a page name our data lacks stays in the review file's `unresolved` list, not in the
 * shipped data). Zones: `withResolvedNames`, on every page.
 */
function settleOverridden(details: QuestDetailIndex, pages: readonly string[], catalog: ReadonlySet<string>, facts: FactsOf): QuestDetailIndex {
  const out = { ...details }
  for (const page of pages) {
    const d = { ...out[page] }
    // the page's own faction changes and dangers, on the steps that replaced the rule-read ones
    const pageFacts = facts.get(page)
    if (d.steps && pageFacts) d.steps = withPageFacts(d.steps, pageFacts)
    const prereqs = d.prereqQuests?.filter((p) => p !== page && catalog.has(p))
    if (prereqs?.length) d.prereqQuests = prereqs
    else delete d.prereqQuests
    // "may miss steps" was said of the walkthrough's rule-read steps, not of the steps that replaced them
    if (d.stepsFrom !== 'walkthrough') delete d.stepsPartial
    // an item the override hands in is no longer one the page only mentions
    const handed = new Set((d.handIns ?? []).map((h) => h.item.toLowerCase()))
    const mentioned = d.mentioned?.filter((m) => !handed.has(m.toLowerCase()))
    if (mentioned?.length) d.mentioned = mentioned
    else delete d.mentioned
    out[page] = d
  }
  return out
}
/**
 * Rule a of questStepFacts.ts on the FINAL steps, after any override: a kill is a kill whoever read
 * the page, so an override's kill step takes its mob's hits the same as a rule-read one. The mob is
 * the one page questNpcs.json's reading gives the name.
 */
function withKillFactions(details: QuestDetailIndex, mobs: ReadonlyMap<string, MobEntry>): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) out[page] = d.steps ? { ...d, steps: withMobFactions(d.steps, (npc) => mobs.get(npc)) } : d
  return out
}

/**
 * questGateFaction.ts on the FINAL details: a gate whose line names no faction takes the one the page
 * names for a required standing, else its NPC's primary faction (the giver's for a quest-wide gate).
 */
function withNamedGates(details: QuestDetailIndex, facts: FactsOf, mobs: ReadonlyMap<string, MobEntry>): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    const f = facts.get(page)
    out[page] = f ? withGateFactions(d, { stated: f.stated, giver: f.giver, mob: (npc) => mobs.get(npc) }) : d
  }
  return out
}

/** questSpawnNotes.ts on the FINAL steps, before misspelt names are written as our record's (the page's spelling meets the page's text). */
function withSpawnTips(details: QuestDetailIndex, facts: FactsOf): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    const lines = facts.get(page)?.spawn ?? []
    out[page] = d.steps && lines.length > 0 ? { ...d, steps: withSpawnNotes(d.steps, lines) } : d
  }
  return out
}

/** questPartEra.ts on the FINAL steps: an override's steps carry no era of their own. */
function withEras(details: QuestDetailIndex, facts: FactsOf): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    const f = facts.get(page)
    out[page] = f ? withPartEras(d, f.wikitext) : d
  }
  return out
}

/** questStatedCounts.ts on the FINAL steps: a count the page says that no reading kept. */
function withPageCounts(details: QuestDetailIndex, facts: FactsOf): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    const f = facts.get(page)
    out[page] = f ? withStatedCounts(d, f.wikitext, f.required) : d
  }
  return out
}

/** A zone name as the app's zone table spells it, or the name as written when it does not know it. */
export interface NameFold {
  zone: (name: string) => string
}

/**
 * questResolve.ts's zone table: the zone table's own name (`zoneEntryFromCatalog` first, then the
 * redirect cache and spacing: `Mistmoore` is `Castle Mistmoore`). Faction names keep the page's
 * spelling (D14): every lookup reads them through `questFactionName` / `factionSquash`
 * (src/shared/quests/questFactionNames.ts, questMarks.ts), the screen shows the page's words.
 */
export function nameFold(inp: Pick<QuestPackInputs, 'names'>): NameFold {
  const zones = zoneNameIndex(ZONES, (name) => inp.names.redirect(name))
  return { zone: (name) => zoneDisplayName(zoneEntryFromCatalog(name), name) ?? zones.resolve(name)?.value ?? name }
}

/** questResolve.ts's three tables of our data, one a kind of name a misspelling claim can mean. */
export interface NameIndexes {
  item: NameIndex<string>
  npc: NameIndex<string>
  zone: NameIndex<string>
}

export function nameIndexes(inp: Pick<QuestPackInputs, 'items' | 'mobs' | 'names'>): NameIndexes {
  return { item: itemNameIndex(inp.items, inp.names), npc: mobNameIndex(inp.mobs), zone: zoneNameIndex(ZONES, (name) => inp.names.redirect(name)) }
}

/** One name the page writes that our data does not resolve, with the records it may be a misspelling of. */
export interface NearName {
  kind: QuestSpelling['kind']
  page: string
  records: string[]
}

/**
 * A page's names our data does not know (none of questResolve.ts's steps finds anything: a name a step
 * finds two records for is a group, `gnolls`, no misspelling) with the records `NameIndex.near` finds
 * close to each (`spellingClose`). `names`: the kinds the rules
 * read (a link of no known kind is tried as each). Candidates only, for a reader to confirm.
 */
export function nearNames(ix: NameIndexes, inp: Pick<QuestPackInputs, 'names'>, names: readonly { kind?: QuestSpelling['kind']; name: string }[], max = 12): NearName[] {
  const known: Record<QuestSpelling['kind'], (n: string) => boolean> = {
    item: (n) => inp.names.isItem(n) || ix.item.resolve(n) !== undefined,
    npc: (n) => inp.names.isNpc(n) || ix.npc.resolve(n) !== undefined,
    zone: (n) => inp.names.isZone(n) || zoneEntryFromCatalog(n) !== null || ix.zone.resolve(n) !== undefined
  }
  const out = new Map<string, NearName>()
  for (const { kind, name } of names) {
    if (out.size >= max) break
    const kinds = kind === undefined ? (['npc', 'item', 'zone'] as const) : [kind]
    if (kinds.some((k) => known[k](name)) || (kind === undefined && (inp.names.isQuest(name) || inp.names.isFaction(name) || inp.names.isOther(name)))) continue
    for (const k of kinds) {
      const key = `${k}|${titleKey(name)}`
      const records = out.has(key) ? [] : ix[k].near(name).map((r) => r.name)
      if (records.length > 0) out.set(key, { kind: k, page: name, records })
    }
  }
  return [...out.values()]
}

/** Every item, NPC and zone name a detail writes, with its kind: what `nearNames` checks. */
export function detailNames(d: QuestDetail): { kind: QuestSpelling['kind']; name: string }[] {
  const steps = d.steps ?? []
  const npcs = [...steps.map((s) => s.npc), ...(d.sayLines ?? []).map((l) => l.npc)].filter((n): n is string => n !== undefined)
  const zones = steps.map((s) => s.zone).filter((z): z is string => z !== undefined)
  return [...itemNamesOf(d).map((name) => ({ kind: 'item' as const, name })), ...npcs.map((name) => ({ kind: 'npc' as const, name })), ...zones.map((name) => ({ kind: 'zone' as const, name }))]
}

/** Every page's step zones as the zone table spells them (questResolve.ts). */
function withResolvedNames(details: QuestDetailIndex, fold: NameFold): QuestDetailIndex {
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    out[page] = d.steps ? { ...d, steps: d.steps.map((s) => (s.zone === undefined ? s : { ...s, zone: fold.zone(s.zone) })) } : d
  }
  return out
}

// ---- misspellings (questResolve.ts spelling step, a review reading's `spellings`) ----------------

const spellKey = (s: Pick<QuestSpelling, 'kind' | 'page'>): string => `${s.kind}|${titleKey(s.page)}`

/** Every item name a detail writes: what its steps take, yield and combine in, its hand-ins, what it mentions. */
function itemNamesOf(d: QuestDetail): string[] {
  const steps = d.steps ?? []
  return [...steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => n.item).concat(s.receives ?? [], s.container ?? [])), ...(d.handIns ?? []).map((h) => h.item), ...(d.mentioned ?? [])]
}

/**
 * The names questResolve.ts's spelling step settles, onto each page's `spellings` (build time only): an
 * item `findItem` does not know whose spelling key meets one record (`itemSpellingFix`), an NPC whose one
 * page came by that step (`npcSpellingFixes`, the quests' zones settle it). A spelling the page already
 * carries (a review's claim, applied before) stands. Zones need none: `withResolvedNames` writes the zone
 * table's name already.
 */
function withSpellings(details: QuestDetailIndex, inp: QuestPackInputs, items: NameIndex<string>): QuestDetailIndex {
  const npcs = npcSpellingFixes({ quests: inp.quests, details, mobs: inp.mobs, redirects: inp.redirects })
  const itemFix = new Map<string, string | undefined>()
  const fixOf = (name: string): string | undefined => {
    if (!itemFix.has(name)) itemFix.set(name, itemSpellingFix(inp.items, inp.names, items, name))
    return itemFix.get(name)
  }
  const out: QuestDetailIndex = {}
  for (const [page, d] of Object.entries(details)) {
    const found: QuestSpelling[] = [
      ...itemNamesOf(d).flatMap((name): QuestSpelling[] => {
        const means = fixOf(name)
        return means === undefined ? [] : [{ kind: 'item', page: name, means }]
      }),
      ...[...(d.steps ?? []).map((s) => s.npc), ...(d.sayLines ?? []).map((l) => l.npc)].flatMap((name): QuestSpelling[] => {
        const means = name === undefined ? undefined : npcs.get(name)
        return name === undefined || means === undefined ? [] : [{ kind: 'npc', page: name, means }]
      })
    ]
    const all = new Map((d.spellings ?? []).map((x) => [spellKey(x), x]))
    for (const x of found) if (!all.has(spellKey(x))) all.set(spellKey(x), x)
    out[page] = all.size === 0 ? d : { ...d, spellings: [...all.values()] }
  }
  return out
}

/**
 * The accepted misspellings of every page as one table a kind (title key of the page's spelling -> the
 * record), for a name the steps no longer write (the catalog's giver or required items): its info takes
 * the record's facts and `page`. A spelling two pages read as two records is left out.
 */
function spellingTables(details: QuestDetailIndex): Record<QuestSpelling['kind'], Map<string, string>> {
  const out: Record<QuestSpelling['kind'], Map<string, string>> = { item: new Map(), npc: new Map(), zone: new Map() }
  const clash = new Set<string>()
  for (const d of Object.values(details)) {
    for (const x of d.spellings ?? []) {
      const key = titleKey(x.page)
      const had = out[x.kind].get(key)
      if (had !== undefined && titleKey(had) !== titleKey(x.means)) clash.add(spellKey(x))
      else out[x.kind].set(key, x.means)
    }
  }
  for (const c of clash) out[c.split('|')[0] as QuestSpelling['kind']].delete(c.slice(c.indexOf('|') + 1))
  return out
}

/**
 * Each page's misspelt NPC and zone names replaced by the record's own name, so every screen shows our
 * data's name through the components it already uses (the NPC and zone links, the map pin); the page's
 * spelling stays in the step's `text`, which "The page says" quotes. ITEM names stay as the page writes
 * them: a graph node is keyed by its item's name (`i:<item>`, questStepTree.ts), so renaming one would
 * move a player's saved tick to an Old step. A misspelt item shows the record through its info's `page`
 * (the item card, the wiki link, the sources, a held count by the game's name: questItemPack.ts
 * `recordFor`, `questItemAliases`). NPC and zone names are in no node key and no step id (an id hashes
 * part + text). The list goes: it is never shipped.
 */
export function withFixedNames(details: QuestDetailIndex, inp: Pick<QuestPackInputs, 'items' | 'mobs' | 'names'>, fold: NameFold): QuestDetailIndex {
  const mobTitle = new Map(inp.mobs.flatMap((m) => [m.page, m.name, ...(m.otherNames ?? [])].map((n) => [titleKey(n), m.page] as const)))
  const shown = (x: QuestSpelling): string => {
    if (x.kind === 'zone') return fold.zone(x.means)
    return mobTitle.get(titleKey(x.means)) ?? mobTitle.get(titleKey(inp.names.redirect(x.means))) ?? x.means
  }
  const out: QuestDetailIndex = {}
  for (const [page, { spellings, ...d }] of Object.entries(details)) {
    const renamed = (spellings ?? []).filter((x) => x.kind !== 'item')
    if (renamed.length === 0) {
      out[page] = d
      continue
    }
    const to = new Map(renamed.map((x) => [spellKey(x), shown(x)]))
    const as = (kind: 'npc' | 'zone', name: string): string => to.get(spellKey({ kind, page: name })) ?? name
    const f: QuestDetail = { ...d }
    if (d.steps) f.steps = d.steps.map((s) => ({ ...s, ...(s.npc === undefined ? {} : { npc: as('npc', s.npc) }), ...(s.zone === undefined ? {} : { zone: as('zone', s.zone) }) }))
    if (d.sayLines) f.sayLines = d.sayLines.map((l) => (l.npc === undefined ? l : { ...l, npc: as('npc', l.npc) }))
    out[page] = f
  }
  return out
}

export interface QuestPackOptions {
  /** name the gates whose line names no faction (questGateFaction.ts); default true. The review's corpus
   *  passes false: a reader is shown what the page states, and nothing it would have to repeat. */
  nameGates?: boolean
  /** write a misspelt NPC or zone name as the record's (`withFixedNames`; an item keeps the page's spelling
   *  and shows the record through its info's `page`); default true. The review's corpus passes false: its
   *  steps keep the page's spelling (a reading writes it so) and carry `spellings` to compare. */
  fixSpellings?: boolean
  /** a spawn tip the page states for an NPC a step meets becomes that step's note (questSpawnNotes.ts); default true.
   *  The review's corpus passes false: a note on a rule step would change what a reading's warn is compared with. */
  spawnNotes?: boolean
  /** a count the page says with an item that no field carries (questStatedCounts.ts); default true. The review's corpus
   *  passes false: a reading is compared with what the rules read, and no stored hash moves. */
  statedCounts?: boolean
}

/** A combine's ingredients are its needs on an override's own steps too (questCombine.ts `withRecipeNeeds`): the rule-read steps took them in `detailsOf`. */
function withOverrideRecipes(details: QuestDetailIndex, pages: readonly string[], src: RecipeSource): QuestDetailIndex {
  const out = { ...details }
  for (const page of pages) {
    const d = out[page] as QuestDetail | undefined
    if (d?.steps && (d.stepsFrom === 'ai' || d.stepsFrom === 'owner' || d.stepsFrom === 'log')) out[page] = { ...d, steps: withRecipeNeeds(d.steps, src) }
  }
  return out
}

/** `reviews`: the stored quest reviews (questReviewStore.ts); an override read at the cached revision replaces the rule-read fields. Without them: the rules alone, which is what the review compares against. */
export function buildQuestPack(inp: QuestPackInputs, where: ItemWhereFile, reviews: readonly QuestReview[] = [], opts: QuestPackOptions = {}): QuestPack {
  const missing: string[] = []
  const facts: FactsOf = new Map()
  const fold = nameFold(inp)
  const itemIx = itemNameIndex(inp.items, inp.names)
  // Folded before the overrides are applied, so the rules an override is checked against (`rulesHash`)
  // are the rules `prepare` and `status` see: the same names on both sides.
  const ruled = withSpellings(withResolvedNames(detailsOf(inp, missing, facts), fold), inp, itemIx)
  const applied = applyQuestReviews(ruled, reviews, inp.revs)
  // a reading's action / advice / story labels and its notes ride onto the steps they pair with (never an override: outside `rulesHash`)
  const recipes: RecipeSource = { recipesOf: (name) => findItem(inp.items, inp.names, name)?.craftedBy ?? [], isItem: (name) => inp.names.isItem(name) }
  const labelled = withOverrideRecipes(withReadingRoles(applied.details, reviews, inp.revs), applied.applied, recipes)
  // the spelling step again: an override's steps may write names the rule-read steps did not
  const settledSteps = settleOverridden(labelled, applied.applied, new Set(inp.quests.map((q) => q.page)), facts)
  const summed = opts.statedCounts === false ? settledSteps : withPageCounts(settledSteps, facts)
  const tipped = opts.spawnNotes === false ? summed : withSpawnTips(summed, facts)
  // a part the page tags with its own era (`{{Velious Era Inline}}`): its steps carry it, on the final steps (questPartEra.ts)
  const dated = withEras(tipped, facts)
  const spelt = withSpellings(withResolvedNames(dated, fold), inp, itemIx)
  const fixed = spellingTables(spelt)
  const settled = opts.fixSpellings === false ? spelt : withFixedNames(spelt, inp, fold)
  const npcSrc = { quests: inp.quests, details: settled, mobs: inp.mobs, redirects: inp.redirects, fixed: fixed.npc }
  const mobs = questNpcMobs(npcSrc)
  const killed = withKillFactions(settled, mobs)
  const details = opts.nameGates === false ? killed : withNamedGates(killed, facts, mobs)
  const items = buildQuestItems({ quests: inp.quests, details, items: inp.items, mobs: inp.mobs, where, names: inp.names, fixed: fixed.item })
  const npcs = buildQuestNpcs(npcSrc)
  return { details, items, npcs, missing }
}

/** A quest's steps without `order`, and without each `id` the loader would derive (questStepId.ts). */
function slimSteps(steps: readonly QuestStep[]): SlimQuestStep[] {
  const derived = stepIdsOf(steps.map(({ id: _id, ...step }) => step))
  return steps.map(({ id, order: _order, ...step }, i) => (id === derived[i] ? step : { id, ...step }))
}

/**
 * The pack as the committed files hold it (plan D19): a step without `order` and without its `id`
 * where the loader's rule gives the same one, an item without `usedBy`. The loader derives them
 * (src/shared/quests/questPackCodec.ts `hydrateQuestPack`), so the files stay readable and say each
 * thing once. An `id` that stays in the file is one the stored text cannot give: a line cut at 260
 * characters, whose id is the hash of the whole line.
 */
export function slimQuestPack(pack: Pick<QuestPack, 'details' | 'items' | 'npcs'>): { details: SlimQuestDetailIndex; items: QuestItemIndex; npcs: QuestNpcIndex } {
  const details: SlimQuestDetailIndex = {}
  for (const [page, d] of Object.entries(pack.details)) details[page] = d.steps ? { ...d, steps: slimSteps(d.steps) } : d
  const items: QuestItemIndex = {}
  for (const [name, { usedBy: _usedBy, ...info }] of Object.entries(pack.items)) items[name] = info
  return { details, items, npcs: pack.npcs }
}

/** An index as the file holds it: one record per line, keys sorted by code unit. */
export function packJson(index: Record<string, unknown>): string {
  const keys = Object.keys(index).sort(byCodeUnit)
  const lines = keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(index[k])}`)
  return lines.length === 0 ? '{}\n' : `{\n${lines.join(',\n')}\n}\n`
}
