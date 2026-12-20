// bosses/raidIntel.ts — what the Raid Targets board knows about one boss beyond your kills: the wiki mob
// page's identity (level, class, other names), the faction hits a kill moves, the quests that need the
// boss, and its loot table. Read from the committed data only (mobs.json, quests.json); no wiki, no log.
//
// THE QUESTS THAT NEED A BOSS (owner-approved mockup, 2026-12-11) are two joins, both stated by the wiki:
// the mob page's own `|related_quests`, and every quest whose `requiredItems` names one of the boss's
// drops (a quest can need a boss without its page saying so: the Rogue Epic needs Mistress of Scorn's
// drop, and her page names no quest). Pure, so tests/raidIntel.test.mts runs it over the real data.

import type { MobEntry, QuestEntry, RaidTarget } from '@shared/types'
// RELATIVE value imports (node-tested; `@shared` does not resolve there).
import { mobKey } from '../../../../shared/mobKey'
import { itemBaseName } from '../../../../shared/itemStats'
import { mobRowsNamed } from '../mobs/mobNameIndex'
import { normalizeClasses } from '../../../../shared/planner/normalize'
import type { ClassAbbr } from '../../../../shared/classCombo'

/** One faction a kill moves, with the amount the page states ("-30", "+") when it states one. */
export interface FactionHit {
  name: string
  amount?: string
}

export interface BossIntel {
  /** the catalog's mob page, when the roster name finds one */
  page?: string
  level?: string
  cls?: string
  /** the page's redirect titles: the names players also call it (`Naggy`) */
  otherNames: string[]
  factions: FactionHit[]
  /** the page's own `|related_quests`, as linked */
  related: string[]
  /** the page's loot table, page order (item names as the page transcludes them) */
  drops: string[]
}

/** Quests by the items they require, keyed by base item name, lowercased. */
export type QuestsByItem = ReadonlyMap<string, readonly string[]>

const itemJoinKey = (item: string): string => itemBaseName(item).toLowerCase()

/** Every quest's `requiredItems`, inverted. Built once per window from quests.json. */
export function questsByItem(quests: readonly Pick<QuestEntry, 'name' | 'requiredItems'>[]): QuestsByItem {
  const out = new Map<string, string[]>()
  for (const q of quests) {
    for (const item of q.requiredItems ?? []) {
      const key = itemJoinKey(item)
      const list = out.get(key)
      if (!list) out.set(key, [q.name])
      else if (!list.includes(q.name)) list.push(q.name)
    }
  }
  return out
}

/**
 * The catalog row a roster target is: its name, else one of its log `match` names. Two pages can answer
 * to one name (`Trakanon` and `Trakanon (triggered)`); the page whose own title is the name wins.
 */
export function catalogRowFor(target: Pick<RaidTarget, 'name' | 'match'>, catalog: readonly MobEntry[]): MobEntry | undefined {
  for (const name of [target.name, ...target.match]) {
    const rows = mobRowsNamed(name, catalog)
    if (rows.length === 0) continue
    return rows.find((r) => mobKey(r.page) === mobKey(name)) ?? rows[0]
  }
  return undefined
}

/** A key quest (`Sebilis and Veeshan's Peak Key Quest`, `Plane of Sky Keys`) opens content, so it leads. */
const isKeyQuest = (q: string): boolean => /\bKeys?\b/.test(q)
const questRank = (q: string): number => (isKeyQuest(q) ? 0 : /\bEpic\b/.test(q) ? 1 : 2)

/** Keys first, then epics, then by name. */
export function sortQuests(quests: Iterable<string>): string[] {
  return [...new Set(quests)].sort((a, b) => questRank(a) - questRank(b) || a.localeCompare(b))
}

function factionHits(row: MobEntry): FactionHit[] {
  return (row.factions ?? []).map((name, i) => {
    const amount = row.factionAmounts?.[i]
    return amount ? { name, amount } : { name }
  })
}

/** Everything the board knows about one boss; an empty record when the catalog has no page for it. */
export function bossIntel(target: Pick<RaidTarget, 'name' | 'match' | 'level'>, catalog: readonly MobEntry[]): BossIntel {
  const row = catalogRowFor(target, catalog)
  const level = target.level ?? row?.level
  if (!row) return { otherNames: [], factions: [], related: [], drops: [] }
  return {
    page: row.page,
    ...(level ? { level } : {}),
    ...(row.class ? { cls: row.class } : {}),
    otherNames: row.otherNames ?? [],
    factions: factionHits(row),
    related: row.relatedQuests ?? [],
    drops: row.drops ?? []
  }
}

/**
 * The quests that need a boss: its page's related quests, and every quest requiring one of `shown` - the
 * drops the board SHOWS, out-of-era ones already taken out (bossDrops.ts), so "Needed for" never names a
 * quest whose item the loot table hides.
 */
export function bossQuests(related: readonly string[], shown: readonly string[], byItem: QuestsByItem): string[] {
  const quests = [...related]
  for (const item of shown) quests.push(...(byItem.get(itemJoinKey(item)) ?? []))
  return sortQuests(quests)
}

/** Does some quest require this item? */
export const questNeeds = (byItem: QuestsByItem, item: string): boolean => (byItem.get(itemJoinKey(item))?.length ?? 0) > 0

/**
 * Up to `n` drops worth a glance on a Comfortable row: wish-listed first, then the ones a quest needs,
 * then the rest in page order. `drops` is the SHOWN list (out-of-era ones already out).
 */
export function notableDrops(
  drops: readonly string[],
  rank: { wished: (item: string) => boolean; quest: (item: string) => boolean },
  n: number
): string[] {
  const score = (item: string): number => (rank.wished(item) ? 2 : 0) + (rank.quest(item) ? 1 : 0)
  return drops
    .map((item, i) => ({ item, i, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, n)
    .map((x) => x.item)
}

/** `L55 Warrior` / `L63+` / `Warrior` / '' - the level and class as the page states them. */
export function levelClassText(intel: Pick<BossIntel, 'level' | 'cls'>): string {
  return [intel.level ? `L${intel.level}` : '', intel.cls ?? ''].filter(Boolean).join(' ')
}

/**
 * Can one of YOUR classes use the item? `statClasses` is the item page's `Class:` line as parsed
 * (`ALL`, `ALL except ...`, a list); `mine` the current loadout's resolved classes. No class known on
 * either side is "no", never a guess: the highlight is a claim, and silence is honest.
 */
export function yoursToUse(statClasses: readonly string[] | undefined, mine: readonly ClassAbbr[]): boolean {
  if (mine.length === 0 || !statClasses?.length) return false
  return normalizeClasses([...statClasses]).some((c) => mine.includes(c))
}

/** The board's per-boss marks, from the shown drops: what the indicators and the panel say. */
export interface BossFacts {
  /** the quests that need the boss (bossQuests) */
  quests: string[]
  /** those offered to one of YOUR classes - the gold i (quests.json `classes`, never the name) */
  classQuests: string[]
  /** shown drops on your wish list - the gold star */
  wished: string[]
}

/**
 * One boss's marks. `classesOf` reads a quest's `classes` into class codes (null = open to all or
 * unreadable: never "yours"), `mine` is the loadout's resolved classes, `isWished` the wish list.
 */
export function bossFacts(
  intel: Pick<BossIntel, 'related'>,
  shown: readonly string[],
  ctx: { byItem: QuestsByItem; classesOf: (quest: string) => ReadonlySet<ClassAbbr> | null; mine: readonly ClassAbbr[]; isWished: (item: string) => boolean }
): BossFacts {
  const quests = bossQuests(intel.related, shown, ctx.byItem)
  const classQuests = ctx.mine.length === 0 ? [] : quests.filter((q) => {
    const set = ctx.classesOf(q)
    return set !== null && ctx.mine.some((c) => set.has(c))
  })
  return { quests, classQuests, wished: shown.filter(ctx.isWished) }
}
