// dps-check.mts — check the damage meters' DPS (Fight | Active | Both, shared/meterDpsMode.ts) on a
// player's real log against an independent reference built from EQLogParser's rules.
//
//   node --import tsx scripts/community/dps-check.mts --out <dir> [--from YYYY-MM-DD] [--to YYYY-MM-DD]
//        [--fold-from YYYY-MM-DD] [--parity <exe>] [--baseline <git ref>] [--live <n>] <log> [<log> ...]
//
// <log>: the live `eqlog_<Name>_<server>.txt` and/or archived `*.log.gz`, oldest first. They are only
// read. --from/--to pick the fights compared (by first damage, local days, --to exclusive; default the
// last three days of the logs). --fold-from is where the engine's fold starts (default a day before
// --from, so pets and the roster are known when the first compared fight opens). --parity is the
// engine's replay tool (default this checkout's `engine/target/release/parity.exe`; build it with
// `cd engine && cargo build --release -p parity`). --baseline is the checkout whose meter the Active
// mode must equal (default fb1d7fb9e, the last commit before the DPS mode). --live is how many plain
// fights to fold again cut at their last second (default 20; fights with a pet that died mid-fight and
// with two pets of yours are added to them; 0 runs no live folds at all).
//
// Writes into --out only: the fold slice and cut files, `results.json` (every comparison) and
// `report.md` (the tables the audit quotes). Exit code 1 when an invariant breaks or a difference over
// 3% has no cause. Docs: docs/community/audits/2026-12-13-dps-mode-check.md.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { buildRows, lineTs, parseLines, type Parsed } from './dpsCheckRef.mjs'
import { fightInvariants, fightSecOf, fightsOf, foldWithParity, loadMeter, logKeyOf, ownerKeyOf, useThisMeter, type Meter, type OurFight } from './dpsCheckOurs.mjs'
import { compareFight, groupingEffect, refFight, tagRows, type Cmp } from './dpsCheckCompare.mjs'
import { cutPath, runLive, type LivePick } from './dpsCheckLive.mjs'
import { writeReport } from './dpsCheckReport.mjs'

const REPO = resolve(import.meta.dirname, '..', '..')
const DAY = 86_400_000

interface Args {
  logs: string[]
  out: string
  from?: number
  to: number
  foldFrom?: number
  parity: string
  baseline: string
  live: number
}

function parseArgs(argv: string[]): Args {
  const a: Args = { logs: [], out: '', to: Infinity, parity: join(REPO, 'engine/target/release/parity.exe'), baseline: 'fb1d7fb9e', live: 20 }
  const day = (s: string): number => new Date(`${s}T00:00:00`).getTime()
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i]
    const next = (): string => argv[++i] ?? ''
    if (v === '--out') a.out = resolve(next())
    else if (v === '--from') a.from = day(next())
    else if (v === '--to') a.to = day(next())
    else if (v === '--fold-from') a.foldFrom = day(next())
    else if (v === '--parity') a.parity = resolve(next())
    else if (v === '--baseline') a.baseline = next()
    else if (v === '--live') a.live = Number(next())
    else a.logs.push(resolve(v))
  }
  if (!a.out || a.logs.length === 0) throw new Error('usage: dps-check.mts --out <dir> [options] <log> [<log> ...]')
  return a
}

/** Every line of the logs, in the order given (a `.gz` is unpacked in memory). */
function readLogs(paths: readonly string[]): string[] {
  return paths.flatMap((p) => {
    const raw = readFileSync(p)
    return (p.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8').split(/\r?\n/)
  })
}

/** The baseline checkout's `src` unpacked into the output folder, and its meter builder. */
async function loadBaseline(ref: string, out: string): Promise<Meter> {
  const dir = join(out, 'baseline')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  // A relative archive name, run inside `dir`: GNU tar reads `C:` in an absolute Windows path as a host.
  writeFileSync(join(dir, 'baseline.tar'), execFileSync('git', ['-C', REPO, 'archive', '--format=tar', ref, 'src'], { maxBuffer: 1 << 30 }))
  execFileSync('tar', ['-xf', 'baseline.tar'], { cwd: dir })
  rmSync(join(dir, 'baseline.tar'))
  return loadMeter(dir)
}

/** Picks for the live folds: pets that died mid-fight, fights with two of your pets, and a spread. */
function livePicks(fights: readonly OurFight[], parsed: Parsed, n: number): LivePick[] {
  const picks: LivePick[] = []
  if (n <= 0) return picks
  for (const f of fights) {
    for (const e of f.seg.entities.filter((x) => ownerKeyOf(x) !== null)) {
      const key = logKeyOf(e)
      const death = parsed.deaths.find((d) => d.who === key && d.t >= f.startTs && d.t <= f.endTs - 3000)
      if (!death) continue
      const mid = Math.round((death.t + f.endTs) / 2000) * 1000
      picks.push({ fight: f, why: `${e.name} died mid-fight`, cuts: [...new Set([death.t, mid, f.endTs])], pet: key })
    }
    if (f.seg.entities.filter((x) => x.kind === 'pet').length >= 2 && !picks.some((p) => p.fight === f))
      picks.push({ fight: f, why: 'two or more of your pets', cuts: [Math.round((f.startTs + f.endTs) / 2000) * 1000, f.endTs] })
  }
  const step = Math.max(1, Math.floor(fights.length / n))
  let left = n
  for (let i = 0; i < fights.length && left > 0; i += step) {
    if (picks.some((p) => p.fight === fights[i])) continue
    picks.push({ fight: fights[i], why: 'spread sample', cuts: [fights[i].endTs] })
    left--
  }
  return picks
}

/** Damage on the fights' NPCs by names the meter lists as nobody's (a missing row would show here). */
function unlisted(parsed: Parsed, isPlayer: (k: string) => boolean, npcs: Set<string>, fights: readonly OurFight[]): [string, number][] {
  const by = new Map<string, number>()
  const inFight = (t: number): boolean => fights.some((f) => t >= f.startTs && t <= f.endTs)
  for (const f of parsed.facts) {
    if (!f.hit || isPlayer(f.att) || npcs.has(f.att) || !npcs.has(f.def) || f.att === f.def || !inFight(f.t)) continue
    by.set(f.att, (by.get(f.att) ?? 0) + f.amt)
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 15)
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  mkdirSync(args.out, { recursive: true })
  const who = /^eqlog_([^_]+)_([^_.]+)/i.exec(basename(args.logs[0]))
  if (!who) throw new Error(`cannot read a character off ${args.logs[0]}`)
  const all = readLogs(args.logs)
  const lastTs = [...all].reverse().map(lineTs).find((t) => t !== null) ?? Date.now()
  const lastDay = new Date(lastTs)
  const from = args.from ?? new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate() - 2).getTime()
  const foldFrom = args.foldFrom ?? from - DAY
  const firstIn = all.findIndex((l) => (lineTs(l) ?? -1) >= foldFrom)
  const lines = firstIn < 0 ? [] : all.slice(firstIn)
  const slice = join(args.out, `eqlog_${who[1]}_${who[2]}.check.txt`)
  writeFileSync(slice, lines.join('\n') + '\n')
  if (!existsSync(args.parity)) throw new Error(`no parity at ${args.parity}: cd engine && cargo build --release -p parity`)

  await useThisMeter(REPO)
  const snap = foldWithParity(args.parity, slice)
  const fights = fightsOf(snap, from, args.to)
  const baseline = await loadBaseline(args.baseline, args.out)
  const inv = fightInvariants(fights, baseline)

  const keys = new Set(['you', ...snap.scopes.flatMap((s) => s.selected?.entities.map(logKeyOf) ?? [])])
  const isPlayer = (k: string): boolean => keys.has(k)
  const parsed = parseLines(lines, foldFrom)
  const rows = buildRows(parsed, isPlayer)
  const tagged = tagRows(rows, fights)
  const cmps: Cmp[] = []
  const grouping = fights.map((f) => {
    const ref = refFight(f, tagged)
    cmps.push(...compareFight(f, ref))
    return groupingEffect(f, ref)
  })
  const live = runLive({ parity: args.parity, logLines: lines, path: cutPath(args.out, who[1], who[2]) }, livePicks(fights, parsed, args.live))
  const extra = unlisted(parsed, isPlayer, new Set(rows.map((r) => r.npc)), fights)

  // Against the Fight clock (the time the Fight rows divide by, since 2026-12-13 the damage done to
  // the mobs), not the fight's length: a row past it is a row whose Fight DPS beats its Active DPS.
  const pastSpan = fights.flatMap((f) =>
    f.seg.entities
      .filter((e) => (e.ownSec ?? 0) > fightSecOf(f.seg) + 1e-9)
      .map((e): [string, string, string, number, number] => [f.id, e.name, e.kind, e.ownSec ?? 0, fightSecOf(f.seg)])
  )
  const ctx = { args: { ...args, from, foldFrom }, lines: lines.length, fights, parsed, inv, cmps, grouping, live, extra, pastSpan }
  writeFileSync(join(args.out, 'results.json'), JSON.stringify({ ...ctx, fights: fights.map((f) => ({ id: f.id, name: f.name, startTs: f.startTs, endTs: f.endTs })), parsed: undefined }, null, 1))
  const bad = writeReport(join(args.out, 'report.md'), ctx)
  console.log(`dps-check: ${fights.length} fights, ${cmps.length} comparisons; report in ${join(args.out, 'report.md')}`)
  process.exitCode = bad ? 1 : 0
}

await main()
