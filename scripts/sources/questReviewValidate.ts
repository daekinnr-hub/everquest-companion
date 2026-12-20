/**
 * D14, amended after the trial of 2026-12-02: the AI interprets the page, it adds nothing.
 *
 *   - ON THE PAGE is the hard rule: every item, NPC, zone, faction and quest a reading names must
 *     occur in the page's own wikitext (or the log witness's lines, D17). One that does not is an
 *     invention: the reading is rejected (`ok: false`) and the page flagged.
 *   - IN OUR DATA is advisory: a name on the page that our data does not know is kept as the page
 *     writes it and listed in `unresolved` (usually a Wiki Gaps row).
 *   - A count above 1 must be stated with the item (questReviewText.ts `countStated`); one that is
 *     not is DROPPED from that entry and listed in `unresolved`, never a rejection.
 *   - A zone is one place: a comma list ("The Feerrott, Rathe Mountains") is checked part by part.
 *   - A step's faction change (D20) names a faction ON THE PAGE (hard, like any name); its amount
 *     must carry the direction's sign and be stated in a line naming the faction, else it is dropped
 *     and listed. A step's `warn` and `note` are the page's own words (`warnFault`: every word of four
 *     or more letters is on the page) of at most WARN_MAX characters; one that is not is dropped and
 *     listed, never a rejection.
 *   - A misspelling claim (`spellings`, READER.md): the page's spelling ON THE PAGE (hard) and the name
 *     it means a record of our data of the same kind (hard: `records`, never the catalog's own spelling);
 *     a page spelling that is a record already, or one not close to the record by questResolve.ts
 *     `spellingClose`, is dropped and listed, never a rejection.
 *
 * Also the evidence filter for a log override: only NPC dialogue, the player's own says, trade,
 * loot, task and faction lines may be quoted, never another player's chat. PURE.
 */
import type { QuestEntry } from '../../src/shared/types'
import type { QuestDetail, QuestItemNeed, QuestLoc, QuestSpelling } from '../../src/shared/quests/types'
import { zoneEntryFor } from '../../src/shared/zones'
import type { QuestNames } from './questNames'
import type { NameIndexes } from './questPack'
import { titleKey } from './questPage'
import { spellingClose } from './questResolve'
import { questFactionName, squashFactionName } from '../../src/shared/quests/questFactionNames'
import type { ReaderStep, ReadingFields, Witness } from './questReviewSchema'
import { countStated, nameCore, normText, onPage, pageHaystack, pageLines, statesNumber } from './questReviewText'
import { WARN_MAX } from './questStepFacts'
import type { PageLine } from './questReviewText'

export { nameCore, normText, onPage, pageHaystack } from './questReviewText'

export interface Validation {
  /** false only for a name that is not on the page (or for refused log evidence) */
  ok: boolean
  /** the hard faults: names not on the page, refused evidence */
  unmatched: string[]
  /** advisory: names on the page our data lacks, counts dropped because the page does not state them */
  unresolved: string[]
}

export type NameKind = 'item' | 'npc' | 'zone' | 'faction' | 'quest'

/** Does a name of this kind resolve in our data? */
export type Resolves = Record<NameKind, (name: string) => boolean>

export interface ValidateContext {
  wikitext: string
  /** the witness's lines and names count as "on the page" (D17) */
  witness?: Witness
  resolves: Resolves
  /** our data alone (`recordsOf`): what a misspelling claim's record must be. Absent: `resolves` */
  records?: Resolves
}

/** The validation and the fields as they may be stored: unstated counts dropped. */
export interface CheckedReading {
  validation: Validation
  fields: ReadingFields
}

// ---- what a reading names ---------------------------------------------------------------------

export interface Named {
  kind: NameKind
  name: string
}

const named = (kind: NameKind, names: readonly (string | undefined)[]): Named[] => names.filter((name): name is string => name !== undefined).map((name) => ({ kind, name }))

/** A zone value is one place; a comma list is read as its parts. */
const zoneParts = (zone: string | undefined): string[] => (zone ?? '').split(',').map((z) => z.trim()).filter(Boolean)

export function namesIn(f: ReadingFields): Named[] {
  const steps = f.steps ?? []
  return [
    ...named('item', steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => n.item).concat(s.receives ?? []))),
    ...named('npc', steps.map((s) => s.npc)),
    ...named('zone', steps.flatMap((s) => zoneParts(s.zone))),
    ...named('faction', steps.map((s) => s.gate?.faction)),
    ...named('faction', steps.flatMap((s) => (s.factions ?? []).map((x) => x.faction))),
    ...named('item', (f.handIns ?? []).map((h) => h.item)),
    ...named('faction', (f.factionGates ?? []).map((g) => g.faction)),
    ...named('quest', f.prereqQuests ?? []),
    ...named('npc', (f.sayLines ?? []).map((l) => l.npc))
  ]
}

function witnessText(w: Witness | undefined): string[] {
  if (!w) return []
  const steps = (w.steps ?? []).flatMap((s) => [s.npc ?? '', s.zone ?? '', ...(s.said ?? []), ...(s.given ?? []), ...(s.offered ?? []).map((o) => `${String(o.count ?? '')} ${o.item}`), ...(s.factions ?? []).map((x) => x.line)])
  return [w.giver ?? '', w.zone ?? '', ...steps, ...(w.lines ?? [])]
}

// ---- counts -----------------------------------------------------------------------------------

/** A list of item needs with every count the page does not state dropped (and named in `dropped`). */
function keptCounts(list: readonly QuestItemNeed[] | undefined, lines: readonly PageLine[], dropped: Set<string>): QuestItemNeed[] | undefined {
  return list?.map((n) => {
    if (n.count === undefined || n.count <= 1 || countStated(lines, n.item, n.count)) return n
    dropped.add(`count ${String(n.count)} of "${n.item}": not stated with it on the page, dropped`)
    return { item: n.item }
  })
}

type StepFaction = NonNullable<ReaderStep['factions']>[number]

/** A faction change with its amount dropped where the page does not state it with the faction, or its sign is not the direction's. */
function keptAmount(x: StepFaction, lines: readonly PageLine[], dropped: Set<string>): StepFaction {
  if (x.amount === undefined) return x
  const signed = x.amount > 0 === x.up
  if (signed && lines.some((l) => onPage(normText(l.text), x.faction) && statesNumber(l.text, Math.abs(x.amount ?? 0)))) return x
  dropped.add(`amount ${String(x.amount)} of faction "${x.faction}": ${signed ? 'not stated with it on the page' : 'its sign is not the direction'}, dropped`)
  return { faction: x.faction, up: x.up }
}

/** The page's words, for `warnFault`. */
export function pageWords(wikitext: string, extra: readonly string[] = []): Set<string> {
  return new Set(pageHaystack(wikitext, extra).trim().split(' '))
}

/**
 * Why a reader's `warn` cannot stand, or undefined (D20, D14): longer than WARN_MAX, or a word of
 * four or more letters the page does not hold (a plural `s` / `es` either way counts as the same
 * word). A danger is the page's own words; one made of others is an invention.
 */
export function warnFault(warn: string, words: ReadonlySet<string>): string | undefined {
  if (warn.length > WARN_MAX) return `longer than ${String(WARN_MAX)} characters`
  const has = (w: string): boolean => words.has(w) || words.has(`${w}s`) || words.has(`${w}es`) || (w.endsWith('s') && words.has(w.slice(0, -1))) || (w.endsWith('es') && words.has(w.slice(0, -2)))
  const missing = normText(warn).trim().split(' ').filter((w) => w.length >= 4 && !has(w))
  return missing.length > 0 ? `not the page's words (${missing.slice(0, 3).join(', ')})` : undefined
}

/** Why an owner step's `loc` cannot stand, or undefined: both numbers must be on the page (`p305, p2470`, `-1609, -2679`). */
export function locFault(loc: QuestLoc, hay: string): string | undefined {
  const stated = (n: number): boolean => new RegExp(`(?<![0-9])${String(Math.abs(n))}(?![0-9])`).test(hay)
  return stated(loc.y) && stated(loc.x) ? undefined : 'its numbers are not on the page'
}

/** The page as a warn reads it (its words) and as a loc reads it (its searchable text). */
interface PageText {
  words: ReadonlySet<string>
  hay: string
}

function stepCounts(s: ReaderStep, lines: readonly PageLine[], dropped: Set<string>, { words, hay }: PageText): ReaderStep {
  const out = { ...s }
  // an owner step's own position (two NPCs of one name, Monk Epic's mad and sane Kaiaren): the page's numbers only
  const loc = (s as { loc?: QuestLoc }).loc
  const locBad = loc === undefined ? undefined : locFault(loc, hay)
  if (loc !== undefined && locBad !== undefined) {
    dropped.add(`loc ${String(loc.y)}, ${String(loc.x)}: ${locBad}, dropped`)
    delete (out as { loc?: QuestLoc }).loc
  }
  if (s.gives) out.gives = keptCounts(s.gives, lines, dropped)
  if (s.needs) out.needs = keptCounts(s.needs, lines, dropped)
  if (s.factions) out.factions = s.factions.map((x) => keptAmount(x, lines, dropped))
  // a note is held to the warn's bar: the page's own words, at most WARN_MAX characters
  const faulty = (key: 'warn' | 'note'): boolean => {
    const text = s[key]
    const fault = text === undefined ? undefined : warnFault(text, words)
    if (fault !== undefined) dropped.add(`${key} "${String(text).slice(0, 60)}": ${fault}, dropped`)
    return fault !== undefined
  }
  if (faulty('warn')) delete out.warn
  if (faulty('note')) delete out.note
  return out
}

function withStatedCounts(f: ReadingFields, lines: readonly PageLine[], dropped: Set<string>, page: PageText): ReadingFields {
  const out: ReadingFields = { ...f }
  if (f.steps) out.steps = f.steps.map((s) => stepCounts(s, lines, dropped, page))
  if (f.handIns) out.handIns = keptCounts(f.handIns, lines, dropped)
  return out
}

const spellingText = (x: QuestSpelling): string => `spelling ${x.kind} "${x.page}" -> "${x.means}"`

interface SpellingCheck {
  /** the page as searchable text */
  hay: string
  records: Resolves
  /** hard faults */
  unmatched: Set<string>
  /** dropped claims, listed */
  dropped: Set<string>
}

/** A reading's misspelling claims that may stand: hard faults into `unmatched`, dropped claims into `dropped`. */
function keptSpellings(list: readonly QuestSpelling[], { hay, records, unmatched, dropped }: SpellingCheck): QuestSpelling[] {
  return list.filter((x) => {
    if (!onPage(hay, x.page)) unmatched.add(`${x.kind} "${x.page}": not on the page`)
    else if (!records[x.kind](x.means)) unmatched.add(`${spellingText(x)}: "${x.means}" is no ${x.kind} of our data`)
    else if (records[x.kind](x.page)) dropped.add(`${spellingText(x)}: "${x.page}" is a name of our data already, dropped`)
    else if (!spellingClose(x.page, x.means)) dropped.add(`${spellingText(x)}: not close by the spelling rule, dropped`)
    else return true
    return false
  })
}

export function validateReading(f: ReadingFields, ctx: ValidateContext): CheckedReading {
  const extra = witnessText(ctx.witness)
  const hay = pageHaystack(ctx.wikitext, extra)
  const unmatched = new Set<string>()
  const unresolved = new Set<string>()
  for (const { kind, name } of namesIn(f)) {
    if (!onPage(hay, name)) unmatched.add(`${kind} "${name}": not on the page`)
    else if (!ctx.resolves[kind](name)) unresolved.add(`${kind} "${name}": not in our data`)
  }
  const fields = withStatedCounts(f, pageLines(ctx.wikitext, extra), unresolved, { words: pageWords(ctx.wikitext, extra), hay })
  if (f.spellings) {
    const kept = keptSpellings(f.spellings, { hay, records: ctx.records ?? ctx.resolves, unmatched, dropped: unresolved })
    if (kept.length > 0) fields.spellings = kept
    else delete fields.spellings
  }
  return { validation: { ok: unmatched.size === 0, unmatched: [...unmatched], unresolved: [...unresolved] }, fields }
}

/** Kept for the tests' readability: is `count` stated with `item` anywhere on this text? */
export const countNear = (wikitext: string, item: string, count: number): boolean => countStated(pageLines(wikitext), item, count)

// ---- our data ---------------------------------------------------------------------------------

function ruleNames(d: QuestDetail): { items: string[]; npcs: string[]; factions: string[] } {
  const steps = d.steps ?? []
  const items = [...steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => n.item)), ...steps.flatMap((s) => s.receives ?? []), ...(d.handIns ?? []).map((h) => h.item), ...(d.mentioned ?? [])]
  const npcs = [...steps.map((s) => s.npc), ...(d.sayLines ?? []).map((l) => l.npc)].filter((n): n is string => n !== undefined)
  const factions = [...steps.flatMap((s) => [s.gate?.faction, ...(s.factions ?? []).map((x) => x.faction)]), ...(d.factionGates ?? []).map((g) => g.faction)].filter((n): n is string => n !== undefined)
  return { items, npcs, factions }
}

/**
 * Our data alone, no catalog spelling: what a misspelling claim's record must be (`ValidateContext.records`).
 * A name counts as the pack would find it: the page title or a redirect (`names`), else one record by
 * questResolve.ts's steps (`ix`: case, article, plural, spacing, spelling; an NPC there by name alone, the
 * quest's zones not asked); a faction by the fold every faction lookup reads (`knowsFaction`).
 */
export function recordsOf(names: QuestNames, ix?: NameIndexes): Resolves {
  const found = (kind: keyof NameIndexes, n: string): boolean => ix?.[kind].resolve(n)?.value !== undefined
  return {
    item: (n) => names.isItem(n) || found('item', n),
    npc: (n) => names.isNpc(n) || found('npc', n),
    zone: (n) => zoneEntryFor(n) !== null || names.isZone(n) || found('zone', n),
    faction: (n) => names.knowsFaction(n),
    quest: (n) => names.isQuest(n)
  }
}

/**
 * Our data for one quest: the name lists the pack uses, plus what the catalog entry and the rules
 * already carry for this page (an item with no item page that the catalog lists is ours too).
 */
export function resolverFor(names: QuestNames, catalog: QuestEntry, rules: QuestDetail, ix?: NameIndexes): Resolves {
  const ours = recordsOf(names, ix)
  const set = (list: readonly (string | undefined)[]): Set<string> => new Set(list.filter((n): n is string => n !== undefined).map(titleKey))
  const r = ruleNames(rules)
  const items = set([...(catalog.requiredItems ?? []), ...(catalog.rewards ?? []).map((x) => x.name), ...r.items])
  const npcs = set([catalog.giver, ...(catalog.relatedNpcs ?? []), ...r.npcs])
  const zones = set([catalog.startZone, ...(catalog.relatedZones ?? [])])
  // a faction by the fold every faction lookup reads (questFactionNames.ts): `TempleofSolusekRo` is `Temple of Solusek Ro`
  const factionKey = (n: string): string => squashFactionName(questFactionName(n))
  const factions = new Set([...(catalog.factions ?? []).flatMap((h) => [h.name, h.label]), ...r.factions].filter((n): n is string => n !== undefined).map(factionKey))
  return {
    item: (n) => ours.item(n) || items.has(titleKey(n)),
    npc: (n) => ours.npc(n) || npcs.has(titleKey(n)),
    zone: (n) => ours.zone(n) || zones.has(titleKey(n)),
    faction: (n) => ours.faction(n) || factions.has(factionKey(n)),
    quest: (n) => ours.quest(n)
  }
}

// ---- log evidence (D17) -----------------------------------------------------------------------

const STAMP_RE = /^\[[^\]]*\]\s*/
const CHAT_RE = /\btells you\b|\btells (?:the )?(?:group|guild|raid|fellowship)\b|\btells [a-z]+:\d+|\bshouts\b|\bout of character\b|\bauctions\b|^You (?:tell|told|shout|auction)\b/i
const SAYS_RE = /^(.+?) (?:says|whispers)(?: to you)?,? '/
const ALLOWED_RE = [
  /^You say, '/,
  /^You (?:give|gave|hand) /,
  /^You have been given\b/,
  /^You complete the trade/,
  /^You receive /,
  /^-*You have looted /,
  /^You have been assigned the task /,
  /^Your task /,
  /^Your faction standing with /,
  /^You gain (?:party )?experience/,
  /^You have completed achievement/,
  /^You have entered /
]

/** Why one line may not be quoted, or undefined when it may. */
function lineFault(raw: string, held: ReadonlySet<string>, known: ReadonlySet<string>): string | undefined {
  const line = raw.trim().replace(STAMP_RE, '')
  const says = SAYS_RE.exec(line)
  if (!held.has(raw.trim())) return 'not a line of the witness file'
  if (CHAT_RE.test(line)) return "another player's chat, never quoted"
  if (says) return says[1] === 'You' || known.has(nameCore(says[1])) ? undefined : 'said by someone who is no NPC of this quest'
  return ALLOWED_RE.some((re) => re.test(line)) ? undefined : 'not dialogue, trade, loot, task or faction'
}

/** Fault lines for evidence a log override quotes; [] when every line may be quoted. */
export function evidenceFaults(lines: readonly string[], witness: Witness | undefined, npcs: readonly string[]): string[] {
  const named = [...npcs, witness?.giver, ...(witness?.steps ?? []).map((s) => s.npc)]
  const known = new Set(named.filter((n): n is string => n !== undefined).map((n) => nameCore(n)))
  const held = new Set((witness?.lines ?? []).map((l) => l.trim()))
  return lines.flatMap((raw) => {
    const fault = lineFault(raw, held, known)
    return fault === undefined ? [] : [`evidence "${raw}": ${fault}`]
  })
}
