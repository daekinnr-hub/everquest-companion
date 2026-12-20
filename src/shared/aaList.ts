// aaList.ts — what the log's `/alt list` run and its `You activate X.` lines say about the AAs a
// character holds (owner, 2026-11-25: "it needs to use EVERY RESOURCE it has in the logs";
// docs/community/requirements/alt-advancement.md). Pure.
//
// THE LIST (MEASURED.md, "Alternate advancement"): one block per AA the combo can see, the rank's own
// text and cost. Unowned prints rank 1; owned but not maxed prints the current rank then the next;
// maxed prints the top rank once. So a row with more than one rank reads off the text (each slash
// group of the table's text, `1/2/3/5%`, gives one value per rank) or, failing that, the cost. A
// one-rank AA prints the same block owned or not: the list says nothing of it, and it is never
// guessed (`printed` without a rank).
//
// USED: a name the table has, seen in the player's own lines (`You activate X.`, `You begin casting
// X II.`, the reuse timer, a toggle switched off, an interrupted combat ability, `(Finishing Blow)` on
// their own hit; the engine's leveling_aa.rs), is held: at the rank a cast's numeral names, else at
// least rank 1. Only an exact name counts: `Skull Bash` is a skill and matches no row. A name a spell
// shares (`AA_SPELL_NAMES`) counts only as an activated AA's own rank (`aaUseCounts`).

import { aaFold, aaLogMatch, type LogAa } from './aaLogMatch'
import { aaActivation } from './aaLinks'
import { AA_SPELL_NAMES } from './aaSpellNames'
import type { AaTableRow } from './aaTable.generated'
// A cycle with aaRanks.ts, which reads this module: both sides call each other only inside functions.
import { aaRankCosts } from './aaRanks'

/** One block of a run, as the engine's leveling fold publishes it. */
export interface AaListBlock {
  id: number
  name: string
  description: string
  cost: number | null
}

/** The character's latest `/alt list` run. */
export interface AaListRun {
  /** The first line's stamp. */
  ts: number
  blocks: AaListBlock[]
  /** The last zone-in before the run; null when the log showed none. A purchase after it and before
   *  the run beats the run (a list is stale until a zone after a purchase). */
  zoneBefore?: number | null
}

/** One name the log shows the player using. No last stamp: the engine announces only a new name, a
 *  higher rank or a proved bare cast, so a stamp every repeat moved would go stale behind its cursor. */
export interface AaActivation {
  name: string
  first: number
  /** The highest rank a line named (`Rampage II`); absent when none did. */
  rank?: number
  /** Every line so far was a cast with no numeral (`You begin casting Divine Aura.`); absent otherwise. */
  castOnly?: true
}

export interface AaListRead {
  /** When the run was printed. */
  ts: number
  /** By folded row name: the rank the list shows, for rows it can read. */
  ranks: Map<string, number>
  /** By folded row name: every row the list printed, read or not. */
  printed: Set<string>
}

const NUM = String.raw`\d+(?:\.\d+)?`
// A `?` is a rank no source prices or values yet (a top rank the Kunark patch raised, aaOfficial.ts):
// it keeps the list one value a rank and matches no block.
const GROUP = new RegExp(String.raw`${NUM}%?(?:\s*\/\s*(?:${NUM}|\?)%?)+`, 'g')
const ANY_NUM = new RegExp(NUM, 'g')

/** The per-rank value lists the row's text (and a Special row's cells) states, one value a rank. Only the
 *  effect, before `Requirements:`: a block never prints the level list (`Level 51/?/?/?/?` on Planar Power,
 *  whose flat price list, rev 205653, leaves the text as the only way to place its block). */
function rankGroups(row: AaTableRow): string[][] {
  const at = row.text.search(/Requirements:/)
  const effect = at < 0 ? row.text : row.text.slice(0, at)
  const groups = [...effect.matchAll(GROUP)].map((m) => m[0].split('/').map((p) => String(Number(p.replace('%', '').trim()))))
  const cells = row.values?.map((v) => String(Number(v.replace('%', '').trim())))
  return [...groups, ...(cells === undefined ? [] : [cells])].filter((g) => g.length === row.ranks)
}

const oneOf = (c: number[]): number | null => (c.length === 1 ? c[0] : null)

/** A block's rank and what settled it: its text (the row's per-rank values) or, failing that, its cost. */
interface BlockRead {
  rank: number
  by: 'text' | 'cost'
}

function aaBlockRead(row: AaTableRow, block: AaListBlock): BlockRead | null {
  const all = Array.from({ length: row.ranks }, (_, i) => i + 1)
  const said = new Set([...block.description.matchAll(ANY_NUM)].map((m) => String(Number(m[0]))))
  const groups = rankGroups(row)
  const costs = aaRankCosts(row)
  const costFits = (k: number): boolean => block.cost === null || costs[k - 1] === null || costs[k - 1] === block.cost
  const byText = groups.length === 0 ? [] : all.filter((k) => groups.every((g) => said.has(g[k - 1])))
  const text = byText.length === 1 ? byText[0] : byText.length > 1 ? oneOf(byText.filter(costFits)) : null
  if (text !== null) return { rank: text, by: 'text' }
  if (byText.length > 0 || block.cost === null) return null
  const cost = oneOf(all.filter((k) => costs[k - 1] === block.cost))
  return cost === null ? null : { rank: cost, by: 'cost' }
}

/** The rank (1-based) whose text this block prints; null when the text and cost do not settle it. */
export function aaBlockRank(row: AaTableRow, block: AaListBlock): number | null {
  return aaBlockRead(row, block)?.rank ?? null
}

/**
 * Neighbours cannot both be one rank: two blocks the price alone placed at the same rank are a misread.
 * Planar Power's table cost is `2/?/?/?/?` and every rank costs 2, so its 15 and 20 point blocks both
 * read rank 1 and a holder of rank 3 showed 1 (the owner's 2026-12-13 list; cap 548 for 558).
 */
function samePriceRank(known: readonly BlockRead[]): boolean {
  return known.length === 2 && known.every((k) => k.by === 'cost') && known[0].rank === known[1].rank
}

/**
 * The rank a row's blocks show: one block of rank 1 is unowned; two are current then next. Three or
 * more is a list the game had not settled (a run taken right after a purchase printed Pottery
 * Mastery's rank 2, rank 3 and an unsold "rank 4"; MEASURED.md), so it says nothing of the row.
 *
 * TWO BLOCKS ARE NEIGHBOURS (k and k + 1), so a pair further apart holds a misread. The Kunark patch
 * (2026-12-08) gave maxed AAs new ranks the table does not have yet, and a maxed row now prints its
 * top rank and the new one; the new one's text fits no rank of the table and its cost can fit a low
 * one (the owner's list of 10:05: Natural Durability 12% at 2 and "13.25%" at 4 read 4 and 2,
 * Double Riposte 15% at 9 and "20%" at 3 read 3 and 1). Then the block its text read is the rank.
 * A pair read as one rank (Burst of Power's new rank still says "15%") keeps that rank, as before.
 */
export function aaRowListRank(row: AaTableRow, blocks: readonly AaListBlock[]): number | null {
  if (row.ranks <= 1 || blocks.length === 0 || blocks.length > 2) return null
  const read = blocks.map((b) => aaBlockRead(row, b))
  if (blocks.length === 1) return read[0] === null ? null : read[0].rank === 1 ? 0 : read[0].rank
  const known = read.filter((k): k is BlockRead => k !== null)
  if (known.length === 0) return null
  if (samePriceRank(known)) return null
  if (known.length === 2 && Math.abs(known[0].rank - known[1].rank) > 1) {
    const byText = known.filter((k) => k.by === 'text')
    return byText.length === 1 ? byText[0].rank : null
  }
  return Math.min(...known.map((k) => k.rank))
}

/** What a run says of each row of `table`; `keyOf` gives a row's log form (a race row's). */
export function aaListRead(run: AaListRun, table: readonly AaTableRow[], keyOf: (row: AaTableRow) => string): AaListRead {
  const byName = new Map<string, AaListBlock[]>()
  for (const b of run.blocks) byName.set(aaFold(b.name), [...(byName.get(aaFold(b.name)) ?? []), b])
  const log = new Map<string, LogAa>([...byName].map(([f, bs]) => [f, { name: bs[0].name, rank: 0 }]))
  const { byRow } = aaLogMatch(log, table, keyOf)
  const out: AaListRead = { ts: run.ts, ranks: new Map(), printed: new Set() }
  for (const row of table) {
    const f = aaFold(row.name)
    const hit = byRow.get(f)
    if (hit === undefined || out.printed.has(f)) continue
    out.printed.add(f)
    const rank = aaRowListRank(row, byName.get(aaFold(hit.name)) ?? [])
    if (rank !== null) out.ranks.set(f, rank)
  }
  return out
}

/**
 * Folded AA names that are also spell names (shared/aaSpellNames.ts; a test pins the list to
 * spells.json). A cast of one with no numeral is the spell (a Cleric's level-1 Divine Aura), not the
 * AA: an AA's cast carries its numeral (`Divine Aura I`, MEASURED.md). A numeral is no proof either: a
 * spell's numeral is its tier, II to X (Daybreak's spell ranks; the owner's log: `You begin casting
 * Stoicism IV.`, another Shaman's `Stoicism VIII`), so `aaUseCounts` reads one only as an activated
 * AA's own rank.
 */
export { AA_SPELL_NAMES }

/**
 * Whether a use line's rank can be the AA's own. Always, for a name no spell shares. For one a spell
 * shares: never for a passive AA (Stoicism is never cast, so every cast of it is the Shaman spell's;
 * read as the AA, `Stoicism VI` made a sixth rank to buy, 2026-12-05), and never past the AA's rank
 * count (`Divine Aura IV` is the Cleric spell's tier 4, not a rank of a one-rank AA).
 */
export function aaUseCounts(row: AaTableRow, rank: number): boolean {
  if (!AA_SPELL_NAMES.has(aaFold(row.name))) return true
  return aaActivation(row.text) !== null && rank <= row.ranks
}

/** By folded row name, the rank the player's own lines show them holding (at least 1; exact names only). */
export function aaActivatedRows(acts: readonly AaActivation[], table: readonly AaTableRow[], keyOf: (row: AaTableRow) => string): Map<string, number> {
  const seen = new Map<string, number>()
  for (const a of acts) {
    // A bare cast of a name a spell shares is the spell, not the AA.
    if (a.castOnly === true && AA_SPELL_NAMES.has(aaFold(a.name))) continue
    seen.set(aaFold(a.name), Math.max(seen.get(aaFold(a.name)) ?? 1, a.rank ?? 1))
  }
  const out = new Map<string, number>()
  for (const row of table) {
    const rank = seen.get(aaFold(row.name)) ?? seen.get(aaFold(keyOf(row)))
    if (rank !== undefined && aaUseCounts(row, rank)) out.set(aaFold(row.name), rank)
  }
  return out
}

/** Whether a purchase at `ts` beats the run: logged after it, or after the last zone-in before it. */
export function aaBeatsList(run: AaListRun, ts: number): boolean {
  return ts > run.ts || ts > (run.zoneBefore ?? Number.NEGATIVE_INFINITY)
}
