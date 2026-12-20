// planner/soleDroppers.ts — mobs that are the only dropper of some piece of gear: named, by the owner's rule.
//
// Owner, 2026-11-28: "if it drops something that ONLY drops from it, it's a named almost guaranteed
// ... Savant cap and dusty bloodstained gloves drop only from the magus." `isNamed` falls back to the
// name's shape when a mob is not in this set.
//
// The traps, each closed by a filter measured on the committed catalogs (requirements row,
// gear-tab-improvements.md):
// - junk a thin wiki lists on one page (meat, pelts, a note): only an item with a SLOT counts;
// - plain gear a thin wiki lists on one page (`young goblin`'s Small Wooden Shield, a quest giver's
//   mundane hand-out): an item with no Magic Item flag and no stat, save or effect counts for nothing.
//   Measured 2026-11-28 on the committed catalogs: 397 spellings to 355; the isNamed answer moves for
//   young goblin, aqua goblin tidal lord, mortuary fungus, orc taskmaster, orc weaponsmith (the rest
//   are named by the name rule anyway: the quest NPCs Aglthin Dasmore, Jibble Blexnik, Snitch ...);
// - a combine's output and an item the wiki says does not exist: skipped;
// - a mob the catalog spells (name or page title) with `a`/`an`: the game names a placeholder that way, and a thin loot
//   list there is the common case (`a spectre`, `an alligator`), so the name decides;
// - a mob outside the game's era (every catalog row of its page): its page is the stalest.
// One mob is one PAGE: the catalog row, its redirects and an item page's spelling (`reclusive ghoul
// magi` on the page `Reclusive ghoul magus`) are joined before counting, or the magus counts twice.
//
// PURE, relative value imports (the shared/planner house rule).

import { sourceItemKey } from '../itemSources'
import { mobOutOfEra } from '../mobEra'
import type { MobEntry } from '../mobTypes'
import { mobKey } from './itemSupply'

/** What the rule reads of one item page. */
export interface SoleDropItem {
  /** the in-game name (the page title when the page states none) */
  name: string
  slotted: boolean
  /** plain gear: not a Magic Item, no stat, save or effect (Small Wooden Shield); counts for nothing */
  plain?: boolean
  crafted: boolean
  /** the wiki says the item does not exist in the game */
  gone: boolean
  /** the page's own `|dropsfrom` */
  dropsFrom: readonly { mob: string }[]
}

export type SoleDropMob = Pick<MobEntry, 'name' | 'page' | 'otherNames' | 'drops' | 'outOfEra' | 'eraTag'>

const ARTICLE = /^an? /i

interface MobIndex {
  /** any spelling's `mobKey` to the page that is the mob */
  page: Map<string, string>
  /** a page's spellings, and whether one carries an article, and whether every row is out of era */
  spellings: Map<string, { keys: Set<string>; article: boolean; outOfEra: boolean }>
  /** item key to the pages whose loot list names it */
  lists: Map<string, Set<string>>
}

function indexMobs(mobs: readonly SoleDropMob[]): MobIndex {
  const index: MobIndex = { page: new Map(), spellings: new Map(), lists: new Map() }
  for (const m of mobs) {
    const names = [m.name, m.page, ...(m.otherNames ?? [])]
    const entry = index.spellings.get(m.page) ?? { keys: new Set<string>(), article: false, outOfEra: true }
    for (const n of names) {
      if (!index.page.has(mobKey(n))) index.page.set(mobKey(n), m.page)
      entry.keys.add(mobKey(n))
    }
    entry.article ||= ARTICLE.test(m.name.trim()) || ARTICLE.test(m.page.trim())
    entry.outOfEra &&= mobOutOfEra(m)
    index.spellings.set(m.page, entry)
    for (const drop of m.drops ?? []) {
      const key = sourceItemKey(drop)
      const list = index.lists.get(key) ?? new Set<string>()
      index.lists.set(key, list.add(m.page))
    }
  }
  return index
}

/** The one mob behind every witness to an item, or null when there are none or several. */
function onlyDropper(item: SoleDropItem, index: MobIndex): { id: string; spelling: string | null } | null {
  const ids = new Set(index.lists.get(sourceItemKey(item.name)) ?? [])
  let spelling: string | null = null
  for (const d of item.dropsFrom) {
    const id = index.page.get(mobKey(d.mob)) ?? `page-less:${mobKey(d.mob)}`
    ids.add(id)
    spelling = d.mob
  }
  if (ids.size !== 1) return null
  return { id: [...ids][0] ?? '', spelling }
}

/** Gear the rule counts: slotted, not plain, not crafted, in the game. */
const counts = (item: SoleDropItem): boolean => item.slotted && item.plain !== true && !item.crafted && !item.gone

/**
 * Every spelling (`mobKey`) of every mob that is the only dropper of at least one slotted, found,
 * uncrafted item. A mob the catalog has no page for counts by the item page's spelling alone.
 */
export function soleDroppers(items: Iterable<SoleDropItem>, mobs: readonly SoleDropMob[]): Set<string> {
  const index = indexMobs(mobs)
  const out = new Set<string>()
  for (const item of items) {
    if (!counts(item)) continue
    const sole = onlyDropper(item, index)
    if (sole === null) continue
    const mob = index.spellings.get(sole.id)
    if (mob === undefined) {
      if (sole.spelling !== null && !ARTICLE.test(sole.spelling.trim())) out.add(mobKey(sole.spelling))
      continue
    }
    if (mob.article || mob.outOfEra) continue
    for (const key of mob.keys) out.add(key)
    if (sole.spelling !== null) out.add(mobKey(sole.spelling))
  }
  return out
}
