// spellDetail.ts — BUILD the one-spell record the hover card draws (JOS-293).
//
// It is a JOIN and nothing else: the effective spell DB (spells.json + the corrections overlay,
// already applied by `loadSpellDb`), the derived effect classes (spellEffectClass.ts, the
// separable JOS-251 overlay), and the ranks the LOG has seen you cast. Nothing is computed that a
// source did not state - a field the wiki omits arrives here as `undefined` and leaves as
// `undefined`, which is what lets the card obey law 1 by construction rather than by discipline.
//
// WHY THE LOG IS IN HERE AT ALL. The DB knows one row per line for ~1,800 of its ~1,900 spells
// (shared/spellLines.ts states the measurement), so it cannot name `Celestial Remedy II` when you
// ask about `Celestial Remedy III`. The log can: `AlertsSnap.spellLastCast` is rank-PRESERVING and
// is recorded on replay as well as live. Joining them here - rather than in the renderer, which
// would make every host surface pass its own rank map in - is what makes the card the same card on
// every surface. Each member carries which source named it; see shared/spellDetail.ts for the
// boundary that arrangement is honest about.

import type { SpellDetail, SpellDetailFocus, SpellRankMember } from '../../shared/spellDetail'
import { bestWornFocus, type WornFocus } from '../../shared/wornFocus'
import { spellMetricsAt, type SpellMetrics } from '../../shared/spellMetrics'
import { parseSpellClassLevels } from '../../shared/spellLines'
import { spellUpgrade } from '../../shared/spellKey'
import type { SpellResistTable } from '../../shared/resistTypes'
import type { SpellEntry } from '../../shared/types'
import { spellOutOfEra } from '../../shared/spellEra'
import { clientHpFor } from './clientSpellHp'
import { rainWaves } from './rainSpells'
import { aeHits, aeMaxTargets } from '../../shared/aoeSpells'
import { spellEffectClasses } from './spellEffectClass'
import { normalizeSpellRank } from '../../shared/spellScale'
import { spellNature, type SpellDb } from './spellDb'
import { upgradeCategoryFor } from './spellUpgradeCategory'
// THE GRANT READER, THE UPGRADE CLASSIFIER and the ladder (docs/plans/spell-upgrades-and-loadout.md).
// Separable overlays over the same scrape, like `spellEffectClass.ts`: delete them and the catalog
// is unchanged. They run HERE because the renderer may not parse domain text (ruling 4).
import { spellStatGrants } from '../../shared/spellStats'
import { spellTierLadder, upgradePayoff, type SpellTierBase } from '../../shared/spellUpgrade'
import { itemsForSpell, type SpellItemIndex } from '../planner/spellItemIndex'
// THE UPGRADE LADDER (JOS-508). A second join beside the rank lineage above, and a DIFFERENT
// question — see `spellLinePath.ts`'s header for why the two must never be folded together.
// `dbRowFor` moved there so this file can import it without the dependency pointing both ways.
import { buildSpellLinePath, dbRowFor } from './spellLinePath'
import type { ClassAbbr } from '../../shared/classCombo'

/** The outside witnesses the join consults when the caller has them. All optional, all default off. */
export interface SpellDetailSources {
  /**
   * THE ITEMS THAT CARRY SPELLS, inverted from the planner's donor index
   * (docs/plans/spell-upgrades-and-loadout.md §4.4 item 7).
   *
   * Threaded in rather than imported for `client`'s reason exactly: the donor index is built from
   * the 8.6 MB item corpus in the IPC layer, and this module is node-tested and must not pull that
   * in. Absent means "nobody handed one over", which draws no section - distinct from an index that
   * answered an empty list, which draws the section saying no item carries it.
   */
  itemIndex?: SpellItemIndex

  /** the parsed `spells_us.txt` table, or null/absent - it wins over the page inside `spellMetricsAt`. */
  client?: SpellResistTable | null
  /** the mote rank this character has been observed holding for the line (JOS-446). */
  rank?: number
  /** the focus effects this character's GEAR puts in force (JOS-452). Absent is no gear reading. */
  focus?: readonly WornFocus[]
  /**
   * The loadout's RESOLVED classes (JOS-508) — the combo module's answer, never a guess.
   *
   * Absent and empty mean the same thing to every reader below and are both normal: a fresh log, or
   * a combo that knows two slots of three. The ladder is still built and still drawn; only the
   * "when do I get it" column goes honest instead of numeric.
   */
  combo?: readonly ClassAbbr[]
}

/**
 * The record for a name no row of the DB carries. `found: false` is an answer, not an error.
 *
 * IT STILL CARRIES THE LOADOUT (JOS-508). The combo is a fact about the PLAYER rather than about
 * the spell, so a miss is no reason to withhold it — and the drilldown page reads it to decide
 * whether "not for your classes" is even a sentence it is entitled to say.
 */
function notFound(queried: string, combo: readonly ClassAbbr[]): SpellDetail {
  return {
    queried,
    found: false,
    nature: 'unknown',
    illusion: false,
    classLevels: [],
    effectClasses: [],
    lineage: null,
    linePath: null,
    combo: [...combo]
  }
}

/**
 * Every rank of `key` that a source names, ascending, deduped by display name.
 *
 * `key` is ONE SPELL's upgrade key (`spellUpgrade(name).key`), not the family fold: `Clarity II`,
 * `Cannibalize III` and `Burnout III` are spells of their own (spellNumeralNames.json), so the
 * Burnout card never lists `Burnout III X` (Burnout III at upgrade X) and Clarity II is not
 * Clarity's rank II (BRANCH_NOTES "Spell names that end in a numeral"). A member's rank is the
 * upgrade its name states, an unupgraded name rank 1.
 *
 * The DB side reads `db.spells` rather than `db.byKey`, which keeps only the FIRST row per line -
 * the rank siblings are invisible through the map. The log side reads the rank-preserving cast
 * recency map. A name both of them carry is `both`, and only a log-ONLY name is ever tagged on the
 * card: the point of the tag is to say "no committed source states this rank, your own play does".
 */
function lineMembers(key: string, db: SpellDb, observed: readonly string[]): SpellRankMember[] {
  const byName = new Map<string, SpellRankMember>()
  const add = (name: string, source: 'db' | 'log'): void => {
    const dedupe = name.trim().toLowerCase()
    const seen = byName.get(dedupe)
    if (seen) {
      if (seen.source !== source) seen.source = 'both'
      return
    }
    byName.set(dedupe, { name: name.trim(), rank: spellUpgrade(name).rank || 1, source })
  }
  for (const s of db.spells) if (spellUpgrade(s.name).key === key) add(s.name, 'db')
  for (const name of observed) if (spellUpgrade(name).key === key) add(name, 'log')
  return [...byName.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
}

/**
 * The rank block for a queried name, or null when there is nothing to say.
 *
 * Null means BOTH halves are silent: the name carries no numeral and no source names a second rank
 * of its line. A single-rank line ("Clarity" alone) has no lineage, and saying "Rank I of 1" would
 * be inventing a denominator no source states.
 */
function buildLineage(
  queried: string,
  db: SpellDb,
  observed: readonly string[],
  row: SpellEntry
): SpellDetail['lineage'] {
  // The UPGRADE the name states, not the family rank: `Burnout III` is upgrade 0 of its own spell.
  const up = spellUpgrade(queried)
  const suffixed = up.rank > 0
  const rank = suffixed ? up.rank : 1
  const base = up.spell
  const members = lineMembers(up.key, db, observed)
  if (!suffixed && members.length <= 1) return null
  // A ROW STANDING IN FOR THE WHOLE LINE CANNOT ALSO BE THE RANK BELOW YOU. When the DB carries no
  // row for the rank asked about, its single unsuffixed row supplies the facts on the card AND
  // would otherwise be reported as what rank III replaces - so `Celestial Remedy III` would read
  // "replaces Celestial Remedy" directly above "these are the Celestial Remedy line's numbers".
  // The row is still LISTED as a member (it is a real row); it just cannot be the answer to what
  // this rank superseded, because nothing states that it is a rank rather than the line.
  const standIn = row.name.trim().toLowerCase() !== queried.trim().toLowerCase()
  // The highest rank BELOW this one that somebody names. Not "the previous rank": if a source
  // names III and V and you asked about V, what it can honestly say is that III came before it.
  const below = members.filter(
    (m) => m.rank < rank && !(standIn && m.name.trim().toLowerCase() === row.name.trim().toLowerCase())
  )
  const replaces = below.length > 0 ? below[below.length - 1].name : undefined
  return { rank, suffixed, base, members, ...(replaces !== undefined ? { replaces } : {}) }
}

/**
 * The one-spell record, joined from the DB entry, the effect-class overlay and the observed ranks.
 *
 * `observedRanks` is the caller's slice of `AlertsSnap.spellLastCast` - display names, rank intact.
 * An empty list is normal (a fresh character, or the alerts module not yet warm) and simply leaves
 * the lineage to whatever the DB states.
 *
 * `sources` carries the two things that are NOT the DB and not the lineage: the client's spell
 * table (the hitpoint fallback) and the mote rank this character holds. They are one object rather
 * than two more parameters because the repo's factoring rule caps a function at four, and because
 * both are the same kind of thing - an outside witness the join consults if it is there.
 */
export function buildSpellDetail(
  db: SpellDb,
  queried: string,
  observedRanks: readonly string[] = [],
  sources: SpellDetailSources = {}
): SpellDetail {
  const name = queried.trim()
  const combo = sources.combo ?? []
  if (!name) return notFound(queried, combo)
  const entry: SpellEntry | undefined = dbRowFor(db, name)
  if (!entry) return notFound(name, combo)
  const classLevels = parseSpellClassLevels(entry.classes)
  // Read once and handed to the category reader, so the ladder is filed under the figures the card
  // prints rather than under a second reading of the same page (see `tierBaseFor`).
  const worth = worthFields(entry, classLevels, sources)
  return {
    queried: name,
    name: entry.name,
    found: true,
    ...statedFields(entry),
    ...worth,
    nature: spellNature(entry.spellType),
    illusion: entry.illusion,
    classLevels,
    effectClasses: spellEffectClasses(entry),
    ...upgradeFields(entry, classLevels, sources, worth.metrics),
    lineage: buildLineage(name, db, observedRanks, entry),
    // THE LADDER (JOS-508), asked about the ROW'S OWN NAME rather than the queried one: the
    // research table files `Celestial Remedy`, and a hover on `Celestial Remedy III` has to reach
    // the same progression the row it borrowed its facts from sits on.
    linePath: buildSpellLinePath(db, entry.name, combo),
    combo: [...combo]
  }
}

/**
 * WHAT IT IS WORTH, at the level it becomes yours (JOS-392, owner addition).
 *
 * The SAME reader the unlock rows use (`spellMetricsAt`) at the SAME evaluation level — the lowest
 * level any class gains the line — so the figures on the card and the figures on the row beside it
 * are the same numbers rather than two derivations that agree today. A spell the DB places for
 * nobody is read at level 1, which is the only level it can honestly be read at.
 *
 * Absent for every spell with no hitpoint line, which is most of them, and the card draws nothing.
 *
 * AND SINCE JOS-396 THE CLIENT'S SLOTS ANSWER WHERE THE PAGE DOES NOT. `client` is the parsed
 * `spells_us.txt` table or null; since 2026-11-30 its slots WIN inside `spellMetricsAt` where they
 * state the effect (the JOS-396 note there). Null (no install, or the worker has not
 * finished) simply means the card behaves exactly as it did before this ticket — and because this
 * record is rebuilt on every invoke rather than cached, the next hover after the table resolves
 * carries the figures with no invalidation to arrange.
 *
 * AND A RAIN IS READ AT ITS WAVE TOTAL (JOS-449), on ONE target, which is the same reading the
 * unlock row and the best-spells DD table take. The card is what the best-spells table's own
 * tooltip prints, so a card saying `dmg 512` under a row saying `dmg 1536` would be the panel
 * disagreeing with itself on hover. `src/main/data/rainSpells.ts` carries the roster and the
 * evidence; the AOE reading is the leveling panel's and is not offered here, because a card has no
 * place to state the assumption it would rest on.
 */
function worthFields(
  e: SpellEntry,
  classLevels: readonly { level: number }[],
  sources: SpellDetailSources
): Partial<SpellDetail> {
  const level = classLevels.length > 0 ? Math.min(...classLevels.map((c) => c.level)) : 1
  const client = clientHpFor(sources.client ?? null, e.name)
  const spell = { ...e, hits: aeHits(rainWaves(e.name), 1, aeMaxTargets(client?.aeMaxTargets, e.targetType)) }
  const metrics = spellMetricsAt(spell, level, client)
  if (!metrics) return {}
  // AND THE SAME READING AT THE RANK THE PLAYER HOLDS (JOS-447). Second call rather than a second
  // reader, so the two lines on the card cannot disagree about anything but the rank. Skipped
  // entirely at base, where the two would be the same numbers printed twice.
  const rank = normalizeSpellRank(sources.rank)
  const out: Partial<SpellDetail> = { metrics, metricsLevel: level }
  if (rank > 0) {
    const atRank = spellMetricsAt({ ...spell, rank }, level, client)
    if (atRank) {
      out.metricsAtRank = atRank
      out.metricsRank = rank
    }
  }
  // AND THE SAME READING WITH THE PLAYER'S GEAR ON (JOS-452). A THIRD call, at the rank when there
  // is one, so the card's last line is always its most complete. Absent when nothing worn qualifies,
  // and then the card draws no gear block - which is also every reader with no inventory dump.
  return { ...out, ...focusFields(e, level, { spell, client, rank }, sources.focus ?? []) }
}

/** The three things the focus reading needs from `worthFields`, bundled for the parameter cap. */
interface FocusReading {
  spell: SpellEntry & { hits: number }
  client: ReturnType<typeof clientHpFor>
  rank: number
}

/**
 * The gear fields, or nothing at all. `level` is the spell's own gain level, which is both the level
 * the figures are read at and the level `Limit Max Level` is tested against - the same number, and
 * the same rule `bestSpells.ts rowFocus` applies on the table beside this card.
 */
function focusFields(
  e: SpellEntry,
  level: number,
  reading: FocusReading,
  worn: readonly WornFocus[]
): Partial<SpellDetail> {
  if (worn.length === 0) return {}
  const facts = { name: e.name, level, spellType: e.spellType, durationMs: e.durationMs ?? undefined, targetType: e.targetType }
  const sources: SpellDetailFocus[] = []
  const pct: { focusDamagePct?: number; focusHealPct?: number } = {}
  for (const side of ['damage', 'heal'] as const) {
    const hit = bestWornFocus(worn, side, facts)
    if (!hit) continue
    sources.push({ side, effect: hit.focus.effect, item: hit.focus.item, pct: hit.pct })
    if (side === 'damage') pct.focusDamagePct = hit.pct
    else pct.focusHealPct = hit.pct
  }
  if (sources.length === 0) return {}
  const withFocus = spellMetricsAt(
    { ...reading.spell, ...(reading.rank > 0 ? { rank: reading.rank } : {}), ...pct },
    level,
    reading.client
  )
  return withFocus ? { metricsWithFocus: withFocus, focusSources: sources } : {}
}

/**
 * The fields that are COPIED ACROSS ONLY IF THE PAGE STATED THEM - the whole of law 1 at this
 * seam, written once as a table rather than as eight conditional spreads.
 *
 * `undefined` is not spread in, so an absent wiki field stays absent in the record and the card's
 * selection (shared/spellDetail.ts) never has to decide what a missing mana cost looks like. A
 * STATED zero survives, because the test is `!== undefined` and not truthiness: `mana: 0` is what
 * every bard song's page says, and it is a fact.
 */
function statedFields(e: SpellEntry): Partial<SpellDetail> {
  const out: Partial<SpellDetail> = { ...messageFields(e) }
  if (e.durationText !== undefined) out.durationText = e.durationText
  if (e.castTimeMs !== undefined) out.castTimeMs = e.castTimeMs
  if (e.recastMs !== undefined) out.recastMs = e.recastMs
  if (e.mana !== undefined) out.mana = e.mana
  if (e.targetType !== undefined) out.targetType = e.targetType
  if (e.spellType !== undefined) out.spellType = e.spellType
  if (e.instrumentEnhanced !== undefined) out.instrumentEnhanced = e.instrumentEnhanced
  if (e.effects !== undefined) out.effects = e.effects
  // The era verdict is DERIVED rather than scraped (`spellEra.ts` joins it at load), but it obeys
  // the same rule as every line above it: copied across only when it is a positive claim, so the
  // card has nothing to interpret and cannot print "in era" over a page nobody has classified.
  // Read at today's era (`spellOutOfEra` lifts the build-era mark; the card is built per hover).
  if (spellOutOfEra(e)) out.outOfEra = true
  return out
}

/**
 * The three sentences the GAME prints, split out of the table above under the same rule.
 *
 * A separate function for a mechanical reason worth stating so nobody re-inlines it: the table is
 * one branch per field and adding the JOS-444 recast row put it at the lint config's complexity
 * ceiling. These three belong together anyway - they are the log-recognition block on the card,
 * not the spell-window block.
 */
function messageFields(e: SpellEntry): Partial<SpellDetail> {
  const out: Partial<SpellDetail> = {}
  if (e.msgCastOnYou !== undefined) out.msgCastOnYou = e.msgCastOnYou
  if (e.msgCastOnOther !== undefined) out.msgCastOnOther = e.msgCastOnOther
  if (e.msgWearsOff !== undefined) out.msgWearsOff = e.msgWearsOff
  return out
}


/**
 * A stated, positive figure or nothing - `SpellTierBase`'s absent-means-nothing rule, spelled once.
 *
 * Zero and absent collapse deliberately: a bard song's zero mana and a page that omitted the field
 * are both "there is no mana row to reduce".
 */
function statedPositive<K extends string>(
  key: K,
  v: number | null | undefined
): Partial<Record<K, number>> {
  // NULL IS A THIRD SPELLING OF ABSENT here, and it is the scrape's: `SpellEntry.durationMs` is
  // `number | null` because the wiki states "Instant" and "Permanent" as words, and the parse
  // answers null rather than inventing a zero. All three collapse to "no row".
  return v !== null && v !== undefined && v > 0 ? ({ [key]: v } as Record<K, number>) : {}
}

/**
 * The spell's base figures, filed under its upgrade category.
 *
 * THE PAGE'S BASE IS FULLER THAN THE SPELLBOOK'S, and that is the difference between a table and a
 * row: this one states the re-use timer, so the page's ladder can show every column the game's own
 * spell window does. `shared/spellbook.ts tierBase` records why the row's deliberately does not.
 *
 * THE CATEGORY IS THE ROW'S CATEGORY, from the same function and the same metrics
 * (`spellUpgradeCategory.ts`). This page used to file the spell from a regex over its effect
 * text while the Spellbook row asked the computed metrics, and the two disagreed on 67 spells: Blast
 * of Frost (`Decrease Current Hit Points by 71`) was a nuke on the row and a debuff here, so its
 * ladder said the damage never grows. `metrics` is the reading `worthFields` took, handed across so
 * the verdict on the card and the verdict on the row beside it are one verdict.
 */
function tierBaseFor(e: SpellEntry, metrics: SpellMetrics | undefined): SpellTierBase {
  return {
    // See `shared/spellbook.ts tierBase`: carried for the measured-exception list alone.
    name: e.name,
    category: upgradeCategoryFor(e, metrics),
    ...statedPositive('mana', e.mana),
    ...statedPositive('castSeconds', e.castTimeMs === undefined ? undefined : e.castTimeMs / 1000),
    ...statedPositive('reuseSeconds', e.recastMs === undefined ? undefined : e.recastMs / 1000),
    ...statedPositive(
      'durationTicks',
      e.durationMs === null || e.durationMs === undefined ? undefined : Math.round(e.durationMs / 6000)
    )
  }
}

/**
 * WHAT IT GRANTS, WHAT A TIER BUYS, AND WHAT CARRIES IT
 * (docs/plans/spell-upgrades-and-loadout.md §4.4, sections 5 to 7).
 *
 * Three answers in one pass because they share every input: the effect list, the spell's own type
 * and duration, and the level the record is read at. Splitting them into three functions would mean
 * three walks of the same strings for no gain, and `worthFields` next door already set the shape.
 *
 * THE LEVEL IS `worthFields`' LEVEL, deliberately - the lowest level any class gains the line - so
 * the grants and the metrics on one card are read at one level. A card printing a level-19 AC beside
 * a level-44 damage figure would be two spells' worth of numbers under one name.
 *
 * THE LADDER IS SENT WHOLE (eleven small rows) rather than derived at the far end: drawing a table
 * is a map and deriving one is not, which is ruling 4 read literally, and it also means the page and
 * the Spellbook cannot disagree about what tier 7 costs.
 */
function upgradeFields(
  e: SpellEntry,
  classLevels: readonly { level: number }[],
  sources: SpellDetailSources,
  metrics: SpellMetrics | undefined
): Partial<SpellDetail> {
  const level = classLevels.length > 0 ? Math.min(...classLevels.map((c) => c.level)) : 1
  const out: Partial<SpellDetail> = {}
  const grants = spellStatGrants(e.effects, level)
  if (grants.length > 0) {
    out.grants = grants
    out.grantsLevel = level
  }
  const base = tierBaseFor(e, metrics)
  out.upgradeCategory = base.category
  out.tierLadder = spellTierLadder(base)
  out.payoff = upgradePayoff(base)
  // The DISPLAY name, not the queried one: an item's effect is written the way the spell's own page
  // titles it, so a hover on `Clarity II` has to look the row's own name up rather than the string
  // the user clicked. Same rule `linePath` follows two lines above.
  if (sources.itemIndex !== undefined) out.itemSources = itemsForSpell(sources.itemIndex, e.name)
  return out
}
