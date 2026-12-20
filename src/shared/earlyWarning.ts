// earlyWarning.ts — THE EARLY WARNING OFFSET (JOS-216), as pure functions.
//
// THE ASK, in the reporter's own words: "the ability to program a 10 second warning on mez, slow,
// tash". The owner's ruling is that this is an OFFSET ON AN EXISTING ALERT and not a new kind of
// alert: an alert that already fires when a debuff lands can instead fire N seconds before that
// debuff's ESTIMATED END. One option on the alert, one number, and everything else — the sound,
// the speech, the cooldown, the trigger — is the alert the user already wrote.
//
// IT ADDS NO DURATION TRACKING, AND THAT IS THE WHOLE DESIGN. The estimated end already exists and
// is already on screen: `shared/buffTimers.ts buildTimerRows` projects the buffs model and the CC
// half into rows, and a `mode:'countdown'` row states `startedTs + durationMs` — the SAME number
// the debuffs overlay draws a bar from, which since JOS-117/JOS-140 is the shared estimator
// max(DB floor, this caster's recent observed max). So the warning is that projection minus N
// seconds, and there is exactly one duration in the app.
//
// WHICH MEANS THE HONESTY LAW REACHES THIS SURFACE UNCHANGED (shared/buffTimers.ts's header):
// a row the model can put no honest number on counts UP and has no `durationMs`, and there is no
// end to count backwards from. Such a landing arms NOTHING — silence is the honest answer, and
// inventing a duration to warn against would be exactly the invented "remaining" that law forbids.
// The tooltip beside the field in the alert editor says the other half out loud: early on, the
// number is the DB floor and the warning can be early; it sharpens as your own log teaches it.
//
// THE ARMING AND THE FIRING ARE THE ENGINE'S (`engine/crates/fold/src/modules/alerts_early.rs`:
// the row a landing is tracked by, the deadline, the break probes and the identity a warning shares
// with its break). What stays here is what the editor, the import path and the IPC handler ask: the
// offset's bounds and whether a def is break-family.
//
// Pure and Electron-free (it is `shared/`, and node:test loads it directly): no clock of its own,
// no state, and every input is handed in.

import type { AlertTrigger, AlertTriggerPrimitive } from './alertTypes'

/**
 * The bounds on the offset, in SECONDS.
 *
 * The floor is 1 because the model's own clock is a 1-second heartbeat (the registry's `onTick`,
 * which is what fires these) — an offset finer than the tick cannot be delivered, so promising it
 * would be a lie in the UI.
 *
 * The ceiling is 120 because it is past the longest thing anybody warns about early: the CC roster
 * tops out at Ensnare's 660 s and the debuffs people actually watch (mez 24-96 s, a slow a few
 * minutes) are shorter still, so two minutes covers "warn me well before the slow drops" and
 * refuses the typo that would arm a warning before the spell had finished landing.
 */
export const MIN_EARLY_WARN_SEC = 1
export const MAX_EARLY_WARN_SEC = 120

/**
 * A stored/typed/imported offset as a number this app will act on, or undefined for "no warning".
 *
 * UNDEFINED IS THE DEFAULT AND THE FALLBACK, both of which mean the same thing: fire when the
 * trigger matches, which is what every alert written before this existed already did. A zero, a
 * negative, a NaN, a string and an absent key all land here, so nothing has to be migrated and a
 * stranger's shared bundle cannot arm a warning with a value this build would not have offered.
 */
export function normalizeEarlyWarnSec(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const sec = Math.round(raw)
  if (sec < MIN_EARLY_WARN_SEC) return undefined
  return Math.min(MAX_EARLY_WARN_SEC, sec)
}
// ═════════════════════════════════════════════════════════════════════════════════════════════
// THE BREAK FAMILY (JOS-235) — and why the offset had to mean something different for it.
//
// JOS-216 reads: a def with an offset does not fire when its trigger matches;
// the match ARMS a warning against the row that landing produced. That is exactly right for a
// LANDING-triggered def and exactly WRONG for a def whose trigger IS the ending — the per-spell
// `breaks` alert, the "Mez / root broke" group, the charm break, the slow wear-off. For those the
// arming event and the end are the SAME event: by the time the arm is resolved on the next
// heartbeat the row it is looking for has already been removed by that very line, no row is ever
// found, and `ARM_RESOLVE_WINDOW_MS` drops the request in silence. Net effect, and it is the worst
// possible one: typing a number into "Warn early" DELETED the alert. The owner found it in release
// testing with `earlyWarnSec: 90` on his breaks-for-Dazzle alert — no warning, and no break alert.
//
// SO A BREAK-FAMILY DEF ARMS FROM THE ROW APPEARING, NOT FROM ITS OWN TRIGGER. When a timer row
// lands for a spell whose break this def would announce, the warning is scheduled at that row's
// estimated end minus the offset. The trigger keeps its ordinary meaning: the break line still
// FIRES the alert. One landing yields exactly one firing, and which one it is depends on what the
// world did:
//
//   * the hold survives to the deadline  → the WARNING speaks, and the at-break firing for THAT
//                                          landing is suppressed (the alert already spoke).
//   * the hold breaks BEFORE the deadline → nothing was warned, so the break fires normally.
//
// AN EARLY BREAK MUST NEVER BE SILENT. That is the whole ticket, and it is why every failure mode
// here degrades to "the alert behaves exactly as it did before the offset existed": a row with no
// stated end arms nothing, a def whose probe matches no row arms nothing, an offset longer than the
// spell arms nothing — and in every one of those cases the break line still fires the alert.
// ═════════════════════════════════════════════════════════════════════════════════════════════

/**
 * The event kinds whose arrival means a tracked row has ENDED.
 *
 * Measured against the parser rather than assumed (`log/parseCasts.ts classifyWornOff` routes the
 * one sentence `Your <X> spell has worn off of <mob>.` three ways, and this file's tests drive all
 * of them through the real parser):
 *   'cc'          — a mez/root spell's wear-off, `refresh:true` (the `ccSpell` roster).
 *   'uncharm'     — a charm spell's wear-off (the `charmSpell` roster, tested first).
 *   'buffFade'    — everything else that wore off a NAMED target: a slow, a Largo, a Pacify.
 *   'buffWearOff' — a shared-message wear-off ON YOU (`Your speed returns.`).
 *   'buffExpired' — the buffs module's derived, resolved "wore off you / your pet".
 */
export type BreakTriggerKind = 'cc' | 'uncharm' | 'buffFade' | 'buffWearOff' | 'buffExpired'

/**
 * Whether a `where` matcher SPEC accepts a value — MIRRORING `compileFieldMatch` in
 * main/modules/alerts.ts (a `/…/` spec is a case-insensitive regex, anything else is a
 * case-insensitive exact match, and an invalid regex degrades to the literal).
 *
 * It is repeated rather than imported because that function lives in main and this file is shared
 * (the alert EDITOR asks the same question, to caption the field honestly). The two must stay
 * identical.
 *
 * IT IS KEY-BLIND, AND ITS ONE CALLER ASKS ABOUT `refresh` (below). The rank fold that makes a
 * literal matcher rank-blind belongs to the keys that NAME A SPELL — `spell`, and `damage.skill`
 * since JOS-276 — so it lives in `compileFieldMatch`/`accepts` where the trigger's kind and key
 * are both known, and NOT here: `refresh` is 'true', not a spell name, and folding it would be a
 * fold over nothing. A caller that ever wants to ask this about a spell-naming spec must ask for
 * the fold too, or it will be asking the older question. Re-checked in the JOS-276 sweep — this
 * function still has exactly the one caller, and it still asks about `refresh`.
 */
export function matcherAccepts(spec: string, value: string): boolean {
  if (spec.length >= 2 && spec.startsWith('/') && spec.endsWith('/')) {
    try {
      return new RegExp(spec.slice(1, -1), 'i').test(value)
    } catch {
      // fall through to literal, exactly as the compiler does
    }
  }
  return spec.toLowerCase() === value.toLowerCase()
}

/**
 * The break kind ONE primitive condition watches for, or null when it is not a break condition.
 *
 * THE `cc` KIND CARRIES BOTH HALVES and so has to be read rather than listed: the same event is
 * the application (`a turmoil toad has been mesmerized.`) and the break (`Your Dazzle spell has
 * worn off of a turmoil toad.`). Two things separate them, and a def only has to state either:
 *
 *   `refresh` — present and 'true' ONLY on the break shape. What both `breaks` templates pin.
 *   `spell`   — the APPLICATION SENTENCE NAMES NO SPELL. It carries `candidates` and no `spell`
 *               field at all (measured), and an absent field is a no-match
 *               before the JOS-84 candidate widening is ever consulted. So a `cc` condition that
 *               constrains `spell` can only ever fire on a break, whether or not it also says
 *               `refresh`. That is not a nicety: the alert EDITOR keeps only the FIRST `where`
 *               entry of a condition, so a stored `{spell, refresh}` breaks def that has been
 *               through the dialog comes back out as `{spell}` alone — and it still fires only on
 *               breaks, so it must still be read as one.
 *
 * A bare `{kind:'cc'}` with no such constraint matches the APPLICATION too and stays a
 * landing-family def, which is what keeps JOS-216's behavior byte-for-byte for every def written
 * before this existed.
 */
function breakKindOf(t: AlertTriggerPrimitive): BreakTriggerKind | null {
  if (t.type !== 'event') return null
  if (t.kind === 'uncharm' || t.kind === 'buffFade') return t.kind
  if (t.kind === 'buffWearOff' || t.kind === 'buffExpired') return t.kind
  if (t.kind !== 'cc') return null
  const where = t.where ?? {}
  if (where.spell !== undefined) return 'cc'
  return where.refresh !== undefined && matcherAccepts(where.refresh, 'true') ? 'cc' : null
}

/**
 * THE BREAK KINDS A DEF WATCHES FOR — empty when it is not a break-family def at all.
 *
 * EVERY condition must be a break condition, and there must be at least one. A def with a `raw` or
 * an 'app' condition is therefore never break-family, which is the honest answer twice over: the
 * engine cannot build a hypothetical LOG LINE for a pattern to match (its break probe builds a
 * projected sentence, deliberately not a log-shaped one), and a renderer-evaluated app signal never
 * sees a LogEvent at all. A mixed composite (one landing condition, one break condition) keeps
 * JOS-216's landing behavior rather than half of each.
 *
 * The `wearsOff` suggestion template is the reason this returns a LIST: it is an `any` composite
 * over `buffExpired` + `buffWearOff` (JOS-103 made it one, because the derived event can never
 * fire for a buff somebody else cast on you), and both halves have to be probed.
 */
export function breakTriggerKinds(trigger: AlertTrigger): BreakTriggerKind[] {
  const conds: AlertTriggerPrimitive[] = 'conditions' in trigger ? trigger.conditions : [trigger]
  const out: BreakTriggerKind[] = []
  for (const c of conds) {
    const kind = breakKindOf(c)
    if (kind === null) return []
    if (!out.includes(kind)) out.push(kind)
  }
  return out
}
