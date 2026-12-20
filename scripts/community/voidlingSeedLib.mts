// voidlingSeedLib.mts — the seed scripts' reading side (voidling-seed.mts, sightings-seed.mts): each history file's rows
// (the `voidlings` module's visits, or the loot sightings), folded once and kept
// (owner, 2026-12-15: "if we can reduce build waste do it"; the same rule as the developer's route, devRouteSplit.mts).
//
// THE CACHE (`cache`, kept between runs outside the repo): `files/<key>.json`, one per history file, holding the
// engine's time zone and that script's rows for that file. The key is sha256(version, the file's own
// sha256), so a file with the same bytes under the same formula is never folded twice; a live log that grew, a new
// archive or a rewritten `.bak` has a new key and is folded. Every file is folded on its own, as a full run does, so a
// run that reuses gives the visits of a full run, file by file, by construction.
//
// THE VERSION names the formula (voidling-seed.mts: the engine's parser, the fold's core, the `voidlings` module and
// what it calls, parity, the message table, the toolchain; this file and the script; the time zone). Not the wiki
// data the binary embeds: THE PROBE folds the smallest kept file again on every run that reuses one, and when its
// visits differ from the kept ones the run starts over as a full one. `full` drops the cache.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { VoidlingVisit } from '../../src/shared/voidlingSeed'

export interface SeedSource {
  path: string
  gz: boolean
}

export interface FoldedFile<R = VoidlingVisit> {
  tz: string
  rows: R[]
}

export interface SeedRead<R = VoidlingVisit> {
  /** each source's fold, in the sources' order */
  files: FoldedFile<R>[]
  stats: { folded: number; reused: number; probe: 'none' | 'same' | 'differs: full run' }
}

const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')

/** Every source folded or taken from the cache; the cache left holding exactly this run's files. */
export async function readSources<R = VoidlingVisit, S extends SeedSource = SeedSource>(o: {
  sources: readonly S[]
  cache: string
  version: string
  fold: (s: S) => Promise<FoldedFile<R>>
  full?: boolean
}): Promise<SeedRead<R>> {
  const dir = join(o.cache, 'files')
  if (o.full === true) rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const keys = o.sources.map((s) => sha256(`${o.version}\0${sha256(readFileSync(s.path))}`))
  const kept = (i: number): FoldedFile<R> | null => {
    const f = join(dir, `${keys[i] ?? ''}.json`)
    if (!existsSync(f)) return null
    try {
      return JSON.parse(readFileSync(f, 'utf8')) as FoldedFile<R>
    } catch {
      return null
    }
  }
  let files = o.sources.map((_, i) => kept(i))
  let probe: SeedRead['stats']['probe'] = 'none'
  const reused = files.map((f, i) => (f === null ? -1 : i)).filter((i) => i >= 0)
  if (reused.length > 0) {
    // the smallest kept file, folded again: the formula's guard against what the version leaves out
    const i = reused.reduce((a, b) => (statSync(o.sources[b].path).size < statSync(o.sources[a].path).size ? b : a))
    const again = await o.fold(o.sources[i])
    probe = JSON.stringify(again) === JSON.stringify(files[i]) ? 'same' : 'differs: full run'
    if (probe !== 'same') files = files.map(() => null)
  }
  let folded = 0
  for (const [i, s] of o.sources.entries()) {
    if (files[i] !== null) continue
    const f = await o.fold(s)
    folded += 1
    files[i] = f
    const path = join(dir, `${keys[i] ?? ''}.json`)
    writeFileSync(`${path}.tmp`, JSON.stringify(f))
    renameSync(`${path}.tmp`, path)
  }
  const live = new Set(keys.map((k) => `${k}.json`))
  for (const n of readdirSync(dir)) if (!live.has(n)) rmSync(join(dir, n), { force: true })
  return { files: files as FoldedFile<R>[], stats: { folded, reused: o.sources.length - folded, probe } }
}

/** `a.log.gz: 3 visits` per source, as the script prints them. */
export const readLines = (sources: readonly SeedSource[], files: readonly FoldedFile[]): string[] =>
  sources.map((s, i) => `${basename(s.path)}: ${String(files[i]?.rows.length ?? 0)} visits`)
