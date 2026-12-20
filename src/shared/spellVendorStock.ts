// shared/spellVendorStock.ts — IS IT THE MERCHANT'S STOCK OR A PLAYER'S RESELL? (owner, 2026-12-08: "sometimes i
// click on an item and don't realize it's a player sold item into the vendor, so we have to be careful";
// requirements spell-upgrades.md). A merchant lists what players sold it until someone buys it, and a price
// quote for such a scroll reads exactly like one for its stock. So a (scroll, merchant) the log saw
// (`spellVendors`) counts as STOCK only on evidence; without any it is "seen once: may be a player resell".
//
// THE EVIDENCE, first that holds wins:
//   * 'later visit': first and last sight LATER_VISIT_MS apart. The owner's history (2026-12-08, archives +
//     .bak + live log, 1,098 pairs): every pair's sightings are under 5 minutes apart (one browse) or over 12
//     hours (another day); nothing in between, so 12 h is a later visit, never the same browse.
//   * 'bought again': bought twice, so it was still listed after a purchase (a resell of one is gone once bought).
//   * 'class vendor': the merchant sells spells of one of the spell's classes, by the wiki (a spell page of
//     that class lists it as a vendor, spells.json `obtain`) or by the log's own browse (3+ scrolls of that
//     class seen at it, and at least a quarter of its biggest class: a Wizard vendor's few shared scrolls do
//     not make it a Necromancer vendor). Measured on his history: 1,076 of 1,098 pairs; of the 1,033 a spell
//     page lacks, one stays seen once (Summon Dead, a Necromancer scroll, at Elesseryl Terussar, a Magician
//     vendor; his merchant page lists it, so a false alarm the Gaps tab's Show seen-once brings back).
//   * the wiki's spell page listing the merchant is the fourth, read where the page is (`spellSourceOf`).
// What it cannot see: a resell of a scroll of the vendor's own class seen on one visit only. Pure, relative imports.

import type { UnlockSpell } from './levelUnlocks'
import { mobKey } from './mobKey'
import { spellNameKey, vendorRowsBySpell } from './spellSource'
import { isSpellVendorsSnap, scrollSpellName, type JudgedVendorRow, type SpellVendorRow, type StockEvidence } from './spellVendors'

/** First and last sight at least this far apart: a later visit (12 h, the gap in the owner's history). */
export const LATER_VISIT_MS = 12 * 3_600_000
/** A merchant is the log's spell vendor of a class when it offered at least this many scrolls of it... */
export const CLASS_VENDOR_MIN_SCROLLS = 3
/** ...and at least this share of the scrolls of its biggest class. */
export const CLASS_VENDOR_MIN_SHARE = 0.25

/** What the verdict reads of a spell: its name, the classes that cast it, its page's vendor rows. */
export type StockSpell = Pick<UnlockSpell, 'name' | 'at' | 'obtain'>

const keyOfItem = (item: string): string => spellNameKey(scrollSpellName(item) ?? '')

function addTo<K, V>(m: Map<K, Set<V>>, k: K, vs: Iterable<V>): void {
  const set = m.get(k) ?? new Set<V>()
  for (const v of vs) set.add(v)
  m.set(k, set)
}

/** Merchant key → the classes the log shows it selling: 3+ distinct scrolls, a quarter of its biggest class. */
function logClassVendors(rows: readonly SpellVendorRow[], classesOf: ReadonlyMap<string, Set<string>>): Map<string, Set<string>> {
  const scrolls = new Map<string, Map<string, Set<string>>>()
  for (const r of rows) {
    const spell = keyOfItem(r.item)
    const m = scrolls.get(mobKey(r.merchant)) ?? new Map<string, Set<string>>()
    for (const c of classesOf.get(spell) ?? []) addTo(m, c, [spell])
    scrolls.set(mobKey(r.merchant), m)
  }
  const out = new Map<string, Set<string>>()
  for (const [merchant, byClass] of scrolls) {
    const top = Math.max(0, ...[...byClass.values()].map((s) => s.size))
    const bar = Math.max(CLASS_VENDOR_MIN_SCROLLS, CLASS_VENDOR_MIN_SHARE * top)
    out.set(merchant, new Set([...byClass].filter(([, s]) => s.size >= bar).map(([c]) => c)))
  }
  return out
}

/** Every row with its verdict (`standing`), in the same order; a row with none is seen once. */
export function judgeSpellVendors(rows: readonly SpellVendorRow[], spells: readonly StockSpell[]): JudgedVendorRow[] {
  const classesOf = new Map<string, Set<string>>()
  for (const s of spells)
    addTo(
      classesOf,
      spellNameKey(s.name),
      s.at.map((p) => p.cls)
    )
  const vendorClasses = logClassVendors(rows, classesOf)
  for (const s of spells) {
    for (const v of s.obtain?.vendors ?? []) addTo(vendorClasses, mobKey(v.vendor), classesOf.get(spellNameKey(s.name)) ?? [])
  }
  return rows.map((r) => {
    const sells = vendorClasses.get(mobKey(r.merchant))
    const classVendor = sells !== undefined && [...(classesOf.get(keyOfItem(r.item)) ?? [])].some((c) => sells.has(c))
    const standing: StockEvidence | undefined =
      r.lastAt - r.firstAt >= LATER_VISIT_MS ? 'later visit' : r.bought >= 2 ? 'bought again' : classVendor ? 'class vendor' : undefined
    return standing === undefined ? { ...r } : { ...r, standing }
  })
}

/** The module's snapshot, judged and grouped by spell: what the Spellbook, the spell page and the Gaps list read. */
export function judgedVendorRowsBySpell(snap: unknown, spells: readonly StockSpell[]): Map<string, JudgedVendorRow[]> {
  return vendorRowsBySpell(judgeSpellVendors(isSpellVendorsSnap(snap) ? snap : [], spells))
}
