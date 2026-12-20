// gen-spell-ac-units.mts — writes src/main/data/spellAcUnits.json: every wiki AC effect line whose numbers are not
// the ones the game's spell window prints, with the line in the game's numbers, for the corrections overlay
// (src/main/data/spellCorrectionsAcUnits.ts).
//
// THE RULE (MEASURED.md "Spells", AC in a spell window). The window prints a spell's AC as the client file's value
// divided by 4, floored: Guardian (35 + level, cap 80) "Increases Armor Class by 20" at 55, 22 at rank IV; Heart
// Flutter (-30) "7"; Golem Plating's worn effect (48) "12". Most wiki pages write the value x 0.3 instead (Guardian
// "23 (L44) to 24 (L45)"), a few the value / 4, and some neither. This reads the formula of each AC slot in the
// owner's client file (shared/spellCalc.ts, the app's one formula reader) and writes the wiki line's own levels with
// the game's numbers. A line the client says nothing clear about is left alone and listed on stdout:
//   - no client row of that name, or rows of that name that disagree;
//   - no AC slot, or two;
//   - a formula code spellCalc does not read;
//   - a flat wiki line on a formula that grows with no cap (no level to read it at);
//   - a direction (Increase / Decrease) the client's sign contradicts.
//
// Re-run after a wiki delta that changes an AC line (a correction whose `from` no longer matches reports stale and
// tests/spellAcUnits.test.mts fails) or after a patch that changes spells_us.txt:
//   node --import tsx scripts/community/gen-spell-ac-units.mts "<EQ install>/spells_us.txt"
// The client file is only read; nothing of it is committed but the three numbers per row.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spellsUsShift, unshiftRow } from '../../src/main/resist/spellsUsLayout'
import { applySpellRemovals } from '../../src/main/data/spellRemovals'
import { parseStatLine } from '../../src/shared/spellStats'
import { calcMagnitude, calcScales } from '../../src/shared/spellCalc'
import COLUMNS from '../../src/shared/spellsUsColumns.json'
import spellsJson from '../../src/main/data/spells.json'
import type { SpellEntry } from '../../src/shared/types'

const OUT = fileURLToPath(new URL('../../src/main/data/spellAcUnits.json', import.meta.url))
/** SPA 1: Armor Class. */
const EFFECT_AC = 1
/** The window's divisor (the rule above). */
const WINDOW_DIVISOR = 4

interface AcSlot { base: number; calc: number; max: number }
interface Row { spell: string; from: string; to: string; client: string }

const fold = (name: string): string => name.toLowerCase().replace(/[`'‘’]/g, "'").trim()

/** Every client row's AC slots by folded name. */
function clientAcSlots(path: string): Map<string, AcSlot[][]> {
  const text = readFileSync(path, 'latin1')
  const shift = spellsUsShift(text)
  const out = new Map<string, AcSlot[][]>()
  for (const line of text.split(/\r?\n/)) {
    if (line === '') continue
    const f = unshiftRow(line.split('^'), shift)
    const name = f[COLUMNS.fields.name]
    const field = f[COLUMNS.fields.slots]
    if (!name || !field) continue
    const slots: AcSlot[] = []
    for (const chunk of field.trim().split('$')) {
      const p = chunk.split('|').map(Number)
      if (p.length >= 6 && p[1] === EFFECT_AC) slots.push({ base: p[2], calc: p[4], max: p[5] })
    }
    const key = fold(name)
    out.set(key, [...(out.get(key) ?? []), slots])
  }
  return out
}

/** What the window prints for one AC slot at a level. */
const windowAc = (s: AcSlot, level: number): number => Math.floor(calcMagnitude(s.base, s.calc, s.max, level).amount / WINDOW_DIVISOR)

/** The game's numbers for one AC slot at the wiki line's levels (one number for a flat line), or undefined. */
function windowNumbers(slot: AcSlot, ramp: { loLevel: number; hiLevel: number } | undefined): number[] | undefined {
  if (ramp !== undefined) return [windowAc(slot, ramp.loLevel), windowAc(slot, ramp.hiLevel)]
  if (calcScales(slot.calc) === false) return [windowAc(slot, 1)]
  // A flat line on a formula that grows: the wiki's number is its cap.
  return slot.max === 0 ? undefined : [Math.floor(Math.abs(slot.max) / WINDOW_DIVISOR)]
}

interface Skip { skip: string }

/** The one AC slot of each client row of the name, or why there is no clear one. */
function acSlotsOf(rows: AcSlot[][] | undefined): AcSlot[] | Skip {
  if (rows === undefined) return { skip: 'no client row' }
  const withAc = rows.filter((r) => r.length > 0)
  if (withAc.length === 0) return { skip: 'no AC slot in the client' }
  if (withAc.some((r) => r.length > 1)) return { skip: 'two AC slots' }
  const bad = withAc.find(([s]) => calcScales(s.calc) === null)
  return bad === undefined ? withAc.map(([s]) => s) : { skip: `formula ${String(bad[0].calc)} not read` }
}

/** A slot as base/formula/cap. */
const clientText = (s: AcSlot): string => `${String(s.base)}/${String(s.calc)}/${String(s.max)}`

/** The numbers every slot gives at the line's levels, when they all give the same ones. */
function agreedNumbers(slots: readonly AcSlot[], decrease: boolean, ramp: { loLevel: number; hiLevel: number } | undefined): number[] | Skip {
  if (slots.some((s) => (s.base < 0) !== decrease)) return { skip: 'the client sign disagrees' }
  const got = slots.map((s) => windowNumbers(s, ramp))
  if (got.some((n) => n === undefined)) return { skip: 'flat line on an uncapped formula' }
  const distinct = new Set(got.map((n) => n?.join(',')))
  if (distinct.size !== 1) return { skip: `client rows disagree (${slots.map(clientText).join(', ')})` }
  return got[0] ?? []
}

/** The wiki line in the game's numbers (`to` undefined when they already agree), or a reason it is left alone. */
function gameLine(line: string, rows: AcSlot[][] | undefined): { to?: string; client: string } | Skip {
  const slots = acSlotsOf(rows)
  if ('skip' in slots) return slots
  const p = parseStatLine(line)
  const head = /^(Increase|Decrease) (.+?) by /.exec(line.trim())
  if (p === null || head === null) return { skip: 'line not read' }
  const numbers = agreedNumbers(slots, head[1] === 'Decrease', p.ramp)
  if ('skip' in numbers) return numbers
  const [lo, hi] = numbers
  const client = clientText(slots[0])
  const stated = p.ramp === undefined ? [Math.abs(p.flat ?? 0)] : [Math.abs(p.ramp.loAmount), Math.abs(p.ramp.hiAmount)]
  if (stated.join(',') === numbers.join(',')) return { client }
  // The wiki's own verb and noun ("Armor Class" stays), the game's numbers at the wiki's levels.
  const by = `${head[1]} ${head[2]} by ${String(lo)}`
  return { to: p.ramp === undefined ? by : `${by} (L${String(p.ramp.loLevel)}) to ${String(hi)} (L${String(p.ramp.hiLevel)})`, client }
}

function main(): void {
  const clientPath = process.argv[2]
  if (!clientPath) throw new Error('usage: gen-spell-ac-units.mts <path to spells_us.txt>')
  const client = clientAcSlots(clientPath)
  const present = applySpellRemovals((spellsJson as { spells: SpellEntry[] }).spells).spells
  const seen = new Set<string>()
  const rows: Row[] = []
  const skipped: string[] = []
  for (const entry of present) {
    // The overlay writes an effect line to the FIRST row of a name (spellCorrections.ts `rowsFor`).
    if (seen.has(entry.name)) continue
    seen.add(entry.name)
    for (const line of entry.effects ?? []) {
      if (parseStatLine(line)?.key !== 'AC' || parseStatLine(line)?.percent === true) continue
      const got = gameLine(line, client.get(fold(entry.name)))
      if ('skip' in got) skipped.push(`${entry.name}: ${line} (${got.skip})`)
      else if (got.to !== undefined) rows.push({ spell: entry.name, from: line, to: got.to, client: got.client })
    }
  }
  rows.sort((a, b) => a.spell.localeCompare(b.spell) || a.from.localeCompare(b.from))
  const about =
    'Wiki AC effect lines rewritten in the numbers the game spell window prints: the client value / 4, floored (MEASURED.md Spells). Read by src/main/data/spellCorrectionsAcUnits.ts. Do not edit: re-run the generator.'
  writeFileSync(OUT, `${JSON.stringify({ about, generator: 'scripts/community/gen-spell-ac-units.mts', count: rows.length, rows }, null, 1)}\n`)
  console.log(`${String(rows.length)} AC lines rewritten -> ${OUT}`)
  console.log(`${String(skipped.length)} left as the wiki states them:`)
  for (const s of skipped) console.log(`  ${s}`)
}

main()
