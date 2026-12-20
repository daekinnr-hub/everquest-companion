// dpsCheckLive.mts — dps-check.mts's mid-fight checks. The log is cut at a second inside a fight and
// folded again, so the fight is still OPEN, as the overlay and the Combat tab show it while you play:
//   * at the fight's last damage second, every row's Fight DPS and the headline equal the closed
//     fight's figures (live at the end = what the fight is remembered as);
//   * after a pet dies, its total stays and its Fight DPS falls cut by cut while the fight goes on
//     (the tester's "died at 258 DPS and remained there"), while its Active DPS stays put.
// Each cut is a new file in the output folder holding the fold slice's lines up to that second;
// the player's log is never written.

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lineTs } from './dpsCheckRef.mjs'
import { fightSecOf, foldWithParity, logKeyOf, near, openFight, panelOf, rowsOf, type Breach, type OurFight } from './dpsCheckOurs.mjs'

/** A fight picked for cuts, and the seconds to cut it at. */
export interface LivePick {
  fight: OurFight
  why: string
  cuts: number[]
  /** the pet that died mid-fight, by its log name, when that is why it was picked */
  pet?: string
}

/** One cut's reading of the picked pet (or of the headline when no pet). */
export interface LiveReading {
  fight: string
  /** the pet the pick follows (its log name), when it follows one */
  pet?: string
  at: number
  open: boolean
  outDps: number
  /** the Fight mode's divisor at this cut */
  fightSec: number
  petTotal?: number
  petFight?: number
  petActive?: number
}

export interface LiveResult {
  picks: { fight: string; name: string; why: string; cuts: number }[]
  readings: LiveReading[]
  breaches: Breach[]
  /** rows whose id changed after the fight (same name, same figures): a pet named later */
  relabelled: string[]
}

/** The folds to run: `logLines` is the fold slice, `path` the cut file parity reads. */
export interface LiveCtx {
  parity: string
  logLines: readonly string[]
  path: string
}

/** Lines up to and including second `at` (lines are in time order; untimed lines ride along). */
function cutLines(lines: readonly string[], at: number): string[] {
  let end = lines.length
  for (let i = 0; i < lines.length; i++) {
    const t = lineTs(lines[i])
    if (t !== null && t > at) {
      end = i
      break
    }
  }
  return lines.slice(0, end)
}

/** Fold the slice cut at `at` and return the open fight's view, checked to be `f`. */
function foldAt(ctx: LiveCtx, f: OurFight, at: number): { seg: OurFight['seg'] } | null {
  writeFileSync(ctx.path, cutLines(ctx.logLines, at).join('\n') + '\n')
  const open = openFight(foldWithParity(ctx.parity, ctx.path))
  return open?.startTs === f.startTs ? { seg: open.seg } : null
}

/** One name's figures in a fight: rows summed by the name their lines carry, under the Fight mode. */
interface NameRates {
  total: number
  fight: number
  active: number
  ids: string[]
}

/**
 * Rows by LOG NAME. A pet named only after the fight (a leader line, a claim) moves to its owner's
 * row id then (`Pet (X) - owner unknown` becomes `Pet (X) - Malkil`, a guessed pet becomes yours),
 * so the open fight's ids are not the closed fight's; its damage and its rate are the same.
 */
function rates(seg: OurFight['seg']): Map<string, NameRates> {
  const fight = new Map(rowsOf(panelOf(seg, 'fight', 'separate')).map((r) => [r.id, r.dps]))
  const by = new Map<string, NameRates>()
  for (const e of seg.entities) {
    const k = logKeyOf(e)
    const n = by.get(k) ?? { total: 0, fight: 0, active: 0, ids: [] }
    by.set(k, { total: n.total + e.total, fight: n.fight + (fight.get(e.id) ?? 0), active: n.active + e.dps, ids: [...n.ids, e.id] })
  }
  return by
}

/** At the end second: the open fight's figures equal the closed fight's, name by name. */
function checkEnd(f: OurFight, seg: OurFight['seg'], res: LiveResult): void {
  const out = res.breaches
  if (!near(seg.outDps, f.seg.outDps) || seg.outTotal !== f.seg.outTotal)
    out.push({ fight: f.id, check: 'live-end.headline', detail: `open ${seg.outTotal}/${seg.outDps} vs closed ${f.seg.outTotal}/${f.seg.outDps}` })
  const open = rates(seg)
  for (const [k, r] of rates(f.seg)) {
    const o = open.get(k)
    if (!o || !near(o.fight, r.fight))
      out.push({ fight: f.id, check: 'live-end.row', detail: `${k}: open ${o?.fight} vs closed ${r.fight}` })
    else if (o.ids.join() !== r.ids.join()) res.relabelled.push(`${f.id} ${k}: ${o.ids.join(' + ')} became ${r.ids.join(' + ')}`)
  }
}

/** One cut's reading: the open fight's clock and headline, and the followed pet's figures. */
function reading(p: LivePick, at: number, seg: OurFight['seg'] | null): LiveReading {
  const pet = seg && p.pet ? rates(seg).get(p.pet) : undefined
  return {
    fight: p.fight.id,
    pet: p.pet,
    at,
    open: seg !== null,
    outDps: seg?.outDps ?? NaN,
    fightSec: seg ? fightSecOf(seg) : NaN,
    petTotal: pet?.total,
    petFight: pet?.fight,
    petActive: pet?.active
  }
}

/** One pick: every cut folded, the end compared, the pet's readings kept. */
function runPick(ctx: LiveCtx, p: LivePick, res: LiveResult): void {
  for (const at of p.cuts) {
    const seg = foldAt(ctx, p.fight, at)?.seg ?? null
    res.readings.push(reading(p, at, seg))
    if (!seg) res.breaches.push({ fight: p.fight.id, check: 'live.open', detail: `no open fight at ${new Date(at).toLocaleTimeString()}` })
    else if (at === p.cuts[p.cuts.length - 1]) checkEnd(p.fight, seg, res)
  }
  if (p.pet) checkPetFalls(p, res)
}

/** After the pet's death its total holds and its Fight DPS falls; its Active DPS does not move. */
function checkPetFalls(p: LivePick, res: LiveResult): void {
  const rs = res.readings.filter((r) => r.fight === p.fight.id && r.pet === p.pet && r.petTotal !== undefined)
  for (let i = 1; i < rs.length; i++) {
    const [a, b] = [rs[i - 1], rs[i]]
    if (a.petTotal !== b.petTotal) res.breaches.push({ fight: p.fight.id, check: 'dead-pet.total', detail: `${a.petTotal} then ${b.petTotal}` })
    if (b.fightSec < a.fightSec) res.breaches.push({ fight: p.fight.id, check: 'dead-pet.clock', detail: `fight clock ${a.fightSec} then ${b.fightSec}` })
    if (b.fightSec > a.fightSec && !((b.petFight ?? 0) < (a.petFight ?? 0)))
      res.breaches.push({ fight: p.fight.id, check: 'dead-pet.falls', detail: `Fight DPS ${a.petFight} then ${b.petFight}` })
    if (!near(a.petActive ?? 0, b.petActive ?? 0))
      res.breaches.push({ fight: p.fight.id, check: 'dead-pet.active', detail: `Active DPS ${a.petActive} then ${b.petActive}` })
  }
}

/** Fold every pick at its cuts. */
export function runLive(ctx: LiveCtx, picks: readonly LivePick[]): LiveResult {
  const res: LiveResult = { picks: [], readings: [], breaches: [], relabelled: [] }
  for (const p of picks) {
    res.picks.push({ fight: p.fight.id, name: p.fight.name, why: p.why, cuts: p.cuts.length })
    runPick(ctx, p, res)
  }
  return res
}

/** The cut file's path: parity reads the character off `eqlog_<Name>_<server>.<tag>.txt`. */
export function cutPath(outDir: string, char: string, server: string): string {
  return join(outDir, `eqlog_${char}_${server}.cut.txt`)
}
