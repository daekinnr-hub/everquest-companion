// shared/quests/questWaitTime.ts — HOW LONG A TIMED WAIT TAKES (owner, 2026-12-08, Shaman Epic's Test of Patience: "we need
// a warning on the step that starts this indicating how long it will take ... and we can measure it all"; "we need it to
// say ! WARNING: Step will take 1 hour, or something"). The walkthrough times its waits in prose ("Four minutes later,
// Srafen the Soaked will appear.", "11 minutes after Dillon the Drowned appears, Srafen will speak.", "3-4 minutes later
// a greater spirit will spawn."); the parser keeps those sentences on the say line after them (questSay.ts `wait`,
// `left`), the split talk steps carry them (questSayChain.ts), and the first step of the run shows their sum, or the
// player's own time from the log when that is longer. Pure.

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30
}

/** A timed wait: `Four minutes later`, `11 minutes after`, `3-4 minutes later`, `6 minutes after he appears`. */
const WAIT_RE = new RegExp(`\\b(\\d+(?:\\s*-\\s*\\d+)?|${Object.keys(WORDS).join('|')})\\s+minutes?\\s+(?:later|after)\\b`, 'i')

/** Whether a sentence times a wait. */
export const questIsWait = (sentence: string): boolean => WAIT_RE.test(sentence)

/** A wait sentence's minutes, the longer end of a range (`3-4 minutes later` 4); undefined when it times none. */
export function questWaitMinutes(sentence: string): number | undefined {
  const m = WAIT_RE.exec(sentence)
  if (m === null) return undefined
  const said = m[1].toLowerCase()
  const word = WORDS[said] as number | undefined
  if (word !== undefined) return word
  return Math.max(...said.split('-').map((x) => Number(x.trim())))
}

/** The plain words for a length of time: `about 45 minutes`, `about 1 hour`, `about 1.5 hours` (a half hour from 1 hour). */
export function questAboutTime(minutes: number): string {
  if (minutes < 55) return `about ${String(Math.max(5, Math.round(minutes / 5) * 5))} minutes`
  const hours = Math.round(minutes / 30) / 2
  return `about ${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`
}

/** The overlay's short form: `~45 min`, `~1 hour`, `~1.5 hours`. */
export function questAboutShort(minutes: number): string {
  return `~${questAboutTime(minutes).replace(/^about /, '').replace(/ minutes$/, ' min')}`
}

/** A timed run of steps (questSayChain.ts): the walkthrough's minutes and the run's step ids, the starting hand-in first. */
export interface QuestTakes {
  minutes: number
  steps: string[]
  /** a measured time from the owner's observation store (questPageWarns.ts `questAddObserved`), minutes */
  observed?: number
}

export interface QuestTakesLines {
  /** `WARNING: This step takes about 45 minutes` (the longer of the walkthrough's sum and the player's time) */
  warn: string
  /** `Took you 47 min (Dec 8)` when the log shows the run's first and last steps done */
  took?: string
  /** the overlay's `~45 min` */
  short: string
}

interface TakesNode {
  step?: { id: string }
  evidence?: { ts?: number }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The run's warning and, from the log, how long it took the player: from the start's hand-in to the last step's line. */
export function questTakesLines(takes: QuestTakes, nodes: Iterable<TakesNode>): QuestTakesLines {
  const ts = new Map<string, number>()
  for (const n of nodes) if (n.step !== undefined && n.evidence?.ts !== undefined) ts.set(n.step.id, n.evidence.ts)
  const from = ts.get(takes.steps[0])
  const to = ts.get(takes.steps[takes.steps.length - 1])
  const took = from !== undefined && to !== undefined && to > from ? Math.round((to - from) / 60_000) : undefined
  const minutes = Math.max(takes.minutes, takes.observed ?? 0, took ?? 0)
  const day = to === undefined ? '' : `${MONTHS[new Date(to).getMonth()]} ${String(new Date(to).getDate())}`
  return {
    warn: `WARNING: This step takes ${questAboutTime(minutes)}`,
    ...(took === undefined ? {} : { took: `Took you ${String(took)} min (${day})` }),
    short: questAboutShort(minutes)
  }
}
