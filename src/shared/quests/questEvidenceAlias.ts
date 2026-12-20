// shared/quests/questEvidenceAlias.ts — the evidence as the Quests tab reads it: what the game files under a spelling the
// quest pack resolved to a quest item (questLootWarn.ts `questItemAliases`: the game's `Small Gem` for the Shaman Epic's
// `A Small Gem`, `Head of Sir Edwin Motte` for `Head`) is filed under the quest's own key too. Pure.
//
// THE ONE SEAM FOR THE GAME'S SPELLINGS (owner, 2026-12-10: two Shaman Epic items offered to a merchant raised no warning,
// and the step boxes read 0 of the Small Gem his inventory export holds). The warning already met the game's spelling
// through the alias map; the step boxes, their held words and the loot match read the evidence by the quest's key and did
// not. Folding the evidence once, where the tab, its overlay feed and the item warning take it (quests/questProgressSeam.ts,
// QuestItemWatcher.tsx), makes all of them read the same counts. The node keys, step ids and saved ticks do not move: only
// the evidence the graph reads is widened.
//
// THE QUEST'S OWN SPELLING STILL COUNTS: a copy filed under it is added to the game spelling's, never replaced (the game
// may print the article: `A Worn Candle`). Hand-ins are not folded here: questState.ts `handKey` already reads a handed
// item with its leading article off.

import type { WhereEntry, WhereIndex } from '../outputs/heldWhere'
import type { QuestEvidence, QuestInventoryExport, QuestLootEvidence } from './types'

/** Game spelling's key -> the quest keys it stands for (`questItemAliases`). */
export type QuestItemAliasMap = ReadonlyMap<string, readonly string[]>

/** Each alias pair whose game spelling `has` something: [game key, quest key]. */
function pairsIn(aliases: QuestItemAliasMap, has: (key: string) => boolean): [string, string][] {
  return [...aliases].filter(([from]) => has(from)).flatMap(([from, tos]) => tos.filter((to) => to !== from).map((to): [string, string] => [from, to]))
}

/** The newest loot of either spelling, the two spellings' looted counts summed. */
function mergeLoot(a: QuestLootEvidence | undefined, b: QuestLootEvidence): QuestLootEvidence {
  if (a === undefined) return b
  const newer = b.ts > a.ts ? b : a
  const count = (a.count ?? 0) + (b.count ?? 0)
  return count > 0 ? { ...newer, count } : newer
}

/** Held counts summed; the log stands behind the sum when it stands behind either (questEvidence.ts `fileHeld`). */
function foldHeld(ev: QuestEvidence, pairs: readonly [string, string][]): Pick<QuestEvidence, 'held' | 'heldFrom'> {
  const held = { ...ev.held }
  const heldFrom = ev.heldFrom === undefined ? undefined : { ...ev.heldFrom }
  for (const [from, to] of pairs) {
    const n = ev.held[from] ?? 0
    if (n <= 0) continue
    held[to] = (held[to] ?? 0) + n
    const witness = ev.heldFrom?.[from]
    if (heldFrom !== undefined && witness !== undefined) heldFrom[to] = heldFrom[to] === 'loot' ? 'loot' : witness
  }
  return heldFrom === undefined ? { held } : { held, heldFrom }
}

function foldLooted(ev: QuestEvidence, pairs: readonly [string, string][]): QuestEvidence['looted'] {
  const looted = { ...ev.looted }
  for (const [from, to] of pairs) {
    const l = ev.looted[from]
    if (l !== undefined) looted[to] = mergeLoot(looted[to], l)
  }
  return looted
}

/** One storage list with another's copies added, a storage's counts summed and its newest time kept. */
function mergeWhere(a: readonly WhereEntry[] | undefined, b: readonly WhereEntry[]): WhereEntry[] {
  const out = (a ?? []).map((e) => ({ ...e }))
  for (const e of b) {
    const same = out.find((x) => x.storage === e.storage)
    if (same === undefined) out.push({ ...e })
    else {
      same.count += e.count
      same.at = Math.max(same.at, e.at)
    }
  }
  return out
}

/** The storages index folded. Kept per index and alias map: the graph's reuse compares it by identity (questGraphReuse.ts). */
const WHERE = new WeakMap<WhereIndex, WeakMap<QuestItemAliasMap, WhereIndex>>()
function foldWhere(where: WhereIndex, aliases: QuestItemAliasMap): WhereIndex {
  const byAliases = WHERE.get(where) ?? new WeakMap<QuestItemAliasMap, WhereIndex>()
  WHERE.set(where, byAliases)
  const known = byAliases.get(aliases)
  if (known !== undefined) return known
  const pairs = pairsIn(aliases, (k) => where.has(k))
  let out: WhereIndex = where
  if (pairs.length > 0) {
    const copy = new Map(where)
    for (const [from, to] of pairs) copy.set(to, mergeWhere(copy.get(to), where.get(from) ?? []))
    out = copy
  }
  byAliases.set(aliases, out)
  return out
}

/** The export's own counts summed under the quest key, and its storages index folded. */
function foldInventory(inv: QuestInventoryExport, aliases: QuestItemAliasMap): QuestInventoryExport {
  const pairs = pairsIn(aliases, (k) => (inv.counts[k] ?? 0) > 0)
  const where = inv.where === undefined ? undefined : foldWhere(inv.where, aliases)
  if (pairs.length === 0 && where === inv.where) return inv
  const counts = { ...inv.counts }
  for (const [from, to] of pairs) counts[to] = (counts[to] ?? 0) + (inv.counts[from] ?? 0)
  return { ...inv, counts, ...(where === undefined ? {} : { where }) }
}

/** One answer per evidence object and alias map, so the window's readers share it (the plan graph's slot, questGraphHooks.ts). */
const FOLDED = new WeakMap<QuestEvidence, WeakMap<QuestItemAliasMap, QuestEvidence>>()

/**
 * The evidence with every game spelling's held count, witness, newest loot, export count and storages also filed under
 * the quest keys the alias map resolves it to. The evidence itself when no alias spelling is in it; hand-ins, reads,
 * talks, hails, standings and kills keep their identity.
 */
export function questEvidenceAliased(ev: QuestEvidence, aliases: QuestItemAliasMap): QuestEvidence {
  const byAliases = FOLDED.get(ev) ?? new WeakMap<QuestItemAliasMap, QuestEvidence>()
  FOLDED.set(ev, byAliases)
  const known = byAliases.get(aliases)
  if (known !== undefined) return known
  const heldPairs = pairsIn(aliases, (k) => (ev.held[k] ?? 0) > 0)
  const lootPairs = pairsIn(aliases, (k) => ev.looted[k] !== undefined)
  const inventory = ev.inventory === undefined ? undefined : foldInventory(ev.inventory, aliases)
  let out = ev
  if (heldPairs.length > 0 || lootPairs.length > 0 || inventory !== ev.inventory) {
    out = {
      ...ev,
      ...(heldPairs.length > 0 ? foldHeld(ev, heldPairs) : {}),
      ...(lootPairs.length > 0 ? { looted: foldLooted(ev, lootPairs) } : {}),
      ...(inventory === undefined ? {} : { inventory })
    }
  }
  byAliases.set(aliases, out)
  return out
}
