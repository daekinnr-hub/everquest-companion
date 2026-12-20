// shared/quests/questPageView.ts — what the quest page and its side panel draw, derived from a
// `QuestEntry`, its `QuestDetail` and the item / NPC indexes. Pure; relative imports only. Every
// helper copes with an absent detail (every field of the contract is optional).

import { factionNameKey } from '../outputs/factions'
import { factionLookup, questFactionName, squashFactionName } from './questFactionNames'
import { questGateReadingOf, type QuestGateRead } from './questFactionCon'
import type { QuestEntry } from '../types'
import { QUEST_ITEM_SOURCE_ORDER } from './types'
import type {
  QuestDetail,
  QuestFactionGate,
  QuestItemInfo,
  QuestItemNeed,
  QuestItemSourceKind,
  QuestItemSourceRow,
  QuestLoc,
  QuestNpcIndex,
  QuestStep
} from './types'
import { ITEM_SOURCE_TITLE } from './questItemTags'
import { questRankRows } from './questSourceEra'

const isVarious = (s: string): boolean => /^various$/i.test(s.trim())

function unique(names: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const n of names) {
    const t = n?.trim() ?? ''
    if (t === '' || isVarious(t) || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push(t)
  }
  return out
}

/**
 * A name the infobox really states: not a wiki user page ("User:Jaruden"), not "None", not a sentence
 * ("None, this is a Custom Quest"). The Start card says "Not stated" otherwise.
 */
export function isStatedName(s: string | undefined): s is string {
  const t = s?.trim() ?? ''
  if (t === '' || /^user:/i.test(t) || /^(none|n\/a|unknown)\b/i.test(t)) return false
  return t.split(/\s+/).length <= 7 && !/[.!?]$/.test(t)
}

/** The quest's givers, as the infobox lists them ("A, B"), a stated position dropped. */
export function questGivers(q: Pick<QuestEntry, 'giver'>): string[] {
  return unique((q.giver ?? '').replace(/\s*\([^)]*\)/g, '').split(/,\s*/)).filter(isStatedName)
}

/** The first `max` of a list unless it is expanded, and how many more there are. */
export function capList<T>(list: readonly T[], max: number, expanded: boolean): { shown: readonly T[]; more: number } {
  if (expanded || list.length <= max) return { shown: list, more: 0 }
  return { shown: list.slice(0, max), more: list.length - max }
}

/** A quest position as /loc's numbers (components/CopyLoc.tsx `LocNumbers`): y is /loc's first (north/south). */
export function questLocNumbers(loc: QuestLoc): { ns: number; ew: number; z?: number } {
  return { ns: loc.y, ew: loc.x, ...(loc.z === undefined ? {} : { z: loc.z }) }
}

/** A position in `/loc` order: "y, x" or "y, x, z". */
export function formatQuestLoc(loc: QuestLoc | undefined): string | undefined {
  if (loc === undefined) return undefined
  const parts = [loc.y, loc.x, ...(loc.z === undefined ? [] : [loc.z])]
  return parts.map((n) => String(n)).join(', ')
}

export interface QuestStart {
  zone?: string
  givers: string[]
  /** the first giver's level, as its mob page states it */
  giverLevel?: string
  /** the giver's position in `/loc` order */
  loc?: string
  /** the same position as numbers, for the click that copies its /waypoint */
  at?: QuestLoc
}

/** The giver's loc as the card prints it and as numbers. */
function startLoc(at: QuestLoc | undefined): Pick<QuestStart, 'loc' | 'at'> {
  const loc = formatQuestLoc(at)
  return loc === undefined || at === undefined ? {} : { loc, at }
}

/** Where the quest starts: the first giver's home zone (else the infobox's start zone) and its loc. */
export function questStart(q: QuestEntry, detail: QuestDetail | undefined, npcs: QuestNpcIndex): QuestStart {
  const givers = questGivers(q)
  const npc = givers[0] === undefined ? undefined : npcs[givers[0]]
  const zone = npc?.zones?.[0] ?? (isStatedName(q.startZone) ? q.startZone : undefined)
  const at = detail?.giverLoc ?? npc?.loc
  return {
    givers,
    ...(zone === undefined ? {} : { zone }),
    ...(npc?.level === undefined ? {} : { giverLevel: npc.level }),
    ...startLoc(at)
  }
}

/** The infobox's related zones, else the zones the steps name. */
export function questRelatedZones(q: QuestEntry, detail: QuestDetail | undefined): string[] {
  const listed = unique(q.relatedZones ?? [])
  return listed.length > 0 ? listed : unique((detail?.steps ?? []).map((s) => s.zone))
}

/** The infobox's related NPCs and every step NPC, at most `cap`. */
export function questRelatedNpcs(q: QuestEntry, detail: QuestDetail | undefined, cap = 14): string[] {
  return unique([...(q.relatedNpcs ?? []), ...(detail?.steps ?? []).map((s) => s.npc)]).slice(0, cap)
}

export interface QuestStepPart {
  /** absent for steps the page puts under no heading */
  part?: string
  steps: QuestStep[]
}

/** The steps in page order, grouped by part (a part keeps the place of its first step). */
export function questStepParts(steps: readonly QuestStep[] | undefined): QuestStepPart[] {
  const parts: QuestStepPart[] = []
  const byPart = new Map<string, QuestStepPart>()
  for (const s of [...(steps ?? [])].sort((a, b) => a.order - b.order)) {
    const key = s.part ?? ''
    let held = byPart.get(key)
    if (held === undefined) {
      held = s.part === undefined ? { steps: [] } : { part: s.part, steps: [] }
      byPart.set(key, held)
      parts.push(held)
    }
    held.steps.push(s)
  }
  return parts
}

/** Items an earlier step of the quest hands the player (the "From this quest" tag). */
export function itemsReceivedBefore(steps: readonly QuestStep[] | undefined, order: number): Set<string> {
  const out = new Set<string>()
  for (const s of steps ?? []) if (s.order < order) for (const r of s.receives ?? []) out.add(r)
  return out
}

export interface QuestStepsProvenance {
  /** a short caution beside the step count, when the reading changes what a player does ("May miss
   *  steps" for a walkthrough reading), or '' */
  caution: string
  /** a warning-tone note: the steps miss hand-ins the walkthrough names */
  partialNote?: string
  /** the quiet tag at the foot of the quest page when an AI reading, the owner or a game log made or
   *  changed the steps (plan D23): the label, and the hover saying at which page revision */
  tag?: { label: string; hover: string }
  /** the quiet foot line: where the steps came from, or '' */
  foot: string
}

/** The revision an override was read at (plan F4.8): `reviewRev`, else the page's own. */
const revOf = (detail: QuestDetail): string => String(detail.reviewRev ?? detail.pageRev ?? '?')

const TAG_LABEL = { ai: 'AI enhanced', owner: 'Set by hand', log: 'From a game log' } as const

const tagHover = (from: keyof typeof TAG_LABEL, rev: string): string =>
  from === 'ai' ? `Steps read by AI from the wiki page at revision ${rev}.` : from === 'owner' ? `Steps set by hand from play, against the wiki page at revision ${rev}.` : `Steps read from a game log, against the wiki page at revision ${rev}.`

/**
 * Where a quest's steps came from, said honestly and quietly (plan D6 as amended by D23, D16, F4.8):
 * nothing in the header but a caution that changes what a player does (a walkthrough reading may miss
 * steps; the walkthrough names more hand-ins than the steps cover); the source itself is a quiet foot
 * line, and an AI / owner / log reading a small tag whose hover names the page revision.
 */
export function questStepsProvenance(detail: QuestDetail | undefined): QuestStepsProvenance {
  const partial = detail?.stepsPartial === true ? { partialNote: 'The walkthrough names more hand-ins than these steps cover: check the wiki page.' } : {}
  switch (detail?.stepsFrom) {
    case 'checklist':
    case 'walkthrough': {
      const tag = detail.reviewRev === undefined ? {} : { tag: { label: TAG_LABEL.ai, hover: `Some details read by AI from the wiki page at revision ${String(detail.reviewRev)}.` } }
      const walk = detail.stepsFrom === 'walkthrough'
      return { caution: walk ? 'May miss steps' : '', foot: walk ? 'Steps read from the wiki walkthrough.' : "Steps from the wiki page's checklist.", ...partial, ...tag }
    }
    case 'ai':
    case 'owner':
    case 'log':
      return { caution: '', foot: '', tag: { label: TAG_LABEL[detail.stepsFrom], hover: tagHover(detail.stepsFrom, revOf(detail)) }, ...partial }
    default:
      return { caution: '', foot: '', ...partial }
  }
}

/** What a quest with no steps is handed: the page's hand-ins, else the required items not merely mentioned. */
export function questHandIns(q: QuestEntry, detail: QuestDetail | undefined): QuestItemNeed[] {
  if (detail?.handIns !== undefined && detail.handIns.length > 0) return detail.handIns
  const mentioned = new Set(detail?.mentioned ?? [])
  return (q.requiredItems ?? []).filter((n) => !mentioned.has(n)).map((item) => ({ item }))
}

// ---- factions ---------------------------------------------------------------------------------

/** The game's standing words, hostile first; index = rank. */
const STANDINGS = ['scowls', 'threatening', 'dubious', 'apprehensive', 'indifferent', 'amiable', 'kindly', 'warmly', 'ally']

/** A standing word's rank (`amiably` and `amiable` alike), or -1 when the word is not a standing. */
export function standingRank(word: string | undefined): number {
  const w = (word ?? '').trim().toLowerCase()
  return STANDINGS.indexOf(w === 'amiably' ? 'amiable' : w)
}

/** The player's standing with a faction, matched on the faction join key. */
export function standingFor(standings: Readonly<Record<string, string>>, faction: string | undefined): string | undefined {
  return factionLookup(standings, faction)
}

/** The export's raw points for a faction (`QuestEvidence.standingPoints`), matched as `standingFor` matches. */
export function standingPointsFor(points: Readonly<Record<string, number>> | undefined, faction: string | undefined): number | undefined {
  return points === undefined ? undefined : factionLookup(points, faction)
}

/**
 * What the Factions tab should search for when a quest names a faction: the dump's own spelling when
 * the dump holds it (matched as `standingFor` matches), else the page's name through the alias table.
 */
export function factionSearchName(standings: Readonly<Record<string, string>>, faction: string): string {
  const key = factionNameKey(faction)
  for (const name of Object.keys(standings)) if (factionNameKey(name) === key) return name
  const squashed = squashFactionName(questFactionName(faction))
  for (const name of Object.keys(standings)) if (squashFactionName(questFactionName(name)) === squashed) return name
  return questFactionName(faction)
}

/** A faction gate the page states, as the gate reads (`QuestGateRead`: met / not met / unknown, the player's word,
 *  the player's side in words, whether a /con or a tick makes it sure). */
export type QuestGateRow = { gate: QuestFactionGate } & QuestGateRead

/** Reads a gate the page states: `questGateReadingOf` (questFactionCon.ts), the graph's gate node when it has one. */
export type QuestGateReader = (gate: QuestFactionGate) => QuestGateRead

/** The quest's faction gates (infobox rows first, then the steps'), each read by `read`: by default the one gate
 *  rule on `standings` alone; the panel passes the graph's and the evidence's reader, so a row says what its node says. */
export function questGateRows(detail: QuestDetail | undefined, standings: Readonly<Record<string, string>>, read: QuestGateReader = questGateReadingOf({ standings })): QuestGateRow[] {
  const gates = [...(detail?.factionGates ?? []), ...(detail?.steps ?? []).flatMap((s) => (s.gate === undefined ? [] : [s.gate]))]
  const seen = new Set<string>()
  const out: QuestGateRow[] = []
  for (const gate of gates) {
    const key = `${(gate.faction ?? '').toLowerCase()}|${gate.standing.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ gate, ...read(gate) })
  }
  return out
}

export interface QuestReceiptRow {
  name: string
  up: boolean
  /** signed, only when the page stated a number (a plan: the sum, only when every quest states one) */
  amount?: number
  have?: string
  /** a plan of several quests: each quest's own amount, in plan order */
  by?: { page: string; amount?: number }[]
}

/** The page's faction receipt, raises first, each with the player's standing. */
export function questReceiptRows(q: QuestEntry, standings: Readonly<Record<string, string>>): QuestReceiptRow[] {
  const hits = q.factions ?? []
  return [...hits.filter((h) => h.up), ...hits.filter((h) => !h.up)].map((h) => {
    const have = standingFor(standings, h.name)
    return { name: h.name, up: h.up, ...(h.amount === undefined ? {} : { amount: h.amount }), ...(have === undefined ? {} : { have }) }
  })
}

/** How many receipt rows the Factions panel lists before "Show all N" (a plan's list runs long). */
export const QUEST_RECEIPT_TOP = 10

const factionKey = (name: string): string => squashFactionName(questFactionName(name))

/**
 * The receipts of one quest or a whole plan as ONE list (owner, 2026-12-05: the quest page's Factions panel
 * is the base for both pages): a faction several quests move the same way is one row, its amounts summed
 * when every quest states one, each quest's own amount kept in `by` (two or more quests only). Raises first.
 */
export function questPlanReceiptRows(quests: readonly QuestEntry[], standings: Readonly<Record<string, string>>): QuestReceiptRow[] {
  const rows = new Map<string, QuestReceiptRow & { by: { page: string; amount?: number }[] }>()
  for (const q of quests) {
    for (const r of questReceiptRows(q, standings)) {
      const key = `${r.up ? '+' : '-'}${factionKey(r.name)}`
      const row = rows.get(key) ?? { ...r, by: [] }
      row.by.push({ page: q.page, ...(r.amount === undefined ? {} : { amount: r.amount }) })
      rows.set(key, row)
    }
  }
  return [...rows.values()].map(({ by, amount: _a, ...row }) => {
    const known = by.every((b) => b.amount !== undefined)
    const sum = by.reduce((t, b) => t + (b.amount ?? 0), 0)
    return { ...row, ...(known ? { amount: sum } : {}), ...(quests.length > 1 ? { by } : {}) }
  })
}

/** A plan's faction gates: each faction and standing once (the first quest's words), with the quests asking it. */
export function questPlanGateRows(quests: readonly QuestEntry[], details: Readonly<Record<string, QuestDetail | undefined>>, standings: Readonly<Record<string, string>>, read?: QuestGateReader): (QuestGateRow & { pages: string[] })[] {
  const out = new Map<string, QuestGateRow & { pages: string[] }>()
  for (const q of quests) {
    for (const row of questGateRows(details[q.page], standings, read)) {
      const key = `${factionKey(row.gate.faction ?? '')}|${row.gate.standing.toLowerCase()}`
      const had = out.get(key)
      if (had === undefined) out.set(key, { ...row, pages: [q.page] })
      else if (!had.pages.includes(q.page)) had.pages.push(q.page)
    }
  }
  // not met first, then unknown, then met: what holds the player back leads
  const rank = (m: boolean | null): number => (m === false ? 0 : m === null ? 1 : 2)
  return [...out.values()].sort((a, b) => rank(a.met) - rank(b.met))
}

export interface QuestFactionsPanel {
  receipt: QuestReceiptRow[]
  gates: (QuestGateRow & { pages: string[] })[]
  /** the needs not met: drawn under the folded header too (owner, 2026-12-02: needs "VERY obvious") */
  unmet: (QuestGateRow & { pages: string[] })[]
  /** the needs listed one per line: not met and unknown (owner, 2026-12-03: "don't show things we need that we
   *  already meet"; 2026-12-05: "lets try it your way") */
  listed: (QuestGateRow & { pages: string[] })[]
  /** the needs already met (as the gate reads: a /con, a tick, or the export's points): one "and N met" line, named in its hover */
  met: (QuestGateRow & { pages: string[] })[]
  /** the folded header's words (`questFactionsSummary`) */
  summary: { text: string; unmet: boolean }
}

/** Everything the Factions panel draws, for one quest or a plan (QuestFactCards.tsx, both pages). `read`: the gate
 *  reader (`questGateReadingOf` on the graph on screen), so the met / not met split is the nodes'. */
export function questFactionsPanel(quests: readonly QuestEntry[], details: Readonly<Record<string, QuestDetail | undefined>>, standings: Readonly<Record<string, string>>, o: { ignored: (faction: string) => boolean; read?: QuestGateReader }): QuestFactionsPanel {
  const { ignored, read } = o
  const receipt = questPlanReceiptRows(quests, standings)
  const gates = questPlanGateRows(quests, details, standings, read)
  return { receipt, gates, unmet: gates.filter((g) => g.met === false), listed: gates.filter((g) => g.met !== true), met: gates.filter((g) => g.met === true), summary: questFactionsSummary(receipt, gates, ignored) }
}

/** The line that stands for the needs already met: "and 2 met" under listed needs, "All 2 met" when none is listed. */
export function questMetNeedsLine(met: number, listed: number): string {
  if (met === 0) return ''
  return listed > 0 ? `and ${String(met)} met` : `All ${String(met)} met`
}

/**
 * The folded Factions panel's header words (coordinator's idea, 2026-12-02, so a folded panel never
 * hides what matters): needs not met first ("2 needs not met", `unmet` set), else how many factions it
 * lowers that the player cares about ("lowers 3"), else how many lines it holds ("9"), else ''.
 */
export function questFactionsSummary(receipt: readonly QuestReceiptRow[], gates: readonly QuestGateRow[], ignored: (faction: string) => boolean): { text: string; unmet: boolean } {
  const unmet = gates.filter((g) => g.met === false).length
  if (unmet > 0) return { text: `${String(unmet)} ${unmet === 1 ? 'need' : 'needs'} not met`, unmet: true }
  const lowers = receipt.filter((r) => !r.up && !ignored(r.name)).length
  if (lowers > 0) return { text: `lowers ${String(lowers)}`, unmet: false }
  const all = receipt.length + gates.length
  return { text: all > 0 ? String(all) : '', unmet: false }
}

// ---- item sources -----------------------------------------------------------------------------

export interface QuestSourceGroup {
  kind: QuestItemSourceKind
  title: string
  rows: QuestItemSourceRow[]
  /** sources our data holds beyond the rows listed */
  more: number
}

/** An item's sources grouped by kind, in the fixed order. */
export function questItemSourceGroups(info: QuestItemInfo | undefined): QuestSourceGroup[] {
  if (info === undefined) return []
  const out: QuestSourceGroup[] = []
  for (const kind of QUEST_ITEM_SOURCE_ORDER) {
    const rows = questRankRows(info.sources.filter((s) => s.kind === kind))
    const total = Math.max(info.counts?.[kind] ?? 0, rows.length)
    if (total === 0 && !(kind === 'crafted' && info.recipe !== undefined)) continue
    out.push({ kind, title: ITEM_SOURCE_TITLE[kind], rows, more: total - rows.length })
  }
  return out
}

/** What a say line copies: the game command (questSay.ts, the one builder). */
export { questSayCommand } from './questSay'
