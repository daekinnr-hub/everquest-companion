// planner/effectText.ts — WHAT AN EFFECT DOES, IN ONE LINE (V6, docs/plans/planner-v2.md).
//
// A proc row said "Nullify Undead" and nothing else, so reading the browser meant a wiki trip per
// row. The committed spell DB already answers three of the four questions a planner asks about an
// effect — is it good or bad, who does it hit, how long does it last — and the fourth (how MUCH)
// is not in the corpus anywhere, so it is not guessed at here or anywhere else.
//
// THE JOIN IS BY NAME, CASE-FOLDED, AT INDEX BUILD (`main/planner/effectIndex.ts`): an item page's
// `Effect: <name>` and a spell page's title are the same string in 94.2% of the 1,560 effect rows
// the committed corpus states (measured 2026-08-05). The 5.8% that miss render NOTHING — no
// placeholder, no "unknown", no fuzzy second pass (law 12). Most of them are the client's own
// annotated spellings (`Healing  as Level 30`, `Frost Strike  Level 51`), and a matcher that
// stripped those would eventually match the wrong spell and state its duration as fact.
//
// COMPOSING IS THE RENDERER'S JOB and the fields ride separately, which is why this module exists
// rather than a `oneLiner` string on the donor row: main serves what the DB SAID, one field per
// fact, and the layout decides how much of it fits.

/** The facts the spell DB carries for an effect. Every one is absent when the DB is silent. */
export interface EffectFacts {
  /** WHAT IT DOES, from the spell page's effect lines (`effectSummary`): "Spell damage +20%, DoTs
   *  only, spells to L60" (2026-12-17, a player: search exalts "based on the focus type/thing") */
  spellDoes?: string
  /** `spell_type` — "Beneficial" / "Detrimental" */
  spellType?: string
  /** `target_type` — "Self", "Single Hostile", "Group v1"… */
  spellTarget?: string
  /** `duration` as WRITTEN ("Instant", "27 minutes", a level formula) */
  spellDuration?: string
}

/**
 * The one line, or `''` when the DB said nothing about this effect.
 *
 * Type first because it is the fact that changes what a row MEANS (a Detrimental proc and a
 * Beneficial one are different plans), then who it hits, then how long. Interpuncts rather than
 * commas so the parts stay readable when the row ellipsizes mid-line.
 */
export function effectOneLiner(facts: EffectFacts & { socket?: string }): string {
  // WHAT IT DOES LEADS (2026-12-17). A focus's header is the same for every focus ("Beneficial ·
  // Self · 2:24:00 (3:36:00)") and says nothing a player chooses by, so a focus that has a summary
  // shows the summary alone; every other kind keeps its header after it.
  if (facts.socket === 'focus' && facts.spellDoes !== undefined && facts.spellDoes !== '') return facts.spellDoes
  return [facts.spellDoes, facts.spellType, facts.spellTarget, facts.spellDuration]
    .map((p) => p?.trim())
    .filter((p): p is string => p !== undefined && p !== '')
    .join(' · ')
}

// ---- what an effect does, from its spell page's effect lines ------------------------------

/** `Increase Spell Damage by 1% to 20%` -> verb, what, low, high, the rest of the line. */
const CHANGE = /^(Increase|Decrease)\s+(.+?)\s+by\s+(\d+(?:\.\d+)?)(%?)(?:\s+to\s+(\d+(?:\.\d+)?)%?)?(.*)$/i

/** The few nouns a player says differently from the spell page. */
const NOUN: Record<string, string> = {
  'spell mana cost': 'Mana cost',
  'chance of using reagent': 'Reagent use chance'
}

function sentenceCase(s: string): string {
  const t = s.trim()
  const fixed = NOUN[t.toLowerCase()]
  if (fixed !== undefined) return fixed
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
}

/** One effect line in a player's words: "Spell damage +20%", "Mana cost -23%". Unread shapes verbatim. */
function changeLine(line: string): string {
  const m = CHANGE.exec(line.trim())
  if (m === null) return line.trim()
  const [, verb, what, low, pct, high, rest] = m
  const sign = verb.toLowerCase() === 'increase' ? '+' : '-'
  return `${sentenceCase(what)} ${sign}${high ?? low}${pct}${rest.trimEnd()}`
}

/** `Limit Min Duration: 24s` -> 24 (seconds), or null when the line is absent. */
function limitSeconds(limits: readonly string[], name: string): number | null {
  const re = new RegExp(`^Limit ${name}:\\s*(\\d+)s`, 'i')
  for (const l of limits) {
    const m = re.exec(l)
    if (m !== null) return Number(m[1])
  }
  return null
}

/** Which spells a focus touches, by its type and duration limits: "DoTs only (24s+)", "instant only". */
function kindWords(limits: readonly string[]): string | null {
  const has = (re: RegExp): boolean => limits.some((l) => re.test(l))
  const minDur = limitSeconds(limits, 'Min Duration') ?? 0
  const instant = limitSeconds(limits, 'Max Duration') === 0
  if (has(/^Limit Type:\s*Detrimental/i)) {
    if (minDur > 0) return `DoTs only (${String(minDur)}s+)`
    return instant ? 'direct damage only' : 'detrimental only'
  }
  if (has(/^Limit Type:\s*Beneficial/i)) {
    if (instant) return 'instant only'
    return minDur > 0 ? `buffs only (${String(minDur)}s+)` : 'beneficial only'
  }
  return instant ? 'instant only' : null
}

/** The limits a player chooses a focus by, in a few words each. Exclusions are left out. */
function limitWords(limits: readonly string[]): string[] {
  const out: string[] = []
  const kind = kindWords(limits)
  if (kind !== null) out.push(kind)
  const resist = limits.map((l) => /^Limit Resist:\s*([A-Za-z]+)\s*$/i.exec(l)?.[1]).find((r) => r !== undefined)
  if (resist !== undefined) out.push(`${resist.toLowerCase()} spells only`)
  if (limits.some((l) => /^Limit Effect:\s*Summon (Skeleton )?Pet/i.test(l))) out.push('pet summons only')
  const cast = limitSeconds(limits, 'Min Casting Time')
  if (cast !== null && cast > 0) out.push(`casts of ${String(cast)}s+`)
  for (const l of limits) {
    const m = /^Limit Max Level:\s*(\d+)/i.exec(l)
    if (m !== null) out.push(`spells to L${m[1]}`)
  }
  return out
}

/** How many effect lines a summary states before it stops (a buff page can carry a dozen). */
const MAX_LINES = 3

/**
 * WHAT AN EFFECT DOES, from the spell page's effect lines (2026-12-17, a player relayed by the
 * owner: "I wanted to use it to search for specific exalts not based on item name, but based on
 * the focus type/thing"). A focus page reads `Increase Spell Damage by 1% to 20%` plus `Limit ...`
 * lines; this says "Spell damage +20%, DoTs only (24s+), spells to L60". The top of a ramp is the
 * number stated (the focus's best case, as the game's own item window shows it). A line in a shape
 * this does not read is kept as the page wrote it; no lines, no summary (`''`).
 */
export function effectSummary(lines: readonly string[] | undefined): string {
  if (lines === undefined) return ''
  const main = lines.filter((l) => l.trim() !== '' && !/^Limit\b/i.test(l.trim()))
  const limits = lines.filter((l) => /^Limit\b/i.test(l.trim()))
  if (main.length === 0) return ''
  const said = main.slice(0, MAX_LINES).map(changeLine)
  const more = main.length > MAX_LINES ? [`+${String(main.length - MAX_LINES)} more`] : []
  // Page text can carry the long dashes the app's copy never prints (AGENTS.md, no em dashes).
  return [said.join('; '), ...limitWords(limits), ...more].join(', ').replace(/\s*[\u2013\u2014]\s*/g, ' - ')
}

/**
 * What a focus does WITHOUT its level cap: "Spell damage +20%, DoTs only (24s+)". Every rank of a
 * family says the same thing but for "spells to L20 / L44 / L60", so the family's header and the
 * wanted picker state this part once (2026-12-17, owner: a collapsed family header shows the effect
 * "without the per-rank level cap").
 */
export function withoutLevelCap(does: string): string {
  return does.replace(/,\s*spells to L\d+/g, '')
}
