// gen-mob-spawn.mts: re-applies the spawn facts (placeholders, respawn, despawn) to the committed mob
// catalog from the mob cache, zero requests (owner, 2026-12-08: "why doesn't our info say there is a
// Placeholder?"). The delta and a full scrape write them through parseMobPage; this is the offline
// re-derive for a parser change (DATA_REFRESH.md, "A parser fix reaches the shipped data only when the
// data is re-derived").
//
//   npx tsx scripts/gen-mob-spawn.mts [cache dirs...]    (defaults: scripts/sources/cache/{items,mobs})
//
// Only the three spawn keys move. A record whose cached page no longer gives the record's own spawn
// points is left as it is and counted: its page changed after the cache, so the cache cannot speak for it.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMobWikitext } from '../src/main/mobLookupParse'
import type { MobEntry } from '../src/shared/types'
import { mobPagesFrom } from './sources/mobCache'
import { SPAWN_KEYS, spawnFacts } from './sources/mobSpawnFacts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = 'src/renderer/src/data/eqlegends/mobs.json'
/** The keys parseMobPage writes before the spawn facts; they go right after the last of these a record has. */
const BEFORE = new Set(['page', 'eraTag', 'name', 'level', 'zones', 'drops', 'loc'])

/** The record with its spawn keys replaced by `facts`, in parseMobPage's place. */
function withSpawn(m: MobEntry, facts: Pick<MobEntry, (typeof SPAWN_KEYS)[number]>): MobEntry {
  const keys = Object.keys(m).filter((k) => !(SPAWN_KEYS as readonly string[]).includes(k))
  let at = 0
  keys.forEach((k, i) => {
    if (BEFORE.has(k)) at = i + 1
  })
  const src = m as unknown as Record<string, unknown>
  const out: Record<string, unknown> = {}
  keys.forEach((k, i) => {
    if (i === at) Object.assign(out, facts)
    out[k] = src[k]
  })
  if (at >= keys.length) Object.assign(out, facts)
  return out as unknown as MobEntry
}

function main(): void {
  const path = join(ROOT, OUT)
  const data = JSON.parse(readFileSync(path, 'utf8')) as { mobs: MobEntry[] }
  const pages = mobPagesFrom(ROOT, process.argv.slice(2))
  let uncached = 0
  let stale = 0
  data.mobs = data.mobs.map((m) => {
    const text = pages.get(m.page)
    if (text === undefined) {
      uncached++
      return m
    }
    if (JSON.stringify(parseMobWikitext(text).locations ?? []) !== JSON.stringify(m.loc ?? [])) {
      stale++
      return m
    }
    return withSpawn(m, spawnFacts(m.page, m.name, text, m.loc))
  })
  // No trailing newline: the catalog is written as scrape-mobs writes it.
  writeFileSync(path, JSON.stringify(data, null, 2))
  const count = (k: (typeof SPAWN_KEYS)[number]): number => data.mobs.filter((m) => m[k] !== undefined).length
  console.log(
    `gen-mob-spawn: ${String(data.mobs.length)} records, ${String(uncached)} with no cached page, ${String(stale)} whose cached page differs (kept); ` +
      `placeholders on ${String(count('placeholders'))}, respawn on ${String(count('respawn'))}, despawn on ${String(count('despawn'))} -> ${OUT}`
  )
}

main()
