/**
 * Steps and hand-ins read from a walkthrough, for the pages with no checklist. PURE.
 *
 * Only the lines an editor wrote as instructions are read, never the prose around them:
 *
 *   '''Hand in three [[Fire Beetle Eye]]s.'''     a bold-only line (the classic one-turn-in page)
 *   # Kill [[Capt Surestout]] in the [[Ocean of Tears]] at location +800, -5400.     a numbered line
 *
 * and, since audit B4 (2026-12-11), a prose or italic line's sentence that opens with an act verb:
 *
 *   Kill Pungla, loot the [[Ogre Head]], then return to [[Oggok]] and give it to [[Clurg (NPC)|Clurg]]:
 *
 * and, since audit B7 (2026-12-11), a say line followed by the game's receipt of a linked item, as a talk step that yields it:
 *
 *   You say, 'I'll help with today's collections'      (answered by `: Vicus Nonad says '...'`)
 *   '''You receive a [[Tax Collection Box]].'''
 *
 * Each goes through the checklist's own line reader (questStepLine.ts) and is kept only when it
 * read as a whole act: a hand-in with its NPC, a kill with its mob, a say with its words and NPC,
 * an item to obtain. A hand-in line that names no NPC is to the NPC who spoke last above it
 * (`: Basher Nanrum says '...'`). The step's `text` is written here from what was read ("Give 3x
 * Fire Beetle Eye to Basher Nanrum"): the walkthrough's own sentences are not copied into data.
 *
 * `proseHandIns` is the looser read behind `QuestDetail.handIns` on a page with no steps at all:
 * the linked items of any sentence, cut at its hand-in verb, that reads as a hand-in.
 */
import type { QuestItemNeed, QuestStep } from '../../src/shared/quests/types'
import { normalizeLine, tokenize } from './questLine'
import { boldLine, ESTIMATE_RE, italicLine, splitSections, stripMarkup, TIP_RE, titleKey } from './questPage'
import { FILLER_RE, OPTIONAL_RE, readStepLine, VERBS } from './questStepLine'
import type { StepDraft } from './questStepLine'
import { StepMemory } from './questStepMemory'
import { withoutMadeVia } from './questCombine'
import { sayLineAt, speakerOfLine } from './questSay'
import { stepId } from './questSteps'
import type { StepSeeds } from './questSteps'

const REWARD_HEADING_RE = /^(?!.*\bwalkthrough\b).*\brewards?\b/i
/** A numbered line: the wiki's `#` list, or a number the editor typed (`2. Give [[Puab's Token]] to ...`). */
const NUMBERED_RE = /^\s*(?:#(?![#:*])|\d{1,2}[.)]\s)\s*(.+)$/
const SPEAKER_RE = /^[\s:*]*(.{2,60}?)\s+(?:says?|shouts?|replies|responds|exclaims)\b,?\s*['"]/i
const PART_RE = /^\s*;\s*(.+)$/
const FACBLOCK_OPEN_RE = /<div[^>]*facblock/i
const FACBLOCK_CLOSE_RE = /<\/div>/i

function items(list: readonly QuestItemNeed[] | undefined): string {
  return (list ?? []).map((n) => (n.count ? `${String(n.count)}x ${n.item}` : n.item)).join(', ')
}

const yields = (d: StepDraft): string => (d.receives ?? []).join(', ')
const withTail = (lead: string, word: string, tail: string | undefined): string => (tail ? `${lead} ${word} ${tail}` : lead)

/** One kind's sentence, from what the line reader took; '' where a needed part is missing. */
const DESCRIBE: Partial<Record<StepDraft['kind'], (d: StepDraft) => string>> = {
  give: (d) => {
    const given = [items(d.gives), d.coin].filter(Boolean).join(' and ')
    return d.npc && given ? `Give ${given} to ${d.npc}` : ''
  },
  kill: (d) => (d.npc ? withTail(`Kill ${d.npc}`, 'and loot', yields(d)) : ''),
  talk: (d) => (d.npc && d.say ? `Say "${d.say}" to ${d.npc}` : ''),
  get: (d) => (d.needs?.length ? withTail(`Obtain ${items(d.needs)}`, 'from', d.npc) : ''),
  buy: (d) => (d.needs?.length ? `Buy ${items(d.needs)}` : ''),
  loot: (d) => (yields(d) ? `Loot ${yields(d)}` : ''),
  craft: (d) => (yields(d) ? withTail(`Make ${yields(d)}`, 'in', d.container) : '')
}

/** A step's text in our words. Undefined when the line was not a whole act. */
function describe(d: StepDraft): string | undefined {
  const said = DESCRIBE[d.kind]?.(d) ?? ''
  return said === '' ? undefined : said
}

interface Walk {
  seeds: StepSeeds
  known: Map<string, string>
  memory: StepMemory
  steps: QuestStep[]
  seen: Set<string>
  part?: string
  speaker?: string
  inFacblock: boolean
  /** say, NPC and item of each say-then-receive talk read (audit B7): one step per act */
  talked: Set<string>
  /** a hand-in to a named NPC whose thing is unread is kept in the page's words (WalkOptions) */
  unreadGives?: boolean
}

export interface WalkOptions {
  /** keep a hand-in to a named NPC whose thing no name reads, in the page's own words (`Give the summons to Grand Master
   *  Glox`), as a checklist line is: for a quest section of a checklisted page (questSectionSteps.ts) */
  unreadGives?: boolean
}

/** The sentence only says what the one before it yields: the line reader took it with that one. */
const RESULT_RE = /^(?:you\s+)?(?:will\s+)?(?:rec(?:ei|ie)ves?|loots?)\b/i

/** A later sentence hands something to "him" or "her": the NPC the line named. `Bring them back along with ...` names nobody. */
const TO_THEM_RE = /\b(?:give|hand|bring|offer|deliver)s?\s+(?:(?:it|them|this|that)\s+)?(?:(?:back|over)\s+)?(?:to\s+)?(?:him|her)\b|\bto\s+(?:him|her)\b/i

/** The last NPC a sentence links: who a "her" in the next sentence of the same line means. */
function npcNamedIn(w: Walk, sentence: string): string | undefined {
  const names = w.seeds.names
  return tokenize(normalizeLine(sentence))
    .links.filter((l) => names.isNpc(l.target) && !names.isItem(l.target) && !names.isZone(l.target))
    .at(-1)?.target
}

/**
 * One instruction line, sentence by sentence: `Travel to ... [[Serna Tasknon]] is located at ... Give
 * her the Inert Potion.` A hand-in that names nobody is to the NPC who spoke last when it opens the
 * line, and to the NPC the line itself named when it comes later; one that says where to go first
 * ("Return to Davorre and give him ...") names its own, read or not.
 */
function addStep(w: Walk, text: string): void {
  const ctx = { names: w.seeds.names, memory: w.memory, part: w.part }
  let near: string | undefined
  normalizeLine(text)
    .split(SENTENCE_RE)
    .forEach((sentence, i, all) => {
      if (i === 1 && RESULT_RE.test(sentence)) return
      // The first sentence is read with the one after it, which may be its result (`... Receive [[X]].`).
      const d = readStepLine(i === 0 ? all.slice(0, 2).join(' ') : sentence, ctx)
      if (d.kind === 'give' && d.npc === undefined && !d.ledIn) d.npc = i === 0 ? w.speaker : TO_THEM_RE.test(sentence) ? near : undefined
      pushStep(w, d)
      near = npcNamedIn(w, sentence) ?? d.npc ?? near
    })
}

function pushStep(w: Walk, d: StepDraft): void {
  // A hand-in with a thing left unread would be written here as less than the page asks for.
  const said = d.kind === 'give' && d.unread ? (w.unreadGives === true && d.npc !== undefined ? pageWords(d.text) : undefined) : describe(d)
  if (said === undefined) return
  const id = stepId(w.part, said)
  if (w.seen.has(id)) return
  w.seen.add(id)
  // No zone or position: in a walkthrough's sentence they belong to whatever its last clause is about
  // (`Hand [[Nultal Malfoot]] 4 [[Skunk Scent Gland]]s, looted from ... the [[Butcherblock Mountains]]`).
  const { headingLike: _h, receiveOnly: _r, prereq: _p, ledIn: _i, wanted: _w, unread: _u, text: _t, loc: _l, zone: _z, ...rest } = d
  const step: QuestStep = { ...rest, id, order: w.steps.length, text: said }
  if (w.part !== undefined) step.part = w.part
  w.steps.push(step)
}

/** A `;Heading` names the part from here on; an NPC's own line names who spoke last. Neither is an instruction. */
function namesPartOrSpeaker(w: Walk, line: string): boolean {
  // `;You say, 'What lost skulls?'` is a say line set in bold by its `;`, not the name of a part.
  const part = /^\s*;\s*You say\b/i.test(line) ? null : PART_RE.exec(line)
  const speaker = part ? null : SPEAKER_RE.exec(stripMarkup(line))
  if (part) w.part = stripMarkup(part[1]).replace(/:$/, '').trim() || undefined
  if (speaker) w.speaker = w.known.get(titleKey(speaker[1].trim()))
  return part !== null || speaker !== null
}

/** How far below a say line its receipt may stand (`You say ...`, its answer, blank lines between). */
const RECEIPT_REACH = 6
/** The game's line for an item handed to the player: `'''You receive a [[Tax Collection Box]].'''`, `You recieve: [[X]]`. */
const RECEIPT_RE = /^[\s:;*#']*(?:<[^>]+>\s*)*'*\s*You\s+(?:receive|recieve)d?\b:?\s*/i
/** What may stand between "You receive" and the item's link: `a`, `a 2-slot`, `a flask of`, `the first ring:`, a quote. */
const RECEIPT_LEAD_RE = /^["'\s]*(?:[\w`'-]+:?\s+){0,4}["'\s]*$/
const BLANK_RE = /^[\s:;*']*(?:<br\s*\/?>)?\s*$/i

/** The item a receipt line hands the player, linked right after "You receive"; undefined for any other line. */
function receivedItem(w: Walk, line: string): string | undefined {
  const head = RECEIPT_RE.exec(line)
  if (head === null) return undefined
  const rest = line.slice(head[0].length)
  const link = /\[\[([^\]|#]+)/.exec(rest)
  if (link === null || !RECEIPT_LEAD_RE.test(rest.slice(0, link.index))) return undefined
  const target = link[1].trim()
  return w.seeds.names.isItem(target) ? target : undefined
}

/** After the words read, the say line holds only its closing quote, a full stop or a note in brackets. */
const SAY_END_RE = /^\s*['"]?\s*[.!?]?\s*(?:\(.*\)\s*)?$/

/**
 * The words read are the whole saying: `You say, 'I have contributed to the Scouts' cause'` reads as "... the Scouts"
 * (the apostrophe closes the quote), a step the player could not say; none is made.
 */
function saysItAll(line: string, say: string): boolean {
  const plain = stripMarkup(line.replace(/'{2,}/g, '')).replace(/<[^>]+>/g, '')
  const at = plain.lastIndexOf(say)
  return at >= 0 && SAY_END_RE.test(plain.slice(at + say.length))
}

/**
 * A say line, then the game's `You receive [[X]]` (audit B7, 2026-12-11): a talk step to the NPC who answers it that
 * yields X. Only blank lines and that NPC's one answer may stand between them, within `RECEIPT_REACH` lines: a hand-in,
 * an emote, another speaker or the next say line means the item came of something else, and no step is guessed.
 */
function readSayReceipt(w: Walk, lines: readonly string[], i: number): void {
  const said = sayLineAt(lines, i, w.known, (name) => w.seeds.names.isNpc(name))
  if (said?.npc === undefined || !saysItAll(lines[i], said.say)) return
  let answers = 0
  for (let j = i + 1; j < lines.length && j <= i + RECEIPT_REACH; j++) {
    const item = receivedItem(w, lines[j])
    if (item !== undefined) {
      // the same words to the same NPC for the same item again (under a faction's part) is the same act
      const act = titleKey(`${said.npc}|${said.say}|${item}`)
      if (!w.talked.has(act)) pushStep(w, { kind: 'talk', text: '', npc: said.npc, say: said.say, receives: [item], headingLike: false })
      w.talked.add(act)
      return
    }
    if (BLANK_RE.test(lines[j])) continue
    // only the NPC's one answer: a second line of theirs answers something else (a hand-in: `Thank thee for this tome`)
    if (speakerOfLine(lines[j], w.known, (name) => w.seeds.names.isNpc(name)) !== said.npc || ++answers > 1) return
  }
}

function walkLine(w: Walk, lines: readonly string[], i: number): void {
  const line = lines[i]
  if (FACBLOCK_OPEN_RE.test(line)) w.inFacblock = true
  if (w.inFacblock) {
    if (FACBLOCK_CLOSE_RE.test(line)) w.inFacblock = false
    return
  }
  readSayReceipt(w, lines, i)
  if (namesPartOrSpeaker(w, line)) return
  const instruction = boldLine(line) ?? NUMBERED_RE.exec(line)?.[1]
  if (instruction !== undefined) addStep(w, instruction)
  else readProse(w, line)
}

/** A plain-text sentence that opens with an act verb (after `Then`, `Next`, ...): `Kill Pungla, loot ...`; not `Receive ...`. */
function opensWithAct(sentence: string): boolean {
  const body = sentence.trim().replace(OPTIONAL_RE, '').replace(FILLER_RE, '')
  return VERBS.some(([pattern, verb]) => verb !== 'receive' && pattern.test(body))
}

/** A line that holds no instruction of its own: a say or receipt line, a table row, a template, a heading. */
const NOT_PROSE_RE = /^[\s:;*']*(?:You\s+(?:say|receive|recieve)\b|[{|!=])/i

/**
 * The sentences of a prose or italic line, one by one, `act` where one opens with an act verb (audit
 * B4); an italic line's too: `''[[Ornate Velium Pendant]] may also get you to dubious''` is no "Obtain".
 * A tip ("if", "bear in mind", "roughly") is none. Undefined for a bold or numbered line (read whole)
 * and a line that holds no instruction.
 */
function proseSentences(line: string): { text: string; act: boolean }[] | undefined {
  if (boldLine(line) !== undefined || NUMBERED_RE.test(line) || NOT_PROSE_RE.test(line)) return undefined
  const italic = italicLine(line)
  return normalizeLine((italic ?? line).replace(/^[\s:;*#']+/, ''))
    .split(SENTENCE_RE)
    .map((text) => ({ text, act: !TIP_RE.test(text) && opensWithAct(stripMarkup(text)) }))
}

/** Where a sentence turns to a second act, a hand-in: `..., then return to [[Oggok]] and give it to [[Clurg]]`. */
const LATER_HAND_IN_RE = /(?:,\s*|\s)(?:(?:and|then)\s+)+(?=(?:give|hand|turn in|bring|deliver|offer)\b)/i
/** `give it to ...`: the thing is the item the sentence named before. */
const GIVE_IT_RE = /^((?:give|hand|turn in|bring|deliver|offer)\s+)(?:it|that|them|these|those|this)\b/i
/** `Kill him for the [[Bracers of Erollisi]]`: who dies is the NPC the line named last. */
const KILL_HIM_RE = /^((?:(?:then|now|next|first)\s+)?(?:kill|slay|defeat)\s+)(?:him|her)\b/i

function lastItemIn(w: Walk, text: string): string | undefined {
  const names = w.seeds.names
  return tokenize(normalizeLine(text)).links.filter((l) => names.isItem(l.target)).at(-1)?.target
}

/**
 * A walkthrough line in prose or italics, sentence by sentence (audit B4, 2026-12-11). A sentence that
 * is a whole hand-in by its links is read as before (`proseGive`); one that opens with an act verb
 * is read by the line reader, and a hand-in it turns to after (`... and give it to [[Clurg]]`) as a
 * second act. "Him" and "her" are the NPC the line named last; an unnamed hand-in that opens the
 * line is to the NPC who spoke last, as on a bold line.
 */
function readProse(w: Walk, line: string): void {
  const sentences = proseSentences(line)
  if (sentences === undefined) {
    // a say or receipt line, a table row: a whole hand-in by its links is still read, as before
    if (line.includes('[[')) for (const sentence of line.replace(/^[\s:;*#']+/, '').split(SENTENCE_RE)) proseGive(w, sentence)
    return
  }
  let near: string | undefined
  sentences.forEach(({ text, act }, i) => {
    const gave = !ESTIMATE_RE.test(text) && text.includes('[[') && proseGive(w, text)
    if (act) readAct(w, text, { first: i === 0, near, gave, line })
    const named = referentIn(w, text)
    if (named.mentioned) near = named.safe
  })
}

/** A clause that tells of a death or a spawn: the NPC it names is not who a later "him" means (`he spawns once [[Thunder Spirit Princess]] dies`). */
const DEATH_RE = /\b(?:dies|died|dead|spawns?|spawned|despawns|respawns|killed|slain|defeated)\b/i
const CLAUSE_CUT_RE = /[,;:()]|\b(?:once|after|when|until|before|while)\b/i
const CLAUSE_CUTS_RE = new RegExp(CLAUSE_CUT_RE.source, 'gi')
const LINK_AT_RE = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g

/**
 * Who a later "him" or "her" on the line may mean: the last NPC a sentence links, unless that link is an
 * aside in brackets (`([[Key Master]]/Thunder Spirits Island)`, `(to island 1.5, [[Noble Dojorn]] Island)`)
 * or in a clause of a death or a spawn. A sentence that names an NPC only so leaves no safe referent:
 * the hand-in to "him" after it is dropped, not guessed.
 */
function referentIn(w: Walk, sentence: string): { mentioned: boolean; safe?: string } {
  const names = w.seeds.names
  const text = normalizeLine(sentence)
  let mentioned = false
  let safe: string | undefined
  for (const m of text.matchAll(LINK_AT_RE)) {
    const target = m[1].trim()
    if (!names.isNpc(target) || names.isItem(target) || names.isZone(target)) continue
    mentioned = true
    const before = text.slice(0, m.index)
    const inBrackets = (before.match(/\(/g) ?? []).length > (before.match(/\)/g) ?? []).length
    const start = [...before.matchAll(CLAUSE_CUTS_RE)].at(-1)?.index ?? 0
    const after = text.slice(m.index + m[0].length)
    const end = after.search(CLAUSE_CUT_RE)
    const clause = before.slice(start) + m[0] + (end < 0 ? after : after.slice(0, end))
    safe = inBrackets || DEATH_RE.test(clause) ? undefined : target
  }
  return { mentioned, safe }
}

interface ActAt {
  /** the sentence opens its line */
  first: boolean
  /** the NPC the line named last before it */
  near: string | undefined
  /** its hand-in was read whole by its links (`proseGive`) */
  gave: boolean
  line: string
}

function readAct(w: Walk, sentence: string, at: ActAt): void {
  const later = LATER_HAND_IN_RE.exec(sentence)
  const head = later ? sentence.slice(0, later.index) : sentence
  const own = at.near === undefined ? head : head.replace(KILL_HIM_RE, `$1[[${at.near}]]`)
  const d = readStepLine(own, { names: w.seeds.names, memory: w.memory, part: w.part })
  if (d.kind === 'give' && d.npc === undefined && !d.ledIn) d.npc = TO_THEM_RE.test(own) ? at.near : at.first ? w.speaker : undefined
  // the sentence's hand-in is the one its links already read whole
  if (!(at.gave && d.kind === 'give') && namesItsThings(w, own, d, at.line)) pushStep(w, d)
  if (later !== null && !at.gave) readLaterHandIn(w, head, sentence.slice(later.index + later[0].length), at)
}

/** `..., then return to [[Oggok]] and give it to [[Clurg]]`: "it" is the item the sentence named before. */
function readLaterHandIn(w: Walk, head: string, clause: string, at: ActAt): void {
  const item = lastItemIn(w, head)
  const read = item === undefined ? clause : clause.replace(GIVE_IT_RE, `$1[[${item}]]`)
  const g = readStepLine(read, { names: w.seeds.names, memory: w.memory, part: w.part })
  if (g.kind === 'give' && g.npc === undefined) g.npc = TO_THEM_RE.test(clause) ? (npcNamedIn(w, head) ?? at.near) : undefined
  if (namesItsThings(w, read, g, at.line)) pushStep(w, g)
}

/**
 * Prose's short forms are trusted only as far as its own line goes: each thing a step hands over or
 * needs is linked on the line (`... loot a [[Putrid Rib Bone]]. ... Give the rib bone to Niclaus.`), or its whole title
 * is written in the sentence (`Hand in Fishy Cat Tail to ...`). `Bring the choker` lines after a [[War
 * Wolf Choker]] and a [[Velium War Wolf Choker]], `the Full Component Mortar` read as the [[Component
 * Mortar]] are not.
 */
function namesItsThings(w: Walk, sentence: string, d: StepDraft, line: string): boolean {
  const names = w.seeds.names
  const linked = new Set([sentence, line].flatMap((text) => tokenize(normalizeLine(text)).links.map((l) => titleKey(l.target))))
  const plain = stripMarkup(sentence)
  const spelled = (item: string): boolean => {
    const at = plain.toLowerCase().indexOf(item.toLowerCase())
    const before = at < 0 ? undefined : /([A-Za-z`']+)\s+$/.exec(plain.slice(0, at))?.[1]
    return at >= 0 && (before === undefined || !names.isItem(`${before} ${item}`))
  }
  const things = [...(d.gives ?? []), ...(d.needs ?? [])]
  // `Hand in one of Spell: Talisman of Jasinth, ..., or Spell: Cannibalize III`: any one, not all of them.
  // What comes back may be one of several (`Hand Sir Morgan 5 gold pieces to randomly receive one of the rewards`).
  const handed = plain.split(YIELD_TURN_RE)[0]
  if (ONE_OF_RE.test(handed) || (things.length > 1 && /\bor\b/i.test(handed))) return false
  return things.every((n) => linked.has(titleKey(n.item)) || spelled(n.item))
}

const ONE_OF_RE = /\bone of\b/i
const YIELD_TURN_RE = /\b(?:to\s+(?:\w+\s+)?(?:receive|get)|receives?|for)\b/i

/**
 * A sentence of the walkthrough's prose that is a whole hand-in by itself: `Go back to [[The Kerran
 * Sha`rr]] and give them the [[Heretic Insurrection Orders]].` Kept only when the NPC is a linked
 * mob page and every item a linked item page: prose has no short forms this reader trusts.
 */
function proseGive(w: Walk, sentence: string): boolean {
  const names = w.seeds.names
  const text = normalizeLine(sentence)
  const forms = [text, ...handInForms(text)]
  for (const form of forms) {
    const d = readStepLine(form, { names, memory: new StepMemory(), part: w.part })
    const gives = d.gives ?? []
    if (d.kind !== 'give' || d.npc === undefined || !names.isNpc(d.npc) || gives.length === 0) continue
    if (!gives.every((g) => names.isItem(g.item))) continue
    pushStep(w, d)
    return true
  }
  return false
}

/** The walkthrough's own text: every section but the rewards, the header table off. */
function bodyLines(wikitext: string): string[] {
  const { lead, sections } = splitSections(wikitext.replace(/\r\n/g, '\n'))
  const body = [lead, ...sections.filter((s) => !REWARD_HEADING_RE.test(s.heading)).map((s) => s.text)]
  return body.join('\n').split('\n')
}

/** The steps a page with no checklist states as instructions; [] when it states none that read whole. */
/** A line's own words as a step's text: shown, no closing full stop. */
const pageWords = (text: string): string => stripMarkup(text).replace(/[.!]+\s*$/, '').trim()

export function stepsFromWalkthrough(wikitext: string, seeds: StepSeeds, opts: WalkOptions = {}): QuestStep[] {
  const memory = new StepMemory()
  for (const npc of seeds.npcs) memory.noteNpc(npc)
  for (const item of seeds.items ?? []) memory.noteNamed(item)
  const known = new Map(seeds.npcs.map((n) => [titleKey(n), n]))
  const w: Walk = { seeds, known, memory, steps: [], seen: new Set(), inFacblock: false, talked: new Set(), unreadGives: opts.unreadGives }
  const lines = bodyLines(wikitext)
  for (let i = 0; i < lines.length; i++) walkLine(w, lines, i)
  return w.steps
}

/** The verb of an instruction to hand something over (not `gives`, `gave`, `returned`: those tell what an NPC did). */
const HAND_IN_RE = /\b(?:hand(?:ing)?(?:\s+(?:in|over))?|giv(?:e|ing)|offer(?:ing)?|turn(?:ing)?[\s-]in(?:\s+of)?|bring(?:ing)?|return(?:ing)?(?!\s+to\b)|deliver(?:ing)?)\b/gi
/** What may stand right before that verb: the sentence's start, or a word that keeps the player as the one acting. */
const ACTOR_RE = /(?:^|[.;:,(]\s*|\b(?:to|and|then|must|should|can|may|you|now|next|upon|after|once|when|by|simply|just|please|(?:up)?on the)\s+)$/i
/** Before the verb: the sentence warns against the hand-in (`Garuc is not pleased if you give him ...`). */
const WARNING_RE = /\b(?:not|never|don't|do not|cannot|can't|won't|avoid|warning|instead of)\b/i
/** Before the verb: the sentence tells how the quest is come by, and the hand-in is an earlier quest's (`This quest is sometimes given to you after you return 4 [[Bone Chips]] ...`). */
const EARLIER_RE = /\b(?:quest|task)\s+(?:is|was|can be|may be)\s+(?:\w+\s+)?(?:given|offered|started|unlocked|available)\b/i
/** After the verb: the thing goes to the player, so it is no hand-in. */
const TO_PLAYER_RE = /^\s*(?:you|back|it back|out)\b|\b(?:to|for)\s+you\b/i
const SENTENCE_RE = /(?<=[.!?])\s+(?=[A-Z'[])/
/** Where a hand-in's sentence turns to what comes of it: `The reward when you turn in two [[Liver]] is a [[Bladder]]`. */
const OUTCOME_RE = /\b(?:is|are)\s+(?:a|an|the|your)\b/i

/** A sentence re-read from each of its hand-in verbs on, as `Give ...`: the verb the player acts by, not one about the NPC. */
function handInForms(text: string): string[] {
  const out: string[] = []
  for (const verb of text.matchAll(HAND_IN_RE)) {
    const before = text.slice(0, verb.index)
    const after = text.slice(verb.index + verb[0].length)
    if (ACTOR_RE.test(before) && !WARNING_RE.test(before) && !EARLIER_RE.test(before) && !TO_PLAYER_RE.test(after)) out.push(`Give ${after.split(OUTCOME_RE)[0]}`)
  }
  return out
}

/** The game's own line for a hand-in, quoted on the page: `You give the note to [[Harbinger Glosk]]`, `You offered 1 Emissary Head to ...`. */
const LOG_GIVE_RE = /^[\s:*']*You (?:give|gave|hand|handed|offer|offered)\b/i
const LOG_PAST_RE = /^[\s:*']*You (?:gave|handed|offered)\b/i
const LINK_RE = /\[\[\s*([^\]|#]+)/g

/**
 * How many different hand-ins the walkthrough's instruction lines state: its bold and numbered
 * lines, the game's own `You give ...` lines, and the act sentences of its prose and italic lines
 * (audit B4, never a tip), each sentence that tells the player to hand something over, counted once
 * per set of things it links.
 */
export function statedHandIns(wikitext: string): number {
  const seen = new Set<string>()
  let inFacblock = false
  for (const line of bodyLines(wikitext)) {
    if (FACBLOCK_OPEN_RE.test(line)) inFacblock = true
    const skip = inFacblock || SPEAKER_RE.test(stripMarkup(line))
    if (FACBLOCK_CLOSE_RE.test(line)) inFacblock = false
    if (!skip) for (const key of handInKeys(line)) seen.add(key)
  }
  return seen.size
}

/** One key per hand-in sentence of an instruction line: the things it links, else its words. */
function handInKeys(line: string): string[] {
  const instruction = boldLine(line) ?? NUMBERED_RE.exec(line)?.[1] ?? (LOG_GIVE_RE.test(line) ? line : undefined)
  // a prose or italic line: its act sentences (audit B4), never its tips
  const sentences = instruction?.split(SENTENCE_RE) ?? (proseSentences(line) ?? []).filter((s) => s.act).map((s) => s.text)
  const out: string[] = []
  for (const sentence of sentences) {
    const said = normalizeLine(sentence).replace(LOG_PAST_RE, 'You give')
    if (handInForms(said).length === 0) continue
    const links = [...sentence.matchAll(LINK_RE)].map((m) => titleKey(m[1])).sort()
    out.push(links.length > 0 ? links.join('|') : titleKey(stripMarkup(sentence)))
  }
  return out
}

/** The hand-in a sentence states, read from its first hand-in verb that has one (`Return to X and give ...`: the second). */
function handInOf(sentence: string, seeds: StepSeeds): QuestItemNeed[] {
  for (const form of handInForms(normalizeLine(sentence))) {
    const d = readStepLine(form, { names: seeds.names, memory: new StepMemory(), part: undefined })
    if (d.kind === 'give' && d.gives?.length) return d.gives
  }
  return []
}

/** The hand-ins one line's sentences state. */
function lineHandIns(line: string, seeds: StepSeeds): QuestItemNeed[] {
  // `[[Metal Bits]] (made via ... 2 [[Small Pieces of Ore]] ...`: what an item is made of is no hand-in (questCombine.ts)
  return withoutMadeVia(line)
    .replace(/^[\s:;*#']+/, '')
    .split(SENTENCE_RE)
    .flatMap((sentence) => handInOf(sentence, seeds))
}

/** Items the page's own sentences say to hand over, with the highest count stated for each. */
export function proseHandIns(wikitext: string, seeds: StepSeeds): QuestItemNeed[] {
  const out = new Map<string, QuestItemNeed>()
  let inFacblock = false
  for (const line of bodyLines(wikitext)) {
    if (FACBLOCK_OPEN_RE.test(line)) inFacblock = true
    const skip = inFacblock || SPEAKER_RE.test(stripMarkup(line))
    if (FACBLOCK_CLOSE_RE.test(line)) inFacblock = false
    if (skip || !line.includes('[[')) continue
    for (const need of lineHandIns(line, seeds)) {
      const prev = out.get(titleKey(need.item))
      if (!prev || (need.count ?? 1) > (prev.count ?? 1)) out.set(titleKey(need.item), need)
    }
  }
  return [...out.values()]
}
