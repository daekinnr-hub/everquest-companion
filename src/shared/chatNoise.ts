// shared/chatNoise.ts — the Chat tab's noise filter and profanity filter (owner, 2026-12-06: "We need some sort of
// 'filter noise' they can edit settings for, that filters out things no one cares about. Add a profanity filter
// also they can optionally turn on."). PURE, relative imports only.
//
// NOISE: a list of rules the player switches on and off, edits and adds to. A rule hides a whole message. It
// never touches the private channels (tells, group, guild, raid): what is said to you is never noise. Three kinds:
//   words   a comma-separated list; a message holding any of them as a whole word is hidden ("wts, wtb")
//   regex   `/pattern/flags`, for the player who wants it; a pattern that does not compile hides nothing
//   repeat  the same speaker saying the same thing again within REPEAT_MS is hidden (spam on a timer)
// PROFANITY: off by default; on, the listed words are masked in place (first letter kept: "f***"). It masks, it
// never hides: the message and who said it stay.

import { PRIVATE_CHANNELS, type ChatRow } from './chat'

export type NoiseKind = 'words' | 'regex' | 'repeat'

export interface NoiseRule {
  id: string
  label: string
  kind: NoiseKind
  /** the words or the `/pattern/`; '' for `repeat` */
  match: string
  on: boolean
  /** one of the app's own rules: it can be switched off but not deleted */
  builtin?: true
}

/** A repeat within this long of the same speaker's same message is noise. */
export const REPEAT_MS = 15 * 60_000

/** The rules a new install starts with. */
export const DEFAULT_NOISE_RULES: readonly NoiseRule[] = [
  {
    id: 'repeat',
    label: 'The same message again within 15 minutes',
    kind: 'repeat',
    match: '',
    on: true,
    builtin: true
  },
  {
    id: 'trade',
    label: 'Trade spam (the Auction House tab reads it)',
    kind: 'words',
    match: 'wts, wtb, wtt',
    on: true,
    builtin: true
  },
  {
    id: 'hails',
    label: 'Your hails to NPCs',
    kind: 'regex',
    match: '/^hail, /i',
    on: true,
    builtin: true
  },
  {
    id: 'lfg',
    label: 'Looking for group',
    kind: 'words',
    match: 'lfg, lfm',
    on: false,
    builtin: true
  }
]

const PRIVATE = new Set<string>(PRIVATE_CHANNELS)

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The longest pattern a rule may hold: a player's own regex runs on every public message. */
const MAX_PATTERN = 200

/** A rule's test, or null when it tests nothing (no words, a pattern that does not compile, a repeat). */
export function compileRule(rule: NoiseRule): RegExp | null {
  if (rule.kind === 'repeat') return null
  if (rule.kind === 'regex') {
    const m = /^\/(.+)\/([a-z]*)$/.exec(rule.match.trim())
    if (m === null || m[1].length > MAX_PATTERN) return null
    try {
      return new RegExp(m[1], m[2].replace(/[gy]/g, ''))
    } catch {
      return null
    }
  }
  const words = rule.match
    .split(',')
    .map((w) => w.trim())
    .filter((w) => w !== '')
  if (words.length === 0) return null
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${words.map(escapeRe).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu')
}

/** Is a rule's pattern one that compiles? (The settings show a warning beside one that does not.) */
export function ruleWorks(rule: NoiseRule): boolean {
  return rule.kind === 'repeat' || compileRule(rule) !== null
}

/**
 * The rows the noise rules keep, in their own order, and how many they hid. Rows are taken oldest first for the
 * repeat rule, whatever order they come in.
 */
export function withoutNoise(rows: readonly ChatRow[], rules: readonly NoiseRule[]): { rows: ChatRow[]; hidden: number } {
  const on = rules.filter((r) => r.on)
  const tests = on.map(compileRule).filter((t): t is RegExp => t !== null)
  const repeat = on.some((r) => r.kind === 'repeat')
  if (tests.length === 0 && !repeat) return { rows: [...rows], hidden: 0 }
  const lastSaid = new Map<string, number>()
  const noisy = new Set<number>()
  const byTime = [...rows].sort((a, b) => a.t - b.t || a.i - b.i)
  for (const r of byTime) {
    if (PRIVATE.has(r.c)) continue
    if (tests.some((t) => t.test(r.m))) {
      noisy.add(r.i)
      continue
    }
    if (!repeat) continue
    const key = `${r.w.toLowerCase()}\u0000${r.m.trim().toLowerCase()}`
    const prev = lastSaid.get(key)
    lastSaid.set(key, r.t)
    if (prev !== undefined && r.t - prev <= REPEAT_MS) noisy.add(r.i)
  }
  return { rows: rows.filter((r) => !noisy.has(r.i)), hidden: noisy.size }
}

/** The words the profanity filter masks: whole words, and these stems with any ending ("fucking"). */
// A stem takes any ending, so a stem never starts an ordinary word ("cock" would mask a cockatrice: it is a word).
const PROFANE_STEMS = ['fuck', 'shit', 'bitch', 'cunt', 'asshole', 'bastard', 'dickhead', 'motherfuck', 'whore', 'slut', 'faggot', 'nigg', 'retard']
const PROFANE_WORDS = ['ass', 'dick', 'cock', 'pussy', 'fag', 'piss', 'twat', 'wanker', 'prick', 'bollocks', 'kys']

const PROFANE = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${PROFANE_STEMS.map(escapeRe).join('|')})[\\p{L}]*|(?:${PROFANE_WORDS.map(escapeRe).join('|')}))(?![\\p{L}\\p{N}])`, 'giu')

/** The message with every listed word masked, first letter kept ("f***"). */
export function maskProfanity(text: string): string {
  return text.replace(PROFANE, (w) => w[0] + '*'.repeat(Math.max(1, w.length - 1)))
}

/** A fresh id for a rule the player adds. */
export function newRuleId(existing: readonly NoiseRule[], now: number): string {
  let id = `mine-${String(now)}`
  for (let n = 1; existing.some((r) => r.id === id); n++) id = `mine-${String(now)}-${String(n)}`
  return id
}

const isKind = (v: unknown): v is NoiseKind => v === 'words' || v === 'regex' || v === 'repeat'

/** Stored rules read back: the app's own rules always present (with the player's on/off and words), the player's
 *  own kept in order; anything malformed dropped. */
export function readNoiseRules(raw: unknown): NoiseRule[] {
  const stored = Array.isArray(raw) ? raw : []
  const ok = stored.filter(
    (r): r is NoiseRule =>
      typeof r === 'object' &&
      r !== null &&
      typeof (r as NoiseRule).id === 'string' &&
      typeof (r as NoiseRule).label === 'string' &&
      isKind((r as NoiseRule).kind) &&
      typeof (r as NoiseRule).match === 'string' &&
      typeof (r as NoiseRule).on === 'boolean'
  )
  const builtins = DEFAULT_NOISE_RULES.map((d) => {
    const s = ok.find((r) => r.id === d.id)
    return s === undefined ? { ...d } : { ...d, on: s.on, match: d.kind === 'repeat' ? '' : s.match }
  })
  const mine = ok
    .filter((r) => !DEFAULT_NOISE_RULES.some((d) => d.id === r.id))
    .map((r) => ({
      id: r.id,
      label: r.label,
      kind: r.kind,
      match: r.match,
      on: r.on
    }))
  return [...builtins, ...mine]
}

/** The rules without the one the player deleted. */
export function withoutRule(rules: readonly NoiseRule[], id: string): NoiseRule[] {
  return rules.filter((r) => r.id !== id)
}
