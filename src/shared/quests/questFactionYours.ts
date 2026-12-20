// shared/quests/questFactionYours.ts — the character's own standing beside each "Raises X" / "Lowers X"
// line of a step's "Faction and danger" section (owner 2026-12-07: "can we list our current faction next
// to this?", sketched "Raises Keepers of the Art (+5)  yours [-348 / 2000]", "yours [max]",
// "Lowers The Dead (-1)  yours (-2000)").
//
// THE STANDING IS THE FACTIONS TAB'S LIVE ONE: its rows (factions/useFactionRows.ts: the export's number
// corrected by the log's faction lines since, pinned by a cap line), found by the page's spelling through
// `factionLookup` (the join key, then past spelling and the committed aliases), the one lookup every quest
// faction read goes through. Pure; the panel (QuestPanelMarks.tsx) hands in the rows and the age wording.
//
// COLOUR is whether the change helps: a raise is good (green at the cap too, the owner's sketch); a lower
// is bad when a gate in the graph needs that faction, a warning when the graph raises it at another step
// or the character is at its cap, plain otherwise (an ignored faction, or one already at the floor).

import { factionLookup, sameFaction } from './questFactionNames'
import type { QuestGraph } from './questGraphTypes'
import { questPointsWords } from './questFactionCon'

/** The scale's floor: every faction export row measured stops at -2000 (outputs/factions.ts). */
export const QUEST_FACTION_FLOOR = -2000

/** The slice of a Factions tab row (`FactionRowVm`) this reads. */
export interface QuestYoursRow {
  name: string
  /** the LIVE standing: the export's number corrected by the log since */
  standing: number
  /** the faction's own ceiling */
  cap: number
  /** what the log moved since the export */
  drift: number
  /** false when the log could not reach back to the export */
  exact: boolean
  /** the /con word the number most plausibly means ("kindly") */
  label: string
}

export type QuestYoursTone = 'good' | 'bad' | 'warn' | 'plain'

export interface QuestYours {
  /** "yours -348 / 2000", "yours max", "yours min", "yours ?" */
  text: string
  tone: QuestYoursTone
  /** the hover */
  title: string
  state: 'max' | 'min' | 'mid' | 'unknown'
}

export interface QuestYoursInput {
  faction: string
  /** a raise (true) or a lower */
  up: boolean
  /** the Factions tab's row for the faction, `questYoursRowFor` */
  row: QuestYoursRow | undefined
  /** a faction export is loaded at all (no row then means the export lacks this faction) */
  hasExport: boolean
  /** lowers: the standing a gate in the same graph needs with this faction */
  neededAt?: string
  /** lowers: another step of the graph raises this faction */
  raisedElsewhere?: boolean
  /** lowers: the player marked this faction don't care */
  ignored?: boolean
  /** when the export was written (epoch ms) */
  exportAt?: number
  /** "1 day ago" for an epoch-ms time; '' when unknown */
  age: (ts: number) => string
}

/** The row for a page's spelling of a faction, matched as every quest faction lookup matches. */
export function questYoursRowFor<T extends { name: string }>(rows: readonly T[] | null | undefined, faction: string): T | undefined {
  if (rows === null || rows === undefined || rows.length === 0) return undefined
  return factionLookup(Object.fromEntries(rows.map((r) => [r.name, r])), faction)
}

/** Some step of the graph raises `faction` (matched past spelling): a lower on it works against the plan. */
export function questGraphRaises(g: Pick<QuestGraph, 'nodes'>, faction: string): boolean {
  return g.nodes.some((n) => n.factions?.some((f) => f.up && sameFaction(f.faction, faction)) === true)
}

/** Where a standing sits: at the faction's cap, at the scale's floor, or between. */
export function questYoursState(row: Pick<QuestYoursRow, 'standing' | 'cap'>): 'max' | 'min' | 'mid' {
  if (row.standing >= row.cap) return 'max'
  if (row.standing <= QUEST_FACTION_FLOOR) return 'min'
  return 'mid'
}

const signed = (n: number): string => (n > 0 ? `+${String(n)}` : String(n))

/** The hover's second line: the export's age and what the log moved since. */
function sourceWords(row: QuestYoursRow, x: Pick<QuestYoursInput, 'exportAt' | 'age'>): string {
  const age = x.exportAt === undefined ? '' : x.age(x.exportAt)
  const from = age === '' ? 'From your faction export' : `From your faction export (${age})`
  const moved = row.drift === 0 ? '' : `, ${signed(row.drift)} from your log since`
  const gap = row.exact ? '' : '; your log may not reach back to the export, so it may be off'
  return `${from}${moved}${gap}.`
}

function toneOf(x: QuestYoursInput, state: QuestYours['state']): QuestYoursTone {
  if (state === 'unknown') return 'plain'
  if (x.up) return 'good'
  if (x.ignored === true || state === 'min') return 'plain'
  if (x.neededAt !== undefined) return 'bad'
  return x.raisedElsewhere === true || state === 'max' ? 'warn' : 'plain'
}

/** Why a lower's colour is what it is, for the hover; '' when plain. */
function toneWhy(x: QuestYoursInput, tone: QuestYoursTone, state: QuestYours['state']): string {
  if (x.up || tone === 'plain') return ''
  if (tone === 'bad') return `\nA step of this plan needs ${x.faction} ${x.neededAt ?? ''}.`
  return state === 'max' ? '\nYou are at max: this takes you off it.' : '\nAnother step of this plan raises it.'
}

/** The character's standing beside one Raises / Lowers line. */
export function questFactionYours(x: QuestYoursInput): QuestYours {
  const row = x.row
  if (row === undefined) {
    const why = x.hasExport ? `Your faction export has no row for ${x.faction}` : 'No faction export is loaded'
    return { text: 'yours ?', tone: 'plain', state: 'unknown', title: `${why}: type /outputfile faction in game.` }
  }
  const state = questYoursState(row)
  const text = state === 'max' ? 'yours max' : state === 'min' ? 'yours min' : `yours ${String(row.standing)} / ${String(row.cap)}`
  const where = state === 'max' ? 'At the max for this faction' : state === 'min' ? 'At the floor' : `${String(row.cap - row.standing)} to max (${String(row.cap)})`
  const tone = toneOf(x, state)
  return { text, tone, state, title: `${row.name}: ${questPointsWords(row.standing, row.label)}\n${where}. ${sourceWords(row, x)}${toneWhy(x, tone, state)}` }
}
