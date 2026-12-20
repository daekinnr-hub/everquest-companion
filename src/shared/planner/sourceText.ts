// planner/sourceText.ts — WHERE AN ITEM COMES FROM, in words, for the gear screens: the one line the Best in slot
// hovers end on (`sourceText`) and the full list the Gear tab's Source cell opens (`sourceGroups`; owner, 2026-12-12:
// "on however should show what drops or which tradeskill or which quest"). One wording for both. Pure, and nothing here
// runs per row: both are called by an open hover.

import type { ItemMarks } from '../itemKnowledge'
import { itemSourceOutOfEra, witnessedItemSources, type DropWitness, type ItemSource, type WitnessedSource } from '../itemSources'
import type { ItemDropSource, ItemSoldBy } from '../types'
import { ITEM_SOURCE_TITLE } from '../quests/questItemTags'
import type { QuestItemSourceKind } from '../quests/types'
import { currentEra, ERA_LABEL, eraFromTag, eraRank, eraVerdict, zoneEra, type Era } from './era'
import type { GearRow } from './gear'

/** One dropper: `Lower Guk · the froglok king (lvl 47)`, the parts nobody stated left out. */
export function dropText(zone: string, mob: string | undefined, level: string | undefined): string {
  const who = mob ? `${mob}${level ? ` (lvl ${level})` : ''}` : ''
  return [zone, who].filter((part) => part !== '').join(' · ')
}

const PLAYER_CRAFTED = 'Player crafted'
export const SOURCE_NOT_STATED = 'Source not stated'

/** The dropper `sourceText` names (its place chips are that mob's: shared/mobPlace.ts); undefined when the line names none. */
export function sourceMob(row: Pick<GearRow, 'dropZones' | 'dropMobs'>): string | undefined {
  const i = (row.dropZones ?? []).findIndex((z) => z !== '')
  const mob = i < 0 ? row.dropMobs?.find((m) => m !== '') : row.dropMobs?.[i]
  return mob === undefined || mob === '' ? undefined : mob
}

const SOLD = 'Sold by a merchant'
const FORAGED = 'Foraged'

/** The fields that say where an item comes from. */
export type SourceFields = Pick<GearRow, 'dropZones' | 'dropMobs' | 'dropLevels' | 'wikiSources' | 'playerCrafted' | 'rewardedBy' | 'sold' | 'foraged'>

/**
 * Where it comes from, in one line: the first zone and mob, with the mob's level; else the first mob with none; else
 * the quest that rewards it; else how it is made, sold or foraged; else `SOURCE_NOT_STATED` (`sourceUnknown`).
 */
export function sourceText(row: SourceFields): string {
  const drop = dropLine(row)
  if (drop !== undefined) return drop
  const quest = row.rewardedBy?.[0]
  if (quest !== undefined) return `${ITEM_SOURCE_TITLE.questReward} ${quest}`
  return otherRoad(row) ?? SOURCE_NOT_STATED
}

/** The first dropper with a zone; else the first with none. */
function dropLine(row: SourceFields): string | undefined {
  const mobs = row.dropMobs ?? []
  const zone = row.dropZones?.find((z) => z !== '')
  const i = zone === undefined ? mobs.findIndex((m) => m !== '') : (row.dropZones ?? []).indexOf(zone)
  return i < 0 ? undefined : dropText(zone ?? '', mobs[i], row.dropLevels?.[i])
}

/** Made, sold or foraged, in that order. */
function otherRoad(row: SourceFields): string | undefined {
  if (row.playerCrafted) return PLAYER_CRAFTED
  if (row.sold === true) return SOLD
  return row.foraged === true ? FORAGED : undefined
}

/**
 * NOTHING SAYS WHERE TO GET IT (owner, 2026-12-15: *"if we do not know where to get an item, put a ?"*): no mob drops
 * it (either witness), no quest rewards it, no recipe makes it, no merchant sells it, nobody forages it. The same test
 * that makes `sourceText` say `SOURCE_NOT_STATED`; the Best in slot sheets mark such an item "?". `looted`: the
 * character's own loot names where it dropped (`droppedBy.lootedPlaces`), which says where to get it too (owner,
 * 2026-12-16: Bracer of the Witless, looted, showed "?"). Owned but never looted (bought, a reward, a trade) is not that.
 */
export function sourceUnknown(row: SourceFields, looted = false): boolean {
  return !looted && (row.dropMobs?.length ?? 0) === 0 && (row.wikiSources?.length ?? 0) === 0 && sourceText(row) === SOURCE_NOT_STATED
}

/** The item card's droppers (PR #36): each one's line and mob (for its place chips), and how many are left out. */
export interface CardDrops {
  lines: { text: string; mob: string }[]
  total: number
}

/** Zones a card names for one dropper: a black wolf has eight. */
const CARD_ZONES = 3

/** The word for an expansion nothing names. */
export const LATER_EXPANSION = 'a later expansion'

/** The expansion something not in the game yet waits for: the first of `named` still to come (a revamp of a Classic zone
 *  names none: `a later expansion`). */
export function laterWord(named: readonly (Era | null)[]): string {
  const era = named.find((e) => e !== null && eraRank(e) > eraRank(currentEra()))
  return era ? ERA_LABEL[era] : LATER_EXPANSION
}

/** The expansion a dropper waits for (`Velious`), undefined for one in the game today (the app's own era verdicts). */
export function laterEra(s: ItemSource): string | undefined {
  if (!itemSourceOutOfEra(s) && eraVerdict(s.zones) !== 'out-of-era') return undefined
  return laterWord([s.eraTag === undefined ? null : eraFromTag(s.eraTag), ...s.zones.map(zoneEra)])
}

/**
 * The wiki's and the mob database's droppers of an item (the item card, the Loot item page), the surest first: both the item's page and the mob's name it, then the item's
 * page alone, then a mob page the item's page does not back (`DropWitness`; owner, 2026-12-08: "WHY DOES IT SAY A RHINO
 * HOOF DROPS FROM A SUCCULENT?"). Same order within each. A dropper not in the game yet comes after every one that is and
 * names its expansion: a Jacinth's list opened with Kael Drakkel.
 */
export function rankedDrops(catalog: readonly ItemSource[], wiki: readonly ItemDropSource[] | undefined): { s: WitnessedSource; later: string | undefined }[] {
  const rank: Record<DropWitness, number> = { both: 0, itemPage: 1, mobPage: 2 }
  const ranked = witnessedItemSources(catalog, wiki).map((s) => ({ s, later: laterEra(s) }))
  return ranked.sort((a, b) => Number(a.later !== undefined) - Number(b.later !== undefined) || rank[a.s.witness ?? 'both'] - rank[b.s.witness ?? 'both'])
}

/** The first `max` of them as the card's lines. */
export function cardDrops(catalog: readonly ItemSource[], wiki: readonly ItemDropSource[] | undefined, max: number): CardDrops {
  const ranked = rankedDrops(catalog, wiki)
  const zonesText = (zones: readonly string[]): string =>
    zones.length > CARD_ZONES ? `${zones.slice(0, CARD_ZONES).join(', ')} +${String(zones.length - CARD_ZONES)}` : zones.join(', ')
  // Two pages of one mob read the same: one line.
  const lines = new Map(ranked.map(({ s, later }) => [`${dropText(zonesText(s.zones), s.mob, s.levelText)}${later === undefined ? '' : ` (${later})`}`, s.mob]))
  return { lines: [...lines].slice(0, max).map(([text, mob]) => ({ text, mob })), total: lines.size }
}

/** A merchant's name, without the page title's own `(NPC)` or `(<zone>)`. */
export function sellerName(s: ItemSoldBy): string {
  const name = s.vendor.replace(/ \((?:NPC|Merchant)\)$/, '')
  const zone = s.zone === undefined ? '' : ` (${s.zone})`
  return zone !== '' && name.endsWith(zone) ? name.slice(0, -zone.length) : name
}

/** One merchant, `Klok Ixmid (East Cabilis)`: the zone once. */
function sellerText(s: ItemSoldBy): string {
  return s.zone === undefined ? sellerName(s) : `${sellerName(s)} (${s.zone})`
}

/** The item card's merchants: their lines, and how many there are in all. */
export interface CardSellers {
  lines: string[]
  total: number
}

/** A merchant in the order the lists draw them; `later`: the expansion it waits for. */
export interface RankedSeller {
  row: ItemSoldBy
  text: string
  later?: string
}

/**
 * The merchants of an item (the item card: owner, 2026-12-16, "if we know who an item is sold by yes give say 2-3
 * options"; the Loot item page lists them all). Options are places: one merchant of each zone before a second in any, in the wiki's order. One not in the
 * game yet (`later`: tradeskillSellers.ts `sellerOutOfEra`) comes after every one that is and names its expansion. A
 * "merchant" that is itself a zone is a heading in the page's list, left out.
 */
export function rankedSellers(rows: readonly ItemSoldBy[] | undefined, later: (row: ItemSoldBy) => boolean): RankedSeller[] {
  const perZone = new Map<string, number>()
  const placed = (rows ?? []).filter((row) => row.zone !== undefined || zoneEra(row.vendor) === null).map((row) => {
    const turn = perZone.get(row.zone ?? '') ?? 0
    perZone.set(row.zone ?? '', turn + 1)
    const wait = later(row) ? laterWord([row.velious === true ? 'velious' : null, row.zone === undefined ? null : zoneEra(row.zone)]) : undefined
    return { seller: { row, text: sellerText(row), ...(wait === undefined ? {} : { later: wait }) }, turn }
  })
  placed.sort((a, b) => Number(a.seller.later !== undefined) - Number(b.seller.later !== undefined) || a.turn - b.turn)
  const once = new Map<string, RankedSeller>()
  for (const { seller } of placed) if (!once.has(seller.text)) once.set(seller.text, seller)
  return [...once.values()]
}

/** The first `max` of them as the card's lines. */
export function cardSellers(rows: readonly ItemSoldBy[] | undefined, later: (row: ItemSoldBy) => boolean, max: number): CardSellers {
  const lines = rankedSellers(rows, later).map((s) => (s.later === undefined ? s.text : `${s.text} (${s.later})`))
  return { lines: lines.slice(0, max), total: lines.length }
}

/** How many sources of one kind the list names before "and N more". */
export const SOURCES_SHOWN = 8

export interface SourceGroup {
  kind: QuestItemSourceKind
  /** `Dropped by`, `Quest reward from`, `Crafted`, `Sold by` */
  title: string
  lines: string[]
  /** `Dropped by` only: each line's mob, in `lines`' order, for its place chips (shared/mobPlace.ts) */
  mobs?: string[]
  /** `and 12 more`, absent when every source is listed */
  more?: string
}

/**
 * Every source the data states, grouped: the mobs that drop it (`sources`, both wiki witnesses merged), the quests that
 * reward it, the tradeskills that make it and the merchants that sell it (`marks`, absent until they are read). An
 * epic's quests come first, as the Source word does. Empty when nothing states one.
 */
export function sourceGroups(
  row: Pick<GearRow, 'source' | 'playerCrafted' | 'rewardedBy'>,
  sources: readonly ItemSource[],
  marks: Pick<ItemMarks, 'madeBy' | 'soldBy'> | undefined
): SourceGroup[] {
  const group = (kind: QuestItemSourceKind, all: readonly string[]): SourceGroup[] => {
    const lines = [...new Set(all)]
    if (lines.length === 0) return []
    const rest = lines.length - SOURCES_SHOWN
    return [{ kind, title: ITEM_SOURCE_TITLE[kind], lines: lines.slice(0, SOURCES_SHOWN), ...(rest > 0 ? { more: `and ${String(rest)} more` } : {}) }]
  }
  const dropLines = new Map<string, string>()
  for (const s of sources) {
    const line = dropText(s.zones.join(', '), s.mob, s.levelText)
    if (!dropLines.has(line)) dropLines.set(line, s.mob)
  }
  const drops = group('dropped', [...dropLines.keys()]).map((g) => ({ ...g, mobs: g.lines.map((l) => dropLines.get(l) ?? '') }))
  const quests = group('questReward', row.rewardedBy ?? [])
  const crafted = group('crafted', marks?.madeBy ?? (row.playerCrafted ? [PLAYER_CRAFTED] : []))
  const sold = group('purchased', (marks?.soldBy ?? []).map(sellerText))
  return row.source === 'EPIC' ? [...quests, ...drops, ...crafted, ...sold] : [...drops, ...quests, ...crafted, ...sold]
}
