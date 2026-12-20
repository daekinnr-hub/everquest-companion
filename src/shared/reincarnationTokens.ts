// shared/reincarnationTokens.ts — THE TOKEN CARD: where the two free reincarnation tokens stand this week. Pure
// (tests/reincarnationTokens.test.mts); drawn as pills on the Overview's zone strip that open into the card
// (features/loot/TokenPills.tsx), as notes on the Loot → Currencies token rows, and as an overlay toast when the game
// refuses a crawl's token task (features/loot/TokenWasteWatcher.tsx).
//
// Owner, 2026-12-06, on the mockup (https://claude.ai/artifact/78P1UmgwY67QjRrftD1HMb): "M1. Maybe B and C?" (the pill
// row that opens into the card, and the Currencies rows with the overlay alert), and "M2. sure for now" to wording the
// void token "Held, so none given this week" from the export's held token. Both tokens can be earned NOW (opened
// early, owner 2026-12-06), so nothing here is dated.
//
// THE WITNESSES, each the log's own line or the export:
//   void      the weekly raid tasks done (shared/weeklyRaids.ts), counted from the lockout week's start: Kunark's
//             print no `You have been given: Void-Touched Potential`, so the card counts tasks and says so. The
//             Void-Touched Reincarnation Token comes from the 3rd weekly task; no line says it was refused, so
//             "held" is the export's count (M2).
//   crawls    `You have completed the Dungeon Crawl and earned reward loot!` (crawlTs), and the token task's lines
//             (tokenTs/tokenStep): `assigned`, `updated` (a crawl that counted), `held` (`You were unable to receive
//             the task ... because you already have a token.`, the game saying outright that the crawl counted for
//             nothing) and `given` (the token itself).
//   held      the inventory export, unless a token task line came after it: `given` or `held` says a token is held,
//             `assigned` or `updated` says none is (a task can only run while you hold none).

import { currencyRowFor, VOID_BEYOND, VOID_MOTE, type CurrencyInputs, type CurrencyRow } from './currencyWindow'
import { VOID_MOTES_PER_WEEK } from './planner/voidMotes'
import { TOKEN_CRAWLS, TOKEN_JOIN_MS } from './levelingGuideToken'

export const VOID_TOKEN = 'Void-Touched Reincarnation Token'
export const CRAWL_TOKEN = 'Dungeon Crawlers Reincarnation Token'
export const PLAIN_TOKEN = 'Token of Reincarnation'

export interface TokenInputs {
  /** each `You have been given: Void-Touched Potential`, epoch ms */
  voidGiven: readonly number[]
  /** each weekly raid task done (shared/weeklyRaids.ts `weeklyRaidsDone`), epoch ms */
  raidsDone: readonly number[]
  /** each crawl completion, epoch ms */
  crawlTs: readonly number[]
  /** the token task's lines and the token's `given`, epoch ms, aligned with `tokenStep` */
  tokenTs: readonly number[]
  tokenStep: readonly string[]
  /** the export's counts by item key, null when no export is loaded */
  exported: Readonly<Record<string, number>> | null
  /** when the export was written, epoch ms */
  exportAt?: number
  /** the current lockout week's start, epoch ms */
  weekStart: number
}

export interface VoidStatus {
  /** weekly raid tasks done this week */
  week: number
  cap: number
  /** the export holds the Void-Touched Reincarnation Token; null with no export */
  tokenHeld: boolean | null
  /** void motes held (the Currencies row: the export plus given since, at most three); null with no export */
  motesHeld: number | null
  /** Void Fragments of the Beyond held, the export's count; null with no export */
  beyondHeld: number | null
}

export interface CrawlStatus {
  /** crawls completed this week */
  week: number
  /** crawls the token task counted since the last token (0 while one is held) */
  progress: number
  need: number
  /** a Dungeon Crawlers Reincarnation Token is held; null when nothing tells */
  tokenHeld: boolean | null
  /** when the held token was given, if the log saw it */
  heldSince?: number
  /** the game's "already have a token" refusals since the token was given (all of them when the log never saw it) */
  refusals: number
  /** this week's crawls that counted for nothing, the token being held */
  wastedWeek: number
}

export interface TokenStatus {
  void: VoidStatus
  crawl: CrawlStatus
  /** plain Tokens of Reincarnation held; null with no export */
  plain: number | null
}

type Key = (name: string) => string

const held = (x: TokenInputs, key: Key, item: string): number | null => (x.exported === null ? null : (x.exported[key(item)] ?? 0))

/** The newest token task line, and its time. */
function newestStep(x: TokenInputs): { step: string; ts: number } | null {
  let at = -1
  for (let i = 0; i < x.tokenTs.length; i++) if (at < 0 || x.tokenTs[i] >= x.tokenTs[at]) at = i
  return at < 0 ? null : { step: x.tokenStep[at] ?? '', ts: x.tokenTs[at] }
}

/** Is a crawl token held: a task line newer than the export answers, else the export, else nothing tells. */
function crawlTokenHeld(x: TokenInputs, key: Key): boolean | null {
  const step = newestStep(x)
  const exported = held(x, key, CRAWL_TOKEN)
  if (step !== null && (exported === null || x.exportAt === undefined || step.ts > x.exportAt)) {
    if (step.step === 'given' || step.step === 'held') return true
    if (step.step === 'assigned' || step.step === 'updated') return false
  }
  return exported === null ? null : exported > 0
}

/** The crawls the token task counted, from its `updated` lines kept by `keep`. The game prints that line TWICE per crawl,
 *  in the same second (the owner's log, every crawl of 2026-11-19), so lines within the join window of the last one
 *  counted are the same crawl (playerCrawls joins a completion to its updates the same way; review of 0.1.66). */
function crawlsUpdated(x: TokenInputs, keep: (i: number) => boolean): number {
  const ts = x.tokenTs.filter((_t, i) => x.tokenStep[i] === 'updated' && keep(i)).sort((a, b) => a - b)
  let n = 0
  let last = -Infinity
  for (const t of ts) {
    if (t - last > TOKEN_JOIN_MS) n++
    last = t
  }
  return n
}

function crawlStatus(x: TokenInputs, key: Key): CrawlStatus {
  const tokenHeld = crawlTokenHeld(x, key)
  let given: number | undefined
  x.tokenStep.forEach((s, i) => {
    if (s === 'given' && (given === undefined || x.tokenTs[i] > given)) given = x.tokenTs[i]
  })
  const after = (i: number): boolean => given === undefined || x.tokenTs[i] > given
  const count = (step: string): number => x.tokenStep.reduce((n, s, i) => (s === step && after(i) ? n + 1 : n), 0)
  const week = x.crawlTs.filter((t) => t >= x.weekStart).length
  // the crawl that earned the token completes in the same second as its `given` line: it paid, so it is not wasted
  // (review of 0.1.66); a later crawl is, and none lands within the join window of the token
  const wasted = (t: number): boolean => t >= x.weekStart && (given === undefined || t > given + TOKEN_JOIN_MS)
  return {
    week,
    progress: tokenHeld === true ? 0 : Math.min(TOKEN_CRAWLS, crawlsUpdated(x, after)),
    need: TOKEN_CRAWLS,
    tokenHeld,
    ...(tokenHeld === true && given !== undefined ? { heldSince: given } : {}),
    refusals: count('held'),
    wastedWeek: tokenHeld === true ? x.crawlTs.filter(wasted).length : 0
  }
}

/** The card's numbers. `key` is the export's item key (`itemCountKey`). */
export function tokenStatus(x: TokenInputs, key: Key): TokenStatus {
  const voidHeld = held(x, key, VOID_TOKEN)
  const motes: CurrencyInputs = { screen: {}, runes: {}, exported: x.exported, voidGiven: x.voidGiven, raidsDone: x.raidsDone, weekStart: x.weekStart, ...(x.exportAt === undefined ? {} : { exportAt: x.exportAt }) }
  return {
    void: {
      week: x.raidsDone.filter((t) => t >= x.weekStart).length,
      cap: VOID_MOTES_PER_WEEK,
      tokenHeld: voidHeld === null ? null : voidHeld > 0,
      motesHeld: currencyRowFor(VOID_MOTE, motes, key)?.count ?? null,
      beyondHeld: held(x, key, VOID_BEYOND)
    },
    crawl: crawlStatus(x, key),
    plain: held(x, key, PLAIN_TOKEN)
  }
}

// ---- the words, one place, so the pills, the card, the Currencies rows and the toast never disagree ----

/** The void token's line when it is held (M2). */
export const VOID_HELD_TEXT = 'Held, so none given this week'

/** The warning under the void line, or null when there is nothing to warn about. */
export function voidWarning(v: VoidStatus): string | null {
  const parts: string[] = []
  if (v.tokenHeld === true) parts.push(`You hold a ${VOID_TOKEN}, so the 3rd weekly task gives no new one.`)
  if (v.motesHeld !== null && v.motesHeld >= v.cap) parts.push(`You also hold ${String(v.motesHeld)} of ${String(v.cap)} void motes: next week's are wasted unless you spend some.`)
  return parts.length === 0 ? null : parts.join(' ')
}

/** The crawl warning, or null when the crawls are counting. */
export function crawlWarning(c: CrawlStatus): string | null {
  if (c.tokenHeld !== true) return null
  const since = c.refusals > 0 ? ` The game refused the token task ${String(c.refusals)} time${c.refusals === 1 ? '' : 's'} since you got it.` : ''
  const week = c.wastedWeek > 0 ? ` Your ${String(c.wastedWeek)} crawl${c.wastedWeek === 1 ? '' : 's'} this week counted toward nothing.` : ''
  return `You hold a ${CRAWL_TOKEN}: use it to start earning the next.${since}${week}`
}

/** The Currencies row's note for a token, or undefined (layout C). */
export function tokenRowNote(item: string, s: TokenStatus): string | undefined {
  if (item === VOID_TOKEN && s.void.tokenHeld === true) return VOID_HELD_TEXT
  if (item === CRAWL_TOKEN && s.crawl.tokenHeld === true) {
    return s.crawl.wastedWeek > 0 ? `Held: ${String(s.crawl.wastedWeek)} crawl${s.crawl.wastedWeek === 1 ? '' : 's'} this week wasted` : 'Held: crawls give no progress'
  }
  return undefined
}

/** The Currencies rows with the token notes put on (a row's own note, the void mote's week, is kept). */
export function withTokenNotes(rows: readonly CurrencyRow[], s: TokenStatus): CurrencyRow[] {
  return rows.map((r) => {
    const note = r.note ?? tokenRowNote(r.item, s)
    return note === r.note ? r : { ...r, note }
  })
}

/** The newest `held` refusal's time, or null when the log has none (the watcher's baseline). */
export function newestRefusal(tokenTs: readonly number[], tokenStep: readonly string[]): number | null {
  let at: number | null = null
  tokenStep.forEach((s, i) => {
    if (s === 'held' && (at === null || tokenTs[i] > at)) at = tokenTs[i]
  })
  return at
}

/** The refusals newer than the baseline, oldest first: each is one live toast. */
export function refusalsAfter(tokenTs: readonly number[], tokenStep: readonly string[], baseline: number): number[] {
  return tokenTs.filter((t, i) => tokenStep[i] === 'held' && t > baseline).sort((a, b) => a - b)
}

/** The overlay toast when the game refuses a crawl's token task. */
export const CRAWL_WASTED_TOAST = {
  title: 'Crawl done: no token progress',
  subtitle: `You already hold a ${CRAWL_TOKEN}. Use it to start earning the next.`
} as const
