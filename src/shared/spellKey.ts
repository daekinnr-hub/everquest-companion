// ============================================================================
// spellKey.ts — THE FOUR PURE FUNCTIONS THAT OUTLIVE THE PARSER (JOS-499 item 2).
// ============================================================================
//
// Every one of these was written inside the TypeScript parse cascade and lived there because that
// is where it was first needed. None of them is ABOUT parsing. They are vocabulary — how a name
// folds into a join key, what rank a display name carries, how EQ spells an instant — and the
// deletion release is what makes the distinction load-bearing: `log/parseCommon.ts` and
// `log/parser.ts` are deleted with the fold, and thirteen surviving consumers still need this
// vocabulary. A key is a JOIN KEY, and both sides of every join here survive.
//
// WHO SURVIVES AND STILL NEEDS THEM (measured, not assumed — this is why the file exists):
//
//   spellCanonKey — data/clientSpellHp.ts, data/rainSpells.ts, data/spellClasses.ts,
//                   data/spellEffectClass.ts, itemClickies.ts, resist/spellsUsParse.ts
//   idKey         — ipc/roster.ts
//   spellRank     — shared/pets/petFacts.ts
//   parseEqTimestamp — shared/factionLedger.ts
//
// The resist tree is the reason this is not a one-line move: `src/main/resist/` is NOT doomed (only
// `resist/module.ts`, the fold plug, is), and six of its files key by canonical spell name. Deleting
// `parseCommon.ts` without this extraction would take the resist model down with the fold, which is
// the failure the read-only inventory found and the reason this lands as a PREP commit ahead of any
// deletion.
//
// NOTHING IS REWRITTEN HERE. Every body below is the original verbatim, comments included, moved
// rather than reimplemented — a "tidy" on the way past would be a silent semantic change to a join
// key, which is the one class of edit this file must never carry. The originals re-export from here
// until they are deleted, so the doomed files need no edit and the tree stays buildable throughout.
//
// ONE DELIBERATE REWRITE SINCE (2026-11-30, fork #13 duplicates cleanup): the spell key became the
// ONE key, replacing five TypeScript copies and the engine's two. See `spellCanonKey`.
//
// AND ONE ADDITION (2026-12-06): `spellUpgrade`, which spell and which upgrade a cast names, for a
// spell whose own name ends in a numeral (`Burnout III X`). It reads `spellNumeralNames.json`, the
// one data file this module imports; the engine's `eqlog::names::spell_upgrade` reads it too.

import NUMERAL_NAMES_JSON from './spellNumeralNames.json'

/**
 * Canonical identity key for an entity name. EQ writes the same mob with
 * different casing (charm lines lowercase the article, damage lines capitalize
 * it); keying state by this lowercased form makes lookups case-stable. 'You'
 * stays special.
 */
export function idKey(name: string): string {
  const n = name.trim().toLowerCase()
  if (n === 'you' || n === 'yourself' || n === 'your') return 'you'
  return n
}

/**
 * THE RANK NUMERALS, the one table (2026-11-30, fork #13 duplicates cleanup). EQ Legends prints a
 * spell's rank as a trailing Roman numeral I-X; index + 1 is the rank. XI since 2026-12-07: Rulers of
 * Kunark adds rank 11 ("+11 Spells, Disciplines and Gear are now available", the 2026-12-08 notes), and
 * XI is the plain Roman numeral after X; no other spelling is assumed. `spellLines.ts romanRank`,
 * `alertGroups.ts` and the rank-tail regex below are built from this list. The engine's copy is
 * `eqlog::names::RANK_NUMERALS`; `tests/spellKeyParity.test.mts` and `names.rs`'s parity test read
 * one fixture so the two languages give the same key.
 */
export const RANK_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'] as const

/** The numerals as one regex alternation, for a pattern that spells the tail inline. */
export const RANK_NUMERAL_ALTERNATION = RANK_NUMERALS.join('|')

/**
 * Canonical SPELL key (Task #33): lowercase, trimmed, with a trailing rank token
 * stripped. EQ Legends suffixes current-session casts with a Roman-numeral RANK —
 * "You begin casting Swift Like the Wind I." / "Shiftless Deeds IV" / "Allure VI" —
 * but EVERY fade/fizzle/interrupt line DROPS the rank ("Your Swift Like the Wind spell
 * has worn off …", "Your Shiftless Deeds spell fizzles!"). Keying the buffs model by
 * the raw name breaks cast↔fade pairing (2,507/12,442 casts carry a rank tail).
 *
 * The stripped token is a trailing I–XI Roman numeral at the END of the name only,
 * word-bounded. VERIFIED SAFE against the real log (2026-08-01): NO fade/fizzle/
 * interrupt line ever ends in a Roman numeral, and every one of the 16 distinct
 * rank-tailed base spells (Swift Like the Wind, Shiftless Deeds, Allure, Clarity,
 * Superior Healing, Lay on Hands, …) is a real spell whose identity does not include a
 * Roman-numeral word — so stripping the tail can never merge two genuinely-different
 * spells. The DISPLAY name keeps its suffix (callers pass the raw spell for display);
 * only the KEY is canonicalized.
 *
 * CASE-INSENSITIVE since 2026-11-30, as the one key for the tree and the engine: four of the six
 * copies it replaced already read `mesmerization iii` as `Mesmerization III`, and the key must give
 * `key(lowercase(x)) === key(x)`, so a key computed from an already lowercased name (a stored key, a
 * typed alert spell) lands where the display name does. Measured the same day: no name in
 * spells.json, spellLines.json or the owner's spells_us.txt (74,024 rows) ends in a lowercase
 * numeral word, so no real spell's key moved. Group 1 is the numeral.
 */
export const RANK_TAIL_RE = new RegExp(` (${RANK_NUMERAL_ALTERNATION})$`, 'i')

/**
 * EVERY trailing rank word, for the key (2026-12-06). A spell whose own name ends in a numeral
 * prints a second one when upgraded: `Burnout III X` is Burnout III at upgrade X, `Yaulp II I` is
 * Yaulp II at upgrade I (the owner's log, 2026-12-05), while its fade, block and memorize lines
 * print the name alone (`Your Burnout III spell has worn off.`, `(Blocked by Yaulp II.)`). Cutting
 * one word left `burnout iii` on the cast and `burnout` on the fade, so the pair never met and the
 * cast reached no catalog row. Cutting them all changes the key of no name with fewer than two.
 */
const RANK_TAILS_RE = new RegExp(`(?: (?:${RANK_NUMERAL_ALTERNATION}))+$`, 'i')

/**
 * AND THE APOSTROPHE IS NOT PART OF THE NAME (owner report 2026-09-12: spells with no icon). The
 * client writes `O`Keil's Radiation` with a backtick and a possessive, the wiki page is titled
 * `O'Keils Radiation`, and the log prints whichever the client has. Three spellings of one spell
 * met at three different keys, and the icon, the client's HP figures and the cast-to-page pairing
 * all missed. Measured over the committed corpus against the owner's spells_us.txt: 26 spells the
 * client has were unreachable by punctuation alone (Al'Kabor's spirals, Jyll's, Markar's, Tigir's,
 * Zumaik's, ...), and dropping the three marks joins no two spells a player can cast - the one
 * client pair it folds (`Frozen Limbs` / `Frozen Limb's`, ids 33690 and 33677) is two NPC copies
 * no class learns, and the file-order rule in spellsUsParse.ts already picks one.
 */
const APOSTROPHE_RE = /[`'\u2019]/g

/**
 * The display name with its rank tail cut off, case and punctuation kept: `Mesmerization VII` ->
 * `Mesmerization`. What a wear-off line prints (they are rank-less) and what a row shows.
 */
export function stripRankTail(name: string): string {
  return name.trim().replace(RANK_TAIL_RE, '').trim()
}

/** The ordinal of one numeral (`iv` or `IV` -> 4), or 0 for anything not on the I-XI ladder. */
export function rankOfNumeral(numeral: string): number {
  return (RANK_NUMERALS as readonly string[]).indexOf(numeral.trim().toUpperCase()) + 1
}

/**
 * MEMOIZED, and the measurement is why (JOS-59). This is a PURE function of its argument — a
 * trim, a regex, a trim and a lowercase — and it was called from the parser on every cast-shaped
 * line AND from the buffs module's per-event hygiene sweep, once per live buff instance. On the
 * owner's log the sweep alone asked it tens of millions of times, and it was 1.8% of the whole
 * fold's self time.
 *
 * THE MEMO SURVIVES THE FOLD THAT JUSTIFIED IT, deliberately. Both of those callers are deleted in
 * this release and the surviving callers ask far less often — but the cache is a pure win with a
 * bounded footprint, and removing it would be an unmeasured performance change smuggled into a
 * deletion. `resist/spellsUsParse.ts` still keys the whole client spell table through here on
 * load, which is the largest single burst left and exactly the shape a memo is for.
 *
 * The domain is the set of SPELL AND SKILL NAMES a log prints, which is closed and small (the
 * shipped DB carries ~1.9k). The cap is a guard against a pathological input stream rather than
 * an expectation: past it the cache stops GROWING and every further call simply computes the
 * answer, so behaviour is identical either way and memory cannot run away.
 *
 * THE ONE SPELL KEY (2026-11-30): trim, cut a trailing I-XI rank word (any case), trim, drop the
 * three apostrophe marks (` ' and U+2019), lowercase. Whitespace inside the name is NOT collapsed.
 * Since 2026-12-06 it cuts every trailing rank word (`RANK_TAILS_RE`), so it is idempotent on every
 * name. It is the FAMILY key: `Burnout`, `Burnout III` and `Burnout III X` share it, which is what
 * a cast-to-fade pairing and a class lookup want. Which spell and which upgrade a cast is is
 * `spellUpgrade`'s answer, below.
 * `spellLines.spellLineKey`, `buffTimers.timerNameKey`, `data/spellDb.ts`'s catalog key and the
 * engine's `spell_canon_key` are all this function. Keys stored by older builds (the engine's and
 * the DB's kept apostrophes) are re-folded on read, which works because this is idempotent over
 * them: `spellCanonKey(oldKey(x)) === spellCanonKey(x)`.
 */
const CANON_CACHE = new Map<string, string>()
const CANON_CACHE_MAX = 20_000
export function spellCanonKey(spell: string): string {
  const hit = CANON_CACHE.get(spell)
  if (hit !== undefined) return hit
  const key = spell.trim().replace(RANK_TAILS_RE, '').trim().replace(APOSTROPHE_RE, '').toLowerCase()
  if (CANON_CACHE.size < CANON_CACHE_MAX) CANON_CACHE.set(spell, key)
  return key
}

/** A name folded the way the key folds it, nothing cut: trimmed, apostrophe marks dropped, lowercase. */
export function foldName(name: string): string {
  return name.trim().replace(APOSTROPHE_RE, '').toLowerCase()
}

/** `spellNumeralNames.json`: the spells whose own name ends in a numeral, folded. */
const NUMERAL_NAMES: ReadonlySet<string> = new Set((NUMERAL_NAMES_JSON as { names: string[] }).names)

/** Whether a spell's own name ends in a numeral (`Burnout III`, `Cannibalization I`), any spelling. */
export function nameOwnsNumeral(name: string): boolean {
  return NUMERAL_NAMES.has(foldName(name))
}

/** One spell as a cast or merge line names it: which spell, and at which upgrade. */
export interface SpellUpgrade {
  /** the spell's own name as the line spelled it, its own numeral kept (`Burnout III`, `Yaulp`). */
  spell: string
  /** `spell` folded, nothing cut (`burnout iii`): the observed-ranks row key. */
  key: string
  /** the upgrade numeral, 1-11 (XI from Rulers of Kunark); 0 for a spell never upgraded or a name that cannot say. */
  rank: number
}

function upgradeOf(spell: string, rank: number): SpellUpgrade {
  return { spell, key: foldName(spell), rank }
}

/**
 * WHICH SPELL A CAST NAMES, AND AT WHICH UPGRADE (2026-12-06, the owner's log of 2026-12-05). The
 * game prints a spell as its name, plus the upgrade numeral once upgraded with motes:
 *
 *   `You begin casting Cannibalize.` then, after `create a new item: Cannibalize I`,
 *   `You begin casting Cannibalize I.` ... `Cannibalize V.`      the spell Cannibalize, upgrades I-V
 *   `You begin casting Yaulp II.` then `Yaulp II I.`              the spell Yaulp II, upgrade 0 then I
 *   `Malkil begins casting Burnout III X.`                        the spell Burnout III, upgrade X
 *   `You begin casting Cannibalization I.`                        the AA Cannibalization's own spell
 *
 * So a name ending in two numerals is the spell before the last at the last one's upgrade, and a
 * name with one numeral is the spell named whole when that name owns its numeral
 * (`spellNumeralNames.json`: the catalog's `Burnout III`, `Rune I`, `Clarity II`, and the spells
 * activated AAs cast), else the name before it at that upgrade (`Mesmerization III`).
 *
 * THE ONE-NUMERAL CASE IS AMBIGUOUS where both readings name a spell, and the owner showed it on
 * purpose: at 23:39:38 `You begin casting Yaulp II.` is the spell Yaulp II (memorized at 22:54); at
 * 23:40:43 the same line is Yaulp at upgrade II (`create a new item: Yaulp II` at 23:40:36). The
 * catalog's own spell wins here, and the upgrade it might also be is not claimed: a rank is never
 * guessed. A merge line has no such doubt (`spellUpgradeMerged`).
 */
export function spellUpgrade(name: string): SpellUpgrade {
  const trimmed = name.trim()
  const m = RANK_TAIL_RE.exec(trimmed)
  if (!m) return upgradeOf(trimmed, 0)
  const base = trimmed.slice(0, m.index).trim()
  const rank = rankOfNumeral(m[1])
  if (nameOwnsNumeral(base)) return upgradeOf(base, rank)
  if (nameOwnsNumeral(trimmed)) return upgradeOf(trimmed, 0)
  return upgradeOf(base, rank)
}

/**
 * The same for a MERGE line (`You have successfully merged two items together to create a new item:
 * Yaulp II`): a merge always upgrades, so its last numeral is always the upgrade, whatever the name
 * before it owns. `Yaulp II` here is Yaulp at upgrade II and `Yaulp II I` Yaulp II at upgrade I.
 */
export function spellUpgradeMerged(name: string): SpellUpgrade {
  const trimmed = name.trim()
  const m = RANK_TAIL_RE.exec(trimmed)
  if (!m) return upgradeOf(trimmed, 0)
  return upgradeOf(trimmed.slice(0, m.index).trim(), rankOfNumeral(m[1]))
}

/**
 * THE RANK THE KEY THROWS AWAY (JOS-387): `Scorching Arrow IV` -> 4, `Frost Shard VI` -> 6, a name
 * with no numeral -> 0.
 *
 * It reads the SAME trailing token `spellCanonKey` strips, off the same raw display name, and it is
 * deliberately a second function rather than a change to that one: every consumer of the canonical
 * key — the buffs model's cast/fade pairing, the ledger's pooling, the proc analytics — depends on
 * a rank-IV and a rank-0 cast of a spell being ONE spell, and only the resist model needs to know
 * that they carry different resist adjusts (-15 a rank). So the rank is parsed BEFORE canonising,
 * beside the strip, and the key is untouched.
 *
 * The numerals are the same closed I-XI ladder `RANK_TAIL_RE` accepts, which is what EQ Legends
 * prints; anything else answers 0 rather than guessing.
 */
export function spellRank(spell: string): number {
  const m = RANK_TAIL_RE.exec(spell.trim())
  if (!m) return 0
  return rankOfNumeral(m[1])
}

/**
 * EQ'S OWN TIMESTAMP, TO A LOCAL EPOCH. `"Sat Aug 01 13:00:28 2026"` — the bracketed prefix every
 * log line carries — parsed by rearranging into a form `Date.parse` accepts unambiguously.
 *
 * LOCAL TIME IS THE POINT AND IS NOT A BUG. The game writes the player's wall clock with no zone,
 * so the only reading that puts an event where the player experienced it is the host's own zone.
 * `renderer/src/lib/formatDate.ts` documents the same seam from the display end. Do not "fix" this
 * to UTC (memory: analytics days stay UTC is about DAY BUCKETING, a separate decision).
 *
 * A SHAPE IT DOES NOT RECOGNISE FALLS BACK TO `Date.parse` AND THEN TO 0, never to `NaN` — a NaN
 * instant propagates into arithmetic silently and turns every comparison false, which is how a
 * malformed line would have become an invisible hole rather than a visible zero.
 */
export function parseEqTimestamp(stamp: string): number {
  // "Sat Aug 01 13:00:28 2026" -> "Aug 01 2026 13:00:28"
  const m = /^\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}:\d{2}:\d{2})\s+(\d{4})$/.exec(stamp.trim())
  if (!m) {
    const t = Date.parse(stamp)
    return Number.isNaN(t) ? 0 : t
  }
  const [, mon, day, time, year] = m
  const t = Date.parse(`${mon} ${day} ${year} ${time}`)
  return Number.isNaN(t) ? 0 : t
}
