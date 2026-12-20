// character/socketPlanSteps.ts — THE PLAN AS AN ORDERED LIST OF STEPS (2026-12-17, a player relayed
// by the owner: "I'd say 'I would like these X different focus effects, take a look at what I have
// available, and tell me what to equip where'").
//
// The board plan (socketOptimize.ts) is a target layout; the grid draws it as green and red chips.
// This reads the same plan as sentences a player can follow one by one: the wanted families first,
// in the player's order, then every other exaltation that moves, then the exaltations to take out. A wanted
// family the plan could not seat says why, and one with no copy owned says so (the panel links it
// to the Exaltations browser). Nothing here decides anything: every step is the plan's.
//
// Pure and node-tested (tests/socketWanted.test.mts).

import type { OwnedExaltation } from '../../../../shared/characterSheet'
import { withoutLevelCap } from '../../../../shared/planner/effectText'
import type { Loadout } from './exaltationAudit'
import type { BoardPlan, Placement, WantedOutcome } from './socketOptimize'
import type { SocketHostCell } from './socketRecommend'
import { blockLabel, type FamilyBlock, type WantedWhy } from './socketWanted'

/** One step of the plan, in the order a player does them. */
export type PlanStep =
  | {
      kind: 'put'
      /** the wanted rank (1 = first picked), absent for a family nobody picked */
      wanted?: number
      exaltationName: string
      effect: string
      /** where the copy is now: "your bags", "Ear (Earring of Bashing) Focus" */
      from: string
      item: string
      cellLabel: string
      type: string
      /** what comes out of that socket, when something sits there */
      replaces: string | null
    }
  | { kind: 'keep'; wanted: number; exaltationName: string; effect: string; item: string; cellLabel: string; type: string }
  | { kind: 'out'; exaltationName: string; effect: string; item: string; cellLabel: string; type: string; movedTo: string }
  | {
      kind: 'wantedMissing'
      wanted: number
      family: string
      status: Exclude<WantedOutcome['status'], 'seated'>
      exaltationName?: string
      effect?: string
      /** the one reason it is not seated; absent only for "you own none" with a usable donor */
      why?: WantedWhy
    }

const fold = (s: string | null): string => (s ?? '').trim().toLowerCase()

/** Where the copy a placement names is today: another socket on the board, else the dump's place. */
function fromOf(p: Placement, sockets: readonly SocketHostCell[], owned: readonly OwnedExaltation[]): string {
  const seat = sockets.find(
    (s) => fold(s.currentName) === fold(p.exaltationName) && !(s.cellId === p.cellId && s.type === p.type)
  )
  if (seat !== undefined) return `${seat.cellLabel} (${seat.item}) ${seat.type}`
  const loose = owned.find((o) => fold(o.name) === fold(p.exaltationName) && !o.socketed) ?? owned.find((o) => fold(o.name) === fold(p.exaltationName))
  return loose?.where ?? 'what you own'
}

function seatOf(p: Placement, sockets: readonly SocketHostCell[]): SocketHostCell | undefined {
  return sockets.find((s) => s.cellId === p.cellId && s.type === p.type)
}

/** A placement as a step: a put when the seat holds anything else today, a keep (wanted only) when not. */
function stepOf(p: Placement, rank: number | undefined, sockets: readonly SocketHostCell[], owned: readonly OwnedExaltation[]): PlanStep | null {
  const seat = seatOf(p, sockets)
  const where = { item: p.item, cellLabel: p.cellLabel, type: p.type }
  if (seat !== undefined && fold(seat.currentName) === fold(p.exaltationName)) {
    return rank === undefined ? null : { kind: 'keep', wanted: rank, exaltationName: p.exaltationName, effect: p.effect, ...where }
  }
  return {
    kind: 'put',
    ...(rank === undefined ? {} : { wanted: rank }),
    exaltationName: p.exaltationName,
    effect: p.effect,
    from: fromOf(p, sockets, owned),
    ...where,
    replaces: seat?.currentName ?? null
  }
}

/**
 * The plan in steps: wanted families in the player's order (put, keep, or why not), then the other
 * puts in the plan's order, then the exaltations to take out. An empty wanted list gives the puts and outs
 * alone, which are the plan's moves and clears.
 */
export function planSteps(plan: BoardPlan, sockets: readonly SocketHostCell[], owned: readonly OwnedExaltation[]): PlanStep[] {
  const out: PlanStep[] = []
  const done = new Set<Placement>()
  plan.wanted.forEach((w, i) => {
    const rank = i + 1
    if (w.status === 'seated' && w.placement !== undefined) {
      done.add(w.placement)
      const step = stepOf(w.placement, rank, sockets, owned)
      if (step !== null) out.push(step)
      return
    }
    if (w.status === 'seated') return
    out.push({
      kind: 'wantedMissing',
      wanted: rank,
      family: w.family,
      status: w.status,
      ...(w.exaltationName === undefined ? {} : { exaltationName: w.exaltationName }),
      ...(w.effect === undefined ? {} : { effect: w.effect }),
      ...(w.why === undefined ? {} : { why: w.why })
    })
  })
  for (const p of plan.placements) {
    if (done.has(p)) continue
    const step = stepOf(p, undefined, sockets, owned)
    if (step !== null) out.push(step)
  }
  for (const c of plan.clears) {
    out.push({ kind: 'out', exaltationName: c.exaltationName, effect: c.effect, item: c.item, cellLabel: c.cellLabel, type: c.type, movedTo: c.movedTo })
  }
  return out
}

/** One focus family the wanted picker offers. */
export interface FocusFamilyOption {
  /** the family key the plan compares, lower case */
  key: string
  /** the family as the corpus spells it ("Burning Affliction") */
  name: string
  /** what its best rank does, the level cap left out (it differs by rank): "Spell damage +20%, DoTs only (24s+)" */
  does: string
  /** set when no donor of it is one this character can use: "not for WAR/MNK/SHM" (greyed, last) */
  cant?: string
}

/**
 * Every focus family the gear index states, A to Z, each with what it does: the picker's options.
 * A player searches them by name or by effect words ("spell damage", "mana").
 */
interface FamilyEffect { socket?: string; family?: string; familyTier?: number; spellDoes?: string }

/** One focus line folded into the family table: the best rank's name and tier, the first summary. */
function foldFamily(best: Map<string, { name: string; tier: number; does: string }>, e: FamilyEffect): void {
  const name = e.family?.trim() ?? ''
  if (e.socket !== 'focus' || name === '') return
  const key = name.toLowerCase()
  const tier = e.familyTier ?? 0
  const does = withoutLevelCap(e.spellDoes ?? '')
  const held = best.get(key)
  if (held === undefined) {
    best.set(key, { name, tier, does })
    return
  }
  if (tier > held.tier) Object.assign(held, { name, tier, does: does !== '' ? does : held.does })
  else if (held.does === '') held.does = does
}

export function focusFamilies(rows: readonly { effects: readonly FamilyEffect[] }[]): FocusFamilyOption[] {
  const best = new Map<string, { name: string; tier: number; does: string }>()
  for (const r of rows) for (const e of r.effects) foldFamily(best, e)
  return [...best.entries()]
    .map(([key, v]) => ({ key, name: v.name, does: v.does }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The picker's options for THIS character (owner, 2026-12-17: "why is it not more obvious that i
 * can't use this on this screen?"): a family none of whose donors it can use carries its mark
 * ("not for WAR/MNK/SHM") and sinks below every usable one, each half A to Z. Still offered: a
 * player may want it for a class they are about to play.
 */
export function markFamilies(families: readonly FocusFamilyOption[], blocks: ReadonlyMap<string, FamilyBlock>, loadout: Loadout): FocusFamilyOption[] {
  const marked = families.map((f) => {
    const block = blocks.get(f.key)
    return block === undefined ? f : { ...f, cant: blockLabel(block, loadout) }
  })
  return [...marked.filter((f) => f.cant === undefined), ...marked.filter((f) => f.cant !== undefined)]
}
