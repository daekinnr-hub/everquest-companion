// shared/wikiPage.ts — the text of a new eqlwiki page for a name the app's data lacks, built from
// what the log saw, for the player to copy into the wiki and finish from a screenshot (owner ask,
// 2026-10-18: "copy paste the marked up stuff with a button").
//
// Built up from parts, the way the wiki's own pages are (`Fire Beetle Eye`): the era banner, the
// template with only the fields the log can fill, the `dropsfrom` zone blocks, bullet lists and
// categories. Drop rates go on the MOB's page, beside each item it dropped, as the wiki keeps them.
//
// The wiki's blueprints for each page (what a full page may hold; this fills only what the log saw):
//   https://eqlwiki.com/Help:Contents#Item_Page_Blueprint
//   https://eqlwiki.com/Help:Contents#NPC_Page_Blueprint
//   https://eqlwiki.com/Help:Contents#Merchant_Page_Blueprint
//   https://eqlwiki.com/Help:Contents#Spell_Page_Blueprint A page holds no field the log has nothing for and no placeholder; the stats are the
// game's to show and the player's to type, so `statsblock` opens with the blueprint's last lines,
// empty, to type into (STATS_SKELETON; owner, 2026-10-20).

import { eraBanner, firstSeenOf, itemPageEra, npcPageEra, pickPageEra, type PageEraPick } from './wikiPageEra'
import type { KillMap } from './kills'
import { killsFor } from './kills'
import { derivedPrices, factionMob, factionOf, npcOnlySpell, type ClientSpellFacts, type GapDomain, type GapRow, type GapTally, type MobCoin } from './gaps'
import { merchantValueOf } from './gapOffers'
import { itemBaseName } from './itemStats'
import { anyMobDrop, type DropGroups } from './gapDrops'
import { isRewardChest, mobSourceOf } from './rewardChest'
import { wikiZoneLink } from './gapWikiZone'
import { forageAddText } from './gapForage'
import { iconAddText } from './gapIcons'
import { recipeAddText, recipeField, recipeNeed, withRecipeNotes, type GapRecipe } from './gapRecipe'
import { questGiverAddText } from './gapQuestGivers'
import { catalogSellers, logSpot, type VendorFinder, type VendorPlacing } from './gapMobPage'
import type { LootEvent } from './types'
import type { ZoneFaction } from './zoneTallies'
import { killCounts, mobLoot, ownCoin, ownFactions, type MobLootLine } from './mobLoot'
import { SPELL_HEAD, SPELL_TAIL, spellPageValues, type SpellPageShot } from './spellWindow'
import { castBySentence, withCastBy } from './spellCastBy'
import { npcImageName, withPageTitles } from './mobPageTitle'
import { itemCategoryGroups } from './itemCategories'
import { baseStatsblock, shotFields, type ItemPageShot } from './itemPageShot'
import { noticeProof } from './gapNotices'
import { locFinder, questFactsOf, questPageParts, withQuestFields } from './itemQuestFacts'
import { roleClass, roleField, roleOf, withFishedNote } from './gapRoles'
import { questRowPage } from './gapQuestPage'
import type { QuestExtras } from './gapQuests'
import { withFightFields } from './gapFight'
import { respawnFieldLine, withRespawnField } from './gapRespawns'
import { itemsSoldBlock, itemsSoldField, type SoldSeen } from './gapItemsSold'
import { aaFixText } from './gapAas'
import { spellFigureText } from './gapSpellFigures'
import { pageOrAdd, withDescription, withoutStated, type MerchantExtras, type PageStated } from './gapMerchantDescription'
import { pageFieldDraft, pageFieldNeeds, type FieldBlock } from './gapLevelUpdates'
import { dropsFromText, zoneBlocks } from './gapDropsFromUpdates'
import { giftFacts, type GiftSeen } from './gapNpcGifts'

/** A log zone name as the wiki spells it (shared/gapWikiZone.ts); as printed when none is given. */
export type ZoneNamer = (raw: string) => string
const asPrinted: ZoneNamer = (z) => z

export { NO_VALUE, STATS_SKELETON, wikiCoin, type ItemPageShot } from './itemPageShot'

// ---- the parts ---------------------------------------------------------------------------------

/** The banner for a page about these zones, by when it was first seen when none states an era (wikiPageEra.ts). */
export { eraBannerFor } from './wikiPageEra'

export const wikiLink = (page: string): string => `[[${page}]]`

/** A field's bulleted list, a blank line first, as the wiki's own `|foraged` and `|playercrafted` are. */
function bullets(lines: readonly string[]): string {
  return `\n\n${lines.map((l) => `* ${l}`).join('\n')}\n`
}

/** One vendor an item was bought from: its page, the zone it stands in, its `/loc` (ns, ew). */
export interface VendorSeen {
  vendor: string
  /** As the wiki spells it; '' when neither the catalog nor the log names one place. */
  zone: string
  loc?: readonly [number, number]
}

/**
 * `soldby` as the wiki writes it on 1,243 of the 1,278 item pages that fill it (review D1, measured
 * on the cached pages 2026-10-19): `{{ItemWhereTable|`, one `{{ItemWhereRow   | [[Zone]] | [[Vendor]]
 * |  | (ns, ew) }}` per vendor, the zone cell padded to 34 and the vendor cell to 30 (one space past a
 * longer link), the third cell (directions) 15 spaces, the table closed on its own line. A vendor
 * whose spot is unknown leaves the loc cell empty, `|  }}`, as real pages do. Zones then vendors A to Z, an unplaced vendor last.
 */
export function itemWhereTable(vendors: readonly VendorSeen[]): string {
  const cell = (link: string, width: number): string => `${link.padEnd(width - 1)} `
  const unplaced = (v: VendorSeen): number => Number(v.zone === '')
  const sorted = [...vendors].sort((a, b) => unplaced(a) - unplaced(b) || a.zone.localeCompare(b.zone) || a.vendor.localeCompare(b.vendor))
  const rows = sorted.map((v) => {
    const zone = v.zone === '' ? '' : wikiZoneLink(v.zone)
    const loc = v.loc === undefined ? '' : `(${String(v.loc[0])}, ${String(v.loc[1])})`
    return `{{ItemWhereRow   | ${cell(zone, 34)}| ${cell(wikiLink(v.vendor), 30)}|${' '.repeat(15)}| ${loc} }}`
  })
  return `\n\n{{ItemWhereTable|\n${rows.join('\n')}\n}}\n`
}

/** `<onlyinclude>{{Itempage` and one `|key = value` line per field, only the fields given. */
export function templateBlock(template: string, fields: readonly (readonly [string, string])[], onlyinclude = true): string {
  const body = `{{${template}\n${fields.map(([k, v]) => `|${k} = ${v}`).join('\n')}\n}}`
  return onlyinclude ? `<onlyinclude>${body}</onlyinclude>` : body
}

export function categoryLines(names: readonly string[]): string {
  return [...new Set(names)].map((n) => `[[Category:${n}]]`).join('\n')
}

/** The page: the banner of its era, the template, then the categories when there are any. */
function page(template: string, cats: readonly string[], era: PageEraPick): string {
  return [eraBanner(era.era), template, ...(cats.length > 0 ? ['', categoryLines(cats)] : [])].join('\n') + '\n'
}

// ---- what the log saw ---------------------------------------------------------------------------

/** One mob an item was looted from, where, and how often. */
export interface DropSeen {
  zone: string
  /** '' for a Reward Chest payout: its zone stands, no mob (owner, 2026-10-21) */
  mob: string
  drops: number
}

export interface ItemFacts {
  name: string
  drops: DropSeen[]
  /** What a vendor pays at best standing, in copper: an ally offer, else `derivedPrices` (`merchantValueOf`). */
  merchantValue?: number
  /** Merchants the player bought it from. */
  soldBy: VendorSeen[]
  /** The player made it in a combine, or failed one (a mote fusion is not one). */
  crafted: boolean
  /** The tradeskills its combines raised in the same second (engine gaps_craft.rs). */
  tradeskills?: string[]
  /** `|playercrafted` from the recipe the player stated (shared/gapRecipe.ts): it replaces the bare tradeskill. */
  recipeField?: string
  recipeNotes?: GapRecipe['notes']
  /** Where the player foraged it, as the wiki spells the zones (owner, 2026-10-20). */
  foragedIn?: string[]
  /** A loot line stored it in the tradeskill depot, where the game files only tradeskill items. */
  tradeskillIngredient?: boolean
  /** The quest sentences for `|notes` and the `|relatedquests` list (shared/itemQuestFacts.ts). */
  questNote?: string
  relatedQuests?: string
  /** An NPC that handed it over for a keyword, as the log suggests (shared/gapNpcGifts.ts): `dropsfrom` lines. */
  gifts?: GiftSeen[]
  /** When the app first saw it (the row's First): the era banner's evidence when no zone states one (wikiPageEra.ts). */
  firstSeen?: string
}

/** A faction a kill moved: the amount most lines stated, and whether the kill raised it. */
export interface FactionSeen {
  faction: string
  adjust?: number
  /** From the amount's sign or a capped line's "better" / "worse"; absent when neither said. */
  raised?: boolean
}

export interface MobFacts {
  name: string
  zones: string[]
  /** The levels its /con lines stated. */
  levels: number[]
  /** Items looted from it, and on how many corpses. */
  /** `group`: the line is a drop group's (`[[Rusty Weapons]]`), its members folded (owner, 2026-11-10: the kobold page listed every rusty weapon). */
  loot: MobLootLine[]
  /** How many of it the player killed: the drop rates' denominator. */
  kills: number
  /** The player's own killing blows, whose faction lines the log always prints: with none seen, the page can say none. */
  credited: number
  /** The player's own killing blows: with LOOT_NONE_KILLS of them and nothing looted, the page says no loot. */
  ownKills: number
  /** Where a con or hail beside a `/loc` placed it, in `/loc`'s order (y, x, z). */
  points: number[][]
  factions: FactionSeen[]
  /** What its attack lines showed it doing (`Rampages`, `Flurries`): the page's `special`. */
  specials: string[]
  /** What its corpse paid at the player's kills; absent when no kill paid (never "none", gaps_coin.rs). */
  coin?: MobCoin
  /** The quests whose task lines came just after it spoke or took an item (gaps_quests.rs): `related_quests`. */
  quests?: string[]
  /** Its role from the client's target line (`Banker`, `Merchant`, `Warrior GM`; gaps_roles.rs), else a guildmaster's nameplate. */
  role?: string
  /** A new page's description from its nameplate and hail answer (gapMerchantDescription.ts `withDescription`). */
  description?: string
  /** What it quoted or sold the player, a merchant page's `items_sold` (gaps_stock.rs, shared/gapItemsSold.ts). */
  itemsSold?: SoldSeen[]
  /** When the app first saw it (the row's First): the era banner's evidence when no zone states one (wikiPageEra.ts). */
  firstSeen?: string
}

/** What the log saw of mobs beyond the rows: each kill's factions and each mob's `/loc` points. */
export interface MobSightings {
  /** Each pair's kills per zone too (`zones`, gaps_trade.rs): a zone-titled page reads its own zone's. */
  killFactions?: readonly ({ mob: string; n?: number; zone?: string; zones?: readonly ZoneFaction[] } & FactionSeen)[]
  mobLocs?: readonly { mob: string; points: number[][] }[]
  mobSpecials?: readonly { mob: string; specials: readonly string[] }[]
  mobCoin?: readonly MobCoin[]
  /** The player's own pets: a kill by one is a kill of the player's (owner, 2026-10-22: Gonekn). */
  ownPets?: readonly string[]
}

export interface SpellFacts {
  name: string
  /** Only mobs were seen casting it. */
  npcOnly: boolean
  /** What the install's spell files state (src/main/gapSpellFacts.ts); absent when not asked or not found. */
  client?: ClientSpellFacts
  /** What a pasted spell window gave (shared/spellWindow.ts). */
  shot?: SpellPageShot
  /** `Cast by [[X]].` (spellCastBy.ts), added to an NPC-only page's description. */
  castBy?: string
  /** When the app first saw it (the row's First): a spell page's only era evidence (wikiPageEra.ts). */
  firstSeen?: string
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
/** An item at any tier is one item (owner, 2026-10-19): `Rusty Sword +4` is `Rusty Sword`. */
const itemKey = (name: string): string => itemBaseName(name).toLowerCase()
/** One corpse: a loot line per copy of an item prints the same second from the same corpse. */
const corpseOf = (e: LootEvent): string => `${String(e.ts)}|${(e.source ?? '').toLowerCase()}`

/** A zone list as the wiki spells its zones, each once. */
function tallyZones(t: GapTally | undefined, zoneName: ZoneNamer): string[] {
  const raw = t?.all ?? t?.entries.map((e) => e.name) ?? []
  return [...new Set(raw.map(zoneName).filter((z) => z !== ''))]
}

/** The row's zones as the wiki spells them, each once. */
function rowZones(row: GapRow, zoneName: ZoneNamer): string[] {
  return tallyZones(row.details.zones, zoneName)
}

/** Every (zone, mob) the ledger looted the item from, at any tier, with the corpses that dropped it; a chest payout gives its zone and no mob. */
export function dropsSeen(item: string, loot: readonly LootEvent[], zoneName: ZoneNamer = asPrinted): DropSeen[] {
  const byPair = new Map<string, DropSeen & { corpses: Set<string> }>()
  for (const e of loot) {
    if (e.source === undefined || itemKey(e.item) !== itemKey(item)) continue
    const mob = mobSourceOf(e) ?? ''
    const zone = zoneName(e.zone ?? '')
    if (mob === '' && zone === '') continue
    const key = `${zone.toLowerCase()}|${mob.toLowerCase()}`
    const seen = byPair.get(key) ?? { zone, mob, drops: 0, corpses: new Set<string>() }
    seen.corpses.add(corpseOf(e))
    seen.drops = seen.corpses.size
    byPair.set(key, seen)
  }
  return [...byPair.values()].map(({ zone, mob, drops }) => ({ zone, mob, drops }))
}

/**
 * A vendor's row: its catalog page, zone and single spawn point when the catalog can tell which page,
 * else its name as printed and the item's one zone, if seen in only one. A spot the catalog lacks (a
 * page newer than the scrape, or without a location) is the log's `/loc` beside the hail: the point
 * the vendor's own Mobs row already carries (owner, 2026-11-10: Zok Crikk, placed and marked done).
 */
function vendorSeen(vendor: string, zones: readonly string[], zoneName: ZoneNamer, place: VendorPlacing): VendorSeen {
  const at = place.vendorAt?.(vendor, zones)
  const zone = at?.zone !== undefined ? zoneName(at.zone) : zones.length === 1 ? (zones[0] ?? '') : ''
  const loc = at?.loc ?? logSpot(place, vendor)
  return { vendor: at?.page ?? vendor, zone, ...(loc === undefined ? {} : { loc }) }
}

export function itemFacts(row: GapRow, loot: readonly LootEvent[], zoneName: ZoneNamer = asPrinted, place: VendorPlacing = {}): ItemFacts {
  const drops = dropsSeen(row.name, loot, zoneName)
  const mobs = new Set(drops.map((d) => d.mob.toLowerCase()))
  const bought = row.kinds.includes('bought') || row.kinds.includes('quoted')
  const vendors = bought ? (row.details.sources?.entries ?? []).map((e) => e.name).filter((n) => !mobs.has(n.toLowerCase()) && !isRewardChest(n)) : []
  const soldBy = [...vendors, ...catalogSellers(row.name, vendors, place)].map((v) => vendorSeen(v, rowZones(row, zoneName), zoneName, place))
  // A merchant's offer heard at ally wins over the instant-sale estimate; any other never stands in
  // for it (shared/gapOffers.ts `merchantValueOf`, owner ask 2026-10-20).
  const merchantValue = merchantValueOf(row.details, derivedPrices(row.details)?.vendorValue)
  return { name: row.name, drops, soldBy, ...madeAndForaged(row, zoneName), ...(merchantValue === undefined ? {} : { merchantValue }), ...giftFacts(row, zoneName), ...firstSeenOf(row) }
}


/**
 * How the player came by it besides a drop or a merchant (owner, 2026-10-20, every fact the game
 * gives): a combine and the tradeskill it raised, the zones it was foraged in, the tradeskill depot.
 */
function madeAndForaged(row: GapRow, zoneName: ZoneNamer): Pick<ItemFacts, 'crafted' | 'tradeskills' | 'foragedIn' | 'tradeskillIngredient' | 'recipeField' | 'recipeNotes'> {
  const tradeskills = (row.details.tradeskills?.entries ?? []).map((e) => e.name)
  const foragedIn = tallyZones(row.details.forageZones, zoneName).sort((a, b) => a.localeCompare(b))
  const tradeskillIngredient = (row.details.dispositions?.entries ?? []).some((e) => e.name === 'depot')
  const stated = recipeField(row)
  return {
    crafted: row.kinds.includes('crafted') || row.kinds.includes('failed-combine'),
    ...(stated === undefined ? {} : { recipeField: stated, recipeNotes: row.edit?.recipe?.notes }),
    ...(tradeskills.length > 0 ? { tradeskills } : {}),
    ...(foragedIn.length > 0 ? { foragedIn } : {}),
    ...(tradeskillIngredient ? { tradeskillIngredient } : {})
  }
}

/**
 * The levels a mob row's /con lines stated (`L12 indifferent`), lowest first: every reading (`all`),
 * since the eight served entries drop the ones seen least, which are the ends of the range.
 */
function conLevels(row: GapRow): number[] {
  const cons = row.details.cons
  const levels = (cons?.all ?? cons?.entries.map((e) => e.name) ?? []).flatMap((name) => {
    const m = /^L(\d+)/.exec(name)
    return m ? [Number(m[1])] : []
  })
  return [...new Set(levels)].sort((a, b) => a - b)
}

/** `kills` must be a `killIndex` result, as `killsFor` asks. */
export function mobFacts(row: GapRow, loot: readonly LootEvent[], kills: KillMap, seen: MobSightings & { zoneName?: ZoneNamer; dropGroups?: DropGroups } = {}): MobFacts {
  const zoneName = seen.zoneName ?? asPrinted
  const mine = (m: { mob: string }): boolean => same(m.mob, row.name)
  const factions = ownFactions(row, seen.killFactions ?? [])
  return {
    name: row.name,
    zones: rowZones(row, zoneName),
    levels: conLevels(row),
    loot: mobLoot(row, loot, seen.dropGroups),
    ...killCounts(row, kills, seen.ownPets, factions.elsewhere),
    points: (seen.mobLocs ?? []).filter(mine).flatMap((m) => m.points),
    specials: [...new Set((seen.mobSpecials ?? []).filter(mine).flatMap((m) => m.specials))],
    // A zone-titled row's coin is its zone's own (gaps_coin.rs `zones`), else left out (mobLoot.ts `ownCoin`).
    ...ownCoin(row, seen.mobCoin),
    quests: questFactsOf(row)?.quests ?? [],
    ...roleField(row),
    ...itemsSoldField(row),
    factions: factions.here,
    ...firstSeenOf(row)
  }
}

// ---- the pages ------------------------------------------------------------------------------------

/**
 * The rarity word the wiki's own lines put beside a rate, from the bands they use (9,806 measured
 * 2026-10-18; medians 1%, 10%, 27.5%, 56%, 100%).
 */
export function rarityWord(pct: number): string {
  if (pct >= 100) return 'Always'
  if (pct >= 50) return 'Common'
  if (pct >= 25) return 'Uncommon'
  if (pct >= 5) return 'Rare'
  return 'Ultra Rare'
}

/**
 * One `known_loot` line in the wiki's own shape (owner, 2026-10-18): the rarity word in its `drare`
 * span, from the corpses that dropped it over the player's kills. The `ddb` rate span was dropped
 * on 2026-11-23 (see `pctLine`): the wiki's drop database writes the percent now.
 */
export function lootLine(item: string, drops: number, kills: number): string {
  return rateLine(`{{:${item}}}`, drops, kills)
}

/**
 * A group's line (`[[Rusty Weapons]]`), rated the same way (review D2): the corpses that dropped
 * ANY member, over the mob's kills. The wiki writes a group line exactly as an item line, the
 * `drare` span after the link (measured 2026-10-19 on the cached mob pages, 468 group lines:
 * `<li> [[Rusty Weapons]] <span class='drare'>(Rare)</span> ...`).
 */
export function groupLine(group: string, drops: number, kills: number): string {
  return rateLine(wikiLink(group), drops, kills)
}

/**
 * A group line replacing a page's member lines (owner, 2026-10-21): rated by the page's own member
 * rates summed when it states them all (`replaces.rate`), else by the log as any group line.
 */
function replaceLine(row: GapRow, kills: number): string {
  const rate = row.replaces?.rate
  return rate === undefined ? groupLine(factionOf(row), row.count, kills) : pctLine(wikiLink(factionOf(row)), rate)
}

/**
 * Kills of a mob before its loot lines carry a rate and a rarity word (owner, 2026-10-20: "are we a
 * bit overconfident ... I killed this guy 1 time and you have things listed as rare and always?").
 * The same bar as `* None`: under it the line is the item alone.
 */
export const RATE_MIN_KILLS = 10

/** `<li> link </li>`, with the rarity word and the rate only when the log gives one. */
function rateLine(link: string, drops: number, kills: number): string {
  // More drops than kills means kills the log never showed (a groupmate's far kill): no rate beats a false "Always".
  if (kills < RATE_MIN_KILLS || drops > kills) return `<li> ${link} </li>`
  return pctLine(link, Math.round((drops / kills) * 1000) / 10)
}

/**
 * The rarity word only, never the rate (owner, 2026-11-23: "remove the overall %"). The wiki now
 * fills each loot line's percent from its drop database (Special:DropDatabase), and "an authored
 * loot rate always stays as written and overrides the automatic percentage" (API_Documentation),
 * so a copied `[Overall: ~N%]` would hide the wiki's own figure. The app keeps showing the log's
 * rate everywhere else ("keep the statistics in our own app"): only the copied text loses it.
 */
function pctLine(link: string, pct: number): string {
  return `<li> ${link} <span class='drare'>(${rarityWord(pct)})</span> </li>`
}

export function itemPage(f: ItemFacts, shot: ItemPageShot = {}): string {
  const byZone = new Map<string, string[]>()
  for (const d of f.drops) byZone.set(d.zone, [...(byZone.get(d.zone) ?? []), d.mob])
  const fields: [string, string][] = [['itemname', f.name], ...shotFields(shot, f.merchantValue)]
  const tradeskills = f.tradeskills ?? []
  const foragedIn = f.foragedIn ?? []
  if (byZone.size > 0 || f.gifts !== undefined) fields.push(['dropsfrom', zoneBlocks(byZone, f.gifts)])
  // The tradeskill only: trivial, container and components are the player's to type (a skill-up
  // stops at trivial, so the log cannot state it). The wiki's order: playercrafted, soldby, foraged.
  // Unless the player stated the recipe (shared/gapRecipe.ts): then the field is the whole of it.
  if (f.recipeField !== undefined) fields.push(['playercrafted', f.recipeField])
  else if (tradeskills.length > 0) fields.push(['playercrafted', bullets(tradeskills.map(wikiLink))])
  withRecipeNotes(fields, f.recipeNotes)
  if (f.soldBy.length > 0) fields.push(['soldby', itemWhereTable(f.soldBy)])
  if (foragedIn.length > 0) fields.push(['foraged', bullets(foragedIn.map(wikiZoneLink))])
  // The blueprint's groups: classes, slots, skill, kinds, zones (itemCategories.ts).
  const groups = itemCategoryGroups(baseStatsblock(shot), categoryFacts(f, shot, [...byZone.keys(), ...foragedIn]))
  return pageGroups(templateBlock('Itempage', withQuestFields(fields, f)), groups, itemPageEra(f))
}


/** What the categories read: the window's focus, how it came, where, and how it is gathered (a zone in both, once). */
function categoryFacts(f: ItemFacts, shot: ItemPageShot, zones: readonly string[]): Parameters<typeof itemCategoryGroups>[1] {
  return {
    ...(shot.focusEffect === undefined ? {} : { focusEffect: shot.focusEffect }),
    crafted: f.crafted,
    soldBy: f.soldBy.length > 0,
    zones,
    kinds: [...((f.foragedIn ?? []).length > 0 ? ['Foraged'] : []), ...(f.tradeskillIngredient === true ? ['Tradeskill Ingredient'] : [])]
  }
}

/** The page with its categories in groups, a blank line between, as the Werewolf page writes them. */
function pageGroups(template: string, groups: readonly (readonly string[])[], era: PageEraPick): string {
  return [eraBanner(era.era), template, ...groups.flatMap((g) => ['', categoryLines(g)])].join('\n') + '\n'
}

// ---- NPC and merchant pages: the blueprints' full layout ------------------------------------------
//
// Unlike an item page, an NPC page keeps every field of its template, filled or blank (owner,
// 2026-10-18, with a real page): the blueprint's order and its `| key<padding> = value` alignment,
// a blank line between the groups. What the log fills is filled; the rest waits for the screenshot.

/** The NPC Page Blueprint's fields; '' is a blank line between groups. */
const NPC_LAYOUT = ['imagefilename', '', 'name', 'race', 'class', 'level', 'agro_radius', 'run_speed', '', 'zone', 'location', 'respawn_time', '', 'AC', 'HP', 'HP_regen', 'mana_regen', '', 'attacks_per_round', 'attack_speed', 'damage_per_hit', 'special', '', 'description', '', 'known_loot', '', 'common_loot', '', 'factions', '', 'opposing_factions', '', 'related_quests', '']
/** The Merchant Page Blueprint's: no loot, `items_sold` instead (what the merchant quoted or sold the player). */
const MERCHANT_LAYOUT = ['imagefilename', '', 'name', 'race', 'class', 'level', 'agro_radius', 'run_speed', '', 'zone', 'location', '', 'AC', 'HP', 'HP_regen', 'mana_regen', '', 'attacks_per_round', 'attack_speed', 'damage_per_hit', 'special', 'description', '', 'items_sold', '', 'factions', '', 'opposing_factions', '', 'related_quests', '']
/** The fields whose value is a block under the key, not a word beside it. */
const BLOCK_FIELDS = new Set(['description', 'known_loot', 'common_loot', 'items_sold', 'factions', 'opposing_factions', 'related_quests'])

/** `{{Namedmobpage` in its blueprint's layout, `values` filling what they name. */
export function layoutBlock(template: string, layout: readonly string[], values: Readonly<Record<string, string>>): string {
  const lines = layout.map((key) => {
    if (key === '') return ''
    const v = values[key] ?? ''
    return BLOCK_FIELDS.has(key) ? `| ${key} = ${v === '' ? '' : `\n\n${v}`}` : `| ${key.padEnd(17)} = ${v}`
  })
  return `{{${template}\n\n${lines.join('\n')}\n}}`
}

// The NPC picture's name lives in mobPageTitle.ts, a leaf the quest page writer imports too.
export { npcImageName }

/** `/loc` points as the wiki writes `|location`: `(-791, 173), (10, -21)`. */
const locationText = (points: readonly number[][]): string => points.map((p) => `(${String(p[0])}, ${String(p[1])})`).join(', ')

/** A level row's draft (gapLevelUpdates.ts): the template with only `level` and `location`, so the page merge fills nothing else. */
const levelBlock =
  (template: string): FieldBlock =>
  (level, points) =>
    layoutBlock(template, ['level', 'location'], { level, location: locationText(points) })

/** A faction a kill raised: by its amount's sign, else a capped line's word. */
const raises = (f: FactionSeen): boolean | undefined => (f.adjust !== undefined && f.adjust !== 0 ? f.adjust > 0 : f.raised)

/** One faction bullet as a mob page lists it; the amount in its span when a line stated one. */
export function factionLine(f: FactionSeen): string {
  const up = raises(f)
  const css = up === true ? 'oppfac' : 'profac'
  // A capped line (`could not possibly get any better`) states the side and no amount: the sign alone,
  // as the wiki writes an unknown amount (`(+)` 27 pages, `(-)` 82) (owner, 2026-10-22: "indicate it's
  // a POSITIVE increase, even if we don't know the amount").
  const amount = f.adjust !== undefined ? String(f.adjust) : up === undefined ? undefined : up ? '+' : '-'
  return `* ${wikiLink(f.faction)}${amount === undefined ? '' : ` <span class='${css}'>(${amount})</span>`}`
}

/**
 * A kill's factions as the page lists them: lowered under `factions`, raised under
 * `opposing_factions`; one whose direction no line stated is left out. With kills that credited
 * the player and no faction line in that list, the log has shown there are none (owner, 2026-10-19).
 */
function factionBlocks(factions: readonly FactionSeen[], credited: number): Record<string, string> {
  const block = (lines: string[]): string => (lines.length > 0 ? lines.join('\n') : credited > 0 ? '* None' : '')
  return {
    factions: block(factions.filter((f) => raises(f) === false).map(factionLine)),
    opposing_factions: block(factions.filter((f) => raises(f) === true).map(factionLine))
  }
}

/** `description`: a new merchant page's, from its nameplate, its items and its hail answer (gapMerchantDescription.ts). */
type NpcFacts = Pick<MobFacts, 'name' | 'zones' | 'levels' | 'points' | 'factions' | 'credited' | 'specials' | 'quests' | 'role' | 'itemsSold' | 'firstSeen'> & { description?: string; stated?: PageStated }

/** The values both NPC layouts share: image, name, level, zone, location, factions, quests. */
function npcValues(f: NpcFacts): Record<string, string> {
  const lo = f.levels[0]
  const hi = f.levels.at(-1)
  return {
    imagefilename: npcImageName(f.name),
    name: f.name,
    class: roleClass(f.role) ?? '',
    // The wiki writes a range unspaced, `11-13`, four times in five.
    level: lo === undefined || hi === undefined ? '' : lo === hi ? String(lo) : `${String(lo)}-${String(hi)}`,
    zone: f.zones.map(wikiZoneLink).join(', '),
    location: locationText(f.points),
    special: f.specials.join(', '),
    related_quests: (f.quests ?? []).map((q) => `* [[${q}]]`).join('\n'),
    ...factionBlocks(f.factions, f.credited)
  }
}

/** Loot lines in the wiki's list, a group's as `[[Group]]`; '' for none. */
const lootList = (loot: MobFacts['loot'], kills: number): string =>
  loot.length === 0 ? '' : `<ul>\n${loot.map((l) => (l.group === true ? groupLine(l.item, l.drops, kills) : lootLine(l.item, l.drops, kills))).join('\n')}\n</ul>`

/** The page's coins, in its order, with the colour each line's span carries. */
const COINS: readonly (readonly [string, string])[] = [
  ['Platinums', '#e5e4e2'],
  ['Golds', 'gold'],
  ['Silvers', 'silver'],
  ['Coppers', '#CD7F32']
]

/**
 * `MONEY DROPS` as the wiki writes it at the end of `|known_loot` (review E3; measured 2026-10-19 on
 * the cached mob pages, 406 blocks): each coin's least and most over the kills that paid,
 * `<li> 9 - 16 <span style="color:silver"><b>Silvers</b></span></li>`, every coin listed. The log
 * cannot prove a mob pays nothing (gaps_coin.rs), so `NO MONEY DROPS` is never written.
 */
export function moneyBlock(c: MobCoin): string {
  const lines = COINS.map(([word, color], i) => `<li> ${String(c.min[i] ?? 0)} - ${String(c.max[i] ?? 0)} <span style="color:${color}"><b>${word}</b></span></li>`)
  return ['<p><b>MONEY DROPS</b></p>', '<ul>', ...lines, '</ul>'].join('\n')
}

/**
 * Own kills with nothing looted that prove a mob drops no items (owner, 2026-10-20: "Loot is always
 * given even if i'm Feign Death and my pet kills"). Ten, so a rare drop is not called none after a
 * kill or two. Coin is apart: its MONEY DROPS block still follows when a kill paid.
 */
export const LOOT_NONE_KILLS = RATE_MIN_KILLS

/**
 * A mob's page. A drop the wiki files under `|common_loot` (shared loot, `commonLootNames`) goes
 * there; everything else is the mob's own `|known_loot` (owner, 2026-10-19).
 */
export function mobPage(facts: MobFacts, commonLoot: ReadonlySet<string> = new Set()): string {
  // A mote drops from anything: never the mob's loot (anyMobDrop).
  const f = { ...facts, loot: facts.loot.filter((l) => !anyMobDrop(l.item)) }
  const isCommon = (l: MobFacts['loot'][number]): boolean => commonLoot.has(l.item.toLowerCase())
  const loot = f.loot.length === 0 && f.ownKills >= LOOT_NONE_KILLS ? '* None' : lootList(f.loot.filter((l) => !isCommon(l)), f.kills)
  const own = [loot, f.coin === undefined ? '' : moneyBlock(f.coin)].filter((s) => s !== '').join('\n')
  const shared = lootList(f.loot.filter(isCommon), f.kills)
  return page(layoutBlock('Namedmobpage', NPC_LAYOUT, { ...npcValues(f), description: f.description ?? '', known_loot: own, common_loot: shared }), f.zones, npcPageEra(f))
}

/** The files' facts and the spell window's as Spell Page Blueprint fields (shared/spellWindow.ts), in its order. */
function clientFields(f: SpellFacts, keys: readonly string[]): string[] {
  const v = spellPageValues(f.client, f.shot)
  return keys.flatMap((k) => (v[k] === undefined ? [] : [`| ${k} = ${v[k]}`]))
}

/** `| classes =` with each class and level the files state, or the NPC-only line when none can scribe it. */
function classesField(f: SpellFacts): string[] {
  const classes = f.client?.classes ?? []
  if (classes.length > 0) return [`| classes =\n\n${classes.map((c) => `* [[${c.cls}]] - Level ${String(c.level)}`).join('\n')}`]
  return f.npcOnly ? ['| classes =\n\nThis spell is cast by NPCs only.'] : []
}

/**
 * Every field of the Spell Page Blueprint, in its order (the cached pages' own order, Supernova's). The
 * template prints a field left out as its raw name (owner, 2026-10-24: `{{{slots}}}`, `{{{skill}}}` on
 * a copied page), so each one is written, empty where nothing states it.
 */
const SPELL_FIELDS = ['spellicon', 'description', 'classes', 'items_with_effect', 'slots', 'skill', 'mana', 'range', 'casting_time', 'fizzle_time', 'recast_time', 'duration', 'target_type', 'spell_type', 'resist', 'msg_cast_on_you', 'msg_cast_on_other', 'msg_wears_off', 'where_to_obtain'] as const

/** The wiki's Spell Page Blueprint layout: `{{Spellpage|`, blank lines between, `| key = value`, every field. */
export function spellPage(f: SpellFacts): string {
  const stated = new Map([...clientFields(f, SPELL_HEAD), ...classesField(f), ...clientFields(f, SPELL_TAIL)].map((l) => [/^\| (\w+) =/.exec(l)?.[1] ?? '', l]))
  const npcOnly = f.npcOnly && (f.client?.classes.length ?? 0) === 0
  const description = withCastBy(stated.get('description'), npcOnly ? f.castBy : undefined)
  if (description !== undefined) stated.set('description', description)
  const fields = [`| spellname = ${f.name}`, ...SPELL_FIELDS.map((k) => stated.get(k) ?? `| ${k} =`)]
  const body = `{{Spellpage|\n\n${fields.join('\n\n')}\n\n}}`
  return page(`\n${body}`, npcOnly ? ['NPC Only Spells'] : [], pickPageEra([], f.firstSeen))
}

/** A trader the wiki lacks as a merchant, in the Merchant Page Blueprint's layout; `items_sold` from its quotes
 *  (gapItemsSold.ts; owner reversed 2026-10-18's open field on 2026-10-23, resells may appear to prune). */
export function merchantPage(f: NpcFacts): string {
  return pageOrAdd(f, { ...npcValues(f), class: '[[Merchant]]', description: f.description ?? '', items_sold: itemsSoldBlock(f.itemsSold ?? []) }, (v) => page(layoutBlock('MerchantPage', MERCHANT_LAYOUT, v), f.zones, npcPageEra(f)))
}

/** What the tab knows beside the row and the ledgers: the wiki's zone spellings and its mobs. */
/** `questEntry` / `questJournal`: a quest's catalog entry and its Quest Journal reading (gapQuests.ts). */
export interface PageExtras extends QuestExtras, MerchantExtras {
  zoneName?: ZoneNamer
  /** A name the mob catalog has: a one-word caster that is a mob, not a player. */
  isMob?: (name: string) => boolean
  /** Drop names the wiki files under `|common_loot`, lower-cased (`commonLootNames`). */
  commonLoot?: ReadonlySet<string>
  /** The wiki's drop groups (dropGroups.json): a member looted is listed as its group (owner's 2026-10-21 ruling, on the page too since 2026-11-10). */
  dropGroups?: DropGroups
  /** What the install's spell files state, by spell name. */
  spellFacts?: Readonly<Record<string, ClientSpellFacts>>
  /** Where a vendor stands, by the catalog (`vendorFinder`): an item page's `|soldby` rows. */
  vendorAt?: VendorFinder
  /** The merchants the catalog says stock an item (`sellersOf`): the rows the log did not name. */
  sellersOf?: (item: string) => readonly string[]
  /** What pasted screenshots of item windows gave, by the row's name (ItemPageShot). */
  itemShots?: Readonly<Record<string, ItemPageShot>>
  /** What pasted spell display windows gave, by the row's name (SpellPageShot). */
  spellShots?: Readonly<Record<string, SpellPageShot>>
  /** A mob's page title, by the catalog (`mobPageFinder`): the links take it, not the log's spelling. */
  mobPage?: (name: string) => string | undefined
}

/**
 * The page for one Gaps row; a faction row gives the bullet its mob's `|factions` takes. A row the
 * wiki has under another spelling (`suggest`) gets a redirect from the game's spelling instead of a
 * second page (owner, 2026-10-11). `kills` must be a `killIndex` result.
 */
export function wikiPageText(row: GapRow, loot: readonly LootEvent[], kills: KillMap, seen: MobSightings & PageExtras = {}): string {
  if (row.suggest !== undefined && (row.domain === 'item' || row.domain === 'spell' || row.domain === 'zone')) return `#REDIRECT [[${row.suggest.page}]]\n`
  return PAGE_OF[row.domain](row, pageContext(loot, kills, seen))
}

/** What every page builder reads: the ledgers, the sightings, and the wiki's zone spellings. */
export const pageContext = (loot: readonly LootEvent[], kills: KillMap, seen: MobSightings & PageExtras): PageContext => ({ ...seen, loot, kills, seen, zoneName: seen.zoneName ?? asPrinted })

export interface PageContext extends Omit<PageExtras, 'zoneName'> {
  loot: readonly LootEvent[]
  kills: KillMap
  seen: MobSightings
  zoneName: ZoneNamer
}

/** An item page's facts: rows (a vendor placed by the log's `/loc` when the catalog cannot) and quest parts. */
export function itemPageParts(row: GapRow, c: PageContext): Parameters<typeof itemPage>[0] {
  const locOf = locFinder(c.seen.mobLocs)
  const facts = withPageTitles(itemFacts(row, c.loot, c.zoneName, { vendorAt: c.vendorAt, locOf, sellersOf: c.sellersOf }), c.mobPage)
  return { ...facts, ...withFishedNote(questPageParts(questFactsOf(row), { mobPage: c.mobPage }), row, c.zoneName) }
}

/**
 * Each domain's page, or the one line a mob's page lacks (a faction, image or drop row). A table,
 * so a new domain is one entry, and a domain without one does not compile.
 */
const PAGE_OF: Record<GapDomain, (row: GapRow, c: PageContext) => string> = {
  // A page that exists and lacks a forage zone or the category: only the lines to add (gapForage.ts).
  // A page that exists and states no icon id: only that line, with the icon a capture matched (gapIcons.ts).
  // A page that exists and states no materials: the recipe the player stated, and where it goes (gapRecipe.ts).
  item: (row, c) =>
    row.recipeUpdate ? recipeAddText(row) : row.iconUpdate ? iconAddText(c.itemShots?.[row.name]?.iconId) : row.forageUpdate ? forageAddText(row.forageUpdate) : itemPage(itemPageParts(row, c), c.itemShots?.[row.name]),
  // A known NPC's page lacking a quest it gives: only the related_quests lines to add (gapQuestGivers.ts).
  // A mob its target line calls a merchant takes the merchant layout before any trade (owner, 2026-10-22);
  // a new mob page takes its fight estimates in its blank fields (shared/gapFight.ts).
  mob: (row, c) => pageFieldDraft(row, levelBlock('Namedmobpage')) ?? (row.questGaps ? questGiverAddText(row.questGaps) : roleOf(row) === 'Merchant' ? merchantPage(withDescription(mobFacts(row, [], c.kills, { ...c.seen, zoneName: c.zoneName }), row, c)) : withRespawnField(withFightFields(mobPage(withDescription(mobFacts(row, c.loot, c.kills, { ...c.seen, zoneName: c.zoneName, dropGroups: c.dropGroups }), row, c), c.commonLoot), row), row)),
  merchant: (row, c) => pageFieldDraft(row, levelBlock('MerchantPage')) ?? (row.questGaps ? questGiverAddText(row.questGaps) : merchantPage(withDescription(mobFacts(row, [], c.kills, { ...c.seen, zoneName: c.zoneName }), row, c))),
  spell: (row, c) => spellPage({ name: row.name, npcOnly: npcOnlySpell(row, c.isMob), client: c.spellFacts?.[row.name], shot: c.spellShots?.[row.name], castBy: castBySentence(row, c.isMob), ...firstSeenOf(row) }),
  faction: (row) => `${factionLine({ faction: factionOf(row), adjust: row.adjust, raised: row.raised })}\n`,
  image: (row) => `| ${'imagefilename'.padEnd(17)} = ${row.image ?? ''}\n`,
  // The time the player's kills agree on (gapRespawns.ts), as the page's field line; a page's words kept in a comment.
  respawn: (row) => respawnFieldLine(row),
  notice: (row) => noticeProof(row),
  // A Zones row is always a redirect (gapZoneRedirects.ts); `wikiPageText` answers it above.
  zone: (row) => `#REDIRECT [[${row.suggest?.page ?? row.name}]]\n`,
  // An AA's row as the AA page's table writes it (gapAas.ts).
  aa: (row) => aaFixText(row),
  // A spell page's figures: each line to fix, the game's number beside the page's (gapSpellFigures.ts).
  figure: (row) => spellFigureText(row),
  quest: (row, c) => questRowPage(row, { zoneName: c.zoneName, mobPage: c.mobPage, entry: c.questEntry?.(row.name), journal: c.questJournal?.(row.name), players: c.players }),
  // A drop: its group's link (`[[Rusty Weapons]]`), else the item; each with the rate seen, a
  // group's being the corpses that dropped any member (the row's count) over the mob's kills.
  drop: (row, c) => {
    // An item page that names no mob: its dropsfrom from the player's own loot lines (gapDropsFromUpdates.ts);
    // the NPC that handed it over after them, alone on a page that lacks only its giver (gapGiftUpdates.ts).
    if (row.dropsFromUpdate !== undefined) return dropsFromText(row.dropsFromUpdate.giftOnly === true ? [] : dropsSeen(row.name, c.loot, c.zoneName), c.mobPage, giftFacts(row, c.zoneName).gifts)
    const kills = killsFor(c.kills, factionMob(row))?.count ?? 0
    return `${row.replaces ? replaceLine(row, kills) : (row.details.drops ? groupLine : lootLine)(factionOf(row), row.count, kills)}\n`
  }
}

/** A mob's picture, the one need a saved picture meets (shared/gapReady.ts). */
export const IMAGE_NEED = 'image (a screenshot)'

/** The domains whose page needs the same thing whatever the log saw; mobs and merchants are read below. */
/**
 * An item seen only in a capture or the bags, with no quest facts: nothing says where it comes from
 * (owner, 2026-10-24: "why does this say ready if we don't know where it drops from?").
 */
function sourceNeed(row: GapRow): string[] {
  const unsourced = row.kinds.length > 0 && row.kinds.every((k) => k === 'captured' || k === 'held') && (row as { questFacts?: unknown }).questFacts === undefined
  return unsourced ? ['where it comes from (loot it, buy it, or a quest hands it over)'] : []
}

/**
 * A +N window was pasted: the page wants the +0 item's stats. The Gaps card says so in its own +N line
 * (ShotNotes.tsx), so the details pane leaves this one out of its "Still needed" line (owner, 2026-12-13).
 */
export const UPGRADED_STATS_NEED = 'stats at +0 (the window pasted is upgraded)'

const NEEDED_OF: Partial<Record<GapDomain, (row: GapRow, seen: PageExtras) => string[]>> = {
  item: (row, seen) => {
    // A forage update, or a page that exists whose window the player captured (itemWindowDiff.ts): its sources are the page's already.
    if (row.forageUpdate || row.windowUpdate) return []
    // A page that exists lacks only its recipe; a crafted new page needs it beside its stats.
    if (row.recipeUpdate) return recipeNeed(row)
    const shot = seen.itemShots?.[row.name]
    // The window showed a Lore tab: the page wants its text (owner, 2026-10-21: "item data and/or lore").
    const lore = shot?.loreTab === true && !shot.lore ? ['lore (paste the Lore tab below)'] : []
    const source = sourceNeed(row)
    if ((shot?.tier ?? 0) > 0) return [UPGRADED_STATS_NEED, ...lore, ...source, ...recipeNeed(row)]
    return [...(shot?.statsblock ? [] : ['stats (paste a screenshot of the item window below)']), ...lore, ...source, ...recipeNeed(row)]
  },
  spell: (row, seen) => (spellPageValues(seen.spellFacts?.[row.name], seen.spellShots?.[row.name]).description === undefined ? ['description (paste the spell display window below)'] : []),
  faction: (row) => (row.adjust === undefined ? ['the amount (a kill that is not capped)'] : []),
  drop: () => [],
  image: () => [],
  respawn: () => [],
  notice: () => [],
  quest: () => [],
  aa: () => [],
  figure: () => []
}

/**
 * The page fields the log left blank for this row, in the player's words, so the details can say
 * what to collect before the trip ends (review 2026-10-19). `kills` must be a `killIndex` result.
 */
export function stillNeeded(row: GapRow, loot: readonly LootEvent[], kills: KillMap, seen: MobSightings & PageExtras & MerchantExtras = {}): string[] {
  // A redirect row asks for a check in game, nothing to collect (gapRedirects.ts); a known NPC's
  // quest gaps are the lines to add, nothing more (gapQuestGivers.ts).
  // An NPC page's missing location is the row's whole job, and the log has it (gapLocUpdates.ts).
  // A level row, a location row and a look row ask only what their page still lacks (gapLevelUpdates.ts).
  const asks = pageFieldNeeds(row)
  if (asks !== undefined) return asks
  if (row.viaRedirect !== undefined || row.questGaps !== undefined) return []
  const fixed = NEEDED_OF[row.domain]
  if (fixed !== undefined) return fixed(row, seen)
  const f = mobFacts(row, row.domain === 'mob' ? loot : [], kills, seen)
  // An Update row asks only for what its page lacks (owner, 2026-10-23; gapMerchantDescription.ts).
  return withoutStated(row, seen, [
    ...(f.levels.length === 0 ? ['level (/con)'] : []),
    ...(f.points.length === 0 ? ['location (/loc beside a hail or /con)'] : []),
    // Faction lines seen at a kill of the mob are the proof itself, whoever's kill it was.
    ...(row.domain === 'mob' && f.credited === 0 && f.factions.length === 0 ? ['factions (a kill of your own)'] : []),
    IMAGE_NEED
  ])
}
