// shared/quests/questMarks.ts — what a step costs and needs in faction, and the danger the page states
// (plan D20: "I need to know at each Kill or hand-in if I'm going to NEED faction or HURT my faction for
// that step ... It needs to be VERY obvious"). Pure: the graph node, the list row, the panel and the
// quest overlay (D30) all read these, so they never disagree.
//
//   needs   the standing the step needs (its gate kids, from `QuestStep.gate`), met / not met / unknown
//           by the player's own standing (the faction dump)
//   hurts   each faction the step lowers (`QuestStep.factions`, up false); `neededAt` when a gate
//           elsewhere in the same graph (the quest or the whole plan) needs that faction
//   helps   each faction the step raises
//   danger  `QuestStep.warn`, the page's own words
//   note    `QuestStep.note`, a plain tip the page states (no danger): a small neutral "i", in words
//           in the hovers and the panel; never highlighted, no bar, no stripe, never counted as marked
//
// IGNORED FACTIONS (plan D32: "some factions don't matter, like vox/naggy"): the player's don't-care
// marks, the Factions tab's own set (keyed by `factionNameKey`). A loss on one stays a mark, flagged
// `ignored`, so it is still said (dimmed, "(ignored)"), but it is not loud, not in "This plan lowers"
// and not a faction-order conflict. A NEED is never ignored; raises are unchanged.
//
// A mark appears only when the data is there: no `factions`, no `warn`, no gate, no mark.

import type { QuestEntry, QuestFactionHit } from '../types'
import { factionNameKey } from '../outputs/factions'
import { questFactionName, squashFactionName } from './questFactionNames'
import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { questConMeets, questGateYou } from './questFactionCon'
import { standingFor } from './questPageView'
import { standingRank } from './questState'
import type { QuestCon, QuestDetailIndex } from './types'

export type QuestNeedState = 'met' | 'unmet' | 'unknown'

export interface QuestNeedMark {
  /** absent when the page names no faction ("requires Amiable") */
  faction?: string
  standing: string
  /** the player's standing, from the faction dump (an estimate from `points`) */
  mine?: string
  /** the export's raw points, before race, class, deity and illusion */
  points?: number
  /** the player's newest /con of the gated NPC: when present it decides `state` */
  con?: QuestCon
  state: QuestNeedState
  /** the gate's line names no faction and the pack took this NPC's primary faction (questGateFaction.ts) */
  inferredFrom?: string
}

export interface QuestFactionMark {
  faction: string
  /** the signed change, when stated */
  amount?: number
  /** read from the killed mob's own data, not the quest page */
  fromMob: boolean
  /** hurts only: the highest standing a gate in the same graph needs with this faction */
  neededAt?: string
  /** hurts only: the player marked this faction don't care (plan D32): said, never loud */
  ignored?: true
  /** a catalog hit the player's own logged hand-in tied to this step (questLogHits.ts) */
  fromLog?: true
}

export interface QuestNodeMarks {
  needs: QuestNeedMark[]
  hurts: QuestFactionMark[]
  helps: QuestFactionMark[]
  danger?: string
  /** a plain tip the page states for the step (no danger) */
  note?: string
}

export const NO_MARKS: QuestNodeMarks = { needs: [], hurts: [], helps: [] }

/** No faction ignored. */
export const NO_IGNORED: ReadonlySet<string> = new Set()

/**
 * A faction name folded past spelling: the join key (`factionNameKey`), no leading "the", letters and
 * digits only. Quest pages run names together (`TempleofSolusekRo`, `KnightsofTruth`) or tack on a
 * stray "+"; the Factions tab keys by the dump's spelling. 99 of the 295 step faction names in the
 * 2026-12-02 data miss the join key alone; this fold matches 47 of them. A name the wiki spells
 * another way (`Temple Of Sol Ro`, `Mayong Mistmoore (Faction)`, `Qeynos Citizen`) is first read as
 * the faction it stands for (`questFactionName`, questFactionNames.ts: a committed alias table).
 */
export function factionSquash(name: string): string {
  return squashFactionName(questFactionName(name))
}

const squashed = new WeakMap<ReadonlySet<string>, Set<string>>()

/** The don't-care set folded by `factionSquash`, once per set (the store hands out a new set per toggle). */
function squashedSet(ignored: ReadonlySet<string>): Set<string> {
  let s = squashed.get(ignored)
  if (s === undefined) squashed.set(ignored, (s = new Set([...ignored].map(factionSquash))))
  return s
}

/** The player's don't-care mark for a faction name (the set holds `factionNameKey`s; matched past spelling). */
export const isIgnored = (ignored: ReadonlySet<string>, faction: string): boolean => ignored.size > 0 && (ignored.has(factionNameKey(faction)) || squashedSet(ignored).has(factionSquash(faction)))

/**
 * The key a click on `faction` flips in the shared don't-care set: the stored key that already
 * matches it (so a click cares again), else the spelling the Factions tab keys it by when one of
 * `known` (its dump rows, the catalog's receipt names, as join keys) matches past spelling, else the
 * name's own join key. So a faction ignored from a quest page shows ticked on the Factions tab.
 */
/** The Factions tab's spellings a page's name may stand for: its dump rows (the standings' keys) and
 *  the catalog's receipt names, as join keys (`ignoreToggleKey`'s `known`). */
export function knownFactionKeys(standings: Readonly<Record<string, string>>, quests: readonly Pick<QuestEntry, 'factions'>[]): string[] {
  const out = new Set(Object.keys(standings))
  for (const q of quests) for (const f of q.factions ?? []) out.add(factionNameKey(f.name))
  return [...out]
}

export function ignoreToggleKey(faction: string, ignored: ReadonlySet<string>, known: Iterable<string>): string {
  const sq = factionSquash(faction)
  for (const k of ignored) if (factionSquash(k) === sq) return k
  // The key of the faction the page's spelling stands for (the alias table), never of the alias
  // itself: the Factions tab has no row for `Coalition of TradeFolk III`, so a mark stored under it
  // could not be seen or taken back there.
  const own = factionNameKey(questFactionName(faction))
  const keys = [...known]
  if (keys.includes(own)) return own
  for (const k of keys) if (k !== own && factionSquash(k) === sq && factionNameKey(questFactionName(k)) === k) return k
  return own
}

export interface QuestMarkCtx {
  /** `graphNeeds(g)`, computed once per graph by the caller */
  needed?: ReadonlyMap<string, string>
  /** the factions the player marked don't care, by `factionNameKey` */
  ignored?: ReadonlySet<string>
}

type Standings = Readonly<Record<string, string>>

/** Met when the player's rank reaches the needed one; unknown with no faction, no dump row, or an unread word. */
export function needState(standing: string, mine: string | undefined, named: boolean): QuestNeedState {
  const need = standingRank(standing)
  const have = standingRank(mine)
  if (!named || need < 0 || have < 0) return 'unknown'
  return have >= need ? 'met' : 'unmet'
}

/** A gate's need state: the gate node's own state first (met by its reading, or done by a tick or a finished step:
 *  questFactionCon.ts, one rule), else its reading: the /con that decided it, else the points' word. */
export function gateNeedState(gate: Pick<QuestGraphNode, 'standing' | 'faction' | 'evidence'> & Partial<Pick<QuestGraphNode, 'state'>>, mine: string | undefined): QuestNeedState {
  if (gate.state === 'met' || gate.state === 'done') return 'met'
  const con = gate.evidence?.con
  if (con !== undefined) return questConMeets(con, gate.standing) ? 'met' : 'unmet'
  return needState(gate.standing ?? '', mine, gate.faction !== undefined)
}

/** A gate's points and /con, for a need mark. */
const gateFacts = (gate: Pick<QuestGraphNode, 'evidence'> | undefined): Pick<QuestNeedMark, 'points' | 'con'> => ({
  ...(gate?.evidence?.points === undefined ? {} : { points: gate.evidence.points }),
  ...(gate?.evidence?.con === undefined ? {} : { con: gate.evidence.con })
})

/** The player's side of a need: "your /con: indifferent", "you: 760 points (≈ Warmly before race/deity)". */
export const needYou = (x: Pick<QuestNeedMark, 'mine' | 'points' | 'con'>): string => questGateYou(x, x.mine)

/** The highest standing any gate in the graph needs with each faction, by `factionNameKey`. */
export function graphNeeds(g: Pick<QuestGraph, 'nodes'>): Map<string, string> {
  const out = new Map<string, string>()
  for (const n of g.nodes) {
    if (n.kind !== 'gate' || n.faction === undefined || n.standing === undefined) continue
    const k = factionNameKey(n.faction)
    const old = out.get(k)
    if (old === undefined || standingRank(n.standing) > standingRank(old)) out.set(k, n.standing)
  }
  return out
}

type MarkNode = Pick<QuestGraphNode, 'kids' | 'factions' | 'warn' | 'note'>

/** The step's gate kids the player does not meet yet (not met, or unknown); a met one is left out. */
function openNeeds(n: Pick<MarkNode, 'kids'>, g: { readonly byKey: ReadonlyMap<string, QuestGraphNode> }, standings: Standings): QuestNeedMark[] {
  const needs: QuestNeedMark[] = []
  for (const k of n.kids) {
    const kid = g.byKey.get(k)
    if (kid?.kind !== 'gate' || kid.standing === undefined) continue
    const mine = standingFor(standings, kid.faction)
    const state = gateNeedState(kid, mine)
    if (state === 'met') continue
    const inferred = kid.factionFrom === 'npc' && kid.factionNpc !== undefined ? { inferredFrom: kid.factionNpc } : {}
    needs.push({ ...(kid.faction === undefined ? {} : { faction: kid.faction }), standing: kid.standing, ...(mine === undefined ? {} : { mine }), ...gateFacts(kid), state, ...inferred })
  }
  return needs
}

/**
 * The marks a node carries (`ctx`: the graph's needs, the ignored factions). A standing need the player
 * already MEETS is no mark (owner, 2026-12-03, Warmly with Deepwater Knights: "i'm warmly now, so, maybe
 * not show the faction warning anymore?"): no line, no badge, no overlay icon, in no count. Not met and
 * unknown (no dump row, no faction named) stay. Applied here, once, so the node, the list row, the panel and
 * the overlay agree; the gate node itself still reads "met".
 */
export function questNodeMarks(n: MarkNode, g: { readonly byKey: ReadonlyMap<string, QuestGraphNode> }, standings: Standings, ctx: QuestMarkCtx = {}): QuestNodeMarks {
  const needed = ctx.needed ?? new Map<string, string>()
  const ignored = ctx.ignored ?? NO_IGNORED
  const needs = openNeeds(n, g, standings)
  const mark = (f: NonNullable<MarkNode['factions']>[number]): QuestFactionMark => {
    const at = f.up ? undefined : needed.get(factionNameKey(f.faction))
    const quiet = !f.up && isIgnored(ignored, f.faction)
    return {
      faction: f.faction,
      ...(f.amount === undefined ? {} : { amount: f.amount }),
      fromMob: f.from === 'mob',
      ...(f.from === 'log' ? { fromLog: true as const } : {}),
      ...(at === undefined ? {} : { neededAt: at }),
      ...(quiet ? { ignored: true as const } : {})
    }
  }
  const fs = n.factions ?? []
  return { needs, hurts: fs.filter((f) => !f.up).map(mark), helps: fs.filter((f) => f.up).map(mark), ...wordMarks(n) }
}

/** The page's own words on the step: a danger, a quiet note; each only when stated. */
function wordMarks(n: Pick<MarkNode, 'warn' | 'note'>): Pick<QuestNodeMarks, 'danger' | 'note'> {
  return { ...(n.warn !== undefined && n.warn !== '' ? { danger: n.warn } : {}), ...(n.note !== undefined && n.note !== '' ? { note: n.note } : {}) }
}

/** Any mark at all. */
export const marksAny = (m: QuestNodeMarks): boolean => m.needs.length > 0 || m.hurts.length > 0 || m.helps.length > 0 || m.danger !== undefined || m.note !== undefined

/** The losses the player cares about (not marked don't care). */
export const caredHurts = (m: QuestNodeMarks): QuestFactionMark[] => m.hurts.filter((x) => x.ignored !== true)

/** A mark the player must not miss: a faction they care about lowered, a danger, or a standing not reached. */
export const marksLoud = (m: QuestNodeMarks): boolean => caredHurts(m).length > 0 || m.danger !== undefined || m.needs.some((x) => x.state === 'unmet')

const amt = (a: number | undefined): string => (a === undefined ? '' : ` (${a > 0 ? '+' : ''}${String(a)})`)

/** A gate whose page names a standing but no faction ("requires Indifferent"): said the same everywhere. */
export const QUEST_NO_FACTION_NAMED = "the wiki page doesn't say which faction"

/** "Needs Knights of Truth Warmly (you: Amiable, not met)". */
export function needWords(x: QuestNeedMark): string {
  const you = x.state === 'unknown' ? (x.faction === undefined ? QUEST_NO_FACTION_NAMED : 'your standing is unknown: load a faction dump') : `${needYou(x)}${x.state === 'met' ? ', met' : ', not met'}`
  const from = x.inferredFrom === undefined ? '' : `; faction inferred from ${x.inferredFrom}`
  return `Needs ${x.faction ?? 'a faction'} ${x.standing} (${you}${from})`
}

/** "Lowers Knights of Truth (-15); Warmly with it is needed at another step". */
export function factionWords(x: QuestFactionMark, up: boolean): string {
  const elsewhere = x.neededAt === undefined ? '' : `; ${x.neededAt} with it is needed at another step`
  return `${up ? 'Raises' : 'Lowers'} ${x.faction}${amt(x.amount)}${x.fromMob ? " (the mob's faction)" : ''}${x.fromLog === true ? ' (seen in your log)' : ''}${x.ignored === true ? ' (ignored)' : ''}${elsewhere}`
}

/** Every mark in words, loud ones first: the node's hover, the list row, the overlay. */
export function questMarkWords(m: QuestNodeMarks): string[] {
  return [
    ...(m.danger === undefined ? [] : [`Danger: ${m.danger}`]),
    ...m.hurts.map((x) => factionWords(x, false)),
    ...m.needs.map(needWords),
    ...m.helps.map((x) => factionWords(x, true)),
    ...(m.note === undefined ? [] : [noteWords(m.note)])
  ]
}

/** "Note: Duggin Scumber is a fast runner." */
export const noteWords = (note: string): string => `Note: ${note}`

// ---- hits the catalog states that no step carries -------------------------------------------

export interface QuestUnpinnedHits {
  lowers: QuestFactionHit[]
  raises: QuestFactionHit[]
}

/**
 * The quest's catalog hits (`QuestEntry.factions`) that no step of the quest carries: shown once as
 * "At some step of this quest", never pinned to a guessed step.
 */
export function questUnpinnedHits(q: Pick<QuestEntry, 'factions'>, steps: readonly { factions?: readonly { faction: string; up: boolean }[] }[] | undefined): QuestUnpinnedHits {
  const carried = new Set((steps ?? []).flatMap((s) => (s.factions ?? []).map((f) => `${factionNameKey(f.faction)}|${String(f.up)}`)))
  const left = (q.factions ?? []).filter((f) => !carried.has(`${factionNameKey(f.name)}|${String(f.up)}`))
  return { lowers: left.filter((f) => !f.up), raises: left.filter((f) => f.up) }
}

/**
 * The hits this player's log tied to a step of `page` (questLogHits.ts `pinLogHits`), shaped as steps:
 * passed after the page's own steps to `questUnpinnedHits`, they leave the "At some step" list.
 */
export function questLoggedSteps(g: Pick<QuestGraph, 'nodes'>, page: string): { factions: QuestGraphNode['factions'] }[] {
  return g.nodes.filter((n) => n.own.includes(page) && n.factions?.some((f) => f.from === 'log') === true).map((n) => ({ factions: n.factions?.filter((f) => f.from === 'log') }))
}

/** A quest's hits no step carries, the steps this player's log pinned counted as carrying theirs. */
export function questUnpinnedFor(g: Pick<QuestGraph, 'nodes'>, q: Pick<QuestEntry, 'factions' | 'page'>, details: QuestDetailIndex): QuestUnpinnedHits {
  return questUnpinnedHits(q, [...(details[q.page]?.steps ?? []), ...questLoggedSteps(g, q.page)])
}

/** "lowers Priests of Life (-25), Knights of Truth; raises Dismal Rage", or ''; an ignored loss says "(ignored)". */
export function unpinnedWords(h: QuestUnpinnedHits, ignored: ReadonlySet<string> = NO_IGNORED): string {
  const list = (fs: QuestFactionHit[]): string => fs.map((f) => (f.label ?? f.name) + amt(f.amount) + (!f.up && isIgnored(ignored, f.name) ? ' (ignored)' : '')).join(', ')
  return [h.lowers.length > 0 ? `lowers ${list(h.lowers)}` : '', h.raises.length > 0 ? `raises ${list(h.raises)}` : ''].filter((s) => s !== '').join('; ')
}

/** Per quest, its page's hits tied to no step in words (the Factions panel's "At some step" lines); none empty. */
export function questUnpinnedLines(g: Pick<QuestGraph, 'nodes'>, quests: readonly QuestEntry[], details: QuestDetailIndex, ignored: ReadonlySet<string> = NO_IGNORED): { page: string; name: string; words: string }[] {
  return quests.flatMap((q) => {
    const words = unpinnedWords(questUnpinnedFor(g, q, details), ignored)
    return words === '' ? [] : [{ page: q.page, name: q.name, words }]
  })
}

// ---- the plan's one line ----------------------------------------------------------------------

export interface QuestFactionSummary {
  /** factions lowered anywhere in the graph (steps, then the quests' unpinned hits), each once,
   *  leaving out the factions the player ignores */
  lowers: string[]
  /** the lowered factions the player ignores (plan D32): said apart, so a click can care again */
  ignoredLowers: string[]
  /** each faction a gate needs, at its highest standing, with the player's */
  needs: QuestNeedMark[]
  /** per quest, the hits no step carries */
  unpinned: { page: string; hits: QuestUnpinnedHits }[]
  /** "This plan lowers these factions: X, Y." then, ON A LINE OF ITS OWN (owner, 2026-12-05: "move the
   *  "Needs:" to a fresh line"), "Needs: Z Warmly (you: Amiable)."; or '' */
  text: string
}

/** One line summing a graph's faction cost and needs; `who` is "This plan" or "This quest". */
export function questFactionSummary(x: { g: Pick<QuestGraph, 'nodes'>; quests: readonly QuestEntry[]; details: QuestDetailIndex; standings: Standings; who: string; ignored?: ReadonlySet<string> }): QuestFactionSummary {
  const { g, quests, details, standings, who } = x
  const ignored = x.ignored ?? NO_IGNORED
  const lowers = new Map<string, string>()
  const quiet = new Map<string, string>()
  const add = (name: string, shown: string): void => {
    const k = factionSquash(name)
    const into = isIgnored(ignored, name) ? quiet : lowers
    if (!into.has(k)) into.set(k, shown)
  }
  for (const n of g.nodes) for (const f of n.factions ?? []) if (!f.up) add(f.faction, f.faction)
  const unpinned = quests.map((q) => ({ page: q.page, hits: questUnpinnedFor(g, q, details) })).filter((u) => u.hits.lowers.length + u.hits.raises.length > 0)
  for (const u of unpinned) for (const f of u.hits.lowers) add(f.name, f.label ?? f.name)
  const needs = [...graphNeeds(g).entries()].map(([k, standing]) => {
    const gates = g.nodes.filter((n) => n.kind === 'gate' && n.faction !== undefined && factionNameKey(n.faction) === k)
    const faction = gates[0]?.faction ?? k
    const mine = standingFor(standings, faction)
    // the gate asking this standing, a /con on it first: its NPC's tier decides (owner, 2026-12-04)
    const at = gates.filter((n) => n.standing === standing)
    const gate = at.find((n) => n.evidence?.con !== undefined) ?? at[0]
    const state = gate === undefined ? needState(standing, mine, true) : gateNeedState({ ...gate, standing }, mine)
    return { faction, standing, ...(mine === undefined ? {} : { mine }), ...gateFacts(gate), state }
  })
  const parts = [
    lowers.size > 0 ? `${who} lowers these factions: ${[...lowers.values()].join(', ')}.` : '',
    needs.length > 0 ? `Needs: ${needs.map((x) => `${x.faction ?? ''} ${x.standing} (${needYou(x)})`).join(', ')}.` : ''
  ]
  return { lowers: [...lowers.values()], ignoredLowers: [...quiet.values()], needs, unpinned, text: parts.filter((s) => s !== '').join('\n') }
}

// ---- badges: one per mark kind, the same on the node, the list row and the overlay ---------------

export type QuestMarkKind = 'danger' | 'hurts' | 'needs' | 'helps' | 'note'

export interface QuestMarkBadge {
  kind: QuestMarkKind
  /** how many of this mark the step carries */
  count: number
  /** needs only: the worst of the step's needs (not met, then unknown, then met) */
  need?: QuestNeedState
  /** each mark in words (the hover, the list row) */
  words: string[]
  /** hurts only: every loss is on a faction the player ignores, so the icon is drawn dimmed */
  quiet?: true
}

const NEED_ORDER: QuestNeedState[] = ['unmet', 'unknown', 'met']

/** The step's marks as badges, the ones that matter first: danger, lowers, needs, raises, then the quiet note. */
export function questMarkBadges(m: QuestNodeMarks): QuestMarkBadge[] {
  const out: QuestMarkBadge[] = []
  if (m.danger !== undefined) out.push({ kind: 'danger', count: 1, words: [`Danger: ${m.danger}`] })
  if (m.hurts.length > 0) out.push({ kind: 'hurts', count: m.hurts.length, words: m.hurts.map((x) => factionWords(x, false)), ...(caredHurts(m).length === 0 ? { quiet: true as const } : {}) })
  if (m.needs.length > 0) {
    const need = NEED_ORDER.find((s) => m.needs.some((x) => x.state === s)) ?? 'unknown'
    out.push({ kind: 'needs', count: m.needs.length, need, words: m.needs.map(needWords) })
  }
  if (m.helps.length > 0) out.push({ kind: 'helps', count: m.helps.length, words: m.helps.map((x) => factionWords(x, true)) })
  if (m.note !== undefined) out.push({ kind: 'note', count: 1, words: [noteWords(m.note)] })
  return out
}

/** A badge icon's size on a node, px. */
export const QUEST_BADGE_ICON = 13

/** px a node's badge row takes: per badge the 12 px icon, a count digit when several, the 3 px gap. */
export function questBadgeRoom(badges: readonly QuestMarkBadge[]): number {
  return badges.reduce((w, b) => w + QUEST_BADGE_ICON + (b.count > 1 ? 7 : 0) + 3, 0)
}

export interface QuestMarkLine {
  kind: QuestMarkKind
  /** needs only: this need's own state */
  need?: QuestNeedState
  words: string
  /** a loss on a faction the player ignores: drawn dimmed */
  quiet?: true
  /** the faction the line is about (lowers / raises / needs with a named faction): the click target */
  faction?: string
}

/** One line per mark, loud first (a list row, the panel, the overlay). */
export function questMarkLines(m: QuestNodeMarks): QuestMarkLine[] {
  return questMarkBadges(m).flatMap((b) =>
    b.words.map((words, i) => {
      const need = b.kind === 'needs' ? m.needs[i]?.state : undefined
      const mark = b.kind === 'hurts' ? m.hurts[i] : b.kind === 'helps' ? m.helps[i] : undefined
      const faction = b.kind === 'needs' ? m.needs[i]?.faction : mark?.faction
      return { kind: b.kind, words, ...(need === undefined ? {} : { need }), ...(mark?.ignored === true ? { quiet: true as const } : {}), ...(faction === undefined ? {} : { faction }) }
    })
  )
}

/** The panel's "Faction and danger" lines: every mark but the note, which has its own "Note" line there. */
export function questPanelMarkLines(m: QuestNodeMarks): QuestMarkLine[] {
  const { note: _note, ...rest } = m
  return questMarkLines(rest)
}

/** Every node's marks, by key (one `graphNeeds` pass for the whole graph). */
export function questGraphMarks(g: Pick<QuestGraph, 'nodes' | 'byKey'>, standings: Standings, ignored: ReadonlySet<string> = NO_IGNORED): Map<string, QuestNodeMarks> {
  const ctx = { needed: graphNeeds(g), ignored }
  return new Map(g.nodes.map((n) => [n.key, questNodeMarks(n, g, standings, ctx)]))
}

/** Every faction the graph's steps lower or raise and the quests' unpinned hits name, each once by
 *  name, sorted (the legend's "Factions in this plan" list, where a click ignores or cares again). */
export function questGraphFactions(g: Pick<QuestGraph, 'nodes'>, quests: readonly QuestEntry[]): string[] {
  const out = new Map<string, string>()
  for (const q of quests) for (const f of q.factions ?? []) if (!out.has(factionSquash(f.name))) out.set(factionSquash(f.name), f.name)
  for (const n of g.nodes) for (const f of n.factions ?? []) if (!out.has(factionSquash(f.faction))) out.set(factionSquash(f.faction), f.faction)
  return [...out.values()].sort((a, b) => a.localeCompare(b))
}
