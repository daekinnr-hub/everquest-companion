/**
 * Steps the PAGE says are needed for more than what they say or hand over (owner, 2026-12-05: "are these 273 steps
 * needed, do any of the hails require happening before you can say your keywords or turn ins?"). The bar weighs a hail
 * or talk to a known NPC, and a step that only says where a handed item comes from, as MINOR (questReviewCompare.ts,
 * F1 / F2). A step in one of these closed shapes is SERIOUS instead, read from the wikitext with no model:
 * - a TASK: the page follows the step's words to say with "You have been assigned the task" before the next thing
 *   the player says (Something is Wrrrong: "explorrre the island");
 * - a SPAWN (a talk or an item source): a sentence that names the step's NPC says something spawns or appears after,
 *   once or when the player hands, gives, talks, hails, says or asks, or calls an act the trigger of a spawn (Grim's
 *   Tiger Revenge: "The three tigers spawn after you talk to Grim"; Duster Models: "Duster X spawns 1 min after handing
 *   Drekon Vebnebber a Daily Log"). A natural spawn cycle ("until Cleaner VII spawns", "shares a spawn cycle") is no
 *   quest act;
 * - the ONLY SOURCE (get, loot, buy, kill): a sentence that names the step's NPC says the item from elsewhere will not
 *   work, only these drop the correct one, or each one's is unique, where the item's card lists every source alike
 *   (Nillipuss the Brownie: "a merchant also sells Jum jum that won't work"; Bandit Sisters: "unique to each sister").
 * Measured 2026-12-05 on the 273 steps the bar dropped: no page says a hail itself is needed; these shapes hold on 2
 * talks and 7 item sources on 5 pages (QUEST_REVIEW.md "THE BAR"). PURE.
 */
import type { QuestStepKind } from '../../src/shared/quests/types'
import { normText, onPage, pageLines, sentencesOf } from './questReviewText'
import { QUEST_NPC_TITLES } from '../../src/shared/quests/questSpawn'

export interface PageNeeds {
  /** words to say (normalized) the page follows with a task assignment */
  taskSays: string[]
  /** sentences (normalized) that tie a spawn to an act of the player */
  spawns: string[]
  /** sentences (normalized) that say only this source works */
  onlySources: string[]
}

const ACT = '(?:hand|hands|handing|handed|give|gives|giving|gave|turn|turning|talk|talks|talking|speak|speaking|hail|hailing|say|saying|ask|asking|tell|telling)'
const SPAWN_AFTER = new RegExp(` (?:spawns?|spawned|appears?) (?:.* )?(?:after|once|when) (?:.* )?${ACT} `)
const SPAWN_TRIGGER = / trigger (?:to )?(?:the )?spawn| spawn (?:.* )?trigger(?:ed|s)? /
const ONLY_SOURCE = / (?:wont|will not|does not|doesnt|do not|dont) work | only (?:.* )?drops? (?:the )?(?:correct|right) | unique to each /
const TASK = ' you have been assigned the task '
const YOU_SAY = /^\W*you say\b/i

/** The page's sentences, normalized, the says and the lines after each one kept apart. */
export function pageNeeds(wikitext: string): PageNeeds {
  const lines = pageLines(wikitext).map((l) => l.text)
  const sentences = lines.flatMap((l) => sentencesOf(l)).map(normText)
  const taskSays: string[] = []
  lines.forEach((line, i) => {
    if (!YOU_SAY.test(line)) return
    for (let j = i + 1; j < lines.length && j <= i + 8; j++) {
      if (YOU_SAY.test(lines[j])) break
      if (normText(lines[j]).includes(TASK)) {
        taskSays.push(normText(line.replace(YOU_SAY, '')))
        break
      }
    }
  })
  return { taskSays, spawns: sentences.filter((s) => SPAWN_AFTER.test(s) || SPAWN_TRIGGER.test(s)), onlySources: sentences.filter((s) => ONLY_SOURCE.test(s)) }
}

const firstWord = (npc: string): string => normText(npc.trim().split(/\s+/)[0] ?? '').trim()

/**
 * Does the sentence name the NPC: the whole name, or a proper name's first word (`Grim` for Grim Oakfist) when no
 * other NPC of the page's steps shares it (`Duster V` is not named by "Duster X spawns").
 */
export function namesNpc(sentence: string, npc: string, others: readonly string[] = []): boolean {
  if (onPage(sentence, npc)) return true
  const words = npc.trim().split(/\s+/)
  const first = firstWord(npc)
  const proper = words.length > 1 && /^[A-Z]/.test(npc.trim()) && !/^(?:a|an|the)$/i.test(words[0] ?? '')
  const shared = others.some((o) => normText(o) !== normText(npc) && firstWord(o) === first)
  return proper && !shared && first.length >= 4 && !QUEST_NPC_TITLES.has(first) && sentence.includes(` ${first} `)
}

const SOURCE_KINDS: ReadonlySet<QuestStepKind> = new Set(['get', 'loot', 'buy', 'kill'])
/** The kinds the bar can weigh MINOR for what they only say (a hail, a source): a hand-in counts on its own. */
const SPAWN_KINDS: ReadonlySet<QuestStepKind> = new Set([...SOURCE_KINDS, 'talk'])

/** Why the page needs this step (a task, a spawn, the only source), or undefined when it ties nothing to it. `npcs`:
 *  the NPCs of the page's steps (rules and reading), so a shared first word names none of them. */
export function neededWhy(s: { kind: QuestStepKind; npc?: string; say?: string }, needs: PageNeeds | undefined, npcs: readonly string[] = []): string | undefined {
  if (!needs) return undefined
  const say = s.say === undefined ? '' : normText(s.say).trim()
  if (say !== '' && needs.taskSays.some((t) => t.includes(` ${say} `))) return 'a talk that assigns a task'
  const npc = s.npc
  if (npc === undefined || normText(npc).trim() === '') return undefined
  if (SPAWN_KINDS.has(s.kind) && needs.spawns.some((x) => namesNpc(x, npc, npcs))) return 'a step the page ties a spawn to'
  if (SOURCE_KINDS.has(s.kind) && needs.onlySources.some((x) => namesNpc(x, npc, npcs))) return 'the only source that works'
  return undefined
}
