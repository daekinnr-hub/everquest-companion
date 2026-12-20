// dpsCheckOurs.mts — the METER side of dps-check.mts: the engine's fold of the log (`parity
// --snapshots`, the release build of this checkout) and the rows the damage meter builds from it with
// the very functions the screen calls (`petRows.meterPanel` with the DPS mode's clock, `dpsClock`,
// `meterScope.scopeModeRate`). Nothing is re-implemented: a row's Fight and Active DPS here are what
// the Combat tab and the overlay print for that fight under the Everyone scope.
//
// The renderer's modules are loaded at run time from a checkout's `src` (`loadMeter`), as
// verifyGapsView.mts loads them: the node project's typecheck does not cover the renderer graph, and
// the same loader reads the BASELINE checkout's meter for the "Active = before" invariant.

import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { dpsClock, type DpsClock, type DpsMode } from '../../src/shared/meterDpsMode'
import { EMPTY_ROSTER } from '../../src/shared/roster'
import type { SegmentView, SourceView } from '../../src/shared/combat'

/** One finished fight as the engine folded it. */
export interface OurFight {
  id: string
  name: string
  zone?: string
  startTs: number
  /** startTs + the fight's length (`durationSec`, floored at 1 s): its last damage line's second */
  endTs: number
  seg: SegmentView
}

/** The parity snapshot fields this check reads. */
export interface Snapshot {
  combat: {
    segments: { id: string; kind: string; startTs: number; durationSec: number }[]
    selected: SegmentView | null
    selectedId: string
  }
  scopes: { kind: string; id: string; selected: SegmentView | null }[]
}

/** Fold `logPath` with parity and return its snapshot (the log is only read). */
export function foldWithParity(parity: string, logPath: string): Snapshot {
  const json = execFileSync(parity, [logPath, '--snapshots'], { maxBuffer: 1 << 30, encoding: 'utf8' })
  return JSON.parse(json) as Snapshot
}

/** Every finished fight of the fold whose first damage is in [fromMs, toMs). */
export function fightsOf(snap: Snapshot, fromMs: number, toMs: number): OurFight[] {
  const meta = new Map(snap.combat.segments.map((s) => [s.id, s]))
  const out: OurFight[] = []
  for (const sc of snap.scopes) {
    const m = meta.get(sc.id)
    if (sc.kind !== 'fight' || !sc.selected || m?.kind !== 'fight') continue
    if (m.startTs < fromMs || m.startTs >= toMs) continue
    const seg = sc.selected
    out.push({ id: sc.id, name: seg.name, zone: seg.zone, startTs: m.startTs, endTs: m.startTs + seg.durationSec * 1000, seg })
  }
  return out.sort((a, b) => a.startTs - b.startTs)
}

/** The open fight of a fold cut mid-fight: the snapshot's default selection, when it is a fight. */
export function openFight(snap: Snapshot): { startTs: number; seg: SegmentView } | null {
  const cur = snap.combat.segments.find((s) => s.kind === 'current')
  if (!cur || !snap.combat.selected || snap.combat.selectedId !== cur.id) return null
  return { startTs: cur.startTs, seg: snap.combat.selected }
}

/** The meter's level-1 list (`petRows.MeterPanel`, the part this check reads). */
export type Panel = { level: 1; sources: SourceView[] } | { level: 2; rows: unknown[] }

/** The meter's builders, from one checkout's `src`. */
export interface Meter {
  meterPanel: (raw: SourceView[], combine: boolean, drill: { entityId: string } | null, opts: { activeSec?: number; clock?: DpsClock | null }) => Panel
  groupedPanel: (panel: Panel, on: boolean) => Panel
}

type ScopeModeRate = (
  mode: DpsMode,
  seg: SegmentView,
  who: { scope: 'everyone'; roster: typeof EMPTY_ROSTER },
  share: { total: number; dps: number }
) => number

let meter: Meter | null = null
let scopeModeRate: ScopeModeRate | null = null

/** Load a checkout's meter builders (`root` holds its `src`). */
export async function loadMeter(root: string): Promise<Meter> {
  const url = (p: string): string => pathToFileURL(join(root, 'src/renderer/src/features/combat', p)).href
  const rows = (await import(url('petRows.ts'))) as Meter
  return { meterPanel: rows.meterPanel, groupedPanel: rows.groupedPanel }
}

/** Load THIS checkout's meter, the one every comparison reads. */
export async function useThisMeter(root: string): Promise<void> {
  meter = await loadMeter(root)
  const url = pathToFileURL(join(root, 'src/renderer/src/features/combat/meterScope.ts')).href
  scopeModeRate = ((await import(url)) as { scopeModeRate: ScopeModeRate }).scopeModeRate
}

function current(): Meter {
  if (!meter) throw new Error('dpsCheckOurs: useThisMeter first')
  return meter
}

/** The pet layouts the meter offers; `nested` is the default (your pets inside your bar). */
export type Layout = 'nested' | 'separate' | 'grouped'
export const LAYOUTS: readonly Layout[] = ['nested', 'separate', 'grouped']

/** The meter's level-1 panel for a fight, as SegmentPanel and the overlay build it (Everyone scope). */
export function panelOf(seg: SegmentView, mode: DpsMode, layout: Layout, m: Meter = current()): Panel {
  const clock = dpsClock(mode, seg, 'out')
  return m.groupedPanel(m.meterPanel(seg.entities, layout === 'nested', null, { activeSec: seg.activeSec, clock }), layout === 'grouped')
}

/** The level-1 rows of a panel (the grouped layout lists the same sources it regroups). */
export function rowsOf(panel: Panel): SourceView[] {
  return panel.level === 1 ? panel.sources : []
}

/** The headline rate the Combat tab prints over a fight's rows (Everyone scope, level 1). */
export function headlineOf(seg: SegmentView, mode: DpsMode): number {
  if (!scopeModeRate) throw new Error('dpsCheckOurs: useThisMeter first')
  return scopeModeRate(mode, seg, { scope: 'everyone', roster: EMPTY_ROSTER }, { total: seg.outTotal, dps: seg.outDps })
}

/** The Fight mode's divisor for a fight: its Fight clock, read off its headline. */
export function fightSecOf(seg: SegmentView): number {
  return dpsClock('fight', seg, 'out').fightSec
}

/** A tolerance for float sums: equal to 1e-9 of the larger figure. */
export function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

/** One broken invariant on one fight. */
export interface Breach {
  fight: string
  check: string
  detail: string
}

/** Fight rows add up to the fight's headline in every layout. */
function checkRowsSum(f: OurFight, out: Breach[]): void {
  const head = headlineOf(f.seg, 'fight')
  if (!near(head, f.seg.outDps)) out.push({ fight: f.id, check: 'headline', detail: `Fight headline ${head} vs outDps ${f.seg.outDps}` })
  for (const layout of ['nested', 'separate'] as const) {
    const sum = rowsOf(panelOf(f.seg, 'fight', layout)).reduce((n, r) => n + r.dps, 0)
    if (!near(sum, head)) out.push({ fight: f.id, check: 'rows-sum', detail: `${layout}: rows ${sum} vs headline ${head}` })
  }
}

/** "You + pet" in Fight mode is your damage plus your pets' over the one fight clock. */
function checkSelfPlusPet(f: OurFight, out: Breach[]): void {
  const sec = fightSecOf(f.seg)
  const mine = f.seg.entities.filter((e) => e.kind === 'you' || e.kind === 'pet')
  if (!mine.some((e) => e.kind === 'pet') || !mine.some((e) => e.kind === 'you')) return
  const you = rowsOf(panelOf(f.seg, 'fight', 'nested')).find((r) => r.kind === 'you')
  const parts = rowsOf(panelOf(f.seg, 'fight', 'separate')).filter((r) => r.kind === 'you' || r.kind === 'pet')
  const partSum = parts.reduce((n, r) => n + r.dps, 0)
  const want = mine.reduce((n, e) => n + e.total, 0) / sec
  if (!you || !near(you.dps, want) || !near(you.dps, partSum))
    out.push({ fight: f.id, check: 'you+pet', detail: `combined ${you?.dps} vs parts ${partSum} vs total/fight ${want}` })
}

/** JSON's view of a value: what a screen could show, without functions or undefined fields. */
const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v)) as unknown

/** Active is the baseline meter exactly (each layout, and your drill); Both carries the same own-clock figure as `activeDps`. */
function checkActive(f: OurFight, base: Meter, out: Breach[]): void {
  for (const layout of LAYOUTS) {
    const before = base.groupedPanel(base.meterPanel(f.seg.entities, layout === 'nested', null, { activeSec: f.seg.activeSec }), layout === 'grouped')
    if (!isDeepStrictEqual(plain(before), plain(panelOf(f.seg, 'active', layout))))
      out.push({ fight: f.id, check: 'active=before', detail: `${layout}: panel differs from the baseline meter` })
    const both = rowsOf(panelOf(f.seg, 'both', layout))
    for (const r of rowsOf(before)) {
      const b = both.find((x) => x.id === r.id)
      if (!b || !near(b.activeDps ?? NaN, r.dps))
        out.push({ fight: f.id, check: 'both.active', detail: `${layout} ${r.id}: Both active ${b?.activeDps} vs before ${r.dps}` })
    }
  }
  const drill = { entityId: 'you' }
  const opts = { activeSec: f.seg.activeSec }
  const now = current().meterPanel(f.seg.entities, true, drill, { ...opts, clock: dpsClock('active', f.seg, 'out') })
  if (!isDeepStrictEqual(plain(base.meterPanel(f.seg.entities, true, drill, opts)), plain(now)))
    out.push({ fight: f.id, check: 'active=before', detail: 'your drill differs from the baseline meter' })
  if (!near(headlineOf(f.seg, 'active'), f.seg.outDps))
    out.push({ fight: f.id, check: 'active.headline', detail: 'Active Everyone headline moved off outDps' })
}

/** Every invariant that needs one fight and no other fold. */
export function fightInvariants(fights: readonly OurFight[], base: Meter): { checked: number; breaches: Breach[] } {
  const breaches: Breach[] = []
  for (const f of fights) {
    checkRowsSum(f, breaches)
    checkSelfPlusPet(f, breaches)
    checkActive(f, base, breaches)
  }
  return { checked: fights.length, breaches }
}

/** The log key of an engine row: `you`, a pet's own name, a player's name. */
export function logKeyOf(e: Pick<SourceView, 'kind' | 'name'>): string {
  if (e.kind === 'you') return 'you'
  const pet = /^Pet \((.+)\) - .+$/.exec(e.name)
  return (pet ? pet[1] : e.name).trim().toLowerCase()
}

/** Whose pet an engine row is (`you`, a player's key), or null for a person. */
export function ownerKeyOf(e: Pick<SourceView, 'kind' | 'id'>): string | null {
  if (e.kind === 'pet') return 'you'
  const m = /^allypet:([^:]+):/.exec(e.id)
  return m ? m[1] : null
}
