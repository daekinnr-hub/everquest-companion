// scripts/gen-zone-level-table.mts - writes src/shared/zoneLevelTable.json, the Where to level table
// baked at dev time (owner, 2026-12-09: "done during DEV TIME and hard coded into the app every
// release"). Run after gen-zone-recommended.mts; scripts/community/wiki-delta.sh does. No network.
//
//   npx tsx scripts/gen-zone-level-table.mts

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { MobEntry } from '../src/shared/mobTypes'
import { buildLevelTable, levelTableText } from './sources/zoneLevelTableGen'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'src', 'shared', 'zoneLevelTable.json')
const mobs = (JSON.parse(readFileSync(join(ROOT, 'src', 'renderer', 'src', 'data', 'eqlegends', 'mobs.json'), 'utf8')) as { mobs: MobEntry[] }).mobs

const table = buildLevelTable(mobs)
writeFileSync(OUT, levelTableText(table))
const wikiDots = table.zones.filter((z) => z.dotSource === 'wiki').length
console.log(
  `wrote ${OUT}: ${String(table.zones.length)} zones (${String(wikiDots)} with the wiki's dots, ${String(table.zones.length - wikiDots)} derived), ` +
    `steps ${table.steps.join(',')}, ZEM average ${String(table.zemAverage)}% of ${String(table.zemCount)}, anchor ${table.zemAnchor.zone} ${String(table.zemAnchor.pct)}%`
)
