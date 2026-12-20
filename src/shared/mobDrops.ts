// MOB DROPS, SPLIT ONCE (JOS-194 round 6) — the single answer to "what does this thing drop,
// and how much of that have I seen myself".
//
// ORDERING IS A CLAIM ABOUT AUTHORITY, and it was already written down twice: the wiki page's
// `known_loot` is the definitive statement of what a mob can drop, so it LEADS; your own loot
// history is CORROBORATION and rides on the matching row as a count; and only the items your
// history has that the page does NOT list get a second, secondary block, because one lucky drop
// is evidence rather than a drop table.
//
// It is here rather than in a component because three surfaces now ask the same question — the
// consider strip's `drops: a, b, c +N` tail, the event overlay's mob hover card, and (round 6)
// the respawn row's hover — and the round-6 brief was explicit that a second drops source is the
// thing not to build. `MobKnowledge` is that source; this is the one fold over it.
//
// TIERS FOLD ONTO THEIR BASE ITEM (owner, 2026-12-15, on Queen Velazul Di`zok's card, which listed "Shard of Night ·
// seen 1×" under Drops and "Shard of Night +2 ×1", "Shard of Night +1 ×1" under Also looted by you: "no reason to split
// the items and their +1 +2 apart here"). A looted `X +N` or `X +N (Exaltation)` (shared/itemTierName.ts) counts in
// X's "seen N×" and is never listed again below; the row keeps the tiers it saw (`tiers`, drawn "· +1, +2").
//
// COMMON LOOT IS ITS OWN SHORT LIST (owner, 2026-12-15, Battle Master Ska`tu: the Maps upgrade marker named a Sarnak
// Skullsplitter his card did not list). The page's `|common_loot` (`dropsCommon`, a shared table, often ultra rare) is a
// drop table too, so your counts ride on its rows like the known table's and never fall to "also looted by you". Only a
// surface that draws it asks for it (`{ common: true }`); every other one splits exactly as before.
//
// Pure: no React, no Electron, no node. Unit-tested by tests/mobDrops.test.mts.

import { foldItemSpelling } from './itemNameSpelling'
import { itemBaseName, itemTier } from './itemTierName'
import type { MobDrop, MobSeenDrop } from './mobTypes'

/** One row of the definitive table: what the page states, plus what your own history corroborates. */
export interface MobDropRow {
  item: string
  /** Rarity EXACTLY as the page states it — see `MobDrop.rarity`. Absent when it states none. */
  rarity?: string
  /** How many you have looted, every tier of it. Absent when your history has never seen this listed drop. */
  seenCount?: number
  /** The `+N` tiers among them, ascending. Absent when you looted none. */
  tiers?: number[]
}

/** One item your history has, its tiers folded in (`foldSeenTiers`): the base name, every tier's count, the tiers seen. */
export interface MobSeenTierDrop extends MobSeenDrop {
  tiers?: number[]
}

export interface MobDropsSplit {
  /** The page's table, in the page's order, annotated with your counts. */
  wiki: MobDropRow[]
  /** The page's common loot the table does not list, in its order, annotated the same way; empty when not asked for. */
  common: MobDropRow[]
  /** Items only YOUR history knows about — never mixed into the table above. */
  extraSeen: MobSeenTierDrop[]
}

/** The join key of an item and all its tiers; `Spell:X` and `Spell: X` are one item (itemNameSpelling.ts). */
export const tierFoldKey = (item: string): string => foldItemSpelling(itemBaseName(item)).toLowerCase()

/**
 * Your loot of one mob, each item once with every tier folded in (file header), most looted first (ties keep the order the
 * rows came in, the index's recency), the base row's own spelling kept when you looted the base item.
 */
export function foldSeenTiers(seen: readonly MobSeenDrop[]): MobSeenTierDrop[] {
  const byKey = new Map<string, MobSeenTierDrop>()
  for (const d of seen) {
    const key = tierFoldKey(d.item)
    const tier = itemTier(d.item)
    const at = byKey.get(key)
    if (at === undefined) {
      byKey.set(key, { item: tier === null ? d.item : itemBaseName(d.item), count: d.count, lastTs: d.lastTs, ...(tier === null ? {} : { tiers: [tier] }) })
      continue
    }
    at.count += d.count
    at.lastTs = Math.max(at.lastTs, d.lastTs)
    if (tier === null) at.item = d.item
    else if (!(at.tiers ?? []).includes(tier)) at.tiers = [...(at.tiers ?? []), tier].sort((a, b) => a - b)
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count)
}

/** "+1, +2": a row's tiers as the card writes them; '' for none. */
export const tiersText = (tiers: readonly number[] | undefined): string => (tiers ?? []).map((t) => `+${String(t)}`).join(', ')

/** The one drops fold. A knowledge that says nothing yields two empty lists, never a claim. */
export function splitMobDrops(
  k: { dropsWiki?: MobDrop[]; dropsCommon?: MobDrop[]; dropsSeen?: MobSeenDrop[] } | null | undefined,
  opts: { common?: boolean } = {}
): MobDropsSplit {
  const seen = foldSeenTiers(k?.dropsSeen ?? [])
  const wikiDrops = k?.dropsWiki ?? []
  // Names are dirty (world-model law 2): canonicalize at the join, display raw on both sides. The key is the tier-free
  // name, so `Shard of Night +2` rides on the page's `Shard of Night` row.
  const seenByKey = new Map(seen.map((d) => [tierFoldKey(d.item), d]))
  const wikiKeys = new Set(wikiDrops.map((d) => tierFoldKey(d.item)))
  const row = (d: MobDrop): MobDropRow => {
    const mine = seenByKey.get(tierFoldKey(d.item))
    const out: MobDropRow = { item: d.item }
    if (d.rarity !== undefined) out.rarity = d.rarity
    if (mine) out.seenCount = mine.count
    if (mine?.tiers !== undefined) out.tiers = mine.tiers
    return out
  }
  const commonDrops = (opts.common === true ? (k?.dropsCommon ?? []) : []).filter((d) => !wikiKeys.has(tierFoldKey(d.item)))
  const listed = new Set([...wikiKeys, ...commonDrops.map((d) => tierFoldKey(d.item))])
  return { wiki: wikiDrops.map(row), common: commonDrops.map(row), extraSeen: seen.filter((d) => !listed.has(tierFoldKey(d.item))) }
}

/** The two lists less what a surface hides (the Maps tab's "Hide junk"), and how many rows that took; no test hides nothing. */
export function hideMobDrops(split: MobDropsSplit, test: ((item: string) => boolean) | undefined): MobDropsSplit & { hidden: number } {
  if (test === undefined) return { ...split, hidden: 0 }
  const wiki = split.wiki.filter((d) => !test(d.item))
  const common = split.common.filter((d) => !test(d.item))
  const extraSeen = split.extraSeen.filter((d) => !test(d.item))
  const all = split.wiki.length + split.common.length + split.extraSeen.length
  return { wiki, common, extraSeen, hidden: all - wiki.length - common.length - extraSeen.length }
}

/** Every drop NAME the two sources between them know, definitive table first. */
export function mobDropNames(split: MobDropsSplit): string[] {
  return [...split.wiki.map((d) => d.item), ...split.common.map((d) => d.item), ...split.extraSeen.map((d) => d.item)]
}
