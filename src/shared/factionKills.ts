// shared/factionKills.ts — the Factions tab's KILLS: the mobs whose kill raises a faction, read against the
// player's own standings, and folded into families (owner, 2026-12-04: "I also think that we need to group
// things like 'Kobolds' and if they want to they can expand that further into which specific ones but who
// wants to see 89-200 mobs at once and get overwhelmed?"). Pure: FactionKillsSection.tsx draws what this returns.
//
// THE SOURCE is the one reading of the mob pages' faction lines (quests/questFactionRaise.ts `RaiseKill`),
// ranked by the same rule as the Quests tab's "How to raise" fold (`byRaiseBest`: costing nothing first, then
// the biggest gain, then the lowest level). What differs is what a COST is. There it is a faction the plan
// needs; here it is a faction the player CARES about: one the faction dump lists, not marked Ignore, and not
// already at the bottom (-2000), because a loss on any other one changes nothing the player can feel. That
// rule (`careReader`) is the ONE "No loss I care about" predicate on the tab: the quests' receipts and the
// switch read it too (features/factions/factionCare.ts, owner via the coordinator, 2026-12-04).
//
// THE FAMILY is the mob page's `|race` (data/eqlegends/mobRaces.json, scripts/gen-mob-races.mts). Measured on
// 2026-12-04 over the in-era mobs whose kill raises a faction: 3,383 of the 3,427 mobs with a faction line
// state a race, and it gives the families a player names: Heretics' 90 kills are Kobolds 51, Erudin Citizens
// 22, Erudites 14, Humans 2, Skeletons 1; King Ak`Anon's 10 are Minotaurs 5, Gnomes 2 and three of one each.
// The race spellings the wiki varies are folded (`Skeleton New` / `Skeleton Classic`, `Lizard Man` /
// `Lizardman`, `Old Froglok Ghoul`), and a value that is no race (`?`, `Various`, `High Elf OR Dark Elf`)
// is none. A mob with no race is a family of one, under its own name: a name stem ("a kobold scout" ->
// kobold) was weighed and left, because the noun sits in a different place in nearly every name ("a highland
// kobold", "a kobold scout", "Sentinel Adrial"), and a guessed family would put mobs together on a word.

import type { MobFactionHit } from './mobFactionAmounts'
import { byRaiseBest, levelSpan, onePerName, type RaiseKill } from './quests/questFactionRaise'
import { factionNameKey } from './outputs/factions'
import { factionSquash, isIgnored } from './quests/questMarks'
import type { SortValue } from './tableSort'
import type { WaySeen } from './factionWays'

/** The bottom of the scale: a faction there cannot fall further, so a loss on it costs nothing. */
const FLOOR = -2000

/** One row of the faction dump, as the care reading needs it. */
export interface CareRow {
  name: string
  /** `factionNameKey(name)`, the key the Ignore marks use */
  key: string
  standing: number
}

/** What a loss on one faction means to the player: a cost they feel, or nothing (and why). */
export interface Care {
  tone: 'loss' | 'mute'
  why: string
  /** on a loss you feel: the points the faction has above the floor, the most a run can cost it (factionWays.ts) */
  room?: number
}

/** What a loss on a faction (any spelling) means to the player: `careReader`'s answer. */
export type CareOf = (faction: string) => Care

/** The care reading over the dump and the Ignore marks: a function of a faction name in any spelling. A mark
 *  counts past spelling (the Quests tab's `isIgnored`) and under the dump row's own key. */
export function careReader(rows: readonly CareRow[], ignored: ReadonlySet<string>): CareOf {
  const bySquash = new Map(rows.map((r) => [factionSquash(r.name), r]))
  return (faction) => {
    const row = bySquash.get(factionSquash(faction))
    if (isIgnored(ignored, faction) || (row !== undefined && ignored.has(row.key))) return { tone: 'mute', why: 'marked Ignore' }
    if (row === undefined) return { tone: 'mute', why: 'not in your faction dump' }
    if (row.standing <= FLOOR) return { tone: 'mute', why: 'already at the bottom (-2000)' }
    return { tone: 'loss', why: `you: ${String(row.standing)}`, room: row.standing - FLOOR }
  }
}

/** One other faction a kill moves: a gain, a loss you care about, or a loss that costs you nothing. */
export interface KillSide {
  faction: string
  /** `factionNameKey(faction)`: what an Ignore click on it flips (the receipts' key) */
  key: string
  /** "+10", "−30..−10", "−?", a trailing "?" when the page marks it a guess */
  words: string
  /** the amounts the page states, low to high (signed); absent when it states none */
  span?: { lo: number; hi: number }
  tone: 'gain' | 'loss' | 'mute'
  /** the hover: why a loss is muted, or your standing on one that is not */
  why: string
}

/** One faction a family moves: how many of its mobs move it, and the amounts across them. */
export interface FamilySide {
  faction: string
  key: string
  tone: KillSide['tone']
  /** the one amount every mob states ("−30"), the range across them ("−30..−5"), or the sign and "?" */
  words: string
  mobs: number
}

/** One mob on the Kills table. */
export interface FactionKill extends Omit<RaiseKill, 'hits'> {
  /** the highest level the page states; null when it states none */
  hi: number | null
  /** EVERY other faction it moves, in a quest receipt's order: the gains, then the losses, each in page order */
  sides: KillSide[]
  /** how many of its losses land on a faction you care about */
  losses: number
  /** what the player's own log saw of this kill raising the faction (shared/factionLogWays.ts) */
  seen?: WaySeen
  /** no wiki page lists it: only the player's log saw the kill raise the faction */
  logOnly?: true
}

const signed = (n: number): string => (n > 0 ? `+${String(n)}` : n < 0 ? `−${String(-n)}` : '0')

/** A side hit in words, signed with the minus sign the receipts use. */
function hitWords(hit: MobFactionHit): string {
  const guess = hit.unconfirmed === true ? '?' : ''
  if (hit.min === undefined || hit.max === undefined) return (hit.side === 'raises' ? '+?' : '−?') + guess
  const lo = Math.min(hit.min, hit.max)
  const hi = Math.max(hit.min, hit.max)
  return (lo === hi ? signed(lo) : `${signed(lo)}..${signed(hi)}`) + guess
}

/** A receipt's order (owner, 2026-12-04: list every faction "like quests do"): gains first, then losses. */
const gainsFirst = (a: { tone: KillSide['tone'] }, b: { tone: KillSide['tone'] }): number => Number(a.tone !== 'gain') - Number(b.tone !== 'gain')

function sidesOf(k: RaiseKill, care: (faction: string) => Care): KillSide[] {
  return k.hits
    .map(({ faction, hit }): KillSide => {
      const base = {
        faction,
        key: factionNameKey(faction),
        words: hitWords(hit),
        ...(hit.min === undefined || hit.max === undefined ? {} : { span: { lo: Math.min(hit.min, hit.max), hi: Math.max(hit.min, hit.max) } })
      }
      if (hit.side === 'raises') return { ...base, tone: 'gain', why: 'also raised' }
      const c = care(faction)
      return { ...base, tone: c.tone, why: c.why }
    })
    .sort(gainsFirst)
}

/** Where the "Around my level" switch is remembered (a promise to every install: never rename). */
export const AROUND_LEVEL_KEY = 'eq.factions.aroundLevel'

/** The stored switch read back: on only when it was stored on; anything else (nothing, junk) is the default, off. */
export function aroundOnOf(raw: string | null): boolean {
  return raw === 'on'
}

/** What narrows the list: the "No loss I care about" switch and the "Around my level" range. */
export interface KillFilters {
  clean: boolean
  /** null: every level. A mob whose page states no level is never set aside (absent is not out of range). */
  around: { lo: number; hi: number } | null
}

function inRange(level: string | undefined, around: KillFilters['around']): boolean {
  const span = levelSpan(level)
  return around === null || span === null || (span.hi >= around.lo && span.lo <= around.hi)
}

/** The kills that raise one faction, best first, one row per name, after the filters. */
export function factionKillRows(kills: readonly RaiseKill[], care: (faction: string) => Care, f: KillFilters): FactionKill[] {
  const rows = kills
    .filter((k) => inRange(k.level, f.around))
    .map((k): FactionKill => {
      const { hits: _hits, ...rest } = k
      const sides = sidesOf(k, care)
      return { ...rest, hi: levelSpan(k.level)?.hi ?? null, sides, losses: sides.filter((s) => s.tone === 'loss').length }
    })
  const best = onePerName([...rows].sort((a, b) => byRaiseBest({ ...a, costs: a.losses }, { ...b, costs: b.losses })))
  return f.clean ? best.filter((k) => k.losses === 0) : best
}

/** How many rows `factionKillRows` would give, without building them: what every closed row shows, so the
 *  whole table's counts stay cheap when a mark or a switch moves. A name counts once, when any page of it passes. */
export function factionKillCount(kills: readonly RaiseKill[], care: (faction: string) => Care, f: KillFilters): number {
  const names = new Set<string>()
  for (const k of kills) {
    if (!inRange(k.level, f.around)) continue
    if (f.clean && k.hits.some((h) => h.hit.side === 'lowers' && care(h.faction).tone === 'loss')) continue
    names.add(k.mob.toLowerCase())
  }
  return names.size
}

/** A family of kills: one row on the table, its mobs behind the expand. */
export interface KillGroup {
  key: string
  /** "Kobolds", "Erudin Citizens"; a family of one with no race is the mob's own name */
  label: string
  /** false for a mob with no race on record (a family of one) */
  byRace: boolean
  /** best first */
  kills: FactionKill[]
  /** the best kill's gain: the biggest one that costs nothing you care about, when there is one */
  gain: string
  gainRank: number
  /** the best kill costs nothing you care about */
  clean: boolean
  /** the level range the pages state; null when none states one */
  lo: number | null
  hi: number | null
  /** the zones, in best-first order, each once */
  zones: string[]
  /** EVERY other faction the family moves, with how many of its mobs move it: the gains, then the losses,
   *  each most mobs first */
  sides: FamilySide[]
  /** how many factions you care about the family lowers */
  losses: number
}

/** A `|race` value that names no race. */
const NO_RACE = /\?|^(various|varies|unknown|none)$|\bor\b/i
/** Spelling variants the wiki uses for one race. */
const RACE_ALIAS: Readonly<Record<string, string>> = { hman: 'human' }

/** A race shown and keyed without the wiki's model tags ("Skeleton New", "Old Froglok Ghoul"). */
function raceShown(race: string): string {
  return race.replace(/\s+(new|classic)$/i, '').replace(/^old\s+/i, '').replace(/\s+/g, ' ').trim()
}

/** The family key of a race, or null for a value that is no race. */
export function raceFamilyKey(race: string | undefined): string | null {
  if (race === undefined || NO_RACE.test(race.trim()) || race.trim() === '') return null
  const k = raceShown(race).toLowerCase().replace(/[\s-]+/g, '')
  return RACE_ALIAS[k] ?? k
}

/** Words whose plural is the word itself. */
const SAME_PLURAL = new Set(['fish', 'kerra', 'goo', 'undead', 'sheep', 'cyclops', 'humanoid', 'shir'])

/** "Kobold" -> "Kobolds", "Dark Elf" -> "Dark Elves", "Lizard Man" -> "Lizard Men", "Freeport Guards" stays. */
export function familyLabel(race: string): string {
  const shown = raceShown(race)
  const m = /^(.*?)([A-Za-z']+)$/.exec(shown)
  if (m === null) return shown
  const [, head = '', last = ''] = m
  const low = last.toLowerCase()
  const plural = (): string => {
    if (SAME_PLURAL.has(low) || low.endsWith('s')) return last
    if (/(?<!hu)man$/.test(low)) return `${last.slice(0, -3)}${last.slice(-3, -2)}en`
    if (/(elf|dwarf|wolf)$/.test(low)) return `${last.slice(0, -1)}ves`
    if (/(x|ch|sh)$/.test(low)) return `${last}es`
    if (/[^aeiou]y$/.test(low)) return `${last.slice(0, -1)}ies`
    return `${last}s`
  }
  return head + plural()
}

interface Draft {
  key: string
  byRace: boolean
  spellings: Map<string, number>
  kills: FactionKill[]
}

/** The most common spelling of a family's race, for its label. */
function topSpelling(spellings: ReadonlyMap<string, number>): string {
  let best = ''
  let n = 0
  for (const [s, c] of spellings) if (c > n) [best, n] = [s, c]
  return best
}

/** The level range a family's pages state; nulls when none states one. */
function levelRange(kills: readonly FactionKill[]): { lo: number | null; hi: number | null } {
  const stated = kills.filter((k) => k.lo !== Number.MAX_SAFE_INTEGER)
  if (stated.length === 0) return { lo: null, hi: null }
  return { lo: Math.min(...stated.map((k) => k.lo)), hi: Math.max(...stated.map((k) => k.hi ?? k.lo)) }
}

/** Every other faction a family moves, with how many of its mobs move it: losses you care about first. */
/** The amount a family moves one faction by: the one every mob states, the range across them, or the sign and "?". */
function familyWords(sides: readonly KillSide[]): string {
  const words = new Set(sides.map((s) => s.words))
  const [only] = words
  if (words.size === 1 && only !== undefined) return only
  const spans = sides.flatMap((s) => (s.span === undefined ? [] : [s.span]))
  const up = sides[0]?.tone === 'gain'
  if (spans.length < sides.length) return up ? '+?' : '−?'
  return hitWords({ side: up ? 'raises' : 'lowers', min: Math.min(...spans.map((x) => x.lo)), max: Math.max(...spans.map((x) => x.hi)) })
}

function familySides(kills: readonly FactionKill[]): FamilySide[] {
  const by = new Map<string, KillSide[]>()
  // each faction once per mob: a page that lists one faction twice is still one mob that moves it
  for (const s of kills.flatMap((k) => [...new Map(k.sides.map((x) => [`${x.tone}:${factionSquash(x.faction)}`, x])).values()])) {
    const at = `${s.tone}:${factionSquash(s.faction)}`
    const list = by.get(at)
    if (list === undefined) by.set(at, [s])
    else list.push(s)
  }
  return [...by.values()]
    .flatMap((list): FamilySide[] => {
      const first = list[0]
      return first === undefined ? [] : [{ faction: first.faction, key: first.key, tone: first.tone, words: familyWords(list), mobs: list.length }]
    })
    .sort((a, b) => gainsFirst(a, b) || b.mobs - a.mobs || a.faction.localeCompare(b.faction))
}

function finishGroup(d: Draft): KillGroup {
  const first = d.kills[0]
  const sides = familySides(d.kills)
  return {
    key: d.key,
    label: d.byRace ? familyLabel(topSpelling(d.spellings)) : (first?.mob ?? d.key),
    byRace: d.byRace,
    kills: d.kills,
    gain: first?.gain ?? '+?',
    gainRank: first?.gainRank ?? -1,
    clean: (first?.losses ?? 0) === 0,
    ...levelRange(d.kills),
    zones: [...new Set(d.kills.flatMap((k) => (k.zone === undefined ? [] : [k.zone])))],
    sides,
    losses: sides.filter((s) => s.tone === 'loss').length
  }
}

/** Families first by their best kill (costing nothing you care about, then gain), then the lowest level, then the name. */
function byGroupBest(a: KillGroup, b: KillGroup): number {
  return Number(b.clean) - Number(a.clean) || b.gainRank - a.gainRank || (a.lo ?? Number.MAX_SAFE_INTEGER) - (b.lo ?? Number.MAX_SAFE_INTEGER) || a.label.localeCompare(b.label)
}

/**
 * The kills folded into families by race (`raceOf`: page title -> the page's `|race`), each family best
 * first inside and the families best first. `kills` comes best first from `factionKillRows`.
 */
export function groupKills(kills: readonly FactionKill[], raceOf: ReadonlyMap<string, string>): KillGroup[] {
  const drafts = new Map<string, Draft>()
  for (const k of kills) {
    const race = raceOf.get(k.page)
    const fam = raceFamilyKey(race)
    const key = fam === null ? `mob:${k.mob.toLowerCase()}` : `race:${fam}`
    let d = drafts.get(key)
    if (d === undefined) {
      d = { key, byRace: fam !== null, spellings: new Map(), kills: [] }
      drafts.set(key, d)
    }
    d.kills.push(k)
    if (fam !== null && race !== undefined) d.spellings.set(raceShown(race), (d.spellings.get(raceShown(race)) ?? 0) + 1)
  }
  return [...drafts.values()].map(finishGroup).sort(byGroupBest)
}

/** The Kills table's columns: the families' (`group`) and the mobs' inside one (`mob`). */
export type KillGroupColumn = 'gain' | 'group' | 'mobs' | 'level' | 'zones' | 'sides'
export type KillColumn = 'gain' | 'mob' | 'level' | 'zone' | 'spot' | 'sides'

/** What a family row sorts by under each header (the shared `sortByColumn`). */
export function killGroupSortValue(g: KillGroup, col: KillGroupColumn): SortValue {
  if (col === 'gain') return g.gainRank
  if (col === 'group') return g.label
  if (col === 'mobs') return g.kills.length
  if (col === 'level') return g.lo
  if (col === 'zones') return g.zones[0]
  return g.losses
}

/** What a mob row sorts by under each header. */
export function killSortValue(k: FactionKill, col: KillColumn): SortValue {
  if (col === 'gain') return k.gainRank
  if (col === 'mob') return k.mob
  if (col === 'level') return k.lo === Number.MAX_SAFE_INTEGER ? null : k.lo
  if (col === 'zone') return k.zone
  if (col === 'spot') return k.loc === undefined ? null : k.loc.ns
  return k.losses
}
