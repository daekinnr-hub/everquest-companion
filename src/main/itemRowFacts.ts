// itemRowFacts.ts — what the Inventory tab says about every item an export lists (fork #34, 2026-12-16),
// answered for the whole list in one ask, off the committed data only: the item pages (itemLookup's own
// record, the local quest sources merged in), the mob catalog's drops and the recipes other pages name the
// item in. No cache read, no request. shared/itemUse.ts has the shape and the rule read from it.

import type { ItemKnowledge, ItemQuestUse, PoskyData } from '../shared/types'
import type { ItemRowDrop, ItemRowFacts } from '../shared/itemUse'
import { noteSaysSomething } from '../shared/itemUse'
import { itemBaseName, itemTierFromName, statLabel, type ItemStatBlock } from '../shared/itemStats'
import { isClassAbbr } from '../shared/classCombo'
import { scaleStatBlock, upgradeStateForTier, withPenaltyRule } from '../shared/itemUpgrade'
import { withUpgradeRule } from '../shared/itemNotUpgradeable'
import { mergeItemSources, sourceItemKey } from '../shared/itemSources'
import { scrollSpellName } from '../shared/scrollSpell'
import { tradeskillOf, type Tradeskill } from '../shared/tradeskills'
import { zoneEntryFor } from '../shared/zones'
import poskyJson from '../renderer/src/data/eqlegends/posky.json'
import { committedSources } from './committedItemSources'
import { heldKnowledge, itemDbRecords, itemMarks } from './itemLookup'
import { itemKey } from './itemsDb'
import { loadSpellDb } from './data/spellDb'

/** The most names one ask answers: several times the largest export seen (1,379 rows). */
const MAX_NAMES = 10_000

interface Made {
  recipe: string
  tradeskill?: Tradeskill
}

let USED_IN: Map<string, Made[]> | null = null

/** Each ingredient any page's recipe names -> what it makes. An item's own page often lists no recipe (Enchanted
 *  Silver Bar, Small Brick of Unrefined Ore) while the pages of what it makes do. Built on first ask. */
function usedIn(): Map<string, Made[]> {
  if (USED_IN !== null) return USED_IN
  const out = new Map<string, Made[]>()
  for (const record of Object.values(itemDbRecords())) {
    const recipe = record.name ?? record.page
    const named = (record.craftedBy ?? []).flatMap((craft) => craft.ingredients.map((ing) => ({ key: itemKey(ing.name), tradeskill: tradeskillOf(craft.tradeskill) })))
    for (const { key, tradeskill } of named) {
      const list = out.get(key) ?? []
      if (!list.some((m) => m.recipe === recipe)) list.push({ recipe, ...(tradeskill === undefined ? {} : { tradeskill }) })
      out.set(key, list)
    }
  }
  USED_IN = out
  return out
}

let SPELLS: Set<string> | null = null
const spellKey = (name: string): string => name.toLowerCase().replace(/`/g, "'")

/** A scroll whose spell the wiki has a page for. */
function knownScroll(name: string): boolean {
  const spell = scrollSpellName(name)
  if (spell === undefined) return false
  SPELLS ??= new Set(loadSpellDb().spells.map((s) => spellKey(s.name)))
  return SPELLS.has(spellKey(spell))
}

let SKY_REWARDS: Set<string> | null = null

/** Is the item what a Plane of Sky test hands out? Its page links the test with no word on which side it is. */
function skyReward(key: string): boolean {
  SKY_REWARDS ??= new Set((poskyJson as unknown as PoskyData).quests.flatMap((q) => (q.reward ? [itemKey(q.reward)] : [])))
  return SKY_REWARDS.has(key)
}

/** A use the item page only links (`|relatedquests`), with no word on which side of the quest the item is. */
const linkOnly = (u: ItemQuestUse): boolean => u.source === 'wiki' && u.role === undefined

/** The Plane of Sky's tests that take the item, the other quests that take it, and the ones that only hand it out. A page that files a zone under its quests
 *  (`Rathe Mountains` on Soldier's Brooch of the Stalwart) names no quest. */
function questSides(key: string, uses: readonly ItemQuestUse[]): Pick<ItemRowFacts, 'skyQuests' | 'quests' | 'rewardOf'> {
  const reward = skyReward(key)
  const quests: string[] = []
  const rewardOf: string[] = []
  for (const u of uses) {
    if (u.source === 'posky' || (linkOnly(u) && zoneEntryFor(u.page ?? u.quest) !== null)) continue
    const out = u.role === 'reward' || (reward && linkOnly(u) && /^Plane of Sky\b/i.test(u.page ?? ''))
    ;(out ? rewardOf : quests).push(u.quest)
  }
  return { skyQuests: uses.filter((u) => u.source === 'posky').map((u) => u.quest), quests: [...new Set(quests)], rewardOf: [...new Set(rewardOf)] }
}

/** The block at the name's ` +N`, as the hover card and the Character tab read it. */
function blockAt(name: string, k: Omit<ItemKnowledge, 'cached'>): ItemStatBlock | undefined {
  if (k.stats === undefined) return undefined
  const ruled = withUpgradeRule(withPenaltyRule(k.stats, k.penaltiesGrow === true), itemBaseName(name))
  return scaleStatBlock(ruled, upgradeStateForTier(itemTierFromName(name)))
}

/** The page's class list as class codes, only when every entry is one (not ALL, NONE or a misspelt token). */
function wearers(block: ItemStatBlock): Pick<ItemRowFacts, 'classes'> {
  const list = block.classes ?? []
  return list.length > 0 && list.every(isClassAbbr) ? { classes: [...list] } : {}
}

/** The numbers and words a column shows. */
function blockFacts(block: ItemStatBlock | undefined): Pick<ItemRowFacts, 'slot' | 'classes' | 'ac' | 'dmg' | 'delay' | 'stats' | 'flags'> {
  if (block === undefined) return { flags: [] }
  const stats = [...block.stats, ...block.saves].map((s) => `${statLabel(s.key)} ${s.value}`).join(', ')
  return {
    flags: block.flags,
    ...(block.slot === undefined ? {} : { slot: block.slot }),
    ...wearers(block),
    ...(block.ac === undefined ? {} : { ac: block.ac }),
    ...(block.dmg === undefined ? {} : { dmg: block.dmg }),
    ...(block.atkDelay === undefined ? {} : { delay: block.atkDelay }),
    ...(stats === '' ? {} : { stats })
  }
}

/** What the page says the item does, besides quests and recipes (`ItemRowFacts.other`). */
function otherUse(name: string, k: Omit<ItemKnowledge, 'cached'>, rewardOf: readonly string[]): string | undefined {
  if (k.stats?.slot) return 'Gear'
  if (scrollSpellName(name) !== undefined) return 'Spell scroll'
  if (/\bCapacity:/i.test(k.statsBlock ?? '')) return 'Bag'
  const effect = k.stats?.effects[0]
  if (effect !== undefined) return `Effect: ${effect.name}`
  if (noteSaysSomething(k.summary)) return 'See its wiki note'
  return rewardOf.length > 0 ? 'Quest reward' : undefined
}

function dropsOf(name: string, k: Omit<ItemKnowledge, 'cached'> | null): ItemRowDrop[] {
  const keys = new Set([sourceItemKey(name), ...(k?.page === undefined ? [] : [sourceItemKey(k.page)])])
  const catalog = [...keys].flatMap((key) => committedSources().get(key) ?? [])
  return mergeItemSources(catalog, k?.dropsFrom).map((s) => ({ mob: s.mob, ...(s.zones[0] === undefined ? {} : { zone: s.zones[0] }) }))
}

const isQuestFlag = (flag: string): boolean => /^quest(?: item)?$/i.test(flag)

/** What the item is a material of: its own page's recipe list, then every page whose recipe names it. */
function materialOf(key: string, record: Omit<ItemKnowledge, 'cached'> | null): Pick<ItemRowFacts, 'recipes' | 'tradeskills' | 'ingredient'> {
  const own = record?.recipes ?? []
  const made = usedIn().get(key) ?? []
  return {
    recipes: [...new Set([...own.map((r) => r.recipe), ...made.map((m) => m.recipe)])],
    tradeskills: [...new Set([...own.flatMap((r) => tradeskillOf(r.tradeskill) ?? []), ...made.flatMap((m) => m.tradeskill ?? [])])],
    ...(record?.ingredientCategory === true ? { ingredient: true as const } : {})
  }
}

/** The page's `|merchant_value` (the Inventory tab's Wiki price), when it gives one. */
const merchantValueOf = (record: Omit<ItemKnowledge, 'cached'> | null): Pick<ItemRowFacts, 'merchantValue'> =>
  record?.merchantValue === undefined ? {} : { merchantValue: record.merchantValue }

/** One name's facts. */
function factsOf(name: string): ItemRowFacts {
  const base = itemBaseName(name)
  const { record, uses } = heldKnowledge(base)
  const sides = questSides(itemKey(base), uses)
  const facts = blockFacts(record === null ? undefined : blockAt(name, record))
  // Most Kunark scrolls have no item page: the spell's own page answers for them.
  const scroll = record === null && knownScroll(base)
  const other = record === null ? undefined : otherUse(name, record, sides.rewardOf)
  return {
    page: record !== null || scroll,
    ...sides,
    ...(facts.slot === undefined && facts.flags.some(isQuestFlag) ? { questItem: true as const } : {}),
    ...materialOf(itemKey(base), record),
    ...(scroll ? { other: 'Spell scroll' } : other === undefined ? {} : { other }),
    ...(record?.summary === undefined ? {} : { note: record.summary }),
    ...facts,
    eras: itemMarks([base])[base]?.eras ?? [],
    drops: dropsOf(base, record),
    ...merchantValueOf(record)
  }
}

/** The facts for every name asked, keyed as asked. Not an array of strings: answers nothing. */
export function itemRowFacts(names: unknown): Record<string, ItemRowFacts> {
  const out: Record<string, ItemRowFacts> = {}
  if (!Array.isArray(names)) return out
  for (const name of names.slice(0, MAX_NAMES)) if (typeof name === 'string') out[name] = factsOf(name)
  return out
}
