// spellLines.ts — the PURE spell-LINE model behind alert levelling intelligence.
//
// WHAT A "LINE" IS. EQ Legends re-tiers the classic spells as ROMAN-NUMERAL RANKS of one
// base name: the log casts `Mesmerization III`, `Allure VI`, `Lay on Hands X`, `Clarity III`.
// A LINE is therefore exactly the repo's existing rank-fold — `spellCanonKey` (shared/spellKey.ts)
// — and a RANK is the suffix that fold strips. This module is the one place that keeps the
// suffix instead of discarding it.
//
// TWO SOURCES, AND THEY DISAGREE — say so rather than average them:
//   * the LOG is authoritative for WHICH RANKS EXIST and which you have cast. It prints
//     `You begin casting Mesmerization III.` / `<mob> resisted your Mesmerization III!`.
//   * the committed spell DB (spells.json, scraped from the classic-EQ wiki) is authoritative
//     for the CLASS + LEVEL of a line, and for nothing else here: it holds `Mesmerization`
//     (Enchanter 16) with NO per-rank rows at all. Only 42 of its 1,926 spells form a
//     multi-entry rank line (Rune I–V, Yaulp I–IV, Clarity I–II, the poisons, the AA
//     passives), so the DB CANNOT say what level `Mesmerization III` is.
//   ⇒ a level shown next to a rank is the LINE's level ("Enchanter learns this line at 16"),
//     never the rank's. Callers must label it that way; this module never invents a per-rank
//     level, and `spellLineLevel` returns null rather than guess.
//
// RANK RECENCY. "Which rank am I actually using" is answered by observation, not by the DB:
// the alerts module records the newest ts per rank-preserving DISPLAY name (AlertsSnap
// `spellLastCast`), and `preferredRank` / `rankRecencyOrder` rank a line by it — most recently
// cast first. A rank never cast is never preferred and never offered as an upgrade.
//
// Lives in shared/ so the renderer (suggestions surface, upgrade strip) and any future
// main-side caller compile against ONE implementation; it imports nothing but types.

import type { AlertDef, AlertTrigger, AlertTriggerPrimitive, PoisonSlowRecency } from './alertTypes'
import { POISON_SLOW_ALERT_ID } from './alertGroups'
import { isClassAbbr, type ClassAbbr } from './classCombo'
// The wiki class-name table (both spellings of Shadow Knight) lives once, in spellLevels.ts.
import { classAbbrForDisplayName } from './spellLevels'
import { RANK_NUMERALS, RANK_TAIL_RE, rankOfNumeral, spellCanonKey, spellUpgrade } from './spellKey'

/**
 * The INVERSE of the numeral table — ordinal → the numeral EQ prints (`4` → `IV`).
 *
 * The ladder has ONE definition, `RANK_NUMERALS` in spellKey.ts (2026-11-30: this file kept its own
 * second table until then). It reaches XI since Rulers of Kunark's rank 11 (2026-12-08). Out of range
 * answers the ordinal in digits: no source states a rank above XI, so the honest output for a twelfth
 * is the number itself rather than an invented `XII`.
 */
export function romanRank(rank: number): string {
  return Number.isInteger(rank) && rank >= 1 && rank <= RANK_NUMERALS.length ? RANK_NUMERALS[rank - 1] : String(rank)
}

/** One RANK within a line: its display name (suffix intact) and its ordinal. */
export interface SpellRank {
  /** display name exactly as the log/DB spells it ("Mesmerization III", "Clarity"). */
  name: string
  /** 1..11 (XI from Rulers of Kunark). A name with NO suffix is rank 1 — "Clarity" precedes "Clarity II". */
  rank: number
  /** false when the name carries no roman-numeral suffix (an implicit rank 1). */
  suffixed: boolean
  /** newest ts (ms) this exact rank was observed cast/resisted, or null if never. */
  lastCastMs: number | null
}

/** A spell LINE: the rank-folded key, a display base name, and its ranks (ascending). */
export interface SpellLine {
  /** `spellCanonKey` of every member — lowercased, rank-stripped. */
  key: string
  /** display base name, suffix stripped ("Mesmerization"). */
  base: string
  /** ascending by rank, then by name; deduped by display name. */
  ranks: SpellRank[]
}

/**
 * The line key for a spell display name: `spellCanonKey` itself (2026-11-30). It was a copy that
 * differed by a case-insensitive rank tail; the one key now has that tail, so the alias stays only
 * so the many callers that name a LINE keep reading as such.
 */
export const spellLineKey: (name: string) => string = spellCanonKey

/** Split a display name into its base + rank ordinal. Unsuffixed names are rank 1. */
export function parseSpellRank(name: string): { base: string; rank: number; suffixed: boolean } {
  const trimmed = name.trim()
  const m = RANK_TAIL_RE.exec(trimmed)
  if (!m) return { base: trimmed, rank: 1, suffixed: false }
  return {
    base: trimmed.slice(0, m.index).trim(),
    rank: rankOfNumeral(m[1]) || 1,
    suffixed: true
  }
}

/**
 * Build one line from a set of display names (DB rows ∪ names observed in the log), joined
 * with the rank-preserving recency map. Names are deduped case-insensitively, keeping the
 * FIRST spelling seen — the DB casing wins when the caller passes DB names first (the log
 * and the wiki disagree on case: "Invisibility versus Undead" vs "Invisibility Versus Undead").
 *
 * A member's rank is the UPGRADE its name states (`spellUpgrade`, 2026-12-11), not the numeral the
 * family fold cuts: `Clarity II` and `Burnout III` are spells of their own (rank 1, unsuffixed) and
 * `Burnout III X` is Burnout III at X (BRANCH_NOTES "Spell names that end in a numeral").
 */
export function buildSpellLine(
  key: string,
  names: readonly string[],
  lastCastMs: Readonly<Record<string, number>> = {}
): SpellLine {
  const seen = new Map<string, SpellRank>()
  let base = key
  for (const raw of names) {
    const up = spellUpgrade(raw)
    const dedupe = raw.trim().toLowerCase()
    if (seen.has(dedupe)) continue
    // The family's display base: the line is the family (one numeral cut), whatever its members are.
    base = parseSpellRank(raw).base
    seen.set(dedupe, {
      name: raw.trim(),
      rank: up.rank > 0 ? up.rank : 1,
      suffixed: up.rank > 0,
      lastCastMs: lookupLastCast(lastCastMs, raw)
    })
  }
  const ranks = [...seen.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
  return { key, base, ranks }
}

/** Case-insensitive read of the recency map (log casing ≠ DB casing). */
function lookupLastCast(lastCastMs: Readonly<Record<string, number>>, name: string): number | null {
  const direct = lastCastMs[name.trim()]
  if (direct != null) return direct
  const wanted = name.trim().toLowerCase()
  for (const [k, v] of Object.entries(lastCastMs)) {
    if (k.toLowerCase() === wanted) return v
  }
  return null
}

/**
 * A line's ranks ordered the way the suggestions surface lists them: MOST RECENTLY CAST
 * first (the owner's rule — the rank you are actually using is the one you want an alert
 * for), then never-cast ranks by DESCENDING rank. Pure; never mutates the input.
 */
export function rankRecencyOrder(ranks: readonly SpellRank[]): SpellRank[] {
  return [...ranks].sort((a, b) => {
    const at = a.lastCastMs
    const bt = b.lastCastMs
    if (at != null && bt != null && at !== bt) return bt - at
    if (at != null && bt == null) return -1
    if (at == null && bt != null) return 1
    return b.rank - a.rank || a.name.localeCompare(b.name)
  })
}

/**
 * The rank a one-click suggestion should target: the most recently CAST rank, else — when
 * the line has never been observed — the highest rank known. Null for an empty line.
 */
export function preferredRank(ranks: readonly SpellRank[]): SpellRank | null {
  return rankRecencyOrder(ranks)[0] ?? null
}

// ---- class levels ------------------------------------------------------------------
//
// The spell DB's `classes` field is the wiki's bullet list collapsed to one line:
//   "* Cleric - Level 1 (Autogranted) * Paladin - Level 9"
// src/main/data/spellClasses.ts parses the same string for the CLASS SET (class-combo
// inference) and discards the level. This is its level-keeping twin: same grammar, same
// closed class vocabulary, and the same honest empty result for the 27 "NPCs only" /
// "No eligible class" rows.

/** One class's entry level for a spell line. */
export interface ClassLevel {
  cls: ClassAbbr
  level: number
}

/**
 * A user-typed class token → the /who code, or null when it names no class we know.
 *
 * Accepts either spelling the user is likely to reach for: the three-letter code (`shm`) or
 * the wiki's full class name (`shaman`, and both spellings of Shadow Knight). ONE
 * implementation, exported here over spellLevels' class table, so the search box and the level
 * chips can never disagree about what "SHD" means.
 */
export function classAbbrFor(text: string): ClassAbbr | null {
  const t = text.trim().toLowerCase()
  if (!t) return null
  const upper = t.toUpperCase()
  if (isClassAbbr(upper)) return upper
  return classAbbrForDisplayName(t) ?? null
}

/**
 * Parse a `classes` string into per-class entry levels, sorted by level then class. A class
 * named twice (rank variants folded into one line) keeps its LOWEST level — the earliest
 * level at which the line becomes available, which is what a level chip means.
 */
export function parseSpellClassLevels(classes: string | undefined): ClassLevel[] {
  if (classes === undefined) return []
  const best = new Map<ClassAbbr, number>()
  for (const m of classes.matchAll(/\*\s*([A-Za-z][A-Za-z ]*?)\s*-\s*Level\s*(\d+)/g)) {
    const cls = classAbbrForDisplayName(m[1])
    if (cls === undefined) continue
    const level = Number(m[2])
    const prev = best.get(cls)
    if (prev === undefined || level < prev) best.set(cls, level)
  }
  return [...best.entries()]
    .map(([cls, level]) => ({ cls, level }))
    .sort((a, b) => a.level - b.level || a.cls.localeCompare(b.cls))
}

/** What a level chip should say — or null when the DB places the line in no class at all. */
export interface LineLevel {
  /** the level to show. */
  level: number
  /** the class it belongs to, when ONE candidate class survives; omitted otherwise. */
  cls?: ClassAbbr
  /**
   * true when the shown level is the MINIMUM across several candidate classes because the
   * loadout is ambiguous/unknown — the UI must say "min", never present it as yours.
   */
  ambiguous: boolean
}

/**
 * The level to display for a line, given the classes the combo module has RESOLVED.
 *
 * Rules (world-model law 1 — never guess):
 *   * resolved ∩ the line's classes has exactly one class ⇒ that class's level, unambiguous.
 *   * it has several ⇒ the MINIMUM of those levels, flagged ambiguous.
 *   * the intersection is EMPTY (loadout unknown, or none of your classes cast it) ⇒ the
 *     minimum across ALL classes that can cast it, flagged ambiguous.
 *   * the DB places the line in no class ⇒ null, and the caller omits the chip.
 */
export function spellLineLevel(
  levels: readonly ClassLevel[],
  resolved: readonly ClassAbbr[]
): LineLevel | null {
  if (levels.length === 0) return null
  const mine = levels.filter((l) => resolved.includes(l.cls))
  const pool = mine.length > 0 ? mine : levels
  const best = pool.reduce((a, b) => (b.level < a.level ? b : a))
  if (mine.length === 1) return { level: best.level, cls: best.cls, ambiguous: false }
  return { level: best.level, ambiguous: true }
}

// ---- upgrade offers ----------------------------------------------------------------
//
// An alert whose trigger names a rank ("Mesmerization III") goes STALE the moment you level
// into the next rank — it simply stops firing, silently. The offer strip is the fix, and it
// is an OFFER: nothing is ever rewritten without a click (AGENTS.md "state, never process";
// world-model law 1).
//
// RANK-SENSITIVE ON PURPOSE, AND IT IS THE LAST PLACE THAT IS (JOS-276 sweep). The owner's law —
// "we should not use spell ranks for anything in the alert system - it should be compatible with
// any rank" — is about whether an alert FIRES, and nothing below decides that: since JOS-259 a
// literal spell matcher already covers every rank of its line, so a def here never goes stale and
// an offer never has to rescue one. What survives is the convenience it always also was: a chip
// that names the rank you just started casting, for a user who wants an alert whose NAME says
// "Mesmerization IV". `rankedDefs` therefore still reads the suffix, and reading it is the feature.
// The offer's own dedupe folds, though — see `suggestionCoverageId` in the wizard.
//
// TWO ACTIONS, and ADD-ALONGSIDE IS THE DEFAULT (owner decision). EQ Legends' loadout system
// means you can be a level-50 Paladin in one trio and a low-level Paladin in another; a swap
// puts you back on the old rank, so REPLACING the alert would silently mute it in the other
// loadout. Keeping both defs is the honest default; Replace is the deliberate "I've abandoned
// that rank" action. Both preserve the user's sound, volume and cooldown choices — the same
// respect-the-user semantics as `migrateAlertSounds` in main/data/defaultPacks.ts.

/** A single pending offer: this line has a rank you now cast that no alert covers yet. */
export interface RankUpgradeOffer {
  /** stable, content-derived id — the per-offer dismissal key. */
  id: string
  /** the alert that would be rewritten by Replace (the highest-ranked def in the line). */
  alertId: string
  alertName: string
  /** the spell these defs pin, `spellUpgrade(..).key` (`burnout iii`; the line key for `Allure III`). */
  lineKey: string
  /** the rank display name that alert references today ("Mesmerization III"). */
  from: string
  /** the rank display name you have since cast ("Mesmerization IV"). */
  to: string
  /** every rank display name already covered by an existing alert, ascending. */
  covered: string[]
}

/**
 * The literal (non-regex) spell name a PRIMITIVE trigger pins, or null. A `/…/` matcher value
 * is a user-authored regex — deliberately left alone, because rewriting a pattern is not a
 * mechanical substitution and we would be guessing at intent.
 */
function primitiveSpell(t: AlertTriggerPrimitive): string | null {
  if (t.type !== 'event') return null
  const spec = t.where?.spell
  if (spec === undefined) return null
  if (spec.length >= 2 && spec.startsWith('/') && spec.endsWith('/')) return null
  return spec.trim() || null
}

/** Every literal spell name a trigger (primitive or composite) pins. */
export function triggerSpells(trigger: AlertTrigger): string[] {
  const conditions: AlertTriggerPrimitive[] =
    'conditions' in trigger ? trigger.conditions : [trigger]
  const out: string[] = []
  for (const c of conditions) {
    const spell = primitiveSpell(c)
    if (spell !== null) out.push(spell)
  }
  return out
}

/** An alert + the ONE upgraded spell it pins. Defs pinning none are not upgradable. */
interface RankedDef {
  def: AlertDef
  spell: string
  /** the pinned spell's own key (`spellUpgrade(spell).key`): an upgrade is offered within it only. */
  key: string
  rank: number
}

/**
 * Defs that pin an UPGRADED spell — the only ones a rank upgrade can be about. The upgrade is
 * `spellUpgrade`'s: `Cannibalize III` is a spell of its own at upgrade 0, never Cannibalize at III,
 * so it is not offered `Cannibalize V` (Cannibalize at V).
 */
function rankedDefs(defs: readonly AlertDef[]): RankedDef[] {
  const out: RankedDef[] = []
  for (const def of defs) {
    for (const spell of triggerSpells(def.trigger)) {
      const up = spellUpgrade(spell)
      if (up.rank > 0) out.push({ def, spell, key: up.key, rank: up.rank })
    }
  }
  return out
}

/**
 * The best not-yet-covered rank of ONE spell (`key`) in a line: most recently cast, tie-broken by
 * highest rank. The line is the family (`Burnout`, `Burnout III`, `Burnout III X`), so its members
 * are narrowed to the pinned spell's own upgrades first.
 */
function upgradeTarget(
  line: SpellLine,
  key: string,
  coveredKeys: ReadonlySet<string>,
  minRank: number
): SpellRank | null {
  const candidates = line.ranks.filter(
    (r) =>
      r.lastCastMs != null &&
      r.rank > minRank &&
      !coveredKeys.has(r.name.toLowerCase()) &&
      spellUpgrade(r.name).key === key
  )
  return rankRecencyOrder(candidates)[0] ?? null
}

/**
 * Detect upgrade offers across the whole alert list.
 *
 * ALL existing defs in a line are considered together (owner amendment): with ranks III and V
 * already covered, only a rank you have cast ABOVE V and do not already have an alert for is
 * offered — a rank already covered is never re-offered, and adding alongside therefore
 * converges instead of nagging. At most ONE offer per spell, so the strip never stacks two
 * rows for the same spell (a spell is `spellUpgrade`'s: Burnout and Burnout III are two spells of
 * one family line, and each may have its own offer).
 */
export function detectRankUpgrades(
  defs: readonly AlertDef[],
  lines: readonly SpellLine[]
): RankUpgradeOffer[] {
  const byKey = new Map(lines.map((l) => [l.key, l]))
  const grouped = new Map<string, RankedDef[]>()
  for (const rd of rankedDefs(defs)) {
    const list = grouped.get(rd.key)
    if (list) list.push(rd)
    else grouped.set(rd.key, [rd])
  }
  const offers: RankUpgradeOffer[] = []
  for (const [key, members] of grouped) {
    const line = byKey.get(spellLineKey(members[0].spell))
    if (!line) continue
    const covered = [...members].sort((a, b) => a.rank - b.rank)
    const coveredKeys = new Set(covered.map((m) => m.spell.toLowerCase()))
    const top = covered[covered.length - 1]
    const to = upgradeTarget(line, key, coveredKeys, top.rank)
    if (!to) continue
    offers.push({
      id: `upgrade:${key}:${top.spell.toLowerCase()}>${to.name.toLowerCase()}`,
      alertId: top.def.id,
      alertName: top.def.name,
      lineKey: key,
      from: top.spell,
      to: to.name,
      covered: covered.map((m) => m.spell)
    })
  }
  return offers.sort((a, b) => a.lineKey.localeCompare(b.lineKey))
}

// ---- the observed-driven poison-slow offer -------------------------------------------
//
// The other half of "suggested alerts auto-detected from rogue slows landing"
// (docs/plans/poison-slow-alerts.md §1.3). The rank-upgrade offers above watch the alerts
// you HAVE; this one watches the FIGHTS you have had: if a rogue slow has actually landed in
// front of you and nothing you own would fire on it, say so once and offer the alert.
//
// It is an OFFER, on the same terms as the upgrades: nothing is created without a click, the
// dismissal is per-offer, and the id is stable so a dismissal sticks.

/** The one pending offer: slows are landing and no alert covers them. */
export interface PoisonSlowOffer {
  /** stable dismissal key — one offer, so one id. */
  id: string
  /** how many slow landings have been observed for this character (replay + live). */
  count: number
  /** newest sighting (ms). */
  lastAt: number
  /** RAW display name of the mob the newest one landed on. */
  lastTarget: string
}

/** The stable id of the poison-slow offer (namespaced, shares the upgrade dismissal set). */
export const POISON_SLOW_OFFER_ID = 'offer:poison-slow'

/** Whether ONE primitive condition would fire on a rogue slow landing. */
function coversPoisonSlow(t: AlertTriggerPrimitive): boolean {
  if (t.type !== 'event' || t.kind !== 'poisonProc') return false
  const effect = t.where?.effect
  // No `effect` matcher ⇒ the alert fires on EVERY poison proc, slows included.
  if (effect === undefined) return true
  const spec = effect.trim()
  if (spec.length >= 2 && spec.startsWith('/') && spec.endsWith('/')) {
    try {
      return new RegExp(spec.slice(1, -1), 'i').test('slow')
    } catch {
      // A bad regex never matches at runtime either (alerts.ts compileCondition), so it
      // covers nothing — offer the alert rather than assume a broken def has it handled.
      return false
    }
  }
  return spec.toLowerCase() === 'slow'
}

/**
 * Is the user already covered? TWO ways, and both are deliberate:
 *   * any ENABLED alert whose trigger would fire on a slow landing — however they authored
 *     it (hand-written, shared string, the group card), the ask is already answered;
 *   * the group def's own id, PRESENT AT ALL — a user who created this alert and then turned
 *     it off has answered the question; re-offering it would be nagging, which is exactly
 *     what `detectRankUpgrades` is careful not to do.
 */
function poisonSlowCovered(defs: readonly AlertDef[]): boolean {
  return defs.some((d) => {
    if (d.id === POISON_SLOW_ALERT_ID) return true
    if (!d.enabled) return false
    const conditions: AlertTriggerPrimitive[] =
      'conditions' in d.trigger ? d.trigger.conditions : [d.trigger]
    return conditions.some(coversPoisonSlow)
  })
}

/**
 * The pending poison-slow offer, or an empty list. Pure — the caller filters dismissals.
 *
 * ONE observation is enough (`count >= 1`): a slow landing is not a statistical signal that
 * needs a threshold, it is proof that a rogue is in your group and that this alert would have
 * had something to say. `seen` absent/zero ⇒ nothing is offered, because nothing was seen.
 */
export function detectPoisonSlowOffers(
  defs: readonly AlertDef[],
  seen: PoisonSlowRecency | null | undefined
): PoisonSlowOffer[] {
  if (!seen || seen.count < 1) return []
  if (poisonSlowCovered(defs)) return []
  return [
    {
      id: POISON_SLOW_OFFER_ID,
      count: seen.count,
      lastAt: seen.lastAt,
      lastTarget: seen.lastTarget
    }
  ]
}

/** Rewrite one primitive's `where.spell` from `from` to `to` (case-insensitive compare). */
function repointPrimitive(
  t: AlertTriggerPrimitive,
  from: string,
  to: string
): AlertTriggerPrimitive {
  if (t.type !== 'event') return t
  if (t.where?.spell?.trim().toLowerCase() !== from.trim().toLowerCase()) return t
  return { ...t, where: { ...t.where, spell: to } }
}

/** Repoint a whole trigger (primitive or composite) at the new rank. */
function repointTrigger(trigger: AlertTrigger, from: string, to: string): AlertTrigger {
  if ('conditions' in trigger) {
    return { ...trigger, conditions: trigger.conditions.map((c) => repointPrimitive(c, from, to)) }
  }
  return repointPrimitive(trigger, from, to)
}

/**
 * REPLACE: the same alert, now pinned to `to`. Id, sound, volume, cooldown and enabled flag
 * are preserved verbatim; only the trigger and the rank inside the display name move.
 */
export function replaceRankInDef(def: AlertDef, from: string, to: string): AlertDef {
  return {
    ...def,
    name: renameForRank(def.name, from, to),
    trigger: repointTrigger(def.trigger, from, to),
    note: `${def.note ? `${def.note} ` : ''}Upgraded from ${from} to ${to}.`
  }
}

/**
 * ADD ALONGSIDE (the default): a NEW alert for `to`, leaving the `from` alert untouched so a
 * loadout swap back to the old rank still fires. Same sound/volume/cooldown — the user's
 * choices are the point of cloning rather than re-seeding.
 */
export function addRankAlongsideDef(def: AlertDef, from: string, to: string): AlertDef {
  return {
    ...replaceRankInDef(def, from, to),
    id: `${def.id}::rank:${spellIdFragment(to)}`,
    note: `Added alongside ${def.name} - same alert for ${to}.`
  }
}

/** Swap the old rank's display name inside an alert name, appending it when absent. */
function renameForRank(name: string, from: string, to: string): string {
  const idx = name.toLowerCase().indexOf(from.trim().toLowerCase())
  if (idx < 0) return `${name} (${to})`
  return name.slice(0, idx) + to + name.slice(idx + from.trim().length)
}

/** A display name reduced to a stable, id-safe fragment ("Mesmerization IV" → `mesmerization-iv`). */
export function spellIdFragment(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
