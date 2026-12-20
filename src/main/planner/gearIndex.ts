// planner/gearIndex.ts — the committed item corpus → the GEAR PLANNER's candidate index
// (JOS-283, phase 2; the row model and its design rule live in src/shared/planner/gear.ts).
//
// One row per EQUIPPABLE item — 6,884 of the corpus's 11,213 pages state a `Slot:`, plus the three
// the curated layer repairs (JOS-67) — carrying slots, classes, races, era, flags, effects, the
// weapon block and the NUMERIC BASE VECTOR the whole feature sorts and filters on.
//
// PURE and ELECTRON-FREE, exactly like `effectIndex.ts` beside it: value imports are RELATIVE,
// nothing here reads a file, the corpus is handed IN by the IPC handler (which already inlines it
// for itemLookup, so main pays for the 8.6 MB once), and `tests/gearIndex.test.mts` runs THIS
// builder over the REAL committed bytes.
//
// IT RE-STATES NOTHING. Slots, classes, sockets, extraction tiers, the haste lock, the focus family
// and the effect one-liner join are all the same calls the donor index makes — `slotsOf` and
// `COMMITTED_SPELL_FACTS` are exported from effectIndex.ts for exactly this reader. The dedupe is
// the donor index's too: a page contributes at most one row, `|itemname` alias keys are skipped by
// PAGE identity (196 of them), and where two pages describe one item the ITEM'S OWN PAGE wins.
//
// AND SINCE JOS-333 IT ALSO CARRIES LAYER 3 (`eraDerive.ts`, beside this file): the one stated
// acquisition edge that points at out-of-era content, computed ONCE for the whole file before the
// row walk and attached to the rows that have one (`eraDerived`). It is a BUILD-TIME answer on
// purpose — the walk crosses the corpus's recipe and quest graph, and the renderer's job is to read
// a field, not to re-derive it per row per keystroke. The build census counts it like every other
// reading (`eraDerivedRows`), so a rescrape that changes the shape of the answer is visible.
//
// WHAT IT ADDS is the reading of NUMBERS, and there the honesty rule is the census rather than the
// row: `statInteger` (shared/characterSheet.ts) is the parser, a `%` value is admitted for the one
// key that states one, and every value or key the vector does not take is COUNTED BY KEY in
// `GearBuildStats` — so a rescrape that spells a stat a new way turns the suite red instead of
// quietly dropping a column out of the gear table (law 1).

import { deitiesOf, isDeity } from '../../shared/planner/deity'
import { itemKey, type ItemDbEntry, type ItemDbFile } from '../itemsDb'
import { renamedItems } from '../../shared/itemRenames'
import { replacedByIndex, replacedByOf, type ReplacedByIndex } from '../itemReplaced'
import {
  ITEMS_RESEARCH,
  isUnobtainable,
  knowledgeWithResearch,
  type ItemResearchFile,
  type ResearchedKnowledge
} from '../itemsResearch'
import { committedSpellFacts, slotsOf, type SpellFactsIndex } from './effectIndex'
import { COMMITTED_FOCUS_BENEFIT } from './focusBenefit'
import { eraDerivationSteps } from './eraDerive'
import { eraEvidenceOf, type EraEvidence } from './eraEvidence'
import { runSteps, type Steps } from '../yieldingSteps'
import {
  isHasteLocked,
  normalizeClasses,
  statesNoClass,
  normalizeSlotTokens,
  parseFocusEffect,
  socketTypeOf
} from '../../shared/planner/normalize'
import { extractionTier } from '../../shared/planner/rules'
import { statInteger } from '../../shared/characterSheet'
import { normalizeStatKey, synthesizesVoidSave } from '../../shared/itemUpgrade'
import { isNotUpgradeable } from '../../shared/itemNotUpgradeable'
import { penaltiesGrowFor } from '../itemLaunchClass'
import type { EraDerivation } from '../../shared/planner/era'
import {
  GEAR_INDEX_VERSION,
  isGearStatKey,
  type GearBuildStats,
  type GearEffect,
  type GearIndexPayload,
  type GearRow,
  type GearStats
} from '../../shared/planner/gear'
import type { ItemEffect, ItemStat, ItemStatBlock } from '../../shared/itemStats'
import type { ItemUpgradeState } from '../../shared/itemUpgrade'
// THE DROP COLUMNS ARE BUILT HERE (fork decision, kaltinril 2026-08-25 — data-server ruling 4, the
// renderer never munges domain data). The mob catalog is the same committed JSON `eraDerive.ts`
// beside this file reads too, one held copy (a file read on first use, data/corpusFiles.ts); the
// inversion is `shared/itemSources.buildSourceIndex`, the exact fold the renderer's own singleton
// runs, so the Loot drill-down and a Gear row can never disagree about who drops what.
import { committedSources } from '../committedItemSources'
import { dropDetails, mergeItemSources, type SourceIndex } from '../../shared/itemSources'
import { isShieldLike } from '../../shared/planner/shield'
import { parseSkillMods } from '../../shared/planner/skillMod'
import { itemSupply, type SupplyContext } from '../../shared/planner/itemSupply'
import { committedSupplyContext } from './gearSupply'
import { gearSourceOf } from '../../shared/planner/gearSource'
import { gearWornOf, type GearWorn } from '../../shared/planner/wornEffect'
import { committedSpellLines, type SpellLinesOf } from './spellLines'

/** Tier 1 — any upgraded state answers the SV VOID question identically (phase 0: it reads `full > 0`). */
const ANY_UPGRADED: ItemUpgradeState = { full: 1, fraction: 0 }

/** What a page with no stats block at all states: nothing. One committed page needs it. */
const EMPTY_BLOCK: ItemStatBlock = {
  flags: [],
  stats: [],
  saves: [],
  effects: [],
  exaltationSlots: [],
  extras: []
}

// ---- reading a number out of the corpus ---------------------------------------------------

/**
 * A stat value → a number for the vector, or null when it states none.
 *
 * `statInteger` is the parser (the character sheet's, and the ticket's): `+9` and a bare `10` are
 * integers and a trailing `%` disqualifies the value. THE ONE WIDENING is a whole-value percent —
 * `HASTE: +41%`, 64 pages, and the build census pins that HASTE is the only key it ever fires for.
 * A percent is refused where it would be SUMMED (`characterSheet.ts` says why: a percentage inside
 * an integer total is a lie), and that is not what this is: a gear row is ONE item, so "sort by
 * haste" compares 41% with 36% and adds nothing to anything.
 *
 * Everything else — "Unlimited" charges, "15 and faction at Kindly" — is null, counted, and absent
 * from the vector, because absent means "the item stated no number" and 0 would mean it stated one.
 */
export function gearStatNumber(value: string): number | null {
  const n = statInteger(value)
  if (n !== null) return n
  const m = /^([+-]?\d+)\s*%$/.exec(value.trim())
  return m ? Number.parseInt(m[1], 10) : null
}

/**
 * `WT:` text → a number. The corpus writes "2.5", and on 197 container pages it writes
 * "0.1 Weight Reduction: 20%" (an unkeyed continuation the parser leaves on the value).
 *
 * LEADING-NUMBER, deliberately, because that is exactly what phase 0's `scaleWeightText` reads
 * before it scales — a stricter parse here would put a weight in the vector that the scaler
 * disagrees with, which is the one thing the equivalence test would catch and the wrong way to
 * learn it. Two pages state "?" and land as null.
 */
export function gearWeightNumber(text: string): number | null {
  const m = /-?\d+(?:\.\d+)?/.exec(text)
  return m ? Number(m[0]) : null
}

// ---- the stat block → the vector --------------------------------------------------------------

/**
 * ONE stat block, read into numbers — and everything the reading could not take, counted.
 *
 * Exported (and pure) because it is the half of the build the equivalence test drives directly:
 * `tests/gearIndex.test.mts` proves that scaling the VECTOR agrees with `scaleStatBlock` on the
 * BLOCK for every equippable item, and it can only do that honestly if it reads the block with
 * this exact function rather than a second copy of it.
 */
export interface GearStatReading {
  stats: GearStats
  /** `Range:` verbatim when it was not a single number */
  rangeText?: string
  /** the elemental damage lines added up (`elementalDmgOf`) */
  elementalDmg?: number
  /** values read by `statInteger` */
  integers: number
  /** values read as a whole-value percent */
  percents: number
  /** normalized keys the vector does not index, by key */
  unindexed: Record<string, number>
  /** indexed keys whose value no parse could read, by key */
  unreadable: Record<string, number>
}

const bump = (m: Record<string, number>, key: string): void => {
  m[key] = (m[key] ?? 0) + 1
}

/** The `KEY: value` rows (attributes and saves alike) folded into the vector. */
function foldStatRows(rows: readonly ItemStat[], out: GearStatReading): void {
  for (const row of rows) {
    const key = normalizeStatKey(row.key)
    if (!isGearStatKey(key)) {
      bump(out.unindexed, key)
      continue
    }
    const n = gearStatNumber(row.value)
    if (n === null) {
      bump(out.unreadable, key)
      continue
    }
    if (statInteger(row.value) === null) out.percents++
    else out.integers++
    // Last stated wins. No committed page states one indexed key twice today; if one ever does,
    // the duplicate is the page's own text and the later line is the one the window would draw.
    out.stats[key] = n
  }
}

/**
 * The block's structural numbers — the fields `parseStatsBlock` keys into their own slots rather
 * than into `stats[]`. `Range:` is the one that can refuse: 30 arrow pages state a triple
 * ("50 / 75 / 100"), which is not one number and is kept VERBATIM on the row instead of being
 * silently reduced to its first third.
 */
function foldStructural(block: ItemStatBlock, out: GearStatReading): void {
  const s = out.stats
  if (block.ac !== undefined) s.AC = block.ac
  if (block.dmg !== undefined) s.DMG = block.dmg
  if (block.atkDelay !== undefined) s.DELAY = block.atkDelay
  if (block.dmgBonus !== undefined) s.DMG_BONUS = block.dmgBonus
  if (block.backstab !== undefined) s.BACKSTAB = block.backstab
  if (block.weight !== undefined) {
    const w = gearWeightNumber(block.weight)
    if (w === null) bump(out.unreadable, 'WEIGHT')
    else s.WEIGHT = w
  }
  if (block.range === undefined) return
  const range = statInteger(block.range)
  if (range === null) out.rangeText = block.range
  else s.RANGE = range
}

/** Elemental damage lines; BANE hits one body type, so it is not elemental. */
const ELEMENTAL_DMG_KEYS: ReadonlySet<string> = new Set(['FIRE_DMG', 'COLD_DMG', 'POISON_DMG', 'MAGIC_DMG', 'DISEASE_DMG'])

/** The elemental damage a block states (`Fire DMG: 4`), added up; undefined when it states none. */
export function elementalDmgOf(block: ItemStatBlock): number | undefined {
  let total: number | undefined
  for (const row of block.stats) {
    const n = ELEMENTAL_DMG_KEYS.has(normalizeStatKey(row.key)) ? statInteger(row.value) : null
    if (n !== null) total = (total ?? 0) + n
  }
  return total
}

export function readGearStats(block: ItemStatBlock): GearStatReading {
  const out: GearStatReading = { stats: {}, integers: 0, percents: 0, unindexed: {}, unreadable: {} }
  foldStatRows([...block.stats, ...block.saves], out)
  foldStructural(block, out)
  const elemental = elementalDmgOf(block)
  if (elemental !== undefined) out.elementalDmg = elemental
  return out
}

// ---- the build ------------------------------------------------------------------------------

interface Acc {
  seenPages: Set<string>
  rows: Map<string, GearRow>
  fromCanonical: Set<string>
  unknownSlots: Set<string>
  unknownDeities: Set<string>
  unindexed: Map<string, number>
  unreadable: Map<string, number>
  /** LAYER 3, built once for the whole file before the walk (`eraDerive.ts`) — itemKey → the edge */
  derived: ReadonlyMap<string, EraDerivation>
  /** what replaced each item, both pages' words joined (`itemReplaced.ts`), built once for the whole file */
  replaced: ReplacedByIndex
  stats: Omit<
    GearBuildStats,
    'unindexedStatKeys' | 'unreadableStatKeys' | 'unknownSlotTokens' | 'unknownDeityTokens'
  >
}

function newAcc(derived: ReadonlyMap<string, EraDerivation>, replaced: ReplacedByIndex): Acc {
  return {
    replaced,
    seenPages: new Set(),
    rows: new Map(),
    fromCanonical: new Set(),
    unknownSlots: new Set(),
    unknownDeities: new Set(),
    unindexed: new Map(),
    unreadable: new Map(),
    derived,
    stats: {
      pages: 0,
      aliasKeys: 0,
      slotless: 0,
      duplicatePages: 0,
      weaponRows: 0,
      effectRows: 0,
      spellJoined: 0,
      socketless: 0,
      voidSynthRows: 0,
      eraDerivedRows: 0,
      dropRows: 0,
      shieldRows: 0,
      wornStatRows: 0,
      wornUnknownRows: 0,
      statValues: 0,
      percentValues: 0,
      rangeTexts: 0
    }
  }
}

/** One item's reading, folded into the build census. */
function foldReading(acc: Acc, read: GearStatReading): void {
  acc.stats.statValues += read.integers
  acc.stats.percentValues += read.percents
  if (read.rangeText !== undefined) acc.stats.rangeTexts++
  for (const [key, n] of Object.entries(read.unindexed)) {
    acc.unindexed.set(key, (acc.unindexed.get(key) ?? 0) + n)
  }
  for (const [key, n] of Object.entries(read.unreadable)) {
    acc.unreadable.set(key, (acc.unreadable.get(key) ?? 0) + n)
  }
}

/** One effect line, read exactly as the donor index reads it (see `GearEffect`). */
function gearEffect(effect: ItemEffect, spells: SpellFactsIndex, acc: Acc): GearEffect {
  const socket = socketTypeOf(effect.kind)
  const rank = socket === 'focus' ? parseFocusEffect(effect.name) : null
  const benefit = socket === 'focus' ? COMMITTED_FOCUS_BENEFIT(effect.name) : null
  const facts = spells.get(effect.name.trim().toLowerCase()) ?? {}
  if (Object.keys(facts).length > 0) acc.stats.spellJoined++
  // Absent fields are OMITTED rather than set to `undefined`, here and on the row: the payload
  // crosses IPC, where a structured clone keeps an explicit `undefined` and a JSON round trip
  // does not. One shape on both sides of the wire, and absent stays the only spelling of unknown.
  return {
    ...facts,
    name: effect.name,
    ...(effect.detail === undefined ? {} : { detail: effect.detail }),
    ...(effect.reqLevel === undefined ? {} : { reqLevel: effect.reqLevel }),
    kind: effect.kind,
    ...(socket === null ? {} : { socket, tierRequired: extractionTier(socket) }),
    ...(isHasteLocked(socket, effect.name, effect.detail) ? { hasteLocked: true as const } : {}),
    ...(rank === null ? {} : { family: rank.family, familyTier: rank.tier }),
    ...(benefit === null ? {} : { benefit })
  }
}

/**
 * The row's worn effect (`GearRow.worn`), read off its spell's lines against the BASE stats (the block
 * showing the effect's own number is told apart there: `wornEffect.ts` rule 1). A ramp at the line's
 * stated level, else its low end. Absent when the item states no worn effect.
 */
function wornField(block: ItemStatBlock, own: GearStats, linesOf: SpellLinesOf): { worn?: GearWorn } {
  const effect = block.effects.find((e) => e.kind === 'worn')
  if (effect === undefined) return {}
  return { worn: gearWornOf(effect.name, linesOf(effect.name), own, effect.reqLevel ?? 1) }
}

/** Race tokens, upper-cased and de-punctuated; nothing else is claimed (see `GearRow.races`). */
function normalizeRaces(races: readonly string[] | undefined): string[] {
  const out: string[] = []
  for (const raw of races ?? []) {
    const token = raw.trim().replace(/[,.;:]+$/, '').toUpperCase()
    if (token !== '' && !out.includes(token)) out.push(token)
  }
  return out
}

/**
 * The fields a row states only when the corpus stated them.
 *
 * Kept apart from the row literal because "absent means absent" costs a conditional per field,
 * and thirteen of those in one function is a complexity score rather than a thought.
 */
function optionalFields(
  k: ResearchedKnowledge,
  read: GearStatReading | null,
  voidSynth: boolean,
  era: EraEvidence
): Partial<GearRow> {
  return {
    ...(k.iconId === undefined ? {} : { iconId: k.iconId }),
    // The banner and layer 3, from the one builder the donor index also calls (`eraEvidence.ts`).
    ...era,
    ...(k.stats?.skill === undefined ? {} : { skill: k.stats.skill }),
    ...(read?.rangeText === undefined ? {} : { rangeText: read.rangeText }),
    ...(read?.elementalDmg === undefined ? {} : { elementalDmg: read.elementalDmg }),
    ...(voidSynth ? { voidSynth: true as const } : {}),
    ...(penaltiesGrowFor(k.name, k.page, k.stats) ? { penaltiesGrow: true as const } : {}),
    // Copied per row (donors do the same) so a consumer never needs a second index to answer
    // "where does this drop".
    ...(k.dropsFrom === undefined ? {} : { wikiSources: k.dropsFrom.map((s) => ({ ...s })) })
  }
}

/**
 * What one KEPT row contributes to the census — run in a final pass over the deduped rows, never
 * as each row is built.
 *
 * IT USED TO RUN AT BUILD TIME AND THAT WAS QUIETLY WRONG (found by JOS-341's sweep). A duplicate
 * page's row is counted the moment it is built and then thrown away by `remember`, so every one of
 * these numbers over-reported by however many duplicates happened to have the property. It read as
 * exact for `eraDerivedRows` only because no duplicated page carried a derivation until layer 3
 * grew the dropper edge; then eighteen did, and `stats.eraDerivedRows` and the rows themselves
 * disagreed. The stats are documented as counts of ROWS, so they are taken from the rows.
 */
function countRow(acc: Acc, row: GearRow): void {
  if (row.stats.DMG !== undefined || row.stats.DELAY !== undefined) acc.stats.weaponRows++
  if (row.effects.length > 0) acc.stats.effectRows++
  acc.stats.socketless += row.effects.filter((e) => e.socket === undefined).length
  if (row.voidSynth === true) acc.stats.voidSynthRows++
  if (row.eraDerived !== undefined) acc.stats.eraDerivedRows++
  if (row.dropMobs !== undefined) acc.stats.dropRows++
  if (row.shield === true) acc.stats.shieldRows++
  if (row.worn !== undefined && row.worn.stats === undefined) acc.stats.wornUnknownRows++
  if (row.worn?.stats !== undefined && Object.keys(row.worn.stats).length > 0) acc.stats.wornStatRows++
}

/**
 * What the corpus's two witnesses say about WHERE a row drops, and whether it reads as a shield —
 * both answered once, here, and carried on the wire (`GearRow`'s four aligned arrays and `shield`;
 * gear.ts states why). ABSENT when nobody names the item: an empty array would be this index
 * inventing "drops from nothing" where the catalog merely stated nothing (law 1).
 */
function withDrops(row: GearRow, sources: SourceIndex, supplyOf: SupplyContext): GearRow {
  const merged = mergeItemSources(sources.get(row.key) ?? [], row.wikiSources)
  const drops = dropDetails(merged)
  // How fast copies come in, for the void mote ranking: absent when no page states a road.
  const supply = itemSupply(row, merged, supplyOf)
  // How you get it, one word (the Gear tab's Source column): read off the same two roads.
  const rewards = supplyOf.rewards(row.key)
  const source = gearSourceOf(rewards, drops.dropMobs.length, row.playerCrafted)
  return {
    ...row,
    ...(drops.dropMobs.length === 0 ? {} : drops),
    ...(source === undefined ? {} : { source }),
    ...(rewards.length === 0 ? {} : { rewardedBy: rewards.map((r) => r.quest) }),
    ...(supply.roads === 0 ? {} : { supply }),
    ...(isShieldLike(row) ? { shield: true as const } : {})
  }
}

/**
 * The three committed tables a build reads beside the corpus, as one object: the curated layer,
 * the spell join and — since 2026-08-25 — the mob catalog's item→mob inversion. Each defaults to
 * the committed one in `buildGearIndex` and is injectable so a test can drive any from a fixture.
 */
interface BuildDeps {
  research: ItemResearchFile
  spells: SpellFactsIndex
  sources: SourceIndex
  supply: SupplyContext
  /** a spell's effect lines by name, undefined when the spell list lacks it (the worn effect's reading) */
  spellLines: SpellLinesOf
}

/**
 * A newer item replaced it (owner, 2026-12-15): the sheets leave it out unless held (`GearRow.replacedBy`). And the
 * roads no mob or quest states, a merchant and foraging, for "where to get it is not known" (`sourceText.sourceUnknown`).
 */
function replacedAndRoads(k: ResearchedKnowledge, by: readonly string[]): Pick<GearRow, 'replacedBy' | 'sold' | 'foraged'> {
  const foraged = (k.foraged?.length ?? 0) > 0 || k.foragedNote !== undefined || k.foragedCategory === true
  return {
    ...(by.length === 0 ? {} : { replacedBy: [...by] }),
    ...((k.soldBy?.length ?? 0) > 0 ? { sold: true as const } : {}),
    ...(foraged ? { foraged: true as const } : {})
  }
}

/** One page → its row, or null when the corpus places the item in no slot at all. */
function pageRow(entry: ItemDbEntry, deps: BuildDeps, acc: Acc): GearRow | null {
  const { research, spells } = deps
  const k = knowledgeWithResearch(entry, research)
  // One committed page states no stats block at all. Defaulting it here rather than threading an
  // optional through every field below is the difference between a row builder and a chain of
  // question marks — and an empty block reads as exactly what it is: an item that states nothing.
  const block: ItemStatBlock = k.stats ?? EMPTY_BLOCK
  const slot = normalizeSlotTokens(block.slot)
  for (const token of slot.unknown) acc.unknownSlots.add(token)
  const slots = slotsOf(k, slot.slots)
  if (slots.length === 0) return null

  const read = readGearStats(block)
  foldReading(acc, read)
  const deities = deitiesOf(entry.statsBlock)
  for (const d of deities) if (!isDeity(d)) acc.unknownDeities.add(d)
  const skillMods = parseSkillMods(block.flags)
  // LAYER 3 is keyed by the PAGE's canonical key (`eraDerive.ts` walks pages, not alias keys), while
  // the row's key comes from the item NAME. They differ on the 196 `|itemname` alias pages, and the
  // page is the thing the derivation walked, so the page is what it is looked up by.
  const row: GearRow = {
    key: itemKey(k.name),
    name: k.name,
    searchKey: k.name.toLowerCase(),
    slots,
    classes: normalizeClasses(block.classes),
    races: normalizeRaces(block.races),
    // R2's fourth condition, read from the RAW block rather than the parsed flags - the scrape-time
    // parser shreds the comma-separated deity list into bare flag entries, so the line is only
    // whole here. `planner/deity.deitiesOf` states the measurement.
    ...(deities.length === 0 ? {} : { deities }),
    flags: [...block.flags],
    ...(skillMods.length === 0 ? {} : { skillMods }),
    // Listed all the same; the recommenders leave it out (`GearRow.unobtainable`).
    ...(isUnobtainable(k) ? { unobtainable: true as const } : {}),
    ...replacedAndRoads(k, replacedByOf(acc.replaced, entry)),
    ...(statesNoClass(block.classes) ? { noClass: true as const } : {}),
    quest: k.quest,
    playerCrafted: k.playerCrafted === true,
    stats: read.stats,
    effects: block.effects.map((e) => gearEffect(e, spells, acc)),
    ...wornField(block, read.stats, deps.spellLines),
    ...optionalFields(k, read, synthesizesVoidSave(block, ANY_UPGRADED), eraEvidenceOf(entry.page, k.eraTag, acc.derived)),
    // Never leveled up (shared/itemNotUpgradeable.ts: the owner's ruling, 2026-12-13).
    ...(isNotUpgradeable(k.name) || isNotUpgradeable(entry.page) ? { notUpgradeable: true as const } : {})
  }
  return withDrops(row, deps.sources, deps.supply)
}

/**
 * Keep at most one row per item key. A later page wins ONLY when it is the item's OWN page and the
 * row already held is not — the donor index's dedupe 2, for the same six duplicated item names.
 */
function remember(acc: Acc, entry: ItemDbEntry, row: GearRow): void {
  const canonical = itemKey(entry.page) === row.key
  if (acc.rows.has(row.key)) {
    acc.stats.duplicatePages++
    if (!canonical || acc.fromCanonical.has(row.key)) return
  }
  acc.rows.set(row.key, row)
  if (canonical) acc.fromCanonical.add(row.key)
}

function addPage(acc: Acc, entry: ItemDbEntry, deps: BuildDeps): void {
  if (acc.seenPages.has(entry.page)) {
    acc.stats.aliasKeys++
    return
  }
  acc.seenPages.add(entry.page)
  acc.stats.pages++
  const row = pageRow(entry, deps, acc)
  if (row === null) {
    acc.stats.slotless++
    return
  }
  remember(acc, entry, row)
}


/**
 * The committed file → the served payload. The curated layer, the spell join and the mob
 * catalog's inversion default to the committed ones and are injectable so a test can drive any
 * from a fixture.
 */
export function buildGearIndex(
  file: ItemDbFile,
  research: ItemResearchFile = ITEMS_RESEARCH,
  spells: SpellFactsIndex = committedSpellFacts(),
  sources: SourceIndex = committedSources()
): GearIndexPayload {
  return runSteps(gearIndexSteps(file, research, spells, sources))
}

/** Pages built between two safe stopping points — the same grain as layer 3's walk, and for the
 *  same reason: the runner decides how long a slice is, this only has to be finer than that. */
const PAGES_PER_STEP = 64

/**
 * `buildGearIndex` as STEPS (`../yieldingSteps.ts`), so the IPC handler can build it in the main
 * process WITHOUT HOLDING IT: the first Gear visit used to stop every window's IPC for the whole
 * build (perf audit, 2026-10-20: 204 ms of main-loop lag). Same walks, same order, same payload —
 * layer 3's own steps first, then the row walk, yielding between pages; the census is still taken
 * in one pass at the end, over the kept rows.
 */
export function* gearIndexSteps(
  file: ItemDbFile,
  research: ItemResearchFile = ITEMS_RESEARCH,
  spells: SpellFactsIndex = committedSpellFacts(),
  sources: SourceIndex = committedSources()
): Steps<GearIndexPayload> {
  const derivations = yield* eraDerivationSteps(file)
  return yield* gearRowSteps(file, derivations, { research, spells, sources, supply: committedSupplyContext(sources, file), spellLines: committedSpellLines })
}

/**
 * The same build over layer 3 the caller ALREADY HOLDS for `file` (`indexCurrent.ts` keeps one copy
 * for the gear index and the donor index alike), with the committed research, spells and sources.
 */
export function* gearIndexStepsOn(
  file: ItemDbFile,
  derivations: ReadonlyMap<string, EraDerivation>
): Steps<GearIndexPayload> {
  const sources = committedSources()
  const deps: BuildDeps = { research: ITEMS_RESEARCH, spells: committedSpellFacts(), sources, supply: committedSupplyContext(sources, file), spellLines: committedSpellLines }
  return yield* gearRowSteps(file, derivations, deps)
}

/** The row walk and the census, over layer 3 as given. */
function* gearRowSteps(
  file: ItemDbFile,
  derivations: ReadonlyMap<string, EraDerivation>,
  deps: BuildDeps
): Steps<GearIndexPayload> {
  const acc = newAcc(derivations, replacedByIndex(file.items ?? {}))
  // Through the rename overlay (JOS-415) — same reasoning as `buildPlannerIndex`: a gear row is a
  // DISPLAYED name, and `addPage`'s page dedupe already absorbs the alias key.
  let walked = 0
  for (const entry of Object.values(renamedItems(file.items ?? {}))) {
    addPage(acc, entry, deps)
    if (++walked % PAGES_PER_STEP === 0) yield
  }
  // The census is taken from the KEPT rows, after dedupe (see `countRow`).
  for (const row of acc.rows.values()) countRow(acc, row)
  return {
    version: GEAR_INDEX_VERSION,
    scrapedAt: file.scrapedAt,
    rows: [...acc.rows.values()],
    stats: {
      ...acc.stats,
      unindexedStatKeys: Object.fromEntries([...acc.unindexed].sort((a, b) => b[1] - a[1])),
      unreadableStatKeys: Object.fromEntries([...acc.unreadable].sort((a, b) => b[1] - a[1])),
      unknownSlotTokens: [...acc.unknownSlots],
      unknownDeityTokens: [...acc.unknownDeities]
    }
  }
}
