// character/useSocketAdvice — ONE computation of the socket recommender, shared by the two
// surfaces that draw it: the slot grid (red cards, effect-led chips) and the cleanup panel
// (the swap/fill/scrap lists). Computing it twice would invite the two to disagree about which
// cell is red, which is the exact class of drift the controller pattern exists to prevent.

import { useCallback, useMemo } from 'react'
import { kept, type Kept } from '../../lib/kept'
import { characterEpoch } from '../../lib/characterEpoch'
import type { ClassAbbr } from '@shared/classCombo'
import { resolvedClasses } from '@shared/classCombo'
import type { CharacterSheet } from '@shared/characterSheet'
import { useComboSnap } from '../profiles/ClassComboData'
import { useGearIndex } from '../gear/gearData'
import type { GearRow } from '@shared/planner/gear'
import { ownershipKey } from '@shared/planner/ownership'
import type { SocketAdvice } from './SlotGrid'
import { auditExaltations, bestEffectFor, helps, type ExaltationAudit, type Loadout } from './exaltationAudit'
import { useDeity } from './useDeity'
import { recommendSockets, socketHosts, type Recommendations, type RedundantRec, type SocketHostCell } from './socketRecommend'
import { planBoardFor, type BoardPlan } from './socketOptimize'
import { focusFamilies, markFamilies, planSteps, type FocusFamilyOption, type PlanStep } from './socketPlanSteps'
import { familyBlocks } from './socketWanted'
import { boardDiff, seatKey, type BoardDiff } from './socketDiff'
import { lockId, type ExaltLocks } from './exaltPrefs'

export interface SocketAdviceState {
  /** what the grid wears — undefined until the corpus settles, which draws the pre-advice grid */
  advice?: SocketAdvice
  /** what the panel lists — null on no sheet or an unsettled corpus */
  recs: Recommendations | null
  /** the whole-board maximum matching (socketOptimize.ts) — the "best layout" the panel leads with */
  plan: BoardPlan | null
  /** today's board against the plan, seat by seat - what the Recommended view colours */
  diff: BoardDiff | null
  /** how many of today's exaltations are locked in place */
  lockedCount: number
  audit: ExaltationAudit | null
  classes: readonly ClassAbbr[]
  /** the FOLDED deity key, or null when no achievements dump has ever been read */
  deity: string | null
  rows: readonly GearRow[]
  /** what an effect DOES, by its name ("Spell damage +20%, DoTs only ..."), or undefined when the
   *  spell page never said (2026-12-17: the lists lead with what an exaltation does, not its spell's name) */
  doesOf: (effect: string) => string | undefined
  /** the plan as ordered steps, wanted families first (socketPlanSteps.ts) */
  steps: PlanStep[]
  /** every focus family the wanted picker offers, the ones this character cannot use marked and last */
  families: FocusFamilyOption[]
  /** who the advice is for: the classes and the deity every engine reads */
  loadout: Loadout
}

const LOADOUT: Kept<Loadout> = { last: null }
const ROW_BY_KEY: Kept<Map<string, GearRow>> = { last: null }
const RECS: Kept<Recommendations | null> = { last: null }
const AUDIT: Kept<ExaltationAudit | null> = { last: null }
const PLAN: Kept<BoardPlan | null> = { last: null }
const HOSTS: Kept<SocketHostCell[]> = { last: null }
const DIFF: Kept<BoardDiff | null> = { last: null }
const DOES: Kept<Map<string, string>> = { last: null }
const STEPS: Kept<PlanStep[]> = { last: null }
const FAMILIES: Kept<FocusFamilyOption[]> = { last: null }
const MARKED: Kept<FocusFamilyOption[]> = { last: null }

/** Every effect name the gear index states, folded, to what its spell page says it does. */
function doesIndex(rows: readonly GearRow[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const r of rows) {
    for (const e of r.effects) {
      if (e.spellDoes !== undefined && e.spellDoes !== '') out.set(e.name.trim().toLowerCase(), e.spellDoes)
    }
  }
  return out
}

/** A dead socket's sentence: an exaltation that helps no class you play, or a family already in force. */
function deadReason(r: RedundantRec): string {
  const repl =
    r.replaceWith === undefined
      ? ''
      : ` Replace it with ${r.replaceWith.name} (${r.replaceWith.effect}) from ${r.replaceWith.where}.`
  if (r.noBenefit !== undefined) return `Grants you nothing - it only helps ${r.noBenefit}.${repl}`
  return r.keptEffect === r.effect
    ? `Grants nothing - a second ${r.effect} adds nothing on top of the one in ${r.keptIn} (same-name effects do not stack).${repl}`
    : `Grants nothing - ${r.keptEffect} in ${r.keptIn} outranks it, and same-name effects do not stack.${repl}`
}

/** The board with the player's locks on it: a lock counts only while its exaltation still sits there. */
function lockedHosts(hosts: SocketHostCell[], ids: readonly string[]): SocketHostCell[] {
  if (ids.length === 0) return hosts
  const set = new Set(ids)
  return hosts.map((h) => (h.currentKey !== null && set.has(lockId(h.cellId, h.type, h.currentKey)) ? { ...h, locked: true } : h))
}

/** Who the exaltation engines advise: the current classes and the deity (the Pets tab's wanted
 *  focus reads the same one). Kept by value, so one object while neither changes. */
export function useExaltLoadout(): Loadout {
  const combo = useComboSnap()
  // Read once so the memos key on the VALUE (the gearData precedent).
  const current = combo.current
  // R2's fourth condition. Null until an achievements dump has been read, and null filters nothing.
  const deity = useDeity()
  // Kept across visits (lib/kept.ts), keyed on values, so a re-open paints without re-running the
  // recommender; the classes by their names, since the snapshot object may be rebuilt. Each key
  // carries the character epoch, so another character's answers are never reused.
  const epoch = characterEpoch()
  const resolved = current === null ? [] : resolvedClasses(current)
  return kept(LOADOUT, [resolved.join(' '), deity, epoch], (): Loadout => ({ classes: resolved, deity }))
}

/** The picker's options for this loadout: every focus family, the unusable ones marked and last. */
export function useFocusFamilies(rows: readonly GearRow[], loadout: Loadout): FocusFamilyOption[] {
  const allFamilies = kept(FAMILIES, [rows], () => focusFamilies(rows))
  return kept(MARKED, [allFamilies, loadout], () => markFamilies(allFamilies, familyBlocks(rows, loadout), loadout))
}

/** What an effect does, by its name, from the gear index (undefined when the spell page never said). */
export function useDoesOf(rows: readonly GearRow[]): (effect: string) => string | undefined {
  const does = kept(DOES, [rows], () => doesIndex(rows))
  return useCallback((effect: string) => does.get(effect.trim().toLowerCase()), [does])
}

/**
 * `loadout` stands in for the detected one where a surface reads other classes: the Pet Den while its classes are set
 * by hand (owner, 2026-12-18, so everything on the Pet Den follows them). The Character tab passes none.
 */
export function useSocketAdvice(sheet: CharacterSheet | null, locks: ExaltLocks, wanted: readonly string[] = [], loadoutHere?: Loadout): SocketAdviceState {
  const gear = useGearIndex()
  const detected = useExaltLoadout()
  const loadout = loadoutHere ?? detected
  const { classes, deity } = loadout
  const epoch = characterEpoch()
  const rowByKey = kept(ROW_BY_KEY, [gear.rows, epoch], () => new Map(gear.rows.map((r) => [r.key, r])))
  const settled = sheet !== null && gear.ready && !gear.refused
  const hosts = kept(HOSTS, [sheet, locks.ids, epoch], () => (sheet === null ? [] : lockedHosts(socketHosts(sheet.cells), locks.ids)))
  const key = [settled, sheet, gear.rows, loadout, hosts, epoch]
  const recs = kept(RECS, key, () => (settled ? recommendSockets(sheet.exaltations, gear.rows, loadout, hosts) : null))
  const audit = kept(AUDIT, key, () => (settled ? auditExaltations(sheet.exaltations, gear.rows, loadout) : null))
  // The wanted list by value: the hook hands a new array whenever storage is read again.
  const wantedKey = wanted.join('|')
  const plan = kept(PLAN, [...key, wantedKey], () =>
    settled ? planBoardFor({ owned: sheet.exaltations, rows: gear.rows, loadout, sockets: hosts, wanted }) : null
  )
  const diff = kept(DIFF, [plan, hosts], () => (plan === null || sheet === null ? null : boardDiff(plan, hosts, sheet.exaltations)))
  const toggle = locks.canToggle ? locks.toggle : undefined
  const advice = useMemo<SocketAdvice | undefined>(() => {
    if (recs === null) return undefined
    // The chip hovers carry the panel's OWN sentences (user review 2026-09-09: “put the messages
    // on the hover instead of see-the-panel”) — built once per recommendation set, keyed by
    // (cell, exaltation) for reds and (cell, socket type) for empties, so the two surfaces can never
    // word the same finding two ways.
    const reasons = new Map<string, string>()
    for (const w of recs.swaps) {
      reasons.set(
        `${w.cellId}|${ownershipKey(w.fromName)}`,
        `Swap it: put the loose ${w.toName} exaltation from ${w.toWhere} into THIS socket - it grants ${w.toEffect}. (Exaltations are named after their source item; nothing you are wearing is touched.)`
      )
    }
    for (const r of recs.redundant) reasons.set(`${r.cellId}|${ownershipKey(r.name)}`, deadReason(r))
    const fillHints = new Map<string, string>()
    for (const f of recs.fills) {
      fillHints.set(`${f.cellId}|${f.type}`, `Suggestion: socket ${f.exaltationName} (${f.effect}) from ${f.where}.`)
    }
    const locked = new Set(hosts.filter((h) => h.locked === true).map((h) => seatKey(h.cellId, h.type)))
    return {
      effectOf: (key, type) => bestEffectFor(rowByKey.get(key), type),
      flaggedByCell: recs.flaggedByCell,
      reasonOf: (cellId, key) => reasons.get(`${cellId}|${key}`),
      fillHintOf: (cellId, type) => fillHints.get(`${cellId}|${type}`),
      lockedAt: (cellId, type) => locked.has(seatKey(cellId, type)),
      ...(toggle === undefined ? {} : { toggleLock: (cellId: string, type: string, exaltationKey: string) => toggle(lockId(cellId, type, exaltationKey)) }),
      changeOf: (cellId, type) => diff?.bySeat.get(seatKey(cellId, type)),
      uselessNeeds: (key, type) => {
        const eff = bestEffectFor(rowByKey.get(key), type)
        return helps(eff, loadout) ? undefined : eff?.benefit?.needs
      }
    }
  }, [recs, rowByKey, hosts, diff, toggle, loadout])
  const lockedCount = hosts.filter((h) => h.locked === true).length
  const doesOf = useDoesOf(gear.rows)
  const steps = kept(STEPS, [plan, hosts, sheet], () => (plan === null || sheet === null ? [] : planSteps(plan, hosts, sheet.exaltations)))
  const families = useFocusFamilies(gear.rows, loadout)
  return { advice, recs, plan, diff, lockedCount, audit, classes, deity, rows: gear.rows, doesOf, steps, families, loadout }
}
