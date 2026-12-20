// spellFigureCheck.ts - WHERE A WIKI PAGE'S HITPOINT FIGURES DISAGREE WITH THE GAME'S OWN FILE
// (fork #13, owner 2026-11-30: "we need incorrect spell information to be in the wiki gaps tab also").
//
// The figures the app draws let the player's `spells_us.txt` win over the page (spellMetrics.ts,
// the JOS-396 note). This lists the pages that the rule is overruling, one row per field, so a
// later surface (the Wiki Gaps tab) can name what to correct: Plague's page says 55 a tick and 60
// when cast, the game does 146 and 144 at 49.
//
// COMPARED PER COMPONENT, NOT AS TOTALS: a total mixes the page's error with the figures reader's
// own choices (it skips `HP when cast` lines), and a page is corrected one line at a time.
//
//   damagePerTick / healPerTick  the per-tick lines against the client's per-tick slots (effects 0,
//                                100, 334 on a duration spell)
//   damageOnce / healOnce        the direct and `HP when cast` lines against the once slots (effect
//                                0 on an instant spell, effect 79 on any)
//   durationSec                  the page's duration against the client's formula, only where both
//                                sides state a per-tick hitpoint effect
//
// "BEYOND ROUNDING" IS ANY LEVEL, NOT ONE: a page usually states a level-curved spell at one level
// (Scourge's flat `98 per tick` is the client's 73 + level/2 at 50). A field agrees when, at SOME
// level from the gain level to `maxLevel`, the two are within a point (for a duration a tick, or one
// percent). The row reports both at the gain level.
//
// LEFT OUT, because the client's slots cannot state them or the comparison is unmeasured:
//   * a page line that counts its own ticks (`after 4 ticks`, `for two additional ticks`): a
//     triggered second spell or a tail the slots do not spell (spellMetrics.ts `clientStatesWhole`)
//   * a slot under a `calc` or a duration formula spellMetrics.ts does not read
//   * a max-HP buff's fill (`Increase HP when cast` beside a Max HP line; the parser drops the
//     client's), and a lifetap's increase (the same transfer stated from the caster's end)
//   * a bard song's duration (the client's 2 ticks against every song page's 3, unmeasured)
//   * a field the page states and the client does not: the slot reader reads four effect ids, so
//     an absence there is as likely the reader's as the game's. A field the CLIENT states and the
//     page does not IS listed (`wiki: null`): Odium's page has no hitpoint line at all.
//
// Pure: no Electron, no file reads. Tests: tests/spellFigureCheck.test.mts.

import { clientSpellRow, type SpellResistInfo, type SpellResistTable } from './resistTypes'
import { clientDurationTicks, clientHpMagnitudeAt, ticksOf, type ClientHpSlot } from './spellMetrics'
import { maxHpFillLines, parseHpLine, parseHpWhenCastLine, type HpLine } from './spellPoolLine'

export type SpellFigureField = 'damagePerTick' | 'damageOnce' | 'healPerTick' | 'healOnce' | 'durationSec'

/** One field of one spell where the page and the game's file disagree. */
export interface SpellFigureDisagreement {
  name: string
  field: SpellFigureField
  /** The page's figure at `level`; null when the page states no such line. */
  wiki: number | null
  /** The client's figure at `level`. */
  client: number
  /** The client row's spell id. */
  clientId: number
  /** The level both figures are read at: the lowest level a class gains the spell. */
  level: number
}

/** One castable spell as the page states it: the catalog fields, and the level it is gained at. */
export interface FigureCheckSpell {
  name: string
  /** The lowest level any class gains it. */
  level: number
  effects?: readonly string[]
  durationMs?: number | null
  targetType?: string
}

/** The highest level a page states a figure at (ramps run to 65 on some pages). */
const DEFAULT_MAX_LEVEL = 65
const TICK_SEC = 6
/** Within a point: integer truncation of `level / 2` and a range's midpoint both land here. */
const POINT = 1

const FIELDS: readonly SpellFigureField[] = ['damagePerTick', 'damageOnce', 'healPerTick', 'healOnce', 'durationSec']

/**
 * Every field of every castable spell where the page's figure disagrees with the client's beyond
 * rounding, sorted by name then field. A spell with no client row, or none of whose hitpoint slots
 * this reader can evaluate, is skipped.
 */
export function spellFigureDisagreements(
  spells: readonly FigureCheckSpell[],
  client: SpellResistTable,
  maxLevel = DEFAULT_MAX_LEVEL
): SpellFigureDisagreement[] {
  const out: SpellFigureDisagreement[] = []
  for (const spell of spells) {
    const row = clientSpellRow(client, spell.name)
    if (row?.hp === undefined || row.hp.length === 0 || !readable(row)) continue
    const top = Math.max(spell.level, maxLevel)
    for (const field of FIELDS) {
      const found = disagreement(spell, row, field, top)
      if (found) out.push(found)
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field))
}

/** Every slot under a `calc` the reader models, and a per-tick slot's duration formula readable. */
function readable(row: SpellResistInfo): boolean {
  const slots = row.hp ?? []
  if (slots.some((slot) => clientHpMagnitudeAt(slot, 1).formulaUnknown)) return false
  if (!slots.some((slot) => slot.perTick)) return true
  return row.hpDuration !== undefined && clientDurationTicks(row.hpDuration, 1) !== null
}

function disagreement(
  spell: FigureCheckSpell,
  row: SpellResistInfo,
  field: SpellFigureField,
  top: number
): SpellFigureDisagreement | null {
  const wikiAt = (level: number): number | null => wikiValue(spell, field, level)
  const clientAt = (level: number): number | null => clientValue(row, field, level)
  const atGain = clientAt(spell.level)
  if (atGain === null || atGain === 0) return null
  const page = wikiAt(spell.level)
  if (page === null && (field === 'durationSec' || hasSelfCountingLine(spell))) return null
  if (page !== null && field === 'durationSec' && row.song === true) return null
  for (let level = spell.level; level <= top; level++) {
    const w = wikiAt(level) ?? 0
    const c = clientAt(level) ?? 0
    if (Math.abs(w - c) <= toleranceOf(field, Math.max(w, c))) return null
  }
  return { name: spell.name, field, wiki: page, client: atGain, clientId: row.id, level: spell.level }
}

/**
 * A point for a magnitude; for a duration a tick, or one percent of a long one (a page's `1.2
 * hours` is its own rounding: Skin Like Nature's 4,344 seconds against the client's 4,320).
 */
function toleranceOf(field: SpellFigureField, size: number): number {
  return field === 'durationSec' ? Math.max(TICK_SEC, size * DURATION_SLACK) : POINT
}

const DURATION_SLACK = 0.01

// ── THE PAGE'S SIDE ─────────────────────────────────────────────────────────────────────────────

const MAX_HP_ANY_RE = /\bmax\s+(?:hp|hit\s?points?)\b/i

/** The page's lines at a level that this check compares (see the header for what is left out). */
function wikiLines(spell: FigureCheckSpell, level: number): HpLine[] {
  const effects = spell.effects ?? []
  const fills = maxHpFillLines(effects)
  const maxHpBuff = effects.some((e) => MAX_HP_ANY_RE.test(e))
  const out: HpLine[] = []
  for (const raw of effects) {
    if (fills.has(raw)) continue
    const whenCast = parseHpWhenCastLine(raw, level)
    const line = whenCast ?? parseHpLine(raw, level)
    if (!line || line.statedTicks !== undefined) continue
    if (whenCast && line.direction === 'up' && maxHpBuff) continue
    if (line.direction === 'up' && spell.targetType === 'Lifetap') continue
    out.push(line)
  }
  return out
}

function hasSelfCountingLine(spell: FigureCheckSpell): boolean {
  return (spell.effects ?? []).some((raw) => parseHpLine(raw, 1)?.statedTicks !== undefined)
}

function wikiValue(spell: FigureCheckSpell, field: SpellFigureField, level: number): number | null {
  const lines = wikiLines(spell, level)
  if (field === 'durationSec') {
    const ticks = ticksOf(spell.durationMs)
    return lines.some((l) => l.perTick) && ticks > 0 ? ticks * TICK_SEC : null
  }
  const want = sideOf(field)
  const picked = lines.filter((l) => l.direction === want.direction && l.perTick === want.perTick)
  return picked.length === 0 ? null : picked.reduce((sum, l) => sum + l.amount, 0)
}

// ── THE CLIENT'S SIDE ───────────────────────────────────────────────────────────────────────────

function clientValue(row: SpellResistInfo, field: SpellFigureField, level: number): number | null {
  const slots = row.hp ?? []
  if (field === 'durationSec') {
    if (!slots.some((s) => s.perTick) || row.hpDuration === undefined) return null
    const ticks = clientDurationTicks(row.hpDuration, level)
    return ticks === null ? null : ticks * TICK_SEC
  }
  const want = sideOf(field)
  const lifetap = row.targetType === LIFETAP_TARGET
  const picked = slots.filter((s) => directionOf(s, lifetap) === want.direction && s.perTick === want.perTick)
  return picked.length === 0 ? null : picked.reduce((sum, s) => sum + clientHpMagnitudeAt(s, level).amount, 0)
}

/** The client's target type for a lifetap (spells_us.txt field 30; 13 is `Lifetap` in EQEmu's table). */
const LIFETAP_TARGET = 13

function directionOf(slot: ClientHpSlot, lifetap: boolean): HpLine['direction'] {
  return lifetap || slot.base < 0 ? 'down' : 'up'
}

function sideOf(field: Exclude<SpellFigureField, 'durationSec'>): { direction: HpLine['direction']; perTick: boolean } {
  return {
    direction: field === 'damagePerTick' || field === 'damageOnce' ? 'down' : 'up',
    perTick: field === 'damagePerTick' || field === 'healPerTick'
  }
}
