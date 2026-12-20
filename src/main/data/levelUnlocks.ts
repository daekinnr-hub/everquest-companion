// LEVEL UNLOCKS, assembled — main's half of "what's new at this level"
// (docs/plans/levelup-whats-new.md, wave O2).
//
// NOTHING IS SCRAPED OR FETCHED HERE. Both halves are already committed and already bundled into
// the MAIN process (electron-vite inlines a JSON import — a path-relative read would miss in
// out/main/, the standing gotcha):
//   * spells.json  → the wiki's `classes` bullet list, parsed to (class, level) pairs by
//     shared/spellLevels.ts, plus the four card fields a hover needs.
//   * classes.json → `skillUnlocks` / `discUnlocks` / `disputed`, committed by wave O1.
// The renderer cannot import either (it must not reach into src/main), so this module folds them
// into the one shared wire shape and the panel pulls it once per session.
//
// THE DISPUTE RIDES ON THE ROW. classes.json states its disagreements as prose in `disputed[]`;
// a renderer that had to re-match those strings against rows would be re-deriving knowledge at
// the far end of an IPC. Instead every disputed discipline row carries the wiki's own sentence
// VERBATIM, so the panel's honesty chip is a field read, not an inference (law 1). Twelve rows
// today — BER 2, MNK 10 — the non-Rogue disciplines the central Disciplines page strikes through,
// less the one row a player has since CONFIRMED in game (`CONFIRMED_UNLOCKS`, below).
//
// CACHED FOREVER: both inputs are compile-time constants, so the fold runs once per process.

import classesJson from './classes.json'
import spellsJson from './spells.json'
// The corrections overlay, applied here for the same reason `spellDb.ts` applies it (JOS-161):
// every row of this dataset is DISPLAYED by name, and a card announcing a spell by a name the
// game never prints is a card a player cannot act on.
import { applySpellCorrections } from './spellCorrections'
// The removals layer, for the reason THIS module is the one that named it (JOS-337). Every row
// here becomes a CARD telling the player what they just unlocked and can go buy — so a spell EQ
// Legends does not have is not an inert row, it is the app sending the owner to a vendor for
// nothing. Invigor reached three of his levels (PAL 22, SHM 24, RNG 30) that way. Applied BEFORE
// the corrections overlay, the load order `spellDb.ts` states.
import { applySpellRemovals, SPELLS_OUT_OF_PLAY } from './spellRemovals'
// The ERA JOIN (JOS-393), applied here for the reason this module applies the other two: every row
// here becomes a CARD telling the player what this level just gave them, and `Sloths Healing` —
// `{{Kunark Era}}`, `Shaman - Level 50+` — is not a spell a level-50 shaman can go and buy on a
// server that has not opened Kunark. The verdict rides the row (`UnlockSpell.outOfEra`) rather than
// removing it: the row is real and the SEARCH still answers for it (shared/levelUnlocks.ts folds it
// out of the level lists only).
import { applySpellEra } from './spellEra'
// THE SEARCH SURFACE (JOS-392), built by the function the alerts catalog is built with. Two
// datasets searched by one matcher (`shared/spellSearch.ts`) must be folded by one surface builder,
// or the box goes quietly deaf on one of them — the same argument `searchTextFor`'s own header
// makes about the query side.
import { searchTextFor } from './spellDb'
import { applyLegendsPagePreference } from './spellPagePreference'
import { parseSpellClasses } from '../../shared/spellLevels'
import { foldSpellsByName } from '../../shared/spellFold'
import { isClassAbbr, type ClassAbbr } from '../../shared/classCombo'
import type { LevelUnlockData, UnlockSkill, UnlockSpell } from '../../shared/levelUnlocks'
import {
  anyClientCurve,
  maxHpFillLines,
  parseHpLine,
  parseManaLine,
  resolveSpellMana,
  spellMetricsAt,
  type SpellMetrics,
  type ClientHpFacts
} from '../../shared/spellMetrics'
// The CLIENT'S hitpoint slots (JOS-396), threaded in from the IPC handler rather than imported:
// `spellTable.ts` is an Electron module and this one is node-tested. See clientSpellHp.ts.
import { clientHpFor } from './clientSpellHp'
// The RAIN roster (JOS-449) and the area arithmetic that reads it. Both are separable overlays over
// the scrape, like `spellEffectClass.ts`: delete either and the catalog is unchanged.
import { rainWaves } from './rainSpells'
import { aeHits, aeMaxTargets } from '../../shared/aoeSpells'
import { lineContaining, replacedBy } from './spellLineLookup'
// THE GRANT READER and the UPGRADE CLASSIFIER (docs/plans/spell-upgrades-and-loadout.md). Both are
// separable overlays over the same scrape, the `spellEffectClass.ts` / `rainSpells.ts` family:
// delete either and the catalog is unchanged. They run HERE rather than at the far end because the
// renderer may not parse domain text (ruling 4) - see `writeSpellFacts`.
import { spellStatGrants } from '../../shared/spellStats'
// The category reader, imported rather than assembled here from `classifyUpgrade`'s facts: the
// spell page files the same spell through the same function, and a second opinion here filed Blast
// of Frost as a nuke on its row and a debuff on its page (2026-09-25).
import { upgradeCategoryFor } from './spellUpgradeCategory'
import { clientSpellRow, type SpellResistInfo, type SpellResistTable } from '../../shared/resistTypes'
import type { SpellDbFile } from '../../shared/types'

/**
 * The level `parseHpLine` is asked at when the question is "is this a hitpoint line at all".
 *
 * Any level answers the same: the head test reads words and the magnitude shapes (breakpoints,
 * between/and, bare range, constant) all yield SOMETHING wherever they match, so only the value
 * moves with the level. Named rather than written as a bare `1` so the next reader does not have to
 * re-derive that this is not an evaluation.
 */
const LEVEL_ANY = 1

interface RawUnlock {
  name: string
  level: number
  kind: string
}

/** classes.json's `kind` strings, narrowed to the closed union. An unknown kind is dropped. */
function unlockKind(kind: string): UnlockSkill['kind'] | null {
  return kind === 'skill' || kind === 'disc' || kind === 'innate' || kind === 'aa' ? kind : null
}

/** classes.json `aas` rows: the wiki's group, the classes whose table lists the AA, and the level each rank needs. */
type AaTable = Record<string, { group?: string; classes?: string[]; levels?: number[] }>

/** `Harm Touch`, then `Harm Touch (rank 2)`... */
function rankName(name: string, i: number): string {
  return i === 0 ? name : `${name} (rank ${String(i + 1)})`
}

/**
 * A class's AAs, one row per rank at the level that rank needs. Only AAs the wiki names classes
 * for; a name the class's own tables list is skipped.
 */
export function aaUnlocks(aas: AaTable, cls: string, listed: readonly RawUnlock[]): RawUnlock[] {
  const out: RawUnlock[] = []
  for (const [name, aa] of Object.entries(aas)) {
    if (!aa.classes?.includes(cls) || listed.some((r) => r.name === name)) continue
    aa.levels?.forEach((level, i) => out.push({ name: rankName(name, i), level, kind: 'aa' }))
  }
  return out
}

/**
 * The General AAs, one row per rank at the level it needs. The wiki says every class can buy them.
 * Archetype AAs stay out: the wiki's table names no archetype or class for them.
 */
export function generalAaUnlocks(aas: AaTable): UnlockSkill[] {
  const out: UnlockSkill[] = []
  for (const [name, aa] of Object.entries(aas)) {
    if (aa.group !== 'general') continue
    aa.levels?.forEach((level, i) => out.push({ name: rankName(name, i), level, kind: 'aa' }))
  }
  return out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
}

/**
 * The `disputed[]` sentence covering a class's discipline table, or undefined.
 *
 * Matched on the prefix the generator writes (`discUnlocks 'MNK':`) rather than by fuzzy search:
 * the scrape owns that format, and a looser match would attach an unrelated dispute to a row.
 */
function discDispute(disputed: readonly string[], cls: ClassAbbr): string | undefined {
  const prefix = `discUnlocks '${cls}':`
  return disputed.find((d) => d.startsWith(prefix))
}

/**
 * ONE ROW A PLAYER HAS SEEN IN EQ LEGENDS, overriding the wiki's dispute of it (JOS-351).
 *
 * `disciplineDisputes` (scripts/sources/classUnlocks.ts) writes ONE sentence per non-Rogue class,
 * because the central Disciplines page strikes those tables through WHOLESALE — it says nothing
 * about individual rows. So the dispute a row wears is a claim about its whole TABLE, and a class
 * whose table holds exactly one row (RNG) cannot distinguish "the wiki disputes this discipline"
 * from "the wiki disputes RNG disciplines in general". The chip nonetheless reads, to the player
 * looking at his own unlock, as doubt about the ability he is holding.
 *
 * THE EVIDENCE BAR IS `spellRemovalsList.ts`'s RULE 1, POINTING THE OTHER WAY. Absence and
 * presence are both unmeasurable from a log here — a discipline is trained, not cast, and the
 * client prints no line when one becomes available — so the only instrument is a person with the
 * game open, and the entry states WHO, WHEN and WHAT THEY SAW. A hypothesis about which
 * disciplines EQ Legends runs is NOT admissible: this clears one row and claims nothing about the
 * twelve BER/MNK rows beside it, which keep their chips until somebody looks at them too.
 *
 * AND THE SCRAPE STAYS PRISTINE. classes.json is rewritten wholesale by `npm run scrape:classes`,
 * so deleting the RNG sentence out of `disputed[]` by hand would come back on the next run and
 * would ALSO be a lie about what the wiki says — the wiki does still strike the table through.
 * The confirmation is an overlay applied at fold time, the arrangement `spellRemovals.ts` already
 * made for the spell scrape.
 *
 * `level` IS PART OF THE MATCH, NOT DECORATION: the confirmation is "this ability, at this level",
 * so a re-scrape that moves the row states something nobody has checked and the dispute comes
 * back rather than being silently cleared at a level no one confirmed.
 */
interface ConfirmedUnlock {
  cls: ClassAbbr
  name: string
  level: number
  /** ISO date the player looked in EQ Legends and had it. */
  verified: string
  /** Who looked and what they saw, in one line. */
  evidence: string
}

const CONFIRMED_UNLOCKS: readonly ConfirmedUnlock[] = [
  {
    cls: 'RNG',
    name: 'Disrupting Shot',
    level: 20,
    verified: '2026-08-14',
    evidence:
      'Report 01KZZ6S5JB4B9RYNZS4CAT4QPY: a reporter got Disrupting Shot on his Ranger at 20 in EQ Legends and said so; the owner independently confirmed the same day (JOS-351). RNG is the class whose struck-through table holds exactly ONE row, so this clears the whole RNG dispute and nothing else.'
  }
]

/** Has somebody confirmed this exact row, at this exact level, in the shipped game? */
function isConfirmed(cls: ClassAbbr, name: string, level: number): boolean {
  return CONFIRMED_UNLOCKS.some((c) => c.cls === cls && c.name === name && c.level === level)
}

/**
 * Fold one class's skill + discipline rows, attaching the discipline dispute to each disc row —
 * except the rows a player has confirmed in game, which carry no chip.
 */
function skillsFor(
  cls: ClassAbbr,
  skillRows: readonly RawUnlock[],
  discRows: readonly RawUnlock[],
  disputed: readonly string[]
): UnlockSkill[] {
  const out: UnlockSkill[] = []
  for (const r of skillRows) {
    const kind = unlockKind(r.kind)
    if (kind) out.push({ name: r.name, level: r.level, kind })
  }
  const dispute = discDispute(disputed, cls)
  for (const r of discRows) {
    const kind = unlockKind(r.kind)
    if (!kind) continue
    const row: UnlockSkill = { name: r.name, level: r.level, kind }
    if (dispute && !isConfirmed(cls, r.name, r.level)) row.dispute = dispute
    out.push(row)
  }
  return out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
}

/**
 * WHAT THE SPELL REPLACES, per class that gains it (JOS-391).
 *
 * Asked once per (spell, class) at fold time rather than per render: the lookup is a map read, but
 * this runs over 2,001 (spell, class) pairs and the answer is a compile-time constant — there is
 * nothing for it to become later. A class with no line for the spell contributes no entry, so the
 * field is absent rather than a list of nulls.
 */
function replacesFor(name: string, at: readonly { cls: ClassAbbr }[]): UnlockSpell['replaces'] {
  const out: { name: string; cls: ClassAbbr }[] = []
  for (const cls of new Set(at.map((p) => p.cls))) {
    const place = replacedBy(name, cls)
    if (place.replaces !== null) out.push({ name: place.replaces, cls })
  }
  return out.length > 0 ? out.sort((a, b) => a.cls.localeCompare(b.cls)) : undefined
}

/**
 * WHAT THE SPELL IS WORTH, and the inputs to say it again somewhere else.
 *
 * The SNAPSHOT is read at the lowest level any class gains it — the level the unlock row is about
 * (see `unlockSpells`). The INPUTS (JOS-445) are what lets the best-spells readout re-read the same
 * spell at the level the player is actually standing at, and they are filtered to the hitpoint
 * lines: `parseHpLine`'s verdict does not depend on the level it is handed, so `LEVEL_ANY` reads
 * the same set at every level and only the VALUE it would compute is level-dependent.
 *
 * The client slots ride along wherever they can answer — since 2026-11-30 they win over the page's
 * lines where they state the effect (`writeInputs`), so a re-reader needs them as much as main does.
 *
 * AND THE RE-USE TIMER RIDES ALONG RESOLVED (JOS-444 ∩ JOS-445, the integration seam): the client
 * row is two fallbacks in one argument (JOS-396's hitpoint slots, JOS-444's recast) and
 * `spellMetricsAt` resolves page-over-client internally — but a wiki-lined spell does NOT carry
 * `clientHp` on the wire, so a re-reader at another level would silently lose a client-answered
 * recast. `recastMs` is therefore resolved HERE, once, with `withRecast`'s exact precedence (a
 * page's stated 0 is an answer and blocks the fallback), and `spellMetricsForLevel` divides by the
 * same denominator main did.
 *
 * AND A RAIN'S SNAPSHOT COUNTS ITS WAVES (JOS-449). The wiki's effect line states ONE wave, so the
 * unlock card used to introduce `Frost Storm` at 512 damage while the best-spells table beside it
 * now reads 1,536 — one panel contradicting its neighbour about the same spell. The snapshot is
 * therefore taken at the SINGLE-TARGET hit count (`aeHits(waves, 1, cap)`, which is 3 for a rain
 * and 1 for everything else), and both the count and the client's cap ride the row so the far end
 * can ask the other question without re-deriving either.
 */
function writeFigures(
  spell: UnlockSpell,
  s: SpellDbFile['spells'][number],
  at: readonly { level: number }[],
  client: SpellResistTable | null
): void {
  const clientHp = clientHpFor(client, s.name)
  const waves = rainWaves(s.name)
  const cap = aeMaxTargets(clientHp?.aeMaxTargets, s.targetType)
  const input = { ...s, hits: aeHits(waves, 1, cap) }
  const level = Math.min(...at.map((p) => p.level))
  const metrics = spellMetricsAt(input, level, clientHp)
  if (metrics) spell.metrics = metrics
  writeInputs(spell, s, clientHp)
  writeSpellFacts(spell, s, level, metrics)
  // Only when they SAY something: a 1 and the default would be two fields on ~1,900 rows restating
  // what their absence already states (`UnlockSpell.waves` / `aeMaxTargets`).
  if (waves > 1) spell.waves = waves
  if (clientHp?.aeMaxTargets !== undefined) spell.aeMaxTargets = clientHp.aeMaxTargets
  // THE GEM ICON, straight off the client row (owner ask 2026-09-10: "spells need icons next to
  // them"). Absent on a machine with no install, which is what draws a blank box rather than an
  // error - `spellIcons.ts` states the whole arrangement.
  const row = client ? clientSpellRow(client, s.name) : undefined
  if (row?.icon !== undefined) spell.iconId = row.icon
  // The resist axis, the one fact the wiki catalog never states (the Combat set's DoT kinds).
  if (row?.axis) spell.resist = row.axis
}

/**
 * WHAT THE SPELL GRANTS, AND WHAT A MOTE TIER WOULD BUY FOR IT
 * (docs/plans/spell-upgrades-and-loadout.md §3.1 / §3.2).
 *
 * The owner's report, verbatim: spells *"just say the name of the spell which isn't helpful on how
 * much stats or what it does"*. This is the half of that fix that has to happen main-side, and the
 * reason it does is ruling 4: `spells.json`'s effect strings are domain text, the renderer may not
 * parse them, and `spellStatGrants` is exactly the sort of parse that would need a lint exemption
 * to live at the far end. Same seam `metrics` above already uses — the numbers cross, the strings
 * stay.
 *
 * READ AT THE ROW'S OWN LEVEL, which is the level `metrics` is read at and for the same reason:
 * "New at this level" introduces a spell where it becomes yours, so a ramp evaluated anywhere else
 * describes a spell you cannot cast. The level rides along (`grantsLevel`) so a reader browsing at
 * 50 can see that the AC in front of him is a level-19 reading before he compares it to anything.
 *
 * THE CATEGORY IS DERIVED FROM WHAT THE ROW ALREADY STATES, never from a second scrape. Five of the
 * six facts `classifyUpgrade` wants are on the page (`spellType`, a parsed duration, and the effect
 * lines' own verbs); the sixth, `permanent`, is the wiki's own word in `durationText`. A spell the
 * catalog places in no type at all is `beneficial: false`, which files it under `debuff` - the
 * cautious end, since a debuff's rates are the conservative ones and nothing about the fold claims
 * more confidence than that. `spellUpgradeCategory.ts` is that reading, shared with the spell page
 * so the two cannot file one spell two ways.
 */
function writeSpellFacts(
  spell: UnlockSpell,
  s: SpellDbFile['spells'][number],
  level: number,
  metrics: SpellMetrics | undefined
): void {
  const grants = spellStatGrants(s.effects, level)
  if (grants.length > 0) {
    spell.grants = grants
    spell.grantsLevel = level
  }
  // `metrics` has already reconciled the wiki's lines with the client's slots, so handing it over
  // is asking the one reader that saw both - and it costs no second parse of anything.
  spell.upgradeCategory = upgradeCategoryFor(s, metrics)
}

/**
 * The pool lines a re-reader evaluates at another level: every hitpoint line (`hpLines`), and the
 * PER-TICK mana lines (`manaLines`, 2026-09-12 - Breeze's whole worth is one, and nothing read it).
 * Whether a line is one is level-independent, so `LEVEL_ANY` reads the same set at every level.
 * Returns the hitpoint lines, which `writeInputs` still needs for the client-curve rule.
 */
function writePoolLines(spell: UnlockSpell, effects: readonly string[]): string[] {
  const hpLines = effects.filter((line) => parseHpLine(line, LEVEL_ANY) !== null)
  // A max-HP buff's fill is not a heal (`maxHpFillLines`), and a re-reader handed only the hitpoint
  // lines cannot see the Max HP line that says so: it is left off here. The RETURN keeps it, so a
  // page that stated lines is still not handed the client's slots to count it back in.
  const fills = maxHpFillLines(effects)
  const counted = hpLines.filter((line) => !fills.has(line))
  if (counted.length > 0) spell.hpLines = counted
  const manaLines = effects.filter((line) => parseManaLine(line, LEVEL_ANY)?.perTick === true)
  if (manaLines.length > 0) spell.manaLines = manaLines
  return hpLines
}

/**
 * The re-evaluation inputs (JOS-445) and the two resolved fields, split out of `writeFigures` so
 * that function stays under the complexity ceiling as the sources it reconciles multiply.
 *
 * A WIKI-LINED ROW CARRIES THE CLIENT ROW TOO WHEN THE CLIENT'S CURVE ANSWERS FOR ONE OF ITS LINES
 * (JOS-451). Same seam `writeFigures`'s header describes for `recastMs`, resolved the other way: a
 * magnitude cannot be pre-resolved because a re-reader asks for it at ANOTHER LEVEL, so the facts
 * have to travel. Two rows in the committed catalog qualify, so this is not a payload question.
 */
function writeInputs(
  spell: UnlockSpell,
  s: SpellDbFile['spells'][number],
  clientHp: ClientHpFacts | undefined
): void {
  const hpLines = writePoolLines(spell, s.effects ?? [])
  // Since 2026-11-30 the client's slots WIN where they state the effect, so they ride along for a
  // row whose page counted a line too, not only for one whose page stated none (a page whose only
  // line is a max-HP fill still has no figures, so it stays bare). TRIMMED to the facts the reader
  // uses: the row itself carries every effect slot, and ~1,000 rows now travel.
  const counted = spell.hpLines !== undefined
  if (clientHp && (hpLines.length === 0 || counted || anyClientCurve(hpLines, clientHp))) {
    spell.clientHp = clientFactsOnly(clientHp)
  }
  const mana = resolveSpellMana(s.mana, clientHp?.mana)
  if (mana !== undefined) spell.mana = mana
  const recastMs = s.recastMs ?? clientHp?.recastMs
  if (recastMs !== undefined) spell.recastMs = recastMs
}

/** The `ClientHpFacts` fields of a client row, and nothing else of it. */
function clientFactsOnly(row: ClientHpFacts): ClientHpFacts {
  const out: ClientHpFacts = {}
  if (row.hp !== undefined) out.hp = row.hp
  if (row.hpDuration !== undefined) out.hpDuration = row.hpDuration
  if (row.recastMs !== undefined) out.recastMs = row.recastMs
  if (row.aeMaxTargets !== undefined) out.aeMaxTargets = row.aeMaxTargets
  if (row.mana !== undefined) out.mana = row.mana
  if (row.song === true) out.song = true
  return out
}

/**
 * Every spell the DB places for at least one class at a stated level, with its card fields, its
 * figures and what it replaces.
 *
 * THE METRICS ARE READ AT THE LOWEST LEVEL ANY CLASS GAINS IT, and that is the level the row is
 * about: "New at this level" draws a spell at the level it becomes yours, so a ramp evaluated
 * anywhere else would describe a spell you cannot cast yet. One dataset serves every loadout, so
 * it cannot be per-class — and it does not need to be, because a spell's own gain level is the
 * only level at which the panel ever introduces it. (The browsing case reads the SAME row: a
 * cleric stepping to 30 sees the spells that unlock at 30, evaluated at 30.)
 *
 * AND SINCE JOS-445 THE INPUTS RIDE ALONG (`hpLines` / `clientHp`), because a SECOND reader asks a
 * question this level cannot answer: the best-spells readout ranks every spell the loadout already
 * owns AT THE LEVEL BEING VIEWED, and a spell gained at 18 and read at 35 is a different number.
 * The snapshot above stays exactly as it was — it is the level the unlock row is about — and the
 * far end recomputes only when it wants another one.
 */
/**
 * WHAT LINE THIS SPELL IS ON, and what it supersedes.
 *
 * THE LINE IS PER CLASS in the shipped file, and a row is drawn once - so the first class that
 * places it names it. Every class that files a spell files it under the same family name (the
 * generator builds them from one index), so "first" is a tie-break rather than a choice.
 *
 * Its own function because `unlockSpells` sits at this tree's complexity ceiling.
 */
/**
 * Does this spell immobilise whoever it lands on?
 *
 * A ROOT ON A BENEFICIAL SPELL IS A COST THE STATS CANNOT OUTWEIGH - `UnlockSpell.roots` carries
 * the report. The wiki writes it as its own bare effect line, which is what makes this a field read
 * rather than an inference; its own function because `unlockSpells` sits at the complexity ceiling.
 */
function rootsTarget(effects: readonly string[] | undefined): boolean {
  return (effects ?? []).some((line) => line.trim().toLowerCase() === 'root')
}

type SpellRow = SpellDbFile['spells'][number]

/** The catalog's recourse rows, keyed by the spell that fires them: `<name> Recourse` -> `<name>`. */
function recourseRows(spells: readonly SpellRow[]): Map<string, SpellRow> {
  const names = new Set(spells.map((s) => s.name))
  const out = new Map<string, SpellRow>()
  for (const s of spells) {
    const parent = s.name.endsWith(RECOURSE) ? s.name.slice(0, -RECOURSE.length) : ''
    if (parent !== '' && names.has(parent)) out.set(parent, s)
  }
  return out
}

const RECOURSE = ' Recourse'

/**
 * What the buff set reads beyond the stat lines (owner, 2026-11-15): a weapon proc, and the buff a
 * debuff's recourse puts on its caster. The owner's log shows both recourses landing: `You feel
 * your strength grow.` after Siphon Strength, `Hatred fuels your arms.` after Shroud of Hate.
 */
function writeBuffExtras(spell: UnlockSpell, s: SpellRow, recourse: SpellRow | undefined): void {
  if ((s.effects ?? []).some((line) => /^Add (?:Melee )?Proc:/.test(line.trim()))) spell.proc = true
  const grants = spellStatGrants(recourse?.effects, LEVEL_ANY)
  if (recourse !== undefined && grants.length > 0) spell.recourse = { name: recourse.name, grants }
}

function writeLineage(spell: UnlockSpell, at: readonly { cls: ClassAbbr; level: number }[]): void {
  const replaces = replacesFor(spell.name, at)
  if (replaces) spell.replaces = replaces
  const line = at.map((p) => lineContaining(spell.name, p.cls)?.line).find((l) => l !== undefined)
  if (line === undefined) return
  spell.line = line.name
  if (!line.ladder) spell.lineSet = true
}

/**
 * The row's era fields. `outOfEra` is `true` or absent, never `false` — the field's own law
 * (`SpellEntry.outOfEra`), carried across the wire unchanged. It is the BUILD era's mark, so the
 * banner rides along and the renderer lifts the mark at today's era (`shared/spellEra.ts
 * liftedUnlocks`, 2026-11-29).
 */
function eraFields(s: SpellRow): Pick<UnlockSpell, 'outOfEra' | 'eraTag'> {
  return {
    ...(s.outOfEra === true ? { outOfEra: true } : {}),
    ...(s.eraTag !== undefined && s.eraTag !== '' ? { eraTag: s.eraTag } : {})
  }
}

/** Where the wiki's page says to get it (`SpellEntry.obtain`), carried as it is; absent when it says nothing. */
function obtainFields(s: SpellRow): Pick<UnlockSpell, 'obtain'> {
  return s.obtain === undefined ? {} : { obtain: s.obtain }
}

function unlockSpells(client: SpellResistTable | null): UnlockSpell[] {
  const file = spellsJson as SpellDbFile
  const out: NamedRow[] = []
  // THE SAME PASSES AS loadSpellDb, IN THE SAME ORDER: removals, era, corrections, and then the
  // page preference (spellPagePreference.ts, 2026-09-12) - the spellbook is drawn off this list,
  // and it was the surface that showed the wiki's two Shock of Frost pages side by side.
  const effective = applyLegendsPagePreference(
    applySpellCorrections(applySpellEra(applySpellRemovals(file.spells).spells).spells).spells
  ).spells
  // A recourse is what its parent spell does to the caster, never a spell of its own: the wiki
  // gives Shroud of Hate Recourse a Shadow Knight row, and it drew as a spell nobody can scribe.
  const recourses = recourseRows(effective)
  const fired = new Set([...recourses.values()].map((r) => r.name))
  for (const s of effective.filter((row) => !fired.has(row.name))) {
    const at = parseSpellClasses(s.classes)
    if (at.length === 0) continue
    const spell: UnlockSpell = { name: s.name, at, ...eraFields(s), ...obtainFields(s) }
    if (typeof s.castTimeMs === 'number') spell.castTimeMs = s.castTimeMs
    // `mana` is written by `writeFigures`, which is the only place holding the client row it may
    // have to fall back to (JOS-451) — one resolution, so the row's column and its `dmg/mana` can
    // never disagree.
    if (s.targetType) spell.targetType = s.targetType
    if (s.spellType) spell.spellType = s.spellType
    if (typeof s.durationMs === 'number') spell.durationMs = s.durationMs
    // The RANK NAMES are deliberately not part of this surface: the catalog folds a line's ranks
    // onto one row and has them to hand, while this dataset is one row per DB page and would have
    // to rebuild the rank index to say the same thing. The name and the three sentences the game
    // prints are what a player searching for a spell types.
    spell.searchText = searchTextFor(s, undefined)
    if (s.illusion) spell.illusion = true
    if (/permanent/i.test(s.durationText ?? '')) spell.permanent = true
    writeFigures(spell, s, at, client)
    writeLineage(spell, at)
    writeBuffExtras(spell, s, recourses.get(s.name))
    if (rootsTarget(s.effects)) spell.roots = true
    out.push({
      spell,
      ...(s.msgCastOnYou === undefined ? {} : { you: s.msgCastOnYou }),
      ...(s.msgCastOnOther === undefined ? {} : { other: s.msgCastOnOther })
    })
  }
  return dedupeByName(out, client).sort((a, b) => a.name.localeCompare(b.name))
}

// =================================================================================================
// TWO ROWS, ONE NAME (owner report 2026-09-10: "duplicates of burst of flame with different mana
// costs? why?")
// =================================================================================================
//
// `spells.json` is a SCRAPE OF PAGES, not a spell table, so one name can reach it twice. 33 names
// do, 66 rows between them (measured over the committed file, 2026-09-10), and they are not one
// phenomenon but three:
//
//   4 names are BYTE-IDENTICAL PAIRS - Divine Might Effect, Dustdevil, Envenomed Heal, Wind of
//     Tashani. One page scraped twice. Nothing is lost by folding them and nothing can be.
//
//   6 names are ONE SPELL SCRAPED AT TWO DIFFERENT TIMES, where the pages disagree about the
//     numbers. Burst of Flame is the owner's example and the shape is plain once both rows are on
//     screen: 4 mana / 1.5s re-use with `(Autogranted)` beside two of its classes, against 7 mana /
//     2.5s re-use without it. A re-tune, and one of the two pages predates it.
//
//   23 names are GENUINELY TWO SPELLS - Aria of Asceticism is a Bard 45 cure AND a Bard 39 proc
//     buff; Greater Healing is the Cleric line AND a Druid 34 spell with its own message. Folding
//     those would DELETE a spell from the catalog, which is worse than showing two rows.
//
// SO THE CLIENT FILE ADJUDICATES, and nothing else does. It is the same instrument this tree
// already trusts over the wiki for a re-tune (`spellsUsParse.ts` field 14's own note: "two positive
// numbers that differ - a re-tune"), it is the player's own install, and it is CURRENT in a way no
// scrape can promise. Burst of Flame reads mana 4, re-use 1500 in the owner's file - so the
// 7-mana page is the stale one and the fold is a measurement rather than a preference.
//
// AND IT ONLY EVER DROPS A ROW IT CAN NAME A WINNER FOR. No client install, no client row, or a
// client row that matches both rows or neither, and both pages stay in the catalog: folded into one
// row when their messages agree (one spell, the numbers unsettled), two rows when they differ (two
// spells; `couldBeOneSpell`). Measured 2026-11-30 after the page preference and corrections: no
// two-spell pair is left under one name, and 11 one-spell pairs (8 with the client) were left as
// two rows, which every Spell sets engine then folded again on its own.

/** How well one catalog row agrees with the client's row for the same name. Higher wins. */
function clientAgreement(spell: UnlockSpell, row: SpellResistInfo | undefined): number {
  if (row === undefined) return 0
  let score = 0
  if (row.mana !== undefined && spell.mana === row.mana) score += 2
  if (row.castMs > 0 && spell.castTimeMs === row.castMs) score += 1
  if (row.recastMs !== undefined && spell.recastMs === row.recastMs) score += 1
  return score
}

/** Are these two rows the same page scraped twice - every field this dataset carries identical? */
function structurallyIdentical(a: NamedRow, b: NamedRow): boolean {
  return JSON.stringify(a.spell) === JSON.stringify(b.spell)
}

/**
 * COULD THESE TWO ROWS BE THE SAME SPELL AT ALL?
 *
 * ============================================================================
 * THE GUARD THAT WAS MISSING, AND IT DELETED A SPELL (report 2026-09-10)
 * ============================================================================
 * *"Spells isn't listing all spells. For example, Healing Water is missing"* - a friend's druid,
 * and he was right. The scrape stores that spell under the WRONG NAME: it is filed as a second
 * `Greater Healing`, Druid 34, whose own message reads `Healing water flows over you.` The client
 * knows it properly as `Healing Water`, id 3834, mana 150, cast 750 - which is the catalog row
 * exactly.
 *
 * So `pickAmong` saw two rows named `Greater Healing`, asked the client which one it agreed with,
 * got a clean answer for the Cleric line (mana 115), and DROPPED THE OTHER. A real spell, gone from
 * the catalog, silently. The block above this one says folding those "would DELETE a spell, which
 * is worse than showing two rows" - and then the client tiebreak did it anyway, because agreeing
 * with the client is not the same question as being the same spell.
 *
 * THE MESSAGES ARE WHAT SEPARATE THEM, and they separate them cleanly. Two scrapes of one page
 * carry the same `msgCastOnYou`; two different spells filed under one name do not. Measured over
 * the committed catalog: of the 33 colliding names, 25 agree on their messages and 8 disagree - and
 * all 8 are plainly two spells (Greater Healing, Healing, Poison, Shock of Frost, Aria of
 * Asceticism, Illusion: Air Elemental, Rain of Molten LAva, Ring of South Ro). Burst of Flame, the
 * re-tune this fold exists for, is in the agreeing 25 and still folds.
 *
 * A ROW THAT STATES NO MESSAGE AGREES WITH ANYTHING, which is law 1 doing its ordinary work: silence
 * is not a different sentence, and refusing to fold on an absence would strand the identical pairs.
 *
 * NOR IS A SUBJECT THE CORRECTIONS RESTORED ON ONE PAGE. A message correction writes the FIRST row
 * of a name only (`spellCorrections.ts rowsFor`), so Dustdevil's two identical pages read
 * "Someone's body is crushed by flying debris." and "'s body is crushed by flying debris." - one
 * sentence, one with its cropped subject put back (`spellCorrectionsSubjectsList.ts`).
 */
function couldBeOneSpell(a: NamedRow, b: NamedRow): boolean {
  const same = (x: string | undefined, y: string | undefined): boolean =>
    x === undefined || y === undefined || subjectless(x) === subjectless(y)
  return same(a.you, b.you) && same(a.other, b.other)
}

/** A third-person message with a restored leading subject taken off again. */
function subjectless(message: string): string {
  return message.replace(/^(?:Someone|Target)(?='|\s)/, '').trim()
}

/**
 * One folded row, with the two sentences the fold needs and `UnlockSpell` does not carry.
 *
 * The messages are a property of the SCRAPE rather than of the dataset - nothing downstream draws
 * them, and putting them on the wire for ~1,450 rows to serve one fold would be bytes saying
 * nothing. So they ride beside the row for the length of the fold and are dropped at the end.
 */
export interface NamedRow {
  spell: UnlockSpell
  you?: string
  other?: string
}

/**
 * ONE GROUP OF SAME-NAMED ROWS, reduced as far as the evidence allows. See the block above.
 *
 * Rows that print the same messages are one spell and come back as ONE row: the client's pick when
 * it names one, else the rows folded. Rows whose messages differ are two spells and both come back,
 * so a caller is never handed fewer spells than the catalog states. THE CATALOG IS THEN ONE ROW PER
 * NAME, the rule every name-keyed surface reads it by (the Lines list, the suggested sets, the
 * Leveling tables); a real two-spell pair under one name needs a rename in the corrections (Shock of
 * Frost's was), and `levelUnlocks.test.mts` fails until it has one.
 */
function pickAmong(group: readonly NamedRow[], row: SpellResistInfo | undefined): NamedRow[] {
  const distinct: NamedRow[] = []
  for (const s of group) {
    if (!distinct.some((d) => structurallyIdentical(d, s))) distinct.push(s)
  }
  if (distinct.length === 1) return distinct
  // THE CLIENT ONLY GETS TO PICK BETWEEN ROWS THAT COULD BE ONE SPELL. Two rows whose own messages
  // disagree are two spells, and no amount of agreement with a client row makes one of them a
  // stale scrape of the other - see `couldBeOneSpell` for the spell this cost.
  if (!distinct.every((x) => couldBeOneSpell(x, distinct[0]))) return distinct
  const scores = distinct.map((s) => clientAgreement(s.spell, row))
  const best = Math.max(...scores)
  // A tie at the top is not a verdict, and neither is a top score of zero - both mean the client
  // did not separate them. They are still ONE SPELL (the same three messages), so they fold into
  // one row: the first page's fields, each class at the lower level either page states
  // (`foldSpellsByName`). Until 2026-11-30 both rows stayed here and every Spell sets engine folded
  // them again downstream; the Spellbook and the Leveling tab drew the spell twice (no client:
  // 11 names, Skin Like Wood to Nature, Dustdevil, Shield of Thorns, Solon's Bewitching Bravura ...).
  if (best === 0 || scores.filter((v) => v === best).length !== 1) {
    return [{ ...distinct[0], spell: foldSpellsByName(distinct.map((d) => d.spell))[0] }]
  }
  return [distinct[scores.indexOf(best)]]
}

/**
 * Fold same-named rows wherever the client file can say which is current.
 *
 * SAME-NAMED MEANS THE EXACT NAME, folded for case and whitespace and nothing else. The groups were
 * keyed by `spellCanonKey` - the join every other spell lookup uses - and that key STRIPS THE RANK
 * NUMERAL, so `Burnout`, `Burnout II`, `Burnout III` and `Burnout IV` were one group of four
 * different spells. With the client table in hand, `pickAmong` then asked which of the four agreed
 * with the client's single `burnout` row, found a clean winner (rank II, mana 75), and deleted the
 * other three; Cannibalize lost two ranks the same way. Nine rows gone from the catalog on a
 * machine with the game installed and none on a machine without, which is the worst shape a bug
 * can have (measured 2026-09-25: 1447 rows without the client, 1438 with).
 *
 * The client row is LOOKED UP by `clientSpellRow` (resistTypes.ts): the spell's own row where its
 * name owns its numeral (`Cannibalize II`, 2026-12-11), else the family key's - and either is right
 * here, since the four legitimate same-name pairs (Imbue Emerald, Solon's Bewitching Bravura, Summon
 * Orb, Swift Like The Wind) carry no numeral and fold to the same row either way.
 *
 * Exported as a test seam, so the rank case above can be pinned on a fixture rather than on whether
 * the machine running the tests has the game installed.
 */
export function dedupeByName(
  rows: readonly NamedRow[],
  client: SpellResistTable | null
): UnlockSpell[] {
  const groups = new Map<string, NamedRow[]>()
  for (const r of rows) {
    const key = r.spell.name.trim().toLowerCase()
    const group = groups.get(key)
    if (group) group.push(r)
    else groups.set(key, [r])
  }
  const out: UnlockSpell[] = []
  for (const group of groups.values()) {
    const kept =
      group.length === 1 ? group : pickAmong(group, client ? clientSpellRow(client, group[0].spell.name) : undefined)
    for (const r of kept) out.push(r.spell)
  }
  return out
}

let cached: LevelUnlockData | null = null
/** The client table `cached` was built with, or null for none. See `buildLevelUnlocks`. */
let cachedClient: SpellResistTable | null = null

/**
 * The whole dataset, built once — and REBUILT ONCE MORE if the client's spell table shows up after
 * the first build (JOS-396).
 *
 * The inputs used to be compile-time constants, so "cached forever" was the whole story. The client
 * table is not: it is parsed on a worker (`src/main/resist/spellTable.ts`), takes a moment on a cold
 * launch, and a player who opens the Leveling tab in that moment would otherwise be handed a dataset
 * with Odium's damage permanently missing — for the rest of the run, because the cache would never
 * be asked again. Remembering the table fixes it: a dataset folded WITHOUT the table is provisional and is
 * rebuilt the first time a read arrives with one. The rebuild costs the same ~2,000-row fold the
 * first one did and happens once per table: a read with no table keeps the better fold, and a
 * DIFFERENT table (the EverQuest folder was changed, `spellTableMemo.ts`) is another install.
 */
export function buildLevelUnlocks(client: SpellResistTable | null = null): LevelUnlockData {
  if (cached && (!client || client === cachedClient)) return cached
  const skillTable = classesJson.skillUnlocks as Record<string, RawUnlock[]>
  const discTable = classesJson.discUnlocks as Record<string, RawUnlock[]>
  const disputed: string[] = classesJson.disputed
  const aas = (classesJson as { aas?: AaTable }).aas ?? {}
  const skills: LevelUnlockData['skills'] = {}
  for (const code of new Set([...Object.keys(skillTable), ...Object.keys(discTable)])) {
    if (!isClassAbbr(code)) continue
    const listed = [...(skillTable[code] ?? []), ...(discTable[code] ?? [])]
    skills[code] = skillsFor(code, [...(skillTable[code] ?? []), ...aaUnlocks(aas, code, listed)], discTable[code] ?? [], disputed)
  }
  // A spell the game took out of play is folded like any other and then kept apart (spellRemovals.ts ownersKeep):
  // no surface offers it; the Spellbook tab shows it to a player whose book has it.
  const all = unlockSpells(client)
  const withdrawn = all.filter((s) => SPELLS_OUT_OF_PLAY.has(s.name)).map((s): UnlockSpell => ({ ...s, withdrawn: true }))
  const spells = all.filter((s) => !SPELLS_OUT_OF_PLAY.has(s.name))
  cached = { spells, withdrawn, skills, general: generalAaUnlocks(aas), scrapedAt: classesJson.scrapedAt }
  cachedClient = client
  return cached
}

/** Test seam: forget the folded dataset so the next call re-reads its inputs. */
export function resetLevelUnlocksCache(): void {
  cached = null
  cachedClient = null
}

/**
 * Does this request want the unlock dataset rather than the alerts wizard's catalog?
 *
 * ONE CHANNEL, TWO ANSWERS — deliberately, and temporarily. `spells:catalog` is the existing
 * "what does the spell DB say" door and this rides it with a flag because shared/ipc.ts was
 * owned by a concurrent wave when this landed; a dedicated `spells:unlocks` channel is the right
 * shape and costs three lines the day that file is free. The flag is validated here rather than
 * trusted: renderer input at an IPC handler, the standing rule.
 */
export function isUnlocksRequest(req: unknown): boolean {
  return typeof req === 'object' && req !== null && (req as { unlocks?: unknown }).unlocks === true
}
