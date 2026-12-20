// buffTrust.ts — WHOSE SPELL IS THIS, AND WHOSE DURATION ARE WE ENTITLED TO LEARN FROM (JOS-140).
//
// The buffs/debuffs model draws a landing sentence as SOMEBODY'S only when a CAST LINE anchors it
// (ruling 2). This module is the vocabulary of that anchor — who the caster of an anchor may be,
// and the preferences that widen it — plus the one switch for a landing on you nothing anchors.
//
// THE DEFAULT IS YOU AND NOBODY ELSE, for every row that names its caster. EQ prints a landing
// sentence as a BROADCAST: `<mob> has been mesmerized.` and `<ally> is resistant to magic.` name no
// caster at all, so in a crowded zone the only thing separating your work from a stranger's is that
// you have a `You begin casting <X>.` line and they do not. That is the whole of `SELF_CASTER`, and
// it is why the externals list ships EMPTY: an allowlist is the user saying "this person is in my
// group and I want their work on my bars", never something the app infers from proximity.
//
// UNKNOWN SOURCE, ON BY DEFAULT (fork PR #23 by alathon; owner, 2026-12-04). A landing ON YOU that
// no cast line anchors still proves the buff is up — a potion, an instant item click, a buff a
// stranger cast on you — it just cannot say whose. When its sentence names exactly one spell and
// the catalog calls that spell beneficial, the engine draws it with the caster `Unknown source`.
// That row states no rank, never reads your learned duration (it counts down from the catalog's
// number, or from the duration you chose for the spell) and never teaches one: `Unknown source` is
// every caster the log did not name, so its span is nobody's duration. A landing on anyone else, a
// debuff, and a sentence several spells share are still refused without an anchor.
// `unknownSource: false` (the Buffs tab's "Show buffs from unknown sources" switch, turned off) is
// the old rule exactly: nothing without a cast line. Like every switch here it decides the NEXT
// landing — a row already drawn runs out as it would have (a timer window announces a vanished
// row as a buff that dropped), and turning it back on brings back nothing already refused. A
// fresh fold of the log (the next launch, a character switch) reads it from the first line.
//
// AN ANCHOR IS EVIDENCE THE CASTER CAST, IN WHATEVER FORM THE LOG STATES IT — the begin-casting
// line is ONE form and not the definition (owner amendment, 2026-08-09, from live testing). Three
// forms exist, and all three are first-person or allowlisted:
//   `You begin casting <S>.` / `You begin singing <S>.`  — names the spell, so it narrows.
//   `You activate Quick Buff.`                           — names NO spell: a WINDOW, not a name.
//   `<Name> begins casting <S>.`                         — the third-person cast line, allowlist only.
// The Quick Buff AA applies many spells at once with no cast line of their own (measured: one
// activation, eleven landings in the same second across the player AND a charmed pet), so a rule
// that demanded a per-spell cast line would refuse the player's own buffs. What it may NOT do is
// name a spell it has no evidence for: a burst landing whose sentence is shared by several spells
// stays a FAMILY and states a duration only when the candidates agree on one.
//
// AND THE EXTERNAL PATH IS THE SAME PATH. A name on this list does not get a looser rule; it gets
// the identical one, anchored on `<Name> begins casting <Spell>.` — the third-person cast line the
// log really prints (measured in a reporter's own slice: two distinct player names casting in a
// fifteen-minute window). No allowlisted name, no anchor, no bar.
//
// WHAT THE LEARNER DOES WITH IT (ruling 4). A duration is a fact about a CASTER: their AAs, their
// focus items, their rank. So a sample is keyed on (rank-stripped spell LINE, caster) and never
// pooled across casters — your 44-second mez and a grouped enchanter's 31-second one are two
// answers to two different questions, and averaging them would give you a bar that is wrong for
// both. Ranks WITHIN one caster ARE pooled, which is the owner overruling the investigation's A2:
// the committed spell DB has no rank VI+ rows at all, so a per-rank key would start every upgrade
// back at the DB floor and re-learn from zero on every level.
//
// THE PROC GATE (upstream issue #69), the one widening of the anchor rule that names no person. A
// weapon or item proc prints no cast line at all — only the landing — so an Orb of Tishan's
// Tashania on a mob was dropped by the rule above, correctly and uselessly. `procDebuffs` lets the
// engine take two other facts as the anchor: YOUR OWN melee hit on that mob in the last two seconds,
// and the spell being a combat effect of an item the latest inventory dump says you hold (the app
// derives that list at push time — `dataServer/appKnowledge.ts` — and it is never persisted here).
// Off by default, because a group-mate swinging the same weapon at the same mob prints the identical
// sentence; the reporter's use is solo and instanced play, where that residual is nobody.
//
// THE DURATION CHOICES (fork issue #4), the one part of this preference that is about a SPELL rather
// than a caster. The automatic estimate is the wiki duration raised to the longest recent cycle, and
// one odd cycle can leave it far too long (a reporter's Whirl Till You Hurl showed 24 s against a
// 7.5 s spin). Per spell line the player may pick `log` (the median of their own recent clean cycles,
// no wiki floor) or `fixed` (a number they type). It rides the same define because the engine's
// buffs core is the one reader of both halves.
//
// Lives in shared/ because both ends need it: main folds it into the model, the renderer's
// Preferences card edits it, and the normalizer must be the same code in both places.

import { parseDurationMs } from './spellDuration'

/** The sentinel caster key for the player themselves. Never a name — names are foldable. */
export const SELF_CASTER = 'self'

/** How many external casters a user may allowlist. A preference, not a roster import. */
export const MAX_EXTERNAL_CASTERS = 16

/** The longest name we will store. EQ character names are short; this only bounds abuse. */
export const MAX_CASTER_NAME_CHARS = 32

/**
 * The per-caster externals allowlist (ruling 4's option), as it is persisted.
 *
 * `externals` holds DISPLAY spellings, in the order the user added them, because that is what the
 * Preferences list shows back to them. Matching is always case-insensitive — world-model law 2:
 * names are dirty, canonicalize at the boundary, display raw.
 */
export interface BuffTrustPrefs {
  externals: string[]
  /** Count a debuff your held weapon or item procs on a mob you are hitting as yours. Off by default. */
  procDebuffs: boolean
  /** Draw a lone beneficial landing on you with no cast line as `Unknown source` (header). On by default. */
  unknownSource: boolean
  /** Per spell line key (the Buffs tab's Durations key): how its timer length is chosen. Absent = automatic. */
  durations: Record<string, BuffDurationOverride>
}

/**
 * One spell's timer-length choice. `log`: the median of your recent clean cycles, ignoring the wiki.
 * `fixed`: exactly `ms`. A spell with no entry uses the automatic estimate.
 */
export type BuffDurationOverride = { mode: 'log' } | { mode: 'fixed'; ms: number }

/** The bounds a typed duration is held to: one second to three hours (the engine's sample ceiling). */
export const MIN_FIXED_DURATION_MS = 1_000
export const MAX_FIXED_DURATION_MS = 3 * 60 * 60_000

/**
 * A duration the player typed, in ms, or null when it is not one within the bounds above. A bare
 * number is seconds (`7.5`); anything else is read by the spell data's own parser (`1m 30s`, `1:30`).
 */
export function parseTypedDuration(text: string): number | null {
  const t = text.trim()
  if (t === '') return null
  const ms = /^\d+(\.\d+)?$/.test(t) ? Math.round(parseFloat(t) * 1000) : parseDurationMs(t)
  if (ms == null || ms < MIN_FIXED_DURATION_MS || ms > MAX_FIXED_DURATION_MS) return null
  return ms
}

/** How many spells may carry a choice. A bound on a hand-edited settings file, not a design limit. */
export const MAX_DURATION_OVERRIDES = 500

/** Nobody but you, no procs, unknown sources drawn, every spell automatic. The shipped default. */
export const DEFAULT_BUFF_TRUST_PREFS: BuffTrustPrefs = { externals: [], procDebuffs: false, unknownSource: true, durations: {} }

/** One stored choice read back, or null when it is not one this app could have written. */
function storableOverride(raw: unknown): BuffDurationOverride | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { mode, ms } = raw as { mode?: unknown; ms?: unknown }
  if (mode === 'log') return { mode: 'log' }
  if (mode !== 'fixed' || typeof ms !== 'number' || !Number.isFinite(ms)) return null
  const whole = Math.round(ms)
  if (whole < MIN_FIXED_DURATION_MS || whole > MAX_FIXED_DURATION_MS) return null
  return { mode: 'fixed', ms: whole }
}

/** The durations map, normalized: string keys only, readable choices only, bounded in count. */
function normalizeDurations(raw: unknown): Record<string, BuffDurationOverride> {
  const out: Record<string, BuffDurationOverride> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
  let count = 0
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key.trim().length === 0 || key.length > 128) continue
    const choice = storableOverride(value)
    if (choice === null) continue
    out[key] = choice
    if (++count >= MAX_DURATION_OVERRIDES) break
  }
  return out
}

/** A caster name folded to its comparison key (world-model law 2). */
export function casterKey(name: string): string {
  return name.trim().toLowerCase()
}

/**
 * A name is storable when it is a bare name: non-empty, short, and free of the characters a log
 * line uses as structure. This is not a guess at EQ's naming rules — it is a refusal to store
 * something that could never match a cast line anyway.
 */
function storableName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  if (t.length === 0 || t.length > MAX_CASTER_NAME_CHARS) return null
  if (/[[\]'"\n\r\t]/.test(t)) return null
  if (casterKey(t) === SELF_CASTER || casterKey(t) === 'you') return null
  return t
}

/**
 * The ONE normalizer, run by the store reader, the IPC setter and the renderer alike (the
 * `graphicsPrefs` precedent). Anything it cannot read becomes the default rather than an error:
 * a hand-edited settings file must not be able to stop the app folding buffs.
 */
export function normalizeBuffTrustPrefs(raw: unknown): BuffTrustPrefs {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ...DEFAULT_BUFF_TRUST_PREFS, durations: {} }
  const {
    externals: list,
    procDebuffs: flag,
    unknownSource: unknownFlag,
    durations: rawDurations
  } = raw as { externals?: unknown; procDebuffs?: unknown; unknownSource?: unknown; durations?: unknown }
  // Only a literal `true` switches the gate on: an absent key is an older store, anything else is
  // a hand edit, and both read as the shipped default.
  const procDebuffs = flag === true
  // The mirror image for a switch that ships ON: only a literal `false` turns it off.
  const unknownSource = unknownFlag !== false
  const durations = normalizeDurations(rawDurations)
  if (!Array.isArray(list)) return { externals: [], procDebuffs, unknownSource, durations }
  const seen = new Set<string>()
  const externals: string[] = []
  for (const entry of list) {
    const name = storableName(entry)
    if (name === null) continue
    const key = casterKey(name)
    if (seen.has(key)) continue
    seen.add(key)
    externals.push(name)
    if (externals.length >= MAX_EXTERNAL_CASTERS) break
  }
  return { externals, procDebuffs, unknownSource, durations }
}

/** Set one spell's choice, or clear it back to automatic with `undefined`. */
export function setDurationOverride(
  prefs: BuffTrustPrefs,
  key: string,
  choice: BuffDurationOverride | undefined
): BuffTrustPrefs {
  const kept = Object.entries(prefs.durations).filter(([k]) => k !== key)
  const durations = Object.fromEntries(choice === undefined ? kept : [...kept, [key, choice]])
  return normalizeBuffTrustPrefs({ ...prefs, durations })
}

/** Add a name, preserving order and refusing duplicates. Returns the same object when nothing changed. */
export function addExternalCaster(prefs: BuffTrustPrefs, name: string): BuffTrustPrefs {
  const next = normalizeBuffTrustPrefs({ ...prefs, externals: [...prefs.externals, name] })
  return next.externals.length === prefs.externals.length ? prefs : next
}

/** Remove a name (case-insensitively). Returns the same object when the name was not there. */
export function removeExternalCaster(prefs: BuffTrustPrefs, name: string): BuffTrustPrefs {
  const key = casterKey(name)
  const externals = prefs.externals.filter((n) => casterKey(n) !== key)
  return externals.length === prefs.externals.length ? prefs : { ...prefs, externals }
}

/** Switch the proc gate. Returns the same object when it already read that way. */
export function setProcDebuffs(prefs: BuffTrustPrefs, procDebuffs: boolean): BuffTrustPrefs {
  return prefs.procDebuffs === procDebuffs ? prefs : { ...prefs, procDebuffs }
}

/** Switch unknown sources. Returns the same object when it already read that way. */
export function setUnknownSource(prefs: BuffTrustPrefs, unknownSource: boolean): BuffTrustPrefs {
  return prefs.unknownSource === unknownSource ? prefs : { ...prefs, unknownSource }
}

/**
 * What a Preferences card save stores: its caster list and proc switch, over the STORED duration
 * choices and unknown-source switch. Only the Buffs tab edits those two, each through its own
 * channel, and the card sends the copy it was opened with, so its copy of them may be stale.
 */
export function applyCardWrite(stored: BuffTrustPrefs, sent: unknown): BuffTrustPrefs {
  return { ...normalizeBuffTrustPrefs(sent), durations: stored.durations, unknownSource: stored.unknownSource }
}
