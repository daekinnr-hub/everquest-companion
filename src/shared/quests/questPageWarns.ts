// shared/quests/questPageWarns.ts — THE WALKTHROUGH'S WARNINGS ON THE STEP THEY BELONG TO (owner, 2026-12-08, Shaman Epic: he
// followed Ooglyn back toward shore and left the wait spot because no step told him not to: "again our steps are lacking
// important information and warnings"). Every WARNING, NOTE, "DO NOT" or "Do NOT" sentence of the walkthrough's own prose
// (bold or not; the parser, scripts/sources/questSay.ts `warningsOf`) is kept on the say line it sits nearest after in page
// order (`warn`), or, after a part's heading and before its hand-in line, on that hand-in (`giveWarn`). Here each goes to
// the step that says that line (its own words, its say chain, a hand-in's follow-up) or to the hand-in step the line's
// `gave` names (questSayChain.ts `gaveStep`). WHAT IT NAMES WINS OVER PAGE ORDER (2026-12-08, Shaman Epic: the booklet's
// NOTE and the scale's "DO NOT give the scale to the Spirit Sentinel near CoM" all sat on "Give Sparkling Gem", the first
// Spirit Sentinel step, because the say lines between them belong to no step): a warning that says "give the X to NPC"
// goes to the step that hands in X (else that NPC's first step after the one that gets X), unless its own step already
// handles X; a line no step says goes by what places the warning (`near`: the hand-in it follows, or its paragraph) to
// the step handing in the item it names, else that NPC's step; failing all that the nearest step in page order. NEVER
// DROPPED: every warning lands on some step (tests/questPageWarnsPack.test.mts checks the whole pack). Shown visibly on the step panel and as one short line on the overlay, never
// behind a fold or a hover. A travel instruction after a hand-in whose say line another step already owns becomes that
// step's lead-in. Pure.

import { gaveStep, lineKeys, questGoLead, questIsAfterGiveId, wordsKey } from './questSayChain'
import { questTalkNpcKey } from './questTalk'
import { questNodeSays } from './questSay'
import type { TNode } from './questTemplate'
import type { QuestDetail, QuestObservation, QuestSayLine, QuestStep } from './types'

/** The short line for a wait the walkthrough warns NPCs will try to pull you off ("Do NOT move from this spot", "Some of
 *  the following NPC's will tell you to follow them ... DO NOT."). */
export const QUEST_WARN_LURE = "Stand completely still the whole time: any movement can reset it. Don't follow anyone."

const MOVE_RE = /\b(?:do not|don't)\s+(?:move|leave)\b/i
const FOLLOW_RE = /\bnpc'?s?\b[^.]*\bfollow\b|\bfollow\b[^.]*\bnpc'?s?\b/i
/** The overlay's longest warning. */
const SHORT = 90

/** "give the X to NPC" (`DO NOT give the 3 books to the Spirit Sentinel near CoM`, `give the ring to Neh'Ashiir`). */
const GIVE_TO_RE = /\b(?:give|hand|turn|take|bring|return)\s+(?:in\s+)?(?:the|your|this|these|those|his|her|its)?\s*(?:\d+|two|three|four|five|six)?\s*([A-Za-z`' ]{2,40}?)\s+(?:in\s+)?(?:back\s+)?to\s+(?:an?\s+)*(?:the\s+)?"?([A-Z][\w`' ]+)/

interface GiveTo {
  obj: string
  npc: string
}

/** The first "give the X to NPC" a text says. */
export function questGiveTo(text: string): GiveTo | undefined {
  const m = GIVE_TO_RE.exec(text)
  return m === null ? undefined : { obj: m[1].trim().toLowerCase(), npc: m[2].trim() }
}

/** An item's head noun: `Iksar Scale` scale, `Icon of the High Scale` icon, `Promise Ring of Neh\`Ashiir` ring. */
function headNoun(item: string): string {
  const words = item.replace(/\([^)]*\)/g, '').split(/\s+of\s+/i)[0].trim().toLowerCase().split(/\s+/)
  return (words.at(-1) ?? '').replace(/'s$/, '')
}

/** Whether a text names the noun as a word (a plural too). */
const namesNoun = (text: string, noun: string): boolean => {
  if (noun.length < 3) return false
  const lower = text.toLowerCase()
  for (let i = lower.indexOf(noun); i >= 0; i = lower.indexOf(noun, i + 1)) {
    const rest = lower.slice(i + noun.length).replace(/^e?s/, '')
    if (!/[a-z]/.test(lower[i - 1] ?? '') && !/^[a-z]/.test(rest)) return true
  }
  return false
}

/** Whether a step hands in an item the text names (a `NOTE:` marker is no item "note"). */
const handsIn = (s: QuestStep, text: string): boolean => {
  const said = text.replace(/\b(?:WARNING|NOTE)\s*:+/g, ' ')
  return (s.gives ?? []).some((g) => namesNoun(said, headNoun(g.item)))
}

/** Whether a text names the step's NPC whole (article off). */
const namesNpc = (s: QuestStep, text: string): boolean => {
  const whole = (s.npc ?? '').toLowerCase().replace(/^(?:a|an|the)\s+/, '')
  return whole.length >= 4 && text.toLowerCase().includes(whole)
}

/** Of several, the step nearest page position `at` (the later on a tie). */
function closest(xs: readonly QuestStep[], at: number): QuestStep | undefined {
  if (!Number.isFinite(at)) return xs[0]
  return [...xs].sort((a, b) => Math.abs(a.order - at) - Math.abs(b.order - at) || b.order - a.order)[0]
}

/** The step a "give the X to NPC" means: the one handing in X, else the NPC's first step after the one getting X. */
function giveToStep(steps: readonly QuestStep[], g: GiveTo, at: number): QuestStep | undefined {
  const hands = steps.filter((s) => handsIn(s, g.obj))
  if (hands.length > 0) return closest(hands.filter((s) => namesNpc(s, g.npc)).length > 0 ? hands.filter((s) => namesNpc(s, g.npc)) : hands, at)
  const npcs = steps.filter((s) => namesNpc(s, g.npc))
  const got = steps.filter((s) => (s.receives ?? []).some((r) => namesNoun(g.obj, headNoun(r))) || namesNoun(s.text, g.obj.split(/\s+/).at(-1) ?? ''))
  const after = got.length === 0 ? undefined : npcs.find((s) => s.order > Math.max(...got.map((x) => x.order)))
  return after ?? closest(npcs, at)
}

/** The step a text placing a warning names: its "give the X to NPC", else the hand-in of an item it names. */
function namedStep(steps: readonly QuestStep[], text: string, at: number): QuestStep | undefined {
  if (text === '') return undefined
  const g = questGiveTo(text)
  if (g !== undefined) return giveToStep(steps, g, at)
  return closest(steps.filter((s) => handsIn(s, text)), at)
}

interface WarnLine {
  steps: readonly QuestStep[]
  /** the page position: the order of the last step that says a line so far */
  at: number
  /** the say line's NPC (questTalk.ts key) */
  key: string
  /** the line's own step: the one saying it, or for a `giveWarn` the hand-in its `gave` names */
  own: string | undefined
  /** the step when nothing names one: the nearest in page order */
  fallback: string | undefined
}

/** WHAT IT NAMES WINS OVER PAGE ORDER (above): warning `w`, placed by `near`, on its say line `c`. */
function placeWarn(w: string, near: string, c: WarnLine): string | undefined {
  const g = questGiveTo(w)
  const own = c.own === undefined ? undefined : c.steps.find((s) => s.id === c.own)
  if (g !== undefined && !(own !== undefined && handsIn(own, g.obj))) {
    const named = giveToStep(c.steps, g, c.at)
    if (named !== undefined) return named.id
  }
  if (c.own !== undefined) return c.own
  // the line's NPC with one step is that step; with several, what places the warning picks
  const mine = c.key === '' ? [] : c.steps.filter((s) => s.npc !== undefined && questTalkNpcKey(s.npc) === c.key)
  if (mine.length === 1) return mine[0].id
  return namedStep(c.steps, near, c.at)?.id ?? c.fallback
}

/** A say line's warnings, each with its step: `warn` by the line's own step, `giveWarn` by the hand-in `gaveId`. */
function lineWarnSteps(l: QuestSayLine, c: WarnLine, gaveId: string | undefined): [string, string | undefined][] {
  const warn = l.warn ?? []
  const near = l.near ?? []
  return [
    ...warn.map((x, k): [string, string | undefined] => [x, placeWarn(x, near[k] ?? '', c)]),
    ...(l.giveWarn ?? []).map((x, k): [string, string | undefined] => [x, placeWarn(x, near[warn.length + k] ?? '', { ...c, own: gaveId })])
  ]
}

/** The step's warnings as shown: `QUEST_WARN_LURE` first when they say both "don't move" and that NPCs ask you to follow. */
export function questWarnLines(warns: readonly string[] | undefined): string[] {
  const all = [...(warns ?? [])]
  if (all.length === 0) return []
  const lure = all.some((w) => MOVE_RE.test(w)) && all.some((w) => FOLLOW_RE.test(w) || /\blure|\btrick/i.test(w))
  return lure ? [QUEST_WARN_LURE, ...all] : all
}

/** The overlay's one short warning line: the first shown, cut, with how many more ('' when none). */
export function questWarnShort(warns: readonly string[] | undefined): string {
  const lines = questWarnLines(warns)
  if (lines.length === 0) return ''
  const first = lines[0].length <= SHORT ? lines[0] : lines[0].slice(0, SHORT - 1).trimEnd() + '…'
  return lines.length > 1 ? `${first} (+${String(lines.length - 1)} more)` : first
}

export interface QuestStepPageWarns {
  /** the walkthrough's warnings, by step id, in page order */
  warns: Map<string, string[]>
  /** a travel instruction after a hand-in, by the step that says the line after it (no follow-up of its own) */
  leads: Map<string, string>
}

/** Each step's warnings and travel lead-in (THE RULE above). `saysOf` is a step's say lines (questSay.ts `questNodeSays`). */
export function questStepPageWarns(steps: readonly QuestStep[], saysOf: (id: string) => readonly string[], lines: readonly QuestSayLine[]): QuestStepPageWarns {
  const warns = new Map<string, string[]>()
  const leads = new Map<string, string>()
  if (!lines.some((l) => l.warn !== undefined || l.giveWarn !== undefined || l.go !== undefined)) return { warns, leads }
  const keys = lineKeys(lines)
  // each say line's step: the first in step order that says it to that NPC, else the first that says it at all
  const byNpc = new Map<string, string>()
  const byWords = new Map<string, string>()
  for (const s of steps) {
    const npc = s.npc === undefined ? '' : questTalkNpcKey(s.npc)
    for (const say of saysOf(s.id)) {
      const w = wordsKey(say)
      if (w === '') continue
      if (!byNpc.has(`${npc}\n${w}`)) byNpc.set(`${npc}\n${w}`, s.id)
      if (!byWords.has(w)) byWords.set(w, s.id)
    }
  }
  const add = (id: string | undefined, xs: readonly string[] | undefined): void => {
    if (id === undefined || xs === undefined) return
    warns.set(id, [...new Set([...(warns.get(id) ?? []), ...xs])])
  }
  const after = new Set(steps.map((s) => s.id).filter((id) => questIsAfterGiveId(id)))
  const orderOf = new Map(steps.map((s) => [s.id, s.order]))
  // a line no step says: the first step to its NPC at or after the step of the last line one did say (page order), else
  // the first whose words name that NPC ("quickly talk to agitated snowfang"), else the nearest step of any NPC
  let at = -Infinity
  const nearest = (key: string, who: string | undefined): string | undefined => {
    const same = key === '' ? [] : steps.filter((s) => s.npc !== undefined && questTalkNpcKey(s.npc) === key)
    const name = (who ?? '').toLowerCase().replace(/^(?:a|an|the)\s+/, '')
    const told = name.length < 4 ? [] : steps.filter((s) => s.text.toLowerCase().includes(name))
    const pick = same.find((s) => s.order >= at) ?? same.at(-1) ?? told.find((s) => s.order >= at) ?? told.at(-1) ?? steps.find((s) => s.order >= at) ?? steps.at(-1)
    return pick?.id
  }
  lines.forEach((l, i) => {
    const w = wordsKey(l.say)
    const said = byNpc.get(`${keys[i].key}\n${w}`) ?? byWords.get(w)
    if (said !== undefined) at = Math.max(at, orderOf.get(said) ?? at)
    const hasWarns = l.warn !== undefined || l.giveWarn !== undefined
    const owner = said ?? (hasWarns ? nearest(keys[i].key, keys[i].who) : undefined)
    const gaveId = l.giveWarn === undefined ? undefined : gaveStep(steps, l, keys[i], new Set())?.id
    for (const [x, id] of lineWarnSteps(l, { steps, at, key: keys[i].key, own: said, fallback: owner }, gaveId)) add(id, [x])
    const lead = questGoLead(l.go)
    if (lead !== undefined && owner !== undefined && !after.has(owner)) leads.set(owner, lead)
  })
  return { warns, leads }
}

/** A step's own node, not a shared gate or another quest's. */
function ownNode(nodes: ReadonlyMap<string, TNode>, id: string): TNode | undefined {
  const n = nodes.get(id)
  return n === undefined || n.kind === 'gate' || n.kind === 'quest' ? undefined : n
}

/** The step tree's nodes get their warnings (`pageWarns`) and, with none of their own, a travel lead-in (`afterLead`). */
export function questAddPageWarns(steps: readonly QuestStep[], nodes: ReadonlyMap<string, TNode>, lines: readonly QuestSayLine[]): void {
  const saysOf = (id: string): string[] => {
    const n = ownNode(nodes, id)
    return n === undefined ? [] : questNodeSays(n)
  }
  const { warns, leads } = questStepPageWarns(steps, saysOf, lines)
  for (const [id, w] of warns) {
    const n = ownNode(nodes, id)
    if (n !== undefined) n.pageWarns = [...new Set([...(n.pageWarns ?? []), ...w])]
  }
  for (const [id, lead] of leads) {
    const n = ownNode(nodes, id)
    if (n !== undefined && n.afterLead === undefined) n.afterLead = lead
  }
}

// WHAT THE OWNER SAW IN HIS OWN LOG, ON THE STEP IT IS ABOUT (owner, 2026-12-08: "this
// needs to not get erased by updates to the wiki unless someone puts it on the wiki"). The store is
// scripts/sources/quest-observations/<pageId>.json (scripts/sources/questObservations.ts reads it and packs it into the
// quest's detail as `observed`, dropping an entry only once the wiki page holds its `retireWhen` text). Here each packed
// entry goes to the first step node its key names: the NPC (questTalk.ts key), and its kind and item when given. An
// entry's measured minutes lengthen a timed run's "This step takes about ..." (questWaitTime.ts). Pure apart from the nodes.

/** Whether node `n` is the step an observation's key names. */
function isStep(n: TNode, o: QuestObservation): boolean {
  if (n.npc === undefined || questTalkNpcKey(n.npc) !== questTalkNpcKey(o.step.npc)) return false
  if (o.step.kind !== undefined && n.kind !== o.step.kind) return false
  const item = o.step.item?.toLowerCase()
  return item === undefined || [n.item, ...(n.gives ?? []).map((g) => g.item)].some((x) => x?.toLowerCase() === item)
}

/** Each observation onto its step (`observed`), in step order; a measured time onto that step's timed run. */
export function questAddObserved(nodes: Iterable<TNode>, detail: Pick<QuestDetail, 'observed'> | undefined): void {
  const observed = detail?.observed ?? []
  if (observed.length === 0) return
  const all = [...nodes]
  for (const o of observed) {
    const n = all.find((x) => isStep(x, o))
    if (n === undefined) continue
    if (o.note !== undefined) n.observed = [...(n.observed ?? []), { note: o.note, source: o.source }]
    if (o.minutes !== undefined && n.waitRun !== undefined) n.waitRun = { ...n.waitRun, observed: Math.max(n.waitRun.observed ?? 0, o.minutes) }
  }
}
