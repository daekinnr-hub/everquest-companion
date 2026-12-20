// shared/quests/questSay.ts — a quest step's say line as the game command to paste (owner, 2026-12-08, on the quest
// overlay's 'Talk to Brother Balatin (say "I follow the brotherhood of the Lost Circle.")': "give me a copy command for
// the text to say"). THE ONE builder every copy of a say line goes through: the Start card's say chips, the step panel,
// the step list and the Next tiles, and the quest overlay's row button. Pure.
//
// The command is `/say <the words>`: the words exactly as the page gives them, trailing punctuation kept (the NPC reads
// the whole line), surrounding quotes dropped. A text holding several quoted phrases ('"Hail" then "I follow ..."') is
// several say lines, one command each. /say reaches only the NPC the player has targeted, so every copy's hover names
// whom to target first.

/** One say line ready to copy: the words, the command, the hover's words. */
export interface QuestSayCopy {
  phrase: string
  command: string
  tip: string
}

/** Quote marks a page writes around spoken words: double ones (straight or curly) and single ones as a pair. */
const DOUBLE = '"“”„«»'
const SINGLE_OPEN = "'‘"
const SINGLE_CLOSE = "'’"
const QUOTED = new RegExp(`[${DOUBLE}]([^${DOUBLE}]+)[${DOUBLE}]`, 'g')

/** The words without the quotes around them. A double quote at either end goes; single quotes only as a pair, so an
 *  apostrophe ("I'll", "the Ogres'") stays. */
function unquoted(text: string): string {
  let t = text.trim()
  for (;;) {
    const a = t.charAt(0)
    const z = t.charAt(t.length - 1)
    if (t === '') return t
    if (DOUBLE.includes(a)) t = t.slice(1).trim()
    else if (DOUBLE.includes(z)) t = t.slice(0, -1).trim()
    else if (t.length >= 2 && SINGLE_OPEN.includes(a) && SINGLE_CLOSE.includes(z)) t = t.slice(1, -1).trim()
    else return t
  }
}

/** The say lines in a step's say text: each quoted phrase when it quotes several, else each of a `; ` list (the AI
 *  review's reader writes a talk's lines that way: Shaman Epic's "Hail, a lesser spirit; Yes; He threatened my life; ...",
 *  2026-12-09; no say line of the pack holds a `;` of its own), else the whole text unquoted. */
export function questSayPhrases(say: string | undefined): string[] {
  if (say === undefined) return []
  const quoted = [...say.matchAll(QUOTED)].map((m) => (m[1] ?? '').trim()).filter((p) => p !== '')
  if (quoted.length > 1) return quoted
  return say
    .split(/\s*;\s*/)
    .map(unquoted)
    .filter((p) => p !== '')
}

/** What a say line copies: `/say I follow the brotherhood of the Lost Circle.` (no quotes, punctuation kept). */
export function questSayCommand(say: string): string {
  return `/say ${unquoted(say)}`
}

/** The hover on a say copy: /say reaches only the NPC the player has targeted. */
export function questSayTip(npc: string | undefined): string {
  const who = npc === undefined || npc.trim() === '' ? 'the NPC' : npc.trim()
  return `Target ${who} first, then paste it into the chat box`
}

/** A step's say text as copies, one per say line it holds; [] when it says nothing. */
export function questSayCopies(say: string | undefined, npc?: string): QuestSayCopy[] {
  return questSayCopiesOf(questSayPhrases(say), npc)
}

/** Say lines already split (a step's `questNodeSays`) as copies, one each. */
export function questSayCopiesOf(phrases: readonly string[], npc?: string): QuestSayCopy[] {
  const tip = questSayTip(npc)
  return phrases.map((phrase) => ({ phrase, command: `/say ${phrase}`, tip }))
}

/** What a step says, in order: its own words when its line gives them, else the walkthrough's say lines to its NPC
 *  (`sayChain`, questSayChain.ts: the Shaman Epic's "Hail, a lesser spirit", "Yes", "He threatened my life" ...). */
export function questNodeSays(n: { say?: string | undefined; sayChain?: readonly string[] | undefined }): string[] {
  const own = questSayPhrases(n.say)
  const chain = n.sayChain ?? []
  // a hand-in's follow-up says its chain's last line as its own words (the talk rule's): the chain holds them all
  return own.length > 0 && !own.every((p) => chain.includes(p)) ? own : [...(chain.length > 0 ? chain : own)]
}
