/**
 * One quest page -> its `QuestDetail` (src/shared/quests/types.ts): everything the Quests tab
 * shows beyond the catalog's `QuestEntry`. PURE; the parts are read by the files beside this one:
 *
 *   steps, checklist   questChecklist.ts + questSteps.ts (a `{{CheckboxList}}`), else
 *                      questWalkthrough.ts (bold and numbered instruction lines); on a page of
 *                      several checklisted sections, a section with none by its walkthrough
 *                      (questSectionSteps.ts)
 *   sayLines, keywords questSay.ts
 *   factionGates, giverLoc, epic, unsolved, prereqQuests, wikiDeleted   questInfo.ts
 *   handIns, mentioned questHandIns.ts
 *
 * Item names are written one way per quest: the spelling the catalog entry already uses for that
 * item (its `rewards` and `requiredItems`), else the item page's title, else the page's own link.
 * So a step that yields `[[Soulfire]]` and the reward box `{{:SoulFire}}` name one item.
 */
import type { QuestEntry } from '../../src/shared/types'
import type { QuestDetail, QuestFactionGate, QuestItemNeed, QuestStep } from '../../src/shared/quests/types'
import { checklistLines } from './questChecklist'
import { handedCombines, withRecipeNeeds } from './questCombine'
import type { Recipe } from './questCombine'
import { splitHandIns, speechHandIns } from './questHandIns'
import { giverLoc, headerFactionGates, headerPrereqs, isEpic, isUnsolved, prosePrereqs, wikiDeletedReason } from './questInfo'
import type { QuestNames } from './questNames'
import { listedNames } from './questNpcPack'
import { zoneDisplayName, zoneEntryFor } from '../../src/shared/zones'
import { titleKey } from './questPage'
import { parseSayLines } from './questSay'
import { withSectionWalkthroughs } from './questSectionSteps'
import { stepsFromChecklist } from './questSteps'
import type { StepSeeds } from './questSteps'
import { summedHandIns } from './questTurnIn'
import { proseFactionGates, strictestGates } from './questProseGate'
import { proseHandIns, statedHandIns, stepsFromWalkthrough } from './questWalkthrough'

export interface DetailContext {
  names: QuestNames
  /** the wiki's id of the page (`quest-pages.json`) */
  pageId?: number
  /** the cached page's revision */
  rev?: number
  /** an item page's title for a name in any spelling, or undefined when it is no item page */
  itemTitle: (name: string) => string | undefined
  /** the ingredients of an item's recipes (items.json), [] when it has none */
  ingredientsOf: (name: string) => readonly string[]
  /** an item's recipes (items.json `craftedBy`): a combine step takes its result's one recipe as its needs (questCombine.ts) */
  recipesOf?: (name: string) => readonly Recipe[]
}

type Canon = (name: string) => string

/** The one spelling of each item name for this quest. */
function canonFor(q: QuestEntry, ctx: DetailContext): Canon {
  const own = new Map<string, string>()
  for (const name of [...(q.rewards ?? []).map((r) => r.name), ...(q.requiredItems ?? [])]) {
    if (!own.has(titleKey(name))) own.set(titleKey(name), name)
  }
  return (name) => own.get(titleKey(name)) ?? ctx.itemTitle(name) ?? name
}

function canonNeeds(list: QuestItemNeed[] | undefined, canon: Canon): QuestItemNeed[] | undefined {
  return list?.map((n) => ({ ...n, item: canon(n.item) }))
}

function canonStep(s: QuestStep, canon: Canon): QuestStep {
  const out: QuestStep = { ...s }
  if (s.gives) out.gives = canonNeeds(s.gives, canon)
  if (s.needs) out.needs = canonNeeds(s.needs, canon)
  if (s.receives) out.receives = [...new Set(s.receives.map(canon))]
  if (s.container !== undefined) out.container = canon(s.container)
  // The app's own name for the zone where it knows the page's spelling ("Plane of Air" is its Plane of Sky).
  if (s.zone !== undefined) out.zone = zoneDisplayName(zoneEntryFor(s.zone), s.zone) ?? s.zone
  return out
}

interface StepsRead {
  steps: QuestStep[]
  stepsFrom?: 'checklist' | 'walkthrough'
  checklist?: [number, string][]
  /** the checklist's lines in full, for telling whether it names an item in plain words */
  checklistText: string[]
  prereq: string[]
  turnIns: QuestItemNeed[]
  /** a page of several pieces, one part each (questTurnIn.ts) */
  setPage?: boolean
}

function readSteps(wikitext: string, seeds: StepSeeds): StepsRead {
  const lines = checklistLines(wikitext)
  if (lines.length > 0) {
    const r = stepsFromChecklist(lines, seeds)
    // a quest section of the page with no checklist of its own is read from its walkthrough (questSectionSteps.ts)
    const steps = withSectionWalkthroughs(r.steps, lines, wikitext, seeds)
    const stepsFrom = steps.length > 0 ? 'checklist' : undefined
    return { steps, stepsFrom, checklist: r.checklist, checklistText: r.checklistText, prereq: r.prereq, turnIns: r.turnIns, setPage: r.setPage }
  }
  const steps = stepsFromWalkthrough(wikitext, seeds)
  return { steps, stepsFrom: steps.length > 0 ? 'walkthrough' : undefined, checklistText: [], prereq: [], turnIns: [] }
}

/**
 * A checklist line can name an item in plain words, or as a title no step carries ("Hand in the
 * THREE RESONANCE CRYSTALS"): an item the checklist's text names is part of the quest, not "only
 * mentioned".
 */
function notInChecklist(mentioned: string[] | undefined, checklist: readonly string[]): string[] | undefined {
  if (!mentioned || checklist.length === 0) return mentioned
  const text = checklist.join('\n').toLowerCase()
  const bare = (item: string): string => item.toLowerCase().replace(/^(?:a|an|the)\s+/, '').replace(/\s*\([^)]*\)\s*$/, '')
  return mentioned.filter((item) => !text.includes(bare(item)))
}

/** Set `key` only when the value says something: no empty list, no `false`, no undefined. */
function put<K extends keyof QuestDetail>(d: QuestDetail, key: K, value: QuestDetail[K] | undefined): void {
  if (value === undefined || value === false) return
  if (Array.isArray(value) && value.length === 0) return
  d[key] = value
}

/** What may follow a name in a header cell: `Jemoz Lerkarson (loc: 59, 350, -27.81)`, `Marlyn McMerin Loc: -3813, 1668`. */
const CELL_NOTE_RE = /\s*(?:\(.*|\bLoc:.*)$/i

/**
 * The NPCs a header cell names, one name each: the cell as written when it is a mob page, else its
 * listed members (`Xlixinar Arcut, Drixiv Arcut`). A step's NPC is one NPC, never the cell.
 */
export function cellNpcs(cell: string | undefined, isNpc: (name: string) => boolean): string[] {
  if (cell === undefined || /^various$/i.test(cell.trim())) return []
  if (isNpc(cell)) return [cell]
  return listedNames(cell.replace(CELL_NOTE_RE, '')).filter((n) => /[a-z]{3}/i.test(n) && !/^(?:various|others?)$/i.test(n))
}

/**
 * The quest's gates: the header's rows and the page's own sentences, one per faction, the strictest
 * stated. A step's gate for the same faction counts when it is stricter (the page said both).
 */
function questGates(wikitext: string, read: StepsRead, steps: readonly QuestStep[], isFaction: (name: string) => boolean): QuestFactionGate[] {
  const own = [...headerFactionGates(wikitext, isFaction), ...proseFactionGates(wikitext, isFaction, new Set(read.checklistText))]
  const factions = new Set(own.map((g) => g.faction?.toLowerCase()))
  const onSteps = steps.flatMap((s) => (s.gate?.faction !== undefined && factions.has(s.gate.faction.toLowerCase()) ? [s.gate] : []))
  return strictestGates([...own, ...onSteps]).gates
}

/** The walkthrough's instruction lines state more hand-ins than the steps read from it. */
function isPartial(wikitext: string, read: StepsRead): boolean {
  if (read.stepsFrom !== 'walkthrough') return false
  return statedHandIns(wikitext) > read.steps.filter((s) => s.kind === 'give').length
}


export function buildQuestDetail(q: QuestEntry, wikitext: string, ctx: DetailContext): QuestDetail {
  const isNpc = (name: string): boolean => ctx.names.isNpc(name)
  const givers = cellNpcs(q.giver, isNpc)
  const npcs = [...new Set([...givers, ...(q.relatedNpcs ?? []).flatMap((n) => cellNpcs(n, isNpc))])]
  const rewards = (q.rewards ?? []).map((r) => r.name)
  const items = [...(q.requiredItems ?? []), ...rewards]
  const seeds: StepSeeds = { names: ctx.names, npcs, rewards, items, givers, giver: givers.length === 1 ? givers[0] : undefined }
  const canon = canonFor(q, ctx)
  const read = readSteps(wikitext, seeds)
  const canonical = read.steps.map((s) => canonStep(s, canon))
  const recipesOf = ctx.recipesOf
  const steps = recipesOf ? withRecipeNeeds(canonical, { recipesOf, isItem: (name) => ctx.names.isItem(name) }) : canonical
  const say = parseSayLines(wikitext, npcs, isNpc)
  const split = splitHandIns({
    required: q.requiredItems ?? [],
    steps,
    fromChecklist: read.checklist !== undefined,
    summed: read.setPage === true ? summedHandIns(steps) : undefined,
    turnIns: canonNeeds(read.turnIns, canon) ?? [],
    ingredientsOf: ctx.ingredientsOf,
    prose: () => canonNeeds(proseHandIns(wikitext, seeds), canon) ?? [],
    speech: () => speechHandIns(wikitext, q.requiredItems ?? []),
    // a page of several quests (the wiki names them `... Quests`: `Muffin Quests`) is left alone: its other quests hand in what one of them combines
    combines: () => (q.page.endsWith(' Quests') ? [] : handedCombines(wikitext, (name) => ctx.names.isItem(name)).map((c) => ({ ...c, result: canon(c.result) })))
  })
  const prereq = [...new Set([...headerPrereqs(wikitext), ...prosePrereqs(wikitext), ...read.prereq])].filter((p) => titleKey(p) !== titleKey(q.page))
  const d: QuestDetail = {}
  put(d, 'pageId', ctx.pageId)
  put(d, 'pageRev', ctx.rev)
  put(d, 'epic', isEpic(q.page, q.eraTag))
  put(d, 'giverLoc', giverLoc(wikitext, q.giver))
  put(d, 'sayLines', say.sayLines)
  put(d, 'keywords', say.keywords)
  put(d, 'factionGates', questGates(wikitext, read, steps, (name) => ctx.names.isFaction(name)))
  put(d, 'steps', steps)
  put(d, 'stepsFrom', read.stepsFrom)
  put(d, 'handIns', split.handIns)
  put(d, 'mentioned', notInChecklist(split.mentioned, read.checklistText))
  put(d, 'checklist', read.checklist)
  put(d, 'prereqQuests', prereq)
  put(d, 'unsolved', isUnsolved(wikitext))
  if (isPartial(wikitext, read)) d.stepsPartial = true
  // the cached page as it is: no trim has run on `wikitext`, so the {{Delete}} tag is still there
  put(d, 'wikiDeleted', wikiDeletedReason(wikitext))
  return d
}
