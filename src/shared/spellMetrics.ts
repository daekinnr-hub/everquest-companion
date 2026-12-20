// WHAT A SPELL IS WORTH, READ OFF THE WIKI'S OWN EFFECT LINES (JOS-391).
//
// `spellEffectClass.ts` classifies an effect line and deliberately reads no MAGNITUDES — its
// header says so, and says why: nobody had asked for them and inventing a taxonomy nobody has
// checked is how the name-stem era shipped four defects. Somebody has now asked. The Leveling
// tab's "New at this level" rows are a buying decision ("is this nuke worth the 99 mana"), and
// the only honest input to it is the number the page prints.
//
// So this is the magnitude reader, and it is a SEPARATE, DELETABLE layer for the same reason the
// classifier is: `spells.json` records what the wiki said, and everything derived from it lives
// where it can be deleted without taking the scrape with it. Pure over its arguments, no Electron -
// main computes it once at fold time (src/main/data/levelUnlocks.ts) and the numbers cross IPC
// while the effect strings stay behind. Its ONE import is `shared/spellScale.ts` (JOS-447), which
// is the same kind of layer one level further out: the mote-rank arithmetic, fitted to the owner's
// log, importing nothing itself.
//
// ── WHAT THESE NUMBERS ARE, AND WHAT THEY ARE NOT ──────────────────────────────────────────────
//
// They are the spell's BASE figures at a stated level: no critical hits, no AA multipliers, no
// spell-damage bonus, no resist. They are DIRECTIONAL - the right instrument for comparing two
// spells you are choosing between, not a damage meter.
//
// FOCUS ITEMS USED TO BE ON THAT LIST AND ARE NOT ANY MORE (JOS-452). Where a caller states the
// worn focus percentages this file applies them, so a reader with an inventory dump loaded is
// looking at figures that carry his own gear; a caller that states none gets exactly the numbers
// this file printed before, byte for byte. The overlay is `shared/wornFocus.ts` and the surfaces
// that turn it on say so in one quiet word.
//
// AND THE PER-SECOND FIGURES ARE SUSTAINED ONES SINCE JOS-444, BECAUSE RECAST IS IN THE CATALOG NOW.
// This header used to say the opposite - "RECAST IS NOT IN THE CATALOG AT ALL" - and it was true
// until 2026-08-22, when the scrape began capturing the wiki's `recast_time` (spells.json schema 3,
// `SpellEntry.recastMs`, 1,925 of 2,006 rows) and the client's own row grew a reader for the same
// number (spellsUsParse.ts field 10). So `dps`/`hps` divide by the CASTING CYCLE rather than by the
// cast alone: cast plus recast for an instant spell, cast plus the whole duration for an over-time
// one, and never a window shorter than cast plus recast.
//
// THE RE-USE TIMER STARTS WHEN THE CAST COMPLETES, which is the edge worth stating out loud: a
// recast SHORTER than the cast still lengthens the cycle. Garrison's Mighty Mana Shock is a 3.0s
// cast with a 1.5s recast and its sustained window is 4.5s, not 3.0s - 333 damage at L35 reads
// 74 dps where it used to read 111. What contributes nothing extra is a recast shorter than an
// OVER-TIME spell's own duration: those figures total the whole duration's ticks, so the window
// has to cover the duration, and a faster re-use timer cannot make the same ticks arrive sooner.
// A spell no source states a recast for is unchanged, figure for figure.
//
// AND A CAST CAN LAND MORE THAN ONCE SINCE JOS-449 (`SpellMetricsInput.hits`). The wiki's effect
// line for a RAIN states ONE WAVE - `Frost Storm` says `Decrease Hitpoints by 512` and delivers
// three waves of it - so a reader that took the line literally under-stated every rain in the game
// threefold. The multiplier is an INPUT rather than something derived here: this file has never
// known which spell is which, and the roster, the evidence and the target-cap arithmetic live in
// `src/main/data/rainSpells.ts` and `shared/aoeSpells.ts` where they can be deleted without taking
// the magnitude reader with them. Absent means 1, so every pre-JOS-449 figure is unchanged.
//
// AND SINCE JOS-451 THE CLIENT CAN CORRECT A NUMBER THE PAGE GOT WRONG, not only supply one the page
// omits. The wiki transcribed the BASE of a level curve on a handful of pages and dropped the curve
// (`Ethereal Cleansing`: `Increase Hitpoints by 10 per tick`, where the client states 10 plus two a
// level capped at 100), so the app faithfully drew a paladin's only heal-over-time at a tenth of its
// value. The rule is narrow, censused and lives beside `clientCurveSlot` below; the mana half is
// `resolveSpellMana`. Four catalog rows move; the other 1,450 placed spells are byte-identical.
//
// The remaining caveats stay out of the UI on purpose: the caveat diet (AGENTS.md) - the panel says
// one quiet `directional` and stops.
//
// ── THE SHAPES, MEASURED ───────────────────────────────────────────────────────────────────────
//
// 664 hitpoint lines over the committed catalog in 51 distinct shapes. Every one of them is one
// of: a constant, a LEVEL RAMP stated as breakpoints, a RANGE stated as two bounds, or one of
// those marked per-tick. `tests/spellMetrics.test.mts` pins the nine the ticket named plus the
// exclusions below.
//
// WHAT IS EXCLUDED, AND WHY EACH EXCLUSION IS EVIDENCE-BACKED:
//
//   * `Increase Max Hitpoints by 202 (L34) to 225 (L42)` - a MAX-HP BUFF is not a heal. The head
//     test refuses it because `Max` sits between the verb and the noun (39 rows, plus 12 more
//     spelled `Max HP` / `Max Hit Points`).
//   * `Decrease HP when cast by 50` (67 rows) and `Increase HP when cast by ...` (42) - the
//     abbreviated spelling, and it is a DUPLICATE RENDERING rather than a second effect:
//     `Armor of Protection` states `Increase Max Hitpoints by 202 (L34) to 225 (L42)` and
//     `Increase HP when cast by 202 (L34) to 225 (L42)`, the same numbers twice. Reading both
//     would double every figure it touches, so this reader answers to the `Hit Points` spelling
//     only and says so here rather than guessing which of a pair is the real one.
//   * `Stacking: Block new spell if slot 3 is effect 'Max Hitpoints' and < 1100` and
//     `UNKNOWN CALC 118 base 406 max 446 attrib Max Hitpoints` - neither is an effect magnitude;
//     both fail the head test for free.

// AND A THIRD OVERLAY SINCE JOS-452 (`SpellMetricsInput.focusDamagePct` / `focusHealPct`). The
// header above has always said these figures carry "no focus items"; they now carry the ones YOUR
// GEAR IS WEARING, when a caller states them. Same arrangement as the two before it: an input this
// file does not derive, resolved once into `Fold`, multiplied at the single `foldLine` site, and
// absent means no focus - `applyFocusPct(x, 0)` returns `x` by identity, so every figure printed
// before JOS-452 is unchanged. The families, the level-range decay and the qualification test live
// in `shared/wornFocus.ts`, which can be deleted without taking the magnitude reader with it.
import { clampSpellRank, damageAtRank, healAtRank, normalizeSpellRank } from './spellScale'
import { applyFocusPct } from './wornFocus'
// The line reader was this file's until the mana pool joined it; the readers still arrive from
// here for every importer that ever asked, and the fold below reads hitpoints through it.
import { maxHpFillLines, parseHpLine, type HpLine } from './spellPoolLine'
import { calcMagnitude, calcScales } from './spellCalc'
export { maxHpFillLines, parseHpLine, parseManaLine, type HpLine } from './spellPoolLine'

// ── AND WHERE THE WIKI'S SLOT TABLE IS SIMPLY MISSING A LINE (JOS-396) ─────────────────────────
//
// Odium's page lists one effect — `Increase Curse Counter by 8` — and no hitpoint line at all, so
// the reader above correctly answers "no figures" and the owner correctly reported a shaman nuke
// showing no damage. The number is not missing from the GAME, only from the page: the client's own
// `spells_us.txt` carries `2|0|-217|0|103|325` on spell 4093, which is 217 plus twice the caster's
// level, capped at 325, every tick for five ticks.
//
// So there is a SECOND source. It began (JOS-396) as strictly a FALLBACK, consulted only for a spell
// whose wiki lines yield nothing.
//
// SINCE 2026-11-30 THE CLIENT WINS WHERE IT STATES THE EFFECT (fork #13, owner: "why is it talking
// about Sourge vvs Plague ?? something is wrong"). Plague's page reads `55 per tick` and `60 when
// cast`; the game's window and its file read 147 a tick and 144 once at 50, so the page made Scourge
// look stronger. The game's file is what the game runs, so the precedence is now:
//
//   1. a page whose hitpoint lines were ALL ruled out (`countsAsFigure`, the max-HP fill) has no
//      figures, whatever the client says - the slots state the same cost and would count it back;
//   2. a page with no hitpoint line: the client answers, as JOS-396 built it;
//   3. otherwise the CLIENT'S figures win, magnitudes AND duration, effect 79's once-hit included
//      (spellsUsParse.ts) - unless the slots cannot state all of it (`clientStatesWhole`: a page line
//      that counts its own ticks, a per-tick slot under a duration formula this file will not read,
//      a bard song) or a slot sits under a `calc` this file does not model (`formulaUnknown`);
//   4. else the page, with JOS-451's curve below.
//
// The wiki stays the only source on a machine with no client file (and in every test that passes
// none). Measured over the 1,446 placed spells against the owner's install (2026-11-30): 139 rows'
// damage or heal moves (117 damage, 22 heal; 9 gain figures the page's `HP when cast` lines never
// gave them, none lose them). `spellFigureCheck.ts` lists the page lines this overrules.
//
// THE SLOTS ARE READ IN THE CLIENT'S UNITS, WHICH ARE NOT THE WIKI'S:
//
//   * a magnitude is `|base| + step x level`, capped at `|max|` when max is non-zero. `calc` names
//     the step (see `spellCalc.ts`) and the SIGN OF `base` says which side it lands on. Reading
//     `base + 2L` literally off a negative base would give Odium 131 rather than 303.
//   * a slot lands EVERY TICK when the spell has a duration formula at all, and the tick count is
//     the CLIENT'S (`clientDurationTicks`), never the wiki's `durationMs`. One source states the
//     slot and the same source states how long it runs; crossing them would let a page's duration
//     multiply a magnitude the page does not know about.
//   * a permanent duration (formula 50/51) is a RATE WITH NO LENGTH and therefore contributes
//     NOTHING, exactly as `foldLine` already refuses a wiki per-tick line with no duration. This is
//     what keeps Lich, Call of Bones, Dark Pact and the nine other shapeshift self-buffs — whose
//     effect-0 slot is a permanent per-tick drain — from printing a total nobody can state.

/** One hitpoint slot of the client's spell table. A subset of `SpellHpSlot` (shared/resistTypes). */
export interface ClientHpSlot {
  base: number
  max: number
  calc: number
  perTick: boolean
}

/**
 * The client facts this reader needs. A subset of `SpellResistInfo`, so a caller can pass one —
 * the same arrangement `SpellMetricsInput` has with `SpellEntry`, and for the same reason: this
 * file imports nothing, so that the node tests, main and the renderer all read one copy of it.
 */
export interface ClientHpFacts {
  hp?: readonly ClientHpSlot[]
  hpDuration?: { formula: number; value: number }
  /**
   * THE CLIENT'S RE-USE TIMER (JOS-444), and the only field here that is NOT part of the hitpoint
   * fallback: it is read even when the wiki's own lines answered, because 81 catalog rows state no
   * `recast_time` and a sustained figure with no denominator is the thing this ticket removed.
   * The page wins where it states one - see `spellMetricsAt`.
   */
  recastMs?: number
  /**
   * THE CLIENT'S OWN TARGET CAP (JOS-449, field 143), carried for `recastMs`'s reason and read by
   * `shared/aoeSpells.ts` rather than by anything in this file — a hit count reaches
   * `spellMetricsAt` already resolved, because only the CALLER knows whether it is asking about one
   * mob or a pack.
   */
  aeMaxTargets?: number
  /**
   * THE CLIENT'S MANA COST (JOS-451, field 14), read only where the page states none or states a
   * zero — `resolveSpellMana` is the whole rule and its header is the argument for it.
   */
  mana?: number
  /**
   * A BARD SONG (`SpellResistInfo.song`). A song keeps the page's figures where the page states
   * them (2026-11-30): the client's duration value for one (2 ticks on Chords of Dissonance) is not
   * the 3 ticks every song page states, and which one the game pulses is unmeasured.
   */
  song?: boolean
}

// `calc` -> how the magnitude grows with the caster's level is `shared/spellCalc.ts`, the one
// reader shared with the stacking check and the resist estimator (fork #13, 2026-11-30). JOS-396
// shipped six codes here and JOS-451 fitted 1..99, 109, 110, 119 and 121 against the catalog's
// two-point ramps; that table won the comparison against the stacking check's and moved there
// whole, with 107/108 (not level formulas), 111..114 and 139 settled the same way. Its header holds
// the evidence per code. A code it does not model answers `formulaUnknown` and the base.

/** A client hitpoint slot below this magnitude is a rider, not the spell's purpose (see clientLine). */
const MIN_CLIENT_HP_MAGNITUDE = 2

/** A client slot's magnitude at a level: always positive, and honest about a formula it cannot read. */
export function clientHpMagnitudeAt(
  slot: ClientHpSlot,
  level: number
): { amount: number; formulaUnknown: boolean } {
  return calcMagnitude(slot.base, slot.calc, slot.max, level)
}

// ── AND WHERE THE WIKI TRANSCRIBED A CURVE'S BASE AND DROPPED THE CURVE (JOS-451) ──────────────
//
// The fallback above answers where the page says NOTHING. This answers a different failure, and it
// is the one the owner reported: the page states a hitpoint line and the number in it is WRONG.
//
// `Ethereal Cleansing` (PAL 44) reads `Increase Hitpoints by 10 per tick` on the wiki. The owner's
// client row (3683) states `1|100|10|0|103|100` — base 10, two more per level, capped at 100 — which
// is 98 a tick at 44 and 100 a tick from 45 up. The page transcribed the BASE of a level curve and
// dropped the curve, so a paladin's only heal-over-time read 40 total where the game heals 400.
//
// THE RULE IS THE SHAPE, AND THE SHAPE WAS CENSUSED BEFORE IT WAS WRITTEN. A wiki hitpoint line
// qualifies only when ALL of this holds:
//
//   * the line is FLAT (`HpLine.flat`) — one bare number, no `(L44)` ramp, no `A to B` range. A
//     ramp is the wiki stating the curve properly and it always wins.
//   * the client's row carries EXACTLY ONE hitpoint slot whose |base| is that number, whose sign
//     agrees with the line's direction, and whose per-tick verdict agrees with the line's. Exactly
//     one, because two candidates mean nothing states WHICH slot the sentence is about.
//   * that slot states a LEVEL CURVE this reader models — a nonzero step. A cap on its own changes
//     no number (`base + 0 x level` is the base, and every capped flat slot in the file caps at its
//     own base), and a `calc` this reader cannot read is not a curve it may claim to know.
//
// CENSUS over the committed catalog against the owner's install (2026-08-23). The shape matches 14
// rows and MOVES A NUMBER on FOUR of them; the rule is written to touch nothing else, and a
// before/after fold of all 1,454 placed spells is byte-identical on the other 1,450.
//
//   Ethereal Cleansing         PAL 44  10 per tick -> 98   (base 10, calc 103, cap 100)  heal  40 -> 392
//   Celestial Remedy           CLR 19  35 per tick -> 54   (base 35, calc 102, cap 65)   heal 140 -> 216
//   Selo's Chords of Cessation BRD 48   2 per tick -> 26   (base  2, calc 101, no cap)   dmg    6 ->  78
//   Denon's Disruptive Discord BRD 18   4 per tick ->  8   (base  4, calc 109, no cap)   dmg   12 ->  24
//
// The other ten match the shape and state the wiki's own number back, because their cap equals their
// base (the druid `... Heal` family's `90|103|90`, `Spike of Disease`'s `15|101|15`) — see
// `withClientCurve`, which refuses to flag a reading that moved nothing.
//
// Counted and deliberately NOT touched, because they are a different claim: 354 flat wiki hitpoint
// lines find no client slot that shares their base at all, and stay with the WIKI per the standing
// law. Some of those are a real disagreement worth a catalog correction one day (`Banish Undead`
// says 585 where the client's slot is base 270, calc 105, capped 468) and each one needs its own
// instrument rather than a blanket client-wins. Three more matched a slot under a `calc` this reader
// would not read then (`Denon's Desperate Dirge` 144, `Force of Nature` 139, `Frost Shards` 10 on an
// NPC row) and were left alone for the same reason. 139 is read since 2026-11-30 (`spellCalc.ts`);
// Force of Nature is permanent, so its rate still totals nothing and no figure moved.
//
// THE DURATION IS STILL THE PAGE'S. Only the MAGNITUDE moves: the line is the wiki's sentence and
// the tick count it runs over is the wiki's `durationMs`, exactly as before. Both sources agree on
// the two rows this fires on (formula 3, cap 4 ticks; the pages say 24 seconds), so nothing is being
// papered over — it is simply not this rule's question.

/**
 * The ONE client slot that overrides this flat wiki line, or null. See the block above for the
 * shape and the census; this function is that paragraph, executable.
 */
function clientCurveSlot(line: HpLine, client: ClientHpFacts | undefined): ClientHpSlot | null {
  if (line.flat !== true) return null
  const found = onlySlotStating(client?.hp, line)
  if (!found) return null
  return calcScales(found.calc) === true ? found : null
}

/** Is this the slot the sentence is about? Same magnitude, same side, same per-tick verdict. */
function slotStates(slot: ClientHpSlot, line: HpLine): boolean {
  if (slot.base === 0 || Math.abs(slot.base) !== line.amount) return false
  return slot.base < 0 === (line.direction === 'down') && slot.perTick === line.perTick
}

/** The one slot `slotStates` accepts, or null — including when TWO of them do (see the block above). */
function onlySlotStating(
  slots: readonly ClientHpSlot[] | undefined,
  line: HpLine
): ClientHpSlot | null {
  if (!slots) return null
  const hits = slots.filter((slot) => slotStates(slot, line))
  return hits.length === 1 ? hits[0] : null
}

/**
 * THE DURATION FORMULAS, in ticks, and what each one is capped by.
 *
 * Every entry is EQEmu's `CalcBuffDuration_formula`, and each was CHECKED against the committed
 * catalog's own `durationMs` before being written here: over the 1,270 player spells the two
 * sources both describe, the formula reproduces the wiki's tick count wherever the two are read at
 * the same level, and the disagreements are all the wiki quoting a spell's duration at a HIGHER
 * level than the one it is gained at (`Berserker Spirit`, formula 7, cap 50: 47 ticks at 47 and the
 * page's 50 at 50). Formula 7 with cap 5 is Odium's, and gives five ticks at every level.
 *
 * NOT IN THE TABLE, ON PURPOSE: 0 (an instant spell — no ticks to state), 50 and 51 (PERMANENT,
 * until cancelled or until you zone), and every code the file carries that this list does not name.
 * All of them answer null, which the fold reads as "a rate with no length" and refuses to total.
 */
const DURATION_FORMULAS: Record<number, (level: number, value: number) => number> = {
  1: (l) => Math.max(1, Math.floor(l / 2)),
  2: (l) => Math.max(6, Math.floor(l / 2) + 5),
  3: (l) => l * 30,
  4: (_l, v) => (v > 0 ? v : 50),
  5: (_l, v) => Math.max(3, v),
  6: (l) => Math.max(1, Math.floor(l / 2)),
  7: (l) => Math.max(1, l),
  8: (l) => l + 10,
  9: (l) => l * 2 + 10,
  10: (l) => l * 3 + 10,
  11: (l) => l * 30 + 90,
  12: (l) => Math.max(1, Math.floor(l / 4)),
  15: (_l, v) => v
}

/** The client's duration in whole ticks at a level, or null for a formula this reader will not read. */
export function clientDurationTicks(
  spec: { formula: number; value: number },
  level: number
): number | null {
  const fn = DURATION_FORMULAS[spec.formula]
  if (!fn) return null
  const ticks = fn(level, spec.value)
  return spec.value > 0 && ticks > spec.value ? spec.value : ticks
}

/** Formulas 50 and 51: permanent, until cancelled or zoned. */
const PERMANENT_FORMULAS: ReadonlySet<number> = new Set([50, 51])

/**
 * HOW LONG A BUFF LASTS WHEN CAST AT `level`, in ms (fork #13, 2026-12-01: the Buff set keeps the
 * long ones). The client's formula wins where it states one this file reads (Alacrity, formula 9:
 * 110 ticks at 50; a stat buff, formula 3: `level * 30` ticks up to its cap, so 12 minutes at 4 and
 * the cap from 30 on); else the page's stated duration, which is one reading at one level. Permanent
 * (50/51) is `Infinity`. Undefined when neither source states a length: unknown, never "short".
 */
export function durationMsAt(
  client: { formula: number; value: number } | undefined,
  pageMs: number | null | undefined,
  level: number
): number | undefined {
  if (client !== undefined && client.formula > 0) {
    if (PERMANENT_FORMULAS.has(client.formula)) return Number.POSITIVE_INFINITY
    const ticks = clientDurationTicks(client, level)
    if (ticks !== null) return ticks * TICK_MS
  }
  return typeof pageMs === 'number' && pageMs > 0 ? pageMs : undefined
}

/** The figures a row draws. Absent fields mean "this spell has no such line", never zero. */
export interface SpellMetrics {
  /** Total base damage at the evaluation level, DoT ticks included. */
  damage?: number
  /** Total base healing at the evaluation level, HoT ticks included. */
  heal?: number
  /** damage / mana. Absent when no source states a positive mana - see `resolveSpellMana`. */
  damagePerMana?: number
  /** heal / mana, same rule. */
  healPerMana?: number
  /** SUSTAINED damage per second: the total over one whole casting cycle (see the header). */
  dps?: number
  /** the same for healing. */
  hps?: number
  /**
   * The re-use timer, in ms, as some source stated it - echoed onto the figures because it is the
   * half of the `dps`/`hps` denominator that no other field on this record explains, and because
   * the formatter (`spellMetricsParts`) is the one place that decides whether it is worth printing.
   *
   * Written only when a source states a POSITIVE one. A stated 0 (432 catalog rows) is a real
   * answer meaning "no re-use timer", and it changes no window and prints nothing, so carrying it
   * across the wire on every row would be bytes saying nothing.
   */
  recastMs?: number
  /** True when any damage arrives per tick - the row marks it `over Ns`. */
  dot?: boolean
  /** True when any healing arrives per tick. */
  hot?: boolean
  /** The duration the ticks run over, in whole seconds. Present only with `dot`/`hot`. */
  overSec?: number
  /**
   * WHERE THE FIGURES CAME FROM (JOS-396). Absent means the wiki's own effect lines; `'client'` means
   * these numbers were read off the player's own `spells_us.txt` - since 2026-11-30 wherever its
   * slots state the effect, not only where the page states no hitpoint line (the JOS-396 note).
   *
   * A FLAG IN THE DATA, NOT A CAPTION ON THE SCREEN — the caveat diet. It rides across the wire so
   * a surface CAN say one quiet word about it if the owner ever asks for one, and so a test can
   * assert which source answered without re-deriving the join.
   */
  source?: 'client'
  /**
   * THE CLIENT'S CURVE ANSWERED FOR A FLAT WIKI LINE (JOS-451) — the page stated the hitpoint line
   * and the client stated the level curve the page transcribed the base of.
   *
   * A SEPARATE FLAG FROM `source`, because it is a separate claim: `source: 'client'` means the page
   * said nothing at all, and this means the page said something and one of its numbers was replaced.
   * Four spells in the committed catalog carry it at their own gain level (`Ethereal Cleansing`,
   * `Celestial Remedy`, `Selo's Chords of Cessation`, `Denon's Disruptive Discord`). Like `source` it
   * is a flag in the DATA and not a caption on the screen — the caveat diet.
   */
  clientCurve?: true
  /**
   * A contributing client slot used a `calc` code this reader does not model, so its magnitude is
   * the slot's BASE with no level curve applied — a floor rather than an answer. One spell in the
   * committed catalog (`Soul Bond`, calc 4005) is in this state today.
   */
  formulaUnknown?: true
}

/** The catalog fields this reader needs. A subset of `SpellEntry`, so a caller can pass one. */
export interface SpellMetricsInput {
  effects?: string[]
  /**
   * The wiki's mana cost. A stated 0 is the page claiming the spell is FREE, and since JOS-451 that
   * claim can be overturned by the client's own column — `resolveSpellMana` carries the rule, the
   * census and the reason it is narrower than the recast fallback beside it.
   */
  mana?: number
  castTimeMs?: number
  /**
   * The wiki's `recast_time`, in ms (schema 3). ABSENT means no source stated one, which is not
   * the same as the STATED 0 that 432 rows carry - both leave the window at the cast alone, but
   * only the second is an answer, and `spellMetricsAt` falls back to the client file for the first.
   */
  recastMs?: number
  durationMs?: number | null
  /** `target_type` verbatim. `Lifetap` changes what the Increase line means - see below. */
  targetType?: string
  /**
   * THE MOTE UPGRADE LEVEL this reading is taken at (JOS-447), 0..10 (11 from Rulers of Kunark). Absent and 1 both mean the
   * base spell — `shared/spellScale.ts normalizeSpellRank` owns that reading and says why.
   *
   * It rides on the INPUT rather than beside `level` for `recastMs`'s reason: it has to be resolved
   * ONCE, before either fold runs, so the wiki path and the client path scale by one number. Damage
   * and healing move with it at their own fitted rates; see spellScale.ts's header for what does
   * not (mana, cast time) and which way those figures err.
   */
  rank?: number
  /**
   * THE SAME THING AS A SLIDER TIER rather than an observed rank: an integer 0..10 (11 from Rulers of Kunark) that is CLAMPED
   * and never folded, so 1 is one mote spent and not "the log could not tell". The Spellbook's tier
   * slider reads through this (`shared/spellbook.ts`), so its rung I prints the tier-I figures the
   * ladder beside it prints, while every OBSERVED rank keeps arriving as `rank` and keeps its fold.
   * Wins over `rank` when both are stated, because a caller that has a tier has already decided.
   */
  tier?: number
  /**
   * HOW MANY TIMES THE DAMAGE MAGNITUDE LANDS FROM ONE CAST (JOS-449). Absent and 1 are the same
   * answer, and 1 is what every spell in the catalog reads until a caller says otherwise — so every
   * figure this file printed before JOS-449 is unchanged by construction.
   *
   * It exists because the wiki's effect line for a RAIN states ONE WAVE. `Frost Storm` carries
   * `Decrease Hitpoints by 512` and delivers three waves of it, so a reader that took the line
   * literally under-stated the spell threefold and buried the most efficient nuke a wizard owns at
   * 50. The count itself is not decided here: `src/main/data/rainSpells.ts` carries the roster and
   * the evidence, `shared/aoeSpells.ts aeHits` turns waves and a target count into this number, and
   * this file only multiplies.
   *
   * DAMAGE ONLY, and the asymmetry is real rather than an omission: nothing in the catalog heals in
   * waves, and a rain's mana-drain rider is not a hitpoint line at all. A healing line is left
   * alone so a future two-sided spell cannot silently gain a heal it does not perform.
   *
   * IT MULTIPLIES THE MAGNITUDE, NOT THE TOTAL, which is what keeps the mote-rank arithmetic
   * intact: a rank scales the PER-WAVE amount (`scaleSpellDamage`) and the waves multiply what
   * comes out, in that order, because that is the order the game applies them in.
   */
  hits?: number
  /**
   * THE WORN DAMAGE FOCUS, as a percentage, already resolved for THIS spell (JOS-452). Absent, 0 and
   * anything unreadable are the same answer: no focus, and a byte-identical figure.
   *
   * Resolved by the caller and not here, for `hits`'s reason one step further out: which focus
   * effects a player is wearing is a fact about a `/outputfile inventory` dump, and whether one
   * QUALIFIES is a fact about the focus's own limit lines. `shared/wornFocus.ts bestWornFocus` owns
   * both and hands down one number.
   *
   * It is a PERCENT rather than a multiplier so that "no focus" is 0 rather than 1, which is the
   * same absent-is-nothing shape `rank` has and cannot be confused with a multiplier of zero.
   */
  focusDamagePct?: number
  /** The worn HEALING focus, same rule, resolved against the same spell. */
  focusHealPct?: number
}

/** One EQ tick. */
const TICK_MS = 6000

/** Whole ticks the duration covers. 0 when the catalog states no duration (an instant spell). */
export function ticksOf(durationMs: number | null | undefined): number {
  return typeof durationMs === 'number' && durationMs > 0 ? Math.round(durationMs / TICK_MS) : 0
}

/** Round to one decimal, and drop a trailing `.0` by returning a number rather than a string. */
function r1(n: number): number {
  return Math.round(n * 10) / 10
}

/** One side's running totals while the lines are folded. */
interface Side {
  total: number
  /** True when any of it arrives per tick. */
  overTime: boolean
}

/**
 * The multipliers resolved ONCE per reading, before either fold runs: the mote rank (JOS-447), the
 * number of times a cast lands (JOS-449) and the worn focus percentages (JOS-452).
 *
 * One object rather than separate arguments so `foldLine` stays inside the repo's four-parameter cap
 * and so a further multiplier cannot be added without a name for what it is - which is exactly the
 * door JOS-452 came through.
 */
interface Fold {
  rank: number
  hits: number
  /** the worn damage focus percent for THIS spell; 0 is no focus */
  focusDamagePct: number
  /** the worn healing focus percent for THIS spell; 0 is no focus */
  focusHealPct: number
}

/**
 * Fold one read line into the damage/heal totals.
 *
 * A per-tick line contributes `amount x ticks`, where the ticks are the line's own count when it
 * states one and the duration's otherwise. A per-tick line on a spell with NO duration and no
 * stated count contributes NOTHING - the catalog has told us a rate and not how long it runs, and
 * multiplying by a guess would put a made-up total in front of a player.
 */
function foldLine(side: Side, line: HpLine, durationTicks: number, fold: Fold): void {
  // THE ONE PLACE A MOTE RANK TOUCHES A NUMBER (JOS-447). Both paths - the wiki's own lines and the
  // client's slots - fold through here, so one scaling happens once rather than twice in agreement.
  // Each direction scales by its own measured rate (owner ruling 2026-08-23 shipped the healing
  // half; spellScale.ts holds every fit and its evidence):
  //
  //     direct damage  6% a rank      per-tick damage  3% a rank      healing  3% a rank
  //
  // THE DAMAGE SIDE SPLIT IN TWO ON 2026-09-10, and `line.perTick` is the whole of the new rule. The
  // original fit was made on nukes with no DoT in its sample, so its six percent was the one rate it
  // had rather than a measurement of a tick; three DoT ladders in the owner's own log then read
  // 2.6-3.0% a rank, with six percent missing every one of them by 10-15%. A DD+DoT hybrid's direct
  // hit stays at six, and that falls out of the same flag rather than needing a rule of its own.
  //
  // AND THE WAVES MULTIPLY WHAT THE RANK PRODUCED (JOS-449), in that order and damage-side only -
  // `SpellMetricsInput.hits` states why.
  //
  // AND THE WORN FOCUS SITS BETWEEN THEM (JOS-452), which is the order the game applies them in: a
  // mote rank is part of the spell you own, a focus rolls on top of the spell as it is cast, and the
  // waves are that cast landing more than once. Each side takes its OWN focus - a damage focus can
  // never lift a healing line, and the two are resolved separately against the same spell.
  //
  // `fold.rank` IS ALREADY RESOLVED - observed ranks folded, slider tiers clamped, once, in
  // `spellMetricsAt` - so the scalers here are the fold-free ones: `scaleSpellDamage` would fold a
  // tier of 1 back to base on the way through.
  const amount =
    line.direction === 'down'
      ? applyFocusPct(damageAtRank(line.amount, fold.rank, line.perTick), fold.focusDamagePct) *
        fold.hits
      : applyFocusPct(healAtRank(line.amount, fold.rank), fold.focusHealPct)
  if (!line.perTick) {
    side.total += amount
    return
  }
  const ticks = line.statedTicks ?? durationTicks
  if (ticks <= 0) return
  side.total += amount * ticks
  side.overTime = true
}

/**
 * The spell with its re-use timer resolved: the page's own `recast_time`, or the client's row where
 * the page is silent (JOS-444). Returns the input UNTOUCHED when there is nothing to add, so a
 * caller that passes no client facts gets the object it handed in.
 */
function withRecast(spell: SpellMetricsInput, client?: ClientHpFacts): SpellMetricsInput {
  if (spell.recastMs !== undefined || client?.recastMs === undefined) return spell
  return { ...spell, recastMs: client.recastMs }
}

/**
 * THE MANA A SPELL COSTS: the page's number, or the CLIENT'S where the page states none or states a
 * zero (JOS-451). Returns undefined when neither source states a positive one, which is what every
 * bard song and every other free ability says and is not the same claim as a missing field.
 *
 * IT IS THE NARROWEST OF THE THREE CLIENT FALLBACKS IN THIS FILE, and deliberately so. The client's
 * column disagrees with the page on 72 of the 1,234 catalog rows where BOTH state a positive number
 * — a re-tune, an era difference, a wiki typo, no way to tell from here — and the standing law gives
 * those to the wiki. A stated zero is different in kind: it is the page claiming the spell is free,
 * and a spell the client charges for is not free.
 *
 * CENSUS (owner's install, 2026-08-23): 8 catalog rows are in the wiki-silent / client-positive
 * shape, and every one of them is an NPC-only or otherwise unlearnable row (`Alluring Whispers`,
 * `Cleanse`, `Frost Shards`, `Fury of the Chosen`, the classless second `Healing`, `Mana Flare`,
 * `Manifest Elements`, `Scorching Skin`) — none is placed at a level by `parseSpellClasses`, so no
 * unlock row's mana moves today. The rule is here for the shape rather than for a count: a scrape
 * that loses a mana figure now costs a wrong `dmg/mana` instead of a missing one.
 *
 * AND IT SAYS NOTHING ABOUT BARD SONGS, which is worth writing down because the ticket expected it
 * to: the client charges 0 for every bard song the catalog charges 0 for. The only mana-costing bard
 * rows in the owner's file are `Denon's Desperate Dirge` (800, which the catalog already states) and
 * the level-75-and-up `Denon's Dirge of ...` line.
 */
export function resolveSpellMana(page: number | undefined, client: number | undefined): number | undefined {
  if (typeof page === 'number' && page > 0) return page
  return typeof client === 'number' && client > 0 ? client : page
}

function withMana(spell: SpellMetricsInput, client?: ClientHpFacts): SpellMetricsInput {
  const mana = resolveSpellMana(spell.mana, client?.mana)
  return mana === spell.mana ? spell : { ...spell, mana }
}

/**
 * THE FIGURES FOR ONE SPELL AT ONE LEVEL. Returns undefined when the spell has no hitpoint line
 * at all, which is most of the catalog and is a row that simply shows no figures.
 *
 * `level` is the evaluation level: the level the class GAINS the spell at for an unlock row, the
 * level being viewed for a browsing one. Every ramp is read there and nowhere else.
 *
 * LIFETAPS COUNT AS DAMAGE, AND THE TARGET TYPE IS WHAT SAYS SO. `Lifetap` and `Siphon` state the
 * same magnitude twice - `Decrease Hitpoints by 80` then `Increase Hitpoints by 80 (Self)` - which
 * is one transfer written from both ends. Counting the second as healing would credit the spell
 * with a heal it does not perform on anybody but the caster and would put a `heal/mana` on a
 * detrimental spell. The catalog files all 28 such rows under `targetType: 'Lifetap'`, so the
 * increase side is dropped there and the damage side stands alone.
 *
 * THE RECAST FALLBACK IS RESOLVED HERE AND NOWHERE ELSE (JOS-444). The wiki's `recast_time` wins;
 * the client's field 10 answers for the 81 rows whose page omits it. It is folded into the input
 * rather than threaded past `assemble` so that every path below — the wiki fold, the client fold,
 * the unlock row, the spell card — divides by one denominator resolved one way.
 */
/**
 * THE ONE NUMBER BOTH FOLDS SCALE BY: a slider TIER is clamped and an observed RANK is folded -
 * see `SpellMetricsInput.tier` for why they differ. Its own function so `spellMetricsAt` stays
 * under the complexity ceiling.
 */
/**
 * DOES THIS WIKI LINE COUNT AS DAMAGE OR HEALING? Three lines do not (spell-sets plan, "Data
 * oddities", 2026-11-30), each a rule read off the spell's own fields and measured on spells.json:
 *
 *   * A LIFETAP'S INCREASE: the transfer stated from the caster's end (see `spellMetricsAt`).
 *   * A SELF-TARGETED DECREASE is the caster paying, not damage dealt: Cannibalize I to IV, Mana
 *     Conversion, Modulation (HP for mana) and the necromancer Lich / Dark Pact family's per-tick
 *     cost. All 16 such lines are on `targetType: 'Self'` beneficial spells; no Self spell damages
 *     anything else.
 *   * A ONE-POINT REGEN RIDER (an increase of 1 per tick, flat) ON A BUFF THAT LASTS is not a heal
 *     spell: Form of the Bear, Illusion: Troll, Phantom Leather, the three that state one. The
 *     client reader's `MIN_CLIENT_HP_MAGNITUDE` floor, on the healing side of the wiki path only:
 *     the flat 1-per-tick DECREASES are real (if tiny) DoTs. "Lasts" is `isRegenRider`'s minute.
 *
 * A max-HP buff's fill is the fourth, decided by its neighbour line (`maxHpFillLines`).
 */
function countsAsFigure(read: HpLine, targetType: string | undefined, durationTicks: number): boolean {
  if (read.direction === 'up') {
    if (targetType === 'Lifetap') return false
    return !(read.flat === true && isRegenRider(read.amount, read.perTick, durationTicks))
  }
  return targetType !== 'Self'
}

/**
 * THE REGEN RULE'S MINUTE, the one copy (fork #13, 2026-11-30): a regen lasting at least this many
 * ticks is a buff a fight keeps up, a shorter one a heal over time (owner, 2026-11-30: "Regens that
 * last less than a minute by default feel more like temp heals than buffs"). Read here for a tiny
 * rider and by `spellCombatRoles.ts` for the Regen gem; the two used to keep their own copies and
 * split on a spell of unknown length.
 */
export const REGEN_MIN_TICKS = 10

/**
 * DOES A REGEN OF THIS LENGTH LAST? A known length of `REGEN_MIN_TICKS` or more does, a known
 * shorter one does not, and NO KNOWN LENGTH (0: permanent, or unstated) DOES: a rate with no end is
 * a buff, not a temporary heal, and `foldLine` totals nothing over it anyway. The Regen gem used to
 * read an unknown length the other way; on its path the category already requires a duration or
 * `Permanent` (`spellUpgrade.ts classifyUpgrade`), so an unknown length there is the permanent case.
 */
export function regenLasts(durationTicks: number): boolean {
  return durationTicks <= 0 || durationTicks >= REGEN_MIN_TICKS
}

/**
 * IS THIS PER-TICK INCREASE A BUFF'S RIDER RATHER THAN A HEAL? Below `MIN_CLIENT_HP_MAGNITUDE` a
 * tick, on a spell whose BASE duration (the page's or the client's, never a focus-extended one)
 * `regenLasts`. Bigger regens never reach here.
 */
function isRegenRider(amount: number, perTick: boolean, durationTicks: number): boolean {
  if (!perTick || amount >= MIN_CLIENT_HP_MAGNITUDE) return false
  return regenLasts(durationTicks)
}

/** A tiny per-tick increase that `isRegenRider` keeps as a heal: one with a known length under a minute. */
function isShortRegen(amount: number, direction: HpLine['direction'], perTick: boolean, ticks: number): boolean {
  return direction === 'up' && perTick && amount > 0 && !isRegenRider(amount, perTick, ticks)
}

/** The wiki's hitpoint lines read at `level` that count (`countsAsFigure`, no fill), and whether any was stated. */
function countedLines(
  spell: SpellMetricsInput,
  level: number,
  durationTicks: number
): { counted: HpLine[]; stated: boolean } {
  const effects = spell.effects ?? []
  const fills = maxHpFillLines(effects)
  const counted: HpLine[] = []
  let stated = false
  for (const raw of effects) {
    const read = parseHpLine(raw, level)
    if (!read) continue
    stated = true
    if (countsAsFigure(read, spell.targetType, durationTicks) && !fills.has(raw)) counted.push(read)
  }
  return { counted, stated }
}

function foldRankOf(spell: SpellMetricsInput): number {
  return spell.tier === undefined ? normalizeSpellRank(spell.rank) : clampSpellRank(spell.tier)
}

export function spellMetricsAt(
  input: SpellMetricsInput,
  level: number,
  client?: ClientHpFacts
): SpellMetrics | undefined {
  const spell = withMana(withRecast(input, client), client)
  // Resolved ONCE, here, for `withRecast`'s reason: one number reaches both folds.
  const fold: Fold = {
    rank: foldRankOf(spell),
    hits: hitsOf(spell.hits),
    focusDamagePct: pctOf(spell.focusDamagePct),
    focusHealPct: pctOf(spell.focusHealPct)
  }
  const durationTicks = ticksOf(spell.durationMs)
  const dmg: Side = { total: 0, overTime: false }
  const heal: Side = { total: 0, overTime: false }
  const { counted, stated } = countedLines(spell, level, durationTicks)
  // A PAGE THAT STATED HITPOINT LINES AND HAD EVERY ONE RULED OUT has no figures: the client's
  // slots state the same effects and would only count them back in (Cannibalize's own cost).
  if (stated && counted.length === 0) return undefined
  if (counted.length === 0) return client ? clientMetricsAt(spell, level, client, fold) : undefined
  // THE CLIENT WINS WHERE IT STATES THE EFFECT (2026-11-30, see the JOS-396 note above).
  const fromClient = clientOverWiki(spell, level, client, { fold, counted })
  if (fromClient) return fromClient
  let curved = false
  for (const read of counted) {
    const line = withClientCurve(read, level, client)
    if (line !== read) curved = true
    foldLine(line.direction === 'down' ? dmg : heal, line, durationTicks, fold)
  }
  const out = assemble(dmg, heal, spell, durationTicks)
  if (out && curved) out.clientCurve = true
  return out
}

/**
 * THE CLIENT'S FIGURES, WHEN THEY MAY REPLACE THE PAGE'S COUNTED LINES — else undefined, and the
 * page answers (2026-11-30). See the JOS-396 note for the rule; `clientStatesWhole` holds its
 * exceptions.
 */
function clientOverWiki(
  spell: SpellMetricsInput,
  level: number,
  client: ClientHpFacts | undefined,
  page: { fold: Fold; counted: readonly HpLine[] }
): SpellMetrics | undefined {
  if (!client || !clientStatesWhole(client, page.counted)) return undefined
  const out = clientMetricsAt(spell, level, client, page.fold)
  return out && out.formulaUnknown !== true ? out : undefined
}

/**
 * CAN THE CLIENT'S SLOTS STATE EVERYTHING THE PAGE COUNTED? Not when a page line counts its own
 * ticks (`after 4 ticks`, `for two additional ticks`, `for 17 ticks, increasing`): those are a
 * second spell the row triggers (Blooming Heal's effect 289) or a tail the slots do not spell, and
 * the client's figure would drop them. Not when a per-tick slot runs over a duration formula
 * `clientDurationTicks` will not read. Not for a bard song (`ClientHpFacts.song`). (A slot under an
 * unread `calc` is the fourth exception, and `clientOverWiki` sees it on the result as
 * `formulaUnknown`.)
 */
function clientStatesWhole(client: ClientHpFacts, counted: readonly HpLine[]): boolean {
  if (client.song === true || counted.some((line) => line.statedTicks !== undefined)) return false
  const slots = client.hp ?? []
  if (slots.length === 0) return false
  if (!slots.some((slot) => slot.perTick)) return true
  return client.hpDuration !== undefined && clientDurationTicks(client.hpDuration, LEVEL_PROBE) !== null
}

/** Any level: whether a duration formula is readable does not depend on the level it is read at. */
const LEVEL_PROBE = 1

/**
 * DOES THE CLIENT'S CURVE ANSWER for any of these wiki hitpoint lines? The question main asks before
 * deciding whether a wiki-lined row still has to carry `clientHp` across the wire (JOS-451).
 *
 * Level-independent, and asked at 1 for the same reason `LEVEL_ANY` exists in levelUnlocks.ts: the
 * match is on the slot's base, sign and per-tick verdict, and a FLAT line's amount is the same
 * number at every level.
 */
export function anyClientCurve(
  lines: readonly string[],
  client: ClientHpFacts | undefined
): boolean {
  return lines.some((raw) => {
    const line = parseHpLine(raw, 1)
    return line !== null && clientCurveSlot(line, client) !== null
  })
}

/**
 * The line as the CLIENT states it, where the client states a curve the page dropped — else the
 * line untouched, IDENTICALLY (`===`), which is how the caller knows the rule fired.
 */
function withClientCurve(line: HpLine, level: number, client: ClientHpFacts | undefined): HpLine {
  const slot = clientCurveSlot(line, client)
  if (!slot) return line
  const amount = clientHpMagnitudeAt(slot, level).amount
  // A CURVE WHOSE CAP EQUALS ITS OWN BASE STATES THE WIKI'S NUMBER BACK. Eight rows in the committed
  // catalog are that shape (the druid `... Heal` family's `90|103|90`, `Spike of Disease`'s
  // `15|101|15`), and flagging a reading that moved nothing would make `clientCurve` mean "the shape
  // matched" when what a reader wants of it is "a number changed".
  return amount === line.amount ? line : { ...line, amount }
}

/** A focus percent as this file will read it: absent, negative and unreadable all mean no focus. */
function pctOf(pct: number | null | undefined): number {
  return typeof pct === 'number' && Number.isFinite(pct) && pct > 0 ? pct : 0
}

/** A hit count as this file will read it: a whole number, never below one. Absent means one. */
function hitsOf(hits: number | null | undefined): number {
  if (typeof hits !== 'number' || !Number.isFinite(hits)) return 1
  return Math.max(1, Math.trunc(hits))
}

/**
 * THE SAME FIGURES, READ OFF THE CLIENT'S SLOTS — where the page states no hitpoint line, and since
 * 2026-11-30 wherever the slots state the whole effect (the JOS-396 note).
 *
 * It folds through the SAME `foldLine`/`assemble` the wiki path uses, so a client-sourced row and a
 * wiki-sourced one beside it are the same arithmetic and the same rounding rather than two
 * derivations that agree today. The only two differences are stated in the file header: the
 * magnitude comes from `|base| + step x level` capped at `|max|`, and the tick count comes from the
 * CLIENT'S duration rather than the page's.
 *
 * LIFETAPS ARE DAMAGE-ONLY HERE TOO, but by a different route. The wiki path DROPS a lifetap's
 * increase line because the page states the transfer twice, once from each end; the client states
 * it ONCE, so dropping it would throw away the only statement there is. An effect-0 slot on a
 * `Lifetap` spell is therefore counted as damage whatever its sign — `Soul Bond` is the one spell
 * in the catalog this decides.
 */
function clientMetricsAt(
  spell: SpellMetricsInput,
  level: number,
  client: ClientHpFacts,
  fold: Fold
): SpellMetrics | undefined {
  const slots = client.hp ?? []
  if (slots.length === 0) return undefined
  const lifetap = spell.targetType === 'Lifetap'
  const ticks = client.hpDuration ? (clientDurationTicks(client.hpDuration, level) ?? 0) : 0
  const dmg: Side = { total: 0, overTime: false }
  const heal: Side = { total: 0, overTime: false }
  let unknownFormula = false
  for (const slot of slots) {
    const line = clientLine(slot, level, lifetap, ticks)
    // A Self spell's decrease is the caster's own cost (`countsAsFigure`), on this path too.
    if (!line || (line.direction === 'down' && spell.targetType === 'Self')) continue
    if (line.formulaUnknown) unknownFormula = true
    foldLine(line.direction === 'down' ? dmg : heal, line, ticks, fold)
  }
  const out = assemble(dmg, heal, spell, ticks)
  if (!out) return undefined
  out.source = 'client'
  if (unknownFormula) out.formulaUnknown = true
  return out
}

/**
 * ONE CLIENT SLOT, read into the same shape a wiki line reads into — which is what lets both paths
 * share `foldLine` — or null when the slot states no magnitude at all.
 *
 * The SIGN OF `base` picks the side, except on a lifetap where everything is damage (see above).
 * `formulaUnknown` is reported only for a slot that CONTRIBUTES: a zero-magnitude slot under an
 * unread calc changes no figure, so flagging it would put a caveat on a number it never touched.
 */
function clientLine(
  slot: ClientHpSlot,
  level: number,
  lifetap: boolean,
  ticks: number
): (HpLine & { formulaUnknown: boolean }) | null {
  const read = clientHpMagnitudeAt(slot, level)
  const direction: HpLine['direction'] = lifetap || slot.base < 0 ? 'down' : 'up'
  // A ONE-POINT RIDER IS NOT A DAMAGE OR HEALING SPELL - the same floor `MIN_DEBUFF_MAGNITUDE`
  // draws for resist riders. Measured against the owner's client file: exactly two of the
  // fifteen wiki-less spells fall under it - Rage of Zomm (a pet summon with a 1 hp rider,
  // "dmg 1 - dps 0") and Illusion: Iksar (the racial 1 hp/tick regen over 36 minutes) - and
  // nothing else in the catalog moves. A slot under a formula this reader does not evaluate is
  // exempt: its base IS a floor and is already flagged as one (Soul Bond, calc 4005). A regen
  // under a minute is exempt too: a short heal over time (`isRegenRider`, the wiki path's rule).
  if (read.amount < MIN_CLIENT_HP_MAGNITUDE && !read.formulaUnknown && !keepsTinySlot(read.amount, direction, slot.perTick, ticks)) {
    return null
  }
  return {
    amount: read.amount,
    direction,
    perTick: slot.perTick,
    formulaUnknown: read.formulaUnknown
  }
}

/**
 * A TINY CLIENT SLOT THAT STILL COUNTS: a short regen (`isShortRegen`), or a one-point DAMAGE TICK,
 * which the wiki path counts too (`countsAsFigure`: the flat 1-per-tick decreases are real DoTs).
 * Disease Cloud is `0|-1` a tick for sixty ticks. A one-point INSTANT hit stays out (Rage of Zomm).
 */
function keepsTinySlot(amount: number, direction: HpLine['direction'], perTick: boolean, ticks: number): boolean {
  return isShortRegen(amount, direction, perTick, ticks) || (direction === 'down' && perTick && amount > 0)
}

/** One side's three derived figures: the total, per mana, per second. */
interface SideFigures {
  total: number
  perMana?: number
  perSecond?: number
}

/**
 * One side, derived. `windowSec` is the casting cycle this side's total arrived over (see
 * `cycleSec`) — the honest denominator for "how fast does this arrive", and the reason a DoT's dps
 * is not its per-tick rate.
 */
function figures(side: Side, mana: number | null, windowSec: number): SideFigures | null {
  if (side.total <= 0) return null
  const out: SideFigures = { total: r1(side.total) }
  if (mana !== null) out.perMana = r1(side.total / mana)
  if (windowSec > 0) out.perSecond = r1(side.total / windowSec)
  return out
}

/**
 * THE CASTING CYCLE one side's total arrives over, in seconds (JOS-444).
 *
 * The cast is always in it, because you spend it either way. On top of that sits whichever is
 * LONGER: the duration an over-time side's ticks run for, or the re-use timer you must wait out
 * before the spell is yours to cast again. Both are measured from the moment the cast completes,
 * so they overlap rather than add - a 30s DoT on a 6s recast is one 30s cycle, not 36.
 */
function cycleSec(overTime: boolean, castSec: number, overSec: number, recastSec: number): number {
  return castSec + Math.max(overTime ? overSec : 0, recastSec)
}

/** The damage side's four fields, written onto the output. */
function writeDamage(f: SideFigures | null, overTime: boolean, out: SpellMetrics): void {
  if (!f) return
  out.damage = f.total
  if (f.perMana !== undefined) out.damagePerMana = f.perMana
  if (f.perSecond !== undefined) out.dps = f.perSecond
  if (overTime) out.dot = true
}

/** The heal side's four, spelled out separately rather than keyed, so the names stay checkable. */
function writeHeal(f: SideFigures | null, overTime: boolean, out: SpellMetrics): void {
  if (!f) return
  out.heal = f.total
  if (f.perMana !== undefined) out.healPerMana = f.perMana
  if (f.perSecond !== undefined) out.hps = f.perSecond
  if (overTime) out.hot = true
}

/** The per-mana and per-second derivations, once both sides are totalled. */
function assemble(
  dmg: Side,
  heal: Side,
  spell: SpellMetricsInput,
  durationTicks: number
): SpellMetrics | undefined {
  const mana = typeof spell.mana === 'number' && spell.mana > 0 ? spell.mana : null
  const castSec = (spell.castTimeMs ?? 0) / 1000
  const overSec = durationTicks * (TICK_MS / 1000)
  const recastMs = spell.recastMs ?? 0
  const recastSec = recastMs > 0 ? recastMs / 1000 : 0
  const d = figures(dmg, mana, cycleSec(dmg.overTime, castSec, overSec, recastSec))
  const h = figures(heal, mana, cycleSec(heal.overTime, castSec, overSec, recastSec))
  if (!d && !h) return undefined
  const out: SpellMetrics = {}
  writeDamage(d, dmg.overTime, out)
  writeHeal(h, heal.overTime, out)
  if ((dmg.overTime || heal.overTime) && overSec > 0) out.overSec = Math.round(overSec)
  if (recastMs > 0) out.recastMs = recastMs
  return out
}

/**
 * A RECAST BELOW THIS IS THE GAME'S GLOBAL COOLDOWN, not a property of the spell (JOS-444).
 *
 * 532 of the catalog's 1,925 stated recasts are exactly 1.5s — the floor every spell in EverQuest
 * pays — and printing `recast 1.5s` on a third of the rows would be a column of noise saying the
 * same thing. It still counts in the arithmetic, because the 1.5s is real time the caster spends;
 * what it does not earn is a word on a dense row.
 *
 * The threshold is drawn just above that floor rather than fitted to a distribution: 539 rows state
 * a positive recast under 2s (532 of them the 1.5s itself, plus 4 at 1.0s and 3 at 0.01s) and 954
 * state 2s or more, the smallest of which is 2s exactly — so the cut lands in a real gap and the
 * floor is inclusive.
 */
const RECAST_PART_MIN_MS = 2000

/** Seconds, one decimal, with a whole number left whole: `6s`, `2.3s`. */
function secondsPart(ms: number): string {
  return `${String(r1(ms / 1000))}s`
}

/**
 * The row's compact figures, in the order the panel prints them:
 * `dmg 143 · dps 48 · 2.1 dmg/mana`, `heal 250 · hps 83 · 3.6 heal/mana`, `over 24s`, `recast 6s`.
 *
 * ONE FORMATTER, shared by the unlock row and (by design) the spell search that reuses these
 * rows - two components formatting the same figures is two opinions about what `2.1` means.
 * No em dashes; the separator is the middle dot the rest of the app already uses.
 *
 * THE RECAST GOES LAST because it is the only part that is not a figure read off the effect list:
 * it is the cycle the per-second numbers were divided by, which is what a reader wants after the
 * number rather than before it.
 */
export function spellMetricsParts(m: SpellMetrics): string[] {
  const parts: string[] = []
  if (m.damage !== undefined) {
    parts.push(`dmg ${String(Math.round(m.damage))}`)
    if (m.dps !== undefined) parts.push(`dps ${String(Math.round(m.dps))}`)
    if (m.damagePerMana !== undefined) parts.push(`${String(m.damagePerMana)} dmg/mana`)
  }
  if (m.heal !== undefined) {
    parts.push(`heal ${String(Math.round(m.heal))}`)
    if (m.hps !== undefined) parts.push(`hps ${String(Math.round(m.hps))}`)
    if (m.healPerMana !== undefined) parts.push(`${String(m.healPerMana)} heal/mana`)
  }
  if (m.overSec !== undefined) parts.push(`over ${String(m.overSec)}s`)
  if (m.recastMs !== undefined && m.recastMs >= RECAST_PART_MIN_MS) {
    parts.push(`recast ${secondsPart(m.recastMs)}`)
  }
  return parts
}
